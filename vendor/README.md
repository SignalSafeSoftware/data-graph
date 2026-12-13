# Vendored package cohort

These are normal package archives, consumed through `file:vendor/...` dependencies and the frozen npm lock. There is no unpacked alternative implementation or borrowed dependency tree.

| Archive                                      | Role                          | SHA-256                                                            |
| -------------------------------------------- | ----------------------------- | ------------------------------------------------------------------ |
| `signalsafe-content-editor-react-0.1.19.tgz` | Active content-editor archive | `6490721cf77b7c7a62ec2e7c9de17545178855ad39027382441b8d0cccad6963` |
| `signalsafe-data-table-0.1.10.tgz`           | Active data-table archive     | `8b30fab883170cba23083596b3088b6a4c0b5e4da8423d8677d3514fe6a79b5e` |
| `signalsafe-content-editor-react-0.1.18.tgz` | Retained predecessor          | `d69e61e892d06ff51f29413c26cc421093382f9c5c7066e38b879362b4047359` |
| `signalsafe-data-table-0.1.9.tgz`            | Retained predecessor          | `82823af8808005175b4f614f421189714563b28f09c459868b200a0ab52a5f93` |

The active two archives are the dependency cohort referenced by `package.json`/`package-lock.json`; predecessor archives are retained for historical comparison and rollback review, not imported at runtime. Their exact producing source commit/build receipt is absent from this checkout and cannot be inferred from the version or timestamp. Preserve that limitation instead of inventing a revision.

Before replacing an active archive, build and pack in its owning repository, record its source revision (or explicit dirty-source patch identity), toolchain/check receipt and SHA-256, install it normally into the existing Data Graph host and exercise the actual adapters. Review manifest and lock changes together. Delete a predecessor only after tracing tracked references, historical build/release needs and a documented rollback decision. This evaluation does not authorize deleting historical archives.
