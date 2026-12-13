# Vendored package cohort

These are normal package archives, consumed through `file:vendor/...` dependencies and the frozen npm lock. There is no unpacked alternative implementation or borrowed dependency tree.

| Archive                                                     | Role                          | SHA-256                                                            |
| ----------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------ |
| `signalsafe-content-editor-react-0.1.19-sonar-20261213.tgz` | Active content-editor archive | `b340f2d4aa06515a68f6c2a9d73aa1ab4835e1cae32c8599f12a49ffaf989a17` |
| `signalsafe-data-table-0.1.11-sonar-20261213.tgz`           | Active data-table archive     | `38ef43d9970c59b4321f6bd842d41cbec4b51986fe9198d0b9264f1f06c1652d` |
| `signalsafe-content-editor-react-0.1.19.tgz`                | Retained predecessor          | `6490721cf77b7c7a62ec2e7c9de17545178855ad39027382441b8d0cccad6963` |
| `signalsafe-data-table-0.1.10.tgz`                          | Retained predecessor          | `8b30fab883170cba23083596b3088b6a4c0b5e4da8423d8677d3514fe6a79b5e` |
| `signalsafe-content-editor-react-0.1.18.tgz`                | Retained predecessor          | `d69e61e892d06ff51f29413c26cc421093382f9c5c7066e38b879362b4047359` |
| `signalsafe-data-table-0.1.9.tgz`                           | Retained predecessor          | `82823af8808005175b4f614f421189714563b28f09c459868b200a0ab52a5f93` |

The active two archives are the dependency cohort referenced by `package.json`/`package-lock.json`; predecessor archives are retained for historical comparison and rollback review, not imported at runtime. The retained predecessors' exact producing source commit/build receipt is absent from this checkout and cannot be inferred from the version or timestamp. Preserve that limitation instead of inventing a revision.

Before replacing an active archive, build and pack in its owning repository, record its source revision (or explicit dirty-source patch identity), toolchain/check receipt and SHA-256, install it normally into the existing Data Graph host and exercise the actual adapters. Review manifest and lock changes together. Delete a predecessor only after tracing tracked references, historical build/release needs and a documented rollback decision. This evaluation does not authorize deleting historical archives.

## December 13 Sonar and dependency remediation cohort

The active Content Editor archive is the normal owning package built from source commit `8ee7e63c528222782c78a15f174768690f600afb`, with 306 file members. It selects MDXEditor 4.6.3, whose maintained HTML-sanitization security fix replaces the previous locked 4.5.0 release. Its source manifest is included in the archive. The source-owning package retains its coverage, supported React and browser verification responsibilities.

The active Data Table archive is the normal owning package built from source commit `d7fe29440cc82cd9890f504df3b385dfa7153bb9`, with 95 file members. Its exact candidate input hashes and final source revision are recorded in `sonar-remediation-20261213.json`; subsequent workflow or instruction formatting changes do not enter the package allowlist.

Both archives use distinct filenames, so the historical package bytes and hashes above remain intact. Data Graph installs the active artifacts from its generated frozen lock, verifies every installed file against the normal archives, and runs its own complete UI, HTTP, disposable-database and production-container checks. This is a local archive adoption, not a registry publication.
