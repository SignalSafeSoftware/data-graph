#!/bin/bash
set -euo pipefail

private_directory=/mysql-tls
public_directory=/mysql-ca
mkdir -p "$private_directory" "$public_directory"
chmod 755 "$private_directory" "$public_directory"
umask 077

publish_ca() {
  cp "$private_directory/ca.pem" "$public_directory/ca.pem"
  chmod 644 "$public_directory/ca.pem"
}

# Reuse the project-scoped CA so restarting the demo preserves server identity.
if [[ -s "$private_directory/ca.pem" &&
      -s "$private_directory/server-cert.pem" &&
      -s "$private_directory/server-key.pem" ]]; then
  openssl verify -CAfile "$private_directory/ca.pem" "$private_directory/server-cert.pem"
  openssl x509 -in "$private_directory/server-cert.pem" -checkhost mysql -noout
  publish_ca
  exit 0
fi

work_directory=$(mktemp -d "$private_directory/.create-tls.XXXXXX")
trap 'rm -rf "$work_directory"' EXIT

openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$work_directory/ca-key.pem"
openssl req -new -x509 -sha256 -days 3650 \
  -key "$work_directory/ca-key.pem" \
  -subj '/CN=Data Graph demo CA' \
  -addext 'basicConstraints=critical,CA:TRUE' \
  -addext 'keyUsage=critical,keyCertSign,cRLSign' \
  -out "$work_directory/ca.pem"
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$work_directory/server-key.pem"
openssl req -new -sha256 -key "$work_directory/server-key.pem" \
  -subj '/CN=mysql' -out "$work_directory/server.csr"
cat > "$work_directory/server.ext" <<'EXTENSIONS'
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:mysql,DNS:localhost,IP:127.0.0.1
EXTENSIONS
openssl x509 -req -sha256 -days 3650 \
  -in "$work_directory/server.csr" \
  -CA "$work_directory/ca.pem" -CAkey "$work_directory/ca-key.pem" \
  -CAcreateserial -extfile "$work_directory/server.ext" \
  -out "$work_directory/server-cert.pem"

chmod 644 "$work_directory/ca.pem" "$work_directory/server-cert.pem"
chmod 600 "$work_directory/server-key.pem"
mv "$work_directory/ca.pem" "$private_directory/ca.pem"
mv "$work_directory/server-cert.pem" "$private_directory/server-cert.pem"
mv "$work_directory/server-key.pem" "$private_directory/server-key.pem"
# The official MySQL image runs mysqld as mysql (UID/GID 999).
chown 999:999 "$private_directory/server-key.pem"
publish_ca
