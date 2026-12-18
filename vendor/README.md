# Vendored package cohort

The frozen npm lock selects the Content Editor archive below and the published [Data Table 0.1.12](https://github.com/SignalSafeSoftware/data-table/actions/runs/50326509085). Its 97-file registry archive matches the reviewed SHA-256 `d3f087d7e25d156cb2209b8f389a6682c26516fb26abc9d712a7317c8cc75ace`. The build imports the grid splitter from that same release.

| Archive                                                                     | Role                          | SHA-256                                                            |
| --------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------ |
| `signalsafe-content-editor-react-0.1.19-sonar-20261213.tgz`                 | Active content-editor archive | `b340f2d4aa06515a68f6c2a9d73aa1ab4835e1cae32c8599f12a49ffaf989a17` |
| `signalsafe-data-table-0.1.11-b7da80060327fdbf8eb7d2f837b79d9f620b3305.tgz` | Retained predecessor          | `4c9869d462e7c05bc323be79e72d777656d0d61a659b0252e828d78593edf155` |
| `signalsafe-data-table-0.1.11-sonar-20261213.tgz`                           | Retained predecessor          | `38ef43d9970c59b4321f6bd842d41cbec4b51986fe9198d0b9264f1f06c1652d` |
| `signalsafe-content-editor-react-0.1.19.tgz`                                | Retained predecessor          | `6490721cf77b7c7a62ec2e7c9de17545178855ad39027382441b8d0cccad6963` |
| `signalsafe-data-table-0.1.10.tgz`                                          | Retained predecessor          | `8b30fab883170cba23083596b3088b6a4c0b5e4da8423d8677d3514fe6a79b5e` |
| `signalsafe-content-editor-react-0.1.18.tgz`                                | Retained predecessor          | `d69e61e892d06ff51f29413c26cc421093382f9c5c7066e38b879362b4047359` |
| `signalsafe-data-table-0.1.9.tgz`                                           | Retained predecessor          | `82823af8808005175b4f614f421189714563b28f09c459868b200a0ab52a5f93` |

Only the active Content Editor archive is installed from this directory. Earlier archives are retained for comparison and rollback review. Older predecessors without a producing source commit/build receipt in this checkout retain that verification limitation. Do not infer a revision from a version or timestamp; the December 13 Data Table source receipt remains recorded below.

Before replacing an active archive, build and pack in its owning repository, record its source revision (or explicit dirty-source patch identity), toolchain/check receipt and SHA-256, install it normally into the existing Data Graph host and exercise the actual adapters. Review manifest and lock changes together. Delete a predecessor only after tracing tracked references, historical build/release needs and a documented rollback decision. This evaluation does not authorize deleting historical archives.

## December 13 Sonar and dependency remediation cohort

The active Content Editor archive is the normal owning package built from source commit `8ee7e63c528222782c78a15f174768690f600afb`, with 306 file members. It selects MDXEditor 4.6.3, whose maintained HTML-sanitization security fix replaces the previous locked 4.5.0 release. Its source manifest is included in the archive. The source-owning package retains its coverage, supported React and browser verification responsibilities.

The December 13 Data Table predecessor is the normal owning package built from source commit `d7fe29440cc82cd9890f504df3b385dfa7153bb9`, with 95 file members. Its exact candidate input hashes and final source revision are recorded in `sonar-remediation-20261213.json`; subsequent workflow or instruction formatting changes do not enter the package allowlist.

Both archives use distinct filenames, so the historical package bytes and hashes above remain intact. Data Graph installed that cohort from its generated frozen lock, verified every installed file against the normal archives, and ran its own complete UI, HTTP, disposable-database and production-container checks. That cohort used local archives.

## Previous AG Grid 37 archive

The previous Data Table archive came from qualified upstream commit [`b7da80060327fdbf8eb7d2f837b79d9f620b3305`](https://github.com/SignalSafeSoftware/data-table/commit/b7da80060327fdbf8eb7d2f837b79d9f620b3305), supporting AG Grid 35, 36 and 37 with React 18 and 19. [Archive provenance](data-table-current-provenance.json) records its normal 95-member pack identity, full source tree, pinned toolchain, archive integrity and successful [default-branch qualification](https://github.com/SignalSafeSoftware/data-table/actions/runs/49445272752). The distinct filename identifies the exact source; no registry version was published. The existing Content Editor host pin, earlier archives and `sonar-remediation-20261213.json` remain unchanged.
