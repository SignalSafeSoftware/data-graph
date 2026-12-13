# Dependency risk boundaries

Reviewed December 13, 2026 against the locked dependency graph. The npm audit
database reports zero vulnerabilities, but Sonar reports additional advisories.
These are separate results; an npm audit result does not dismiss a Sonar finding.

The full-graph npm audit covers 823 resolved dependency entries, including production,
development, optional and peer scopes. Verify now runs that audit at every advisory
severity on branch pushes and pull requests; it does not rely only on the high-severity
dependency diff. Current open GitHub Dependabot and code-scanning inventories are
also checked separately. Any existing Sonar Safe decision requires the specific
reachability and version boundaries below; an unchanged dependency is not treated
as patched.

The latest non-prerelease registry versions checked were `diff` 9.0.0, `flat`
6.0.1, `picomatch` 4.0.7, `pg-protocol` 1.16.1 and `uri-js` 4.4.1. Their active
advisories do not identify a fixed release. A forced major override is not a fix.
The installed dependency inventory remains included in Sonar analysis.

## Browser code

Data Graph consumes explicit layout, menu, panel, theme and tab modules from the
vendored content editor. It does not import `ContentEditor`, MDXEditor, Puck or
their editing engines. The Vite `graph-browser-dependency-boundary` plugin rejects
any parsed browser module belonging to `diff`, `flat`, `picomatch` or `uri-js`.
This check runs during the real application build, including the Docker build;
it fails before a future browser import can introduce one of these dependencies.
Regression tests cover exact package boundaries, nested dependencies, Windows
paths and similarly named permitted modules.

| Dependency        | Installed chain                                                 | Relevant boundary                                                                                                                                                                                                                               |
| ----------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `diff` 5.2.2      | content editor → MDXEditor → `unidiff` / highlight-mark → `uvu` | The graph host imports no editing engine, and the build rejects the package. The installed consumers use `diffLines`, `diffArrays` and `diffChars`, rather than the `applyPatches` API identified by CVE-2026-147505.                           |
| `flat` 5.0.2      | content editor → Puck                                           | Puck is outside this host's browser module graph. CVE-2026-119051 therefore does not expose the dependency's object-expansion API through this application. The vendored editor separately documents its own validated document-input boundary. |
| `picomatch` 4.0.7 | Puck CLI / Vite / TypeScript ESLint → glob tooling              | Browser imports are rejected. The server does not import this glob tooling or use it to authorize user-controlled paths. Build-time file selection uses the checked-in project configuration, rather than HTTP or database input.               |

The public file root is `dist/public`; installed `node_modules` are not exposed by
the static-file route. The Node server imports neither the content-editing
engines nor the Puck CLI. Keeping a package installed is not evidence that an
affected API is reachable; these boundaries must remain verified when consumers
change. The boundary check is not a substitute for upgrading when supported
upstream fixes become available.

## PostgreSQL startup metadata

`pg` 8.23.1 uses `pg-protocol` 1.16.1, which is covered by CVE-2026-142201.
`shared/contracts/connection.ts` rejects NUL characters in connection/database identifiers.
The central `databaseClient` factory revalidates those same identifier schemas
before constructing either driver, including database names discovered from
server metadata and internal callers carrying additional connection information.
`server/database/connections.ts` supplies a constant
`application_name` and fixed read-only transaction options. Login, database
selection and comparison routes share these validated contracts.

`tests/integration/http/connection-security.test.ts` verifies the input schemas and checks both
adapter families' HTTP boundaries before handler/driver execution. Direct client
and catalog-discovery regressions verify that internally constructed startup
values cannot bypass the same guard. Valid quoted/Unicode identifiers, empty
database defaults, password bytes, TLS and read-only options remain supported. The real
disposable adapter suites continue to verify PostgreSQL, MySQL and MariaDB
connections. This is an application-boundary mitigation, not an upstream patch.

## Development-only URI processing

`uri-js` 4.4.1 is installed by ESLint's Ajv 6 dependency. It is development-only
and is pruned from the runtime image. Ajv receives the repository's checked-in
lint-rule schemas, not database values, HTTP input or uploaded documents. The
browser module boundary independently rejects `uri-js` imports. This limits the
affected mailto, URI normalization and percent-decoding paths identified by
CVE-2026-103387, CVE-2026-93690 and CVE-2026-93751 to trusted development tooling.

## Withdrawn advisory

CVE-2026-112366 / [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
was withdrawn on November 18, 2026 because it was not a security issue. Sonar may
retain its informational record. Review its upstream disposition rather than
calling an unchanged dependency version patched.

## Review policy

Sonar risk dispositions require the evidence above and project-specific review.
No vulnerability is hidden with scanner exclusions, a blanket accepted status,
an unverified dependency override or fabricated coverage. Continue monitoring
the upstream advisories and reassess these boundaries whenever imports,
connection contracts, static routing or tooling inputs change.
