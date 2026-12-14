FROM kcov/kcov@sha256:328f4a26c7332eeb9939c43183115d53335f1e0062a2b5b0cf0333f3e1970d41
RUN apt-get update \
    && apt-get install --yes --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
ENTRYPOINT ["/bin/bash"]
