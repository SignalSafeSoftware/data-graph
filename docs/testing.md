## Development and verification

Node.js 24.15 or newer is required.

TypeScript 7 checks types and emits the server. Oxlint enforces the JavaScript and TypeScript rules, type imports, tooling globals and web-only React rules. It checks underscore-prefixed unused bindings and caught errors. ESLint retains strict module parsing, legacy octal and duplicate parameter checks, TypeScript private member checks and the React Compiler rules without verified Oxlint equivalents. The combined command rejects warnings and unused disable directives. Keep the remaining checks until the behavioral fixtures pass without ESLint.

```sh
npm ci --ignore-scripts
npm audit --audit-level=info --include=dev --include=optional --include=peer
npm run check
npm run format:check
npx playwright install chromium
npm run test:adapters:coverage
npm run test:tls:coverage
npm run test:docker:coverage
npm run test:coverage:check
```

`test:docker` builds the production image, creates an isolated Docker network and a memory-limited PostgreSQL 16 container with a temporary filesystem, runs real integration tests, launches the production app container, and runs browser tests. Its containers and network are removed in `finally`; it never uses demo or application databases. It leaves the built image and verification reports/screenshots in `artifacts/`.

The build stage installs the complete frozen dependency graph before type checking and bundling. Its post-build production prune omits development and optional dependencies. This keeps optional compiler peers out of the runtime image; the build fails if TypeScript or its native compiler packages remain. Bundled browser assets retain the full build inputs. The remaining omitted optional packages are editor-menu modules outside the server imports and the Cloudflare-only PostgreSQL transport; this image uses Node's normal TCP/TLS transport. Both architecture scans retain their complete vulnerability reports and existing blocking policy.

For an already-running disposable database, set `DATABASE_GRAPH_TEST_URL` and run `npm run test:integration`. The database name must be exactly `database_graph_test`; the test creates and drops its own fixture schemas and roles. Do not run it against valuable data. `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` optionally selects an installed Chromium for local browser testing.

For local development, run `npm run dev:server` and `npm run dev` in separate terminals. Vite forwards `/api` to port 8080.

### Test coverage and SonarCloud

`npm test` includes React interaction tests using jsdom and React Testing Library alongside the backend and model tests. These exercise real application and ecosystem components; HTTP responses and browser layout primitives are controlled at the test boundary. The Playwright suite checks rendering, sizing and scrolling in a real browser.

Test files run with at most two workers to reduce peak memory use. On memory-constrained development machines, run coverage, Docker builds and browser checks one at a time.

`npm run test:coverage` runs the existing Node test suite with native `NODE_V8_COVERAGE` collection and starts a fresh Monocart 3 report. The owning `scripts/coverage.mjs` uses Monocart’s supported ESM API directly; it does not rely on c8’s incompatible experimental Monocart 2 bridge. `npm run check` includes this unit/API-injection coverage run. Then `npm run test:adapters:coverage` runs the existing disposable PostgreSQL, MySQL and MariaDB integration tests and adds their coverage to the same report without clearing the unit results. The TLS lifecycle controller is instrumented by `test:tls:coverage`, and the Docker/browser harness by `test:docker:coverage` next, and `test:coverage:check` requires 100% of lines, branches, functions and statements in every included file. CI runs this complete order before publishing the report.

To generate a fresh combined report locally:

```sh
npm run test:coverage
npm run test:adapters:coverage
npm run test:tls:coverage
npm run test:docker:coverage
npm run test:coverage:check
```

Reports are written to `coverage/lcov.info`, `coverage/coverage-summary.json`. Raw process inputs accumulate in the separate `.coverage-v8/` directory so report generation cannot delete earlier adapter or harness runs. A reset removes both old inputs and reports before testing; append retains inputs. Collection failures, missing native inputs, missing reports, missing owned files and non-integral or uncovered raw counters fail verification. `coverage.config.json` retains the full source include inventory; the final guard checks each file as well as aggregate line, branch, function and statement counts rather than rounded percentages. All server, shared and web TypeScript/TSX source files are included, even when no test imports them; declaration files are excluded. The host-side harness, browser evaluation helpers, Vite configuration and ESLint configuration are included. The production container is exercised externally; this does not instrument the container process itself.

The Verify workflow uploads the coverage report as `database-graph-coverage`. After verification succeeds, a separate SonarCloud job downloads that same report and imports it using `sonar.javascript.lcov.reportPaths` in [sonar-project.properties](../sonar-project.properties). It scans ordinary branch pushes, same-repository pull requests and manual runs on main. Pull requests check out and analyze their actual head revision; ordinary branch runs retain their own branch scope. Fork and Dependabot pull requests still run verification and publish coverage artifacts, but skip authenticated Sonar analysis because GitHub does not grant them the required OIDC permission. The required **Package completion** job fails when trusted Sonar analysis or its complete inventory verification is skipped or fails. Fork and Dependabot test results therefore do not establish package completion. Reused release verification calls retain their check-only contract and skip Sonar analysis; the separate **Reused release verification scope** result explicitly records this limit.

To activate coverage reporting for the existing SonarCloud project:

1. In the SonarCloud organization settings, enable **Secretless analysis for GitHub Actions** for the GitHub integration. The repository must remain bound to `SignalSafeSoftware_data-graph`.
2. In the project's **Administration → Analysis Method**, turn off **Automatic Analysis** after the CI workflow is ready. Automatic analysis does not import coverage reports and cannot run alongside CI analysis.
3. Run the Verify workflow or push the CI configuration. Confirm the **SonarCloud analysis** job succeeds and imports `coverage/lcov.info` before checking the project's Coverage metric.

The pinned official SonarSource authentication action exchanges GitHub's job identity for a short-lived token scoped to the bound project. Only the scanner and read-only verification steps receive it; no persistent `SONAR_TOKEN` secret is required. The scanner waits for the project's configured quality gate. The same job then runs the shared verifier against the exact scanner task and checkout revision, requiring fully paginated active code issues (including Accepted), explicit overall/new dependency-risk counts, hotspot review and raw overall/new uncovered line/condition counts. Missing credentials, unsupported or unavailable metrics, missing source records and stale revisions fail completion. A public-project access control report compares only nonsecret project identity and coverage responses using the OIDC credential and anonymous access; it does not substitute anonymous data or a badge for required authenticated verification. See [SonarCloud's JavaScript/TypeScript coverage setup](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/test-coverage/javascript-typescript-test-coverage) and [official secretless authentication action](https://github.com/SonarSource/sonarqube-auth-action).

Every Verify run also audits the full committed npm dependency graph at all advisory severities, including development, optional and peer dependencies. This runs on the default branch as well as pull requests, so newly disclosed advisories affecting unchanged locks fail verification. The separate dependency-review job retains its high-severity change review, and container security retains its complete SARIF inventory. Review the dedicated Sonar dependency-risk inventory separately; a successful npm audit does not establish the absence of Sonar findings or license clearance.

### Adapter integration tests

`npm run test:adapters` starts and removes isolated PostgreSQL 16, MySQL 8.4, and MariaDB 11.4 containers. CI uses `npm run test:adapters:coverage` to run that same suite and add its results to the LCOV report, alongside the existing production Docker/browser checks.

Run `npm run test:integration:mysql` with `DATABASE_GRAPH_MYSQL_TEST_URL=mysql://.../database_graph_test` for a disposable MySQL/MariaDB database. It verifies views, indexes, constraints, routines, triggers, picker counts, comparison/session isolation and rejected writes. PostgreSQL integration tests similarly require `DATABASE_GRAPH_TEST_URL` and cover roles, policies, partitions, types, dependencies and read-only sessions. Never use either suite against application/demo data.

## Test ownership and discovery

`npm test` uses Node 24's recursive `tests/**/*.test.ts` and `tests/**/*.test.mjs` patterns, with process isolation and two workers. It includes unit, component, HTTP and startup/workspace integration tests in nested folders. Explicit `tests/database/*.integration.ts` suites and their SQL integration support are excluded from ordinary discovery and run only through the disposable adapter/container commands.

`tests/support/dom.ts` installs its browser globals and asset loader in each importing test process. Startup failure, missing-root, schema failure and asset-import failures retain separate files/processes. Do not put those mutually incompatible environments in a global test setup. Shared package adapter tests render the actual installed components.

The adapter harness creates uniquely named PostgreSQL 16, MySQL 8.4 and MariaDB 11.4 containers, random credentials and a private TLS directory. The container harness owns a unique image, network and database/app containers. Cleanup targets only these recorded resources. Browser fixtures are restricted to the explicitly named `database_graph_test` database.

## Build ownership

`npm run build` first runs `npm run clean`, deleting only this application's `dist` directory once, then builds Vite assets and server TypeScript into it. Vite leaves the common output root intact during the second stage. A stale asset cannot survive a complete build; do not call `vite build` alone for release output.

### Native TLS and shared-verifier coverage

`npm run test:tls:coverage` builds the pinned official kcov tool image with OpenSSL, then runs `examples/databases/mysql-tls.sh` in a disposable container. It uses no network, a read-only root and source mount, dropped capabilities except `CHOWN`, `no-new-privileges`, and bounded temporary filesystems for `/mysql-tls`, `/mysql-ca` and `/tmp`. Only `artifacts/tls-coverage` is writable on the host. It never mounts the example Compose volumes or host demo PKI. The controller removes only its own uniquely named container in `finally` and returns report ownership to the invoking user.

The lifecycle suite verifies fresh CA/server identity, trusted mysql/localhost/IP names, certificate/key modes and UID/GID 999 ownership, stable three-file reuse, public CA restoration, regeneration when each required file is missing, malformed and wrong-host identity rejection, and OpenSSL failure propagation with private temporary-directory cleanup. Certificates and keys remain inside the disposed container; private keys are never logged. The source's three-file AND condition is written on one physical line to preserve kcov's real line mapping; its semantics are unchanged.

kcov produces native `cobertura.xml` and Sonar generic `sonarqube.xml` reports under `artifacts/tls-coverage`, outside Monocart’s managed output directory so later JavaScript reports cannot delete them. Sonar downloads both coverage and verification artifacts from the same run. The controller copies the raw reports without changing counters or source paths. The native inventory requires every reported executable line to be covered. kcov's Bash instrumentation does not report condition/branch counters (the denominator is zero); shell condition coverage is **unsupported**, not 100%. The lifecycle cases test each initialization decision independently. Do not fabricate a branch denominator or represent these reports as condition instrumentation.

The shared verifier is an owned Python source. CI creates a temporary virtual environment, installs only its hash-pinned `requirements.txt`, and runs the canonical suite with 100% statement and branch coverage, using its own `COVERAGE_FILE`. `coverage/sonar-policy.xml` is imported by Sonar's Python analyzer. The checker source, pinned requirements and checker tests retain explicit source/test ownership in `sonar-project.properties`.

`sonar-coverage.json` joins the real JavaScript LCOV, Shell Cobertura and Python Cobertura reports. The shared guard enumerates tracked executable JS/TS/Python/Shell files, including configuration, examples and tooling. It rejects missing or empty eligible native records, uncovered counters and source omissions. Exact declaration-only exceptions must document their actual lack of executable behavior; executable helpers cannot be moved to test ownership to make the report pass.

### Release verification scope

The existing image publisher invokes reusable verification, container security and CodeQL before publishing a version tag. It checks the version against `package.json` and requires the tag revision to belong to main history. That main-history condition is not a fresh exact-revision Sonar qualification. Reusable verification therefore reports only its checks, and it does not rescan historical release tags as main or claim full package completion. Normal branch/PR completion and final default-branch Sonar evidence remain necessary for this remediation. No tag, registry release or deployment is part of these verification commands.
