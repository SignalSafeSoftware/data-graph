#!/bin/bash
set -euo pipefail

script=${1:?TLS script path is required}
reports=${2:?Coverage output path is required}
owner=${3:?Coverage report owner is required}

finish() {
  chown -R "$owner" "$reports"
}
trap finish EXIT
chown -R 0:0 "$reports"
kcov --version
openssl version

run_init() {
  kcov --include-path="$script" "$reports" "$script" > /tmp/mysql-tls-test.log 2>&1
}

assert_mode() {
  [[ $(stat --format='%a' "$1") == "$2" ]]
}

run_init
[[ -s /mysql-tls/ca.pem && -s /mysql-tls/server-cert.pem && -s /mysql-tls/server-key.pem ]]
openssl verify -CAfile /mysql-ca/ca.pem /mysql-tls/server-cert.pem > /dev/null
openssl x509 -in /mysql-tls/server-cert.pem -checkhost mysql -noout > /dev/null
openssl x509 -in /mysql-tls/server-cert.pem -checkhost localhost -noout > /dev/null
openssl x509 -in /mysql-tls/server-cert.pem -checkip 127.0.0.1 -noout > /dev/null
cmp /mysql-ca/ca.pem /mysql-tls/ca.pem
assert_mode /mysql-tls/ca.pem 644
assert_mode /mysql-tls/server-cert.pem 644
assert_mode /mysql-tls/server-key.pem 600
assert_mode /mysql-ca/ca.pem 644
[[ $(stat --format='%u:%g' /mysql-tls/server-key.pem) == '999:999' ]]
[[ ! -e /mysql-tls/ca-key.pem ]]
[[ -z $(find /mysql-tls -maxdepth 1 -name '.create-tls.*' -print -quit) ]]

original=$(sha256sum /mysql-tls/ca.pem /mysql-tls/server-cert.pem)
key_state=$(stat --format='%i:%s:%Y' /mysql-tls/server-key.pem)
rm /mysql-ca/ca.pem
run_init
[[ $(sha256sum /mysql-tls/ca.pem /mysql-tls/server-cert.pem) == "$original" ]]
[[ $(stat --format='%i:%s:%Y' /mysql-tls/server-key.pem) == "$key_state" ]]
cmp /mysql-ca/ca.pem /mysql-tls/ca.pem

for missing in server-key.pem server-cert.pem ca.pem; do
  rm "/mysql-tls/$missing"
  run_init
  [[ -s /mysql-tls/ca.pem && -s /mysql-tls/server-cert.pem && -s /mysql-tls/server-key.pem ]]
  openssl verify -CAfile /mysql-ca/ca.pem /mysql-tls/server-cert.pem > /dev/null
  [[ -z $(find /mysql-tls -maxdepth 1 -name '.create-tls.*' -print -quit) ]]
done

printf '%s\n' 'not a certificate' > /mysql-tls/server-cert.pem
if run_init; then
  printf '%s\n' 'Invalid existing certificate unexpectedly passed validation' >&2
  exit 1
fi
[[ $(cat /mysql-tls/server-cert.pem) == 'not a certificate' ]]

rm /mysql-tls/ca.pem /mysql-tls/server-cert.pem /mysql-tls/server-key.pem
openssl req -new -x509 -newkey rsa:2048 -noenc -days 1 \
  -subj '/CN=not-mysql' -addext 'subjectAltName=DNS:not-mysql' \
  -keyout /mysql-tls/server-key.pem -out /mysql-tls/server-cert.pem > /dev/null 2>&1
cp /mysql-tls/server-cert.pem /mysql-tls/ca.pem
if run_init; then
  printf '%s\n' 'Wrong-host certificate unexpectedly passed validation' >&2
  exit 1
fi

rm /mysql-tls/ca.pem /mysql-tls/server-cert.pem /mysql-tls/server-key.pem
openssl() {
  return 17
}
export -f openssl
if /bin/bash "$script" > /tmp/plain-failure.log 2>&1; then
  printf '%s\n' 'Plain-script generation failure unexpectedly passed' >&2
  exit 1
fi
if run_init; then
  printf '%s\n' 'Certificate generation failure unexpectedly passed' >&2
  exit 1
fi
unset -f openssl
[[ -z $(find /mysql-tls -mindepth 1 -print -quit) ]]

printf '%s\n' 'TLS lifecycle checks passed'
