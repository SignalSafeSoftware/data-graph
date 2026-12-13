## Development and verification

Node.js 24.15 or newer is required.

```sh
npm ci --ignore-scripts
npm audit --audit-level=info --include=dev --include=optional --include=peer
npm run check
npm run format:check
npx playwright install chromium
npm run test:adapters:coverage
npm run test:docker:coverage
npm run test:coverage:check
```

`test:docker` builds the production image, creates an isolated Docker network and a memory-limited PostgreSQL 16 container with a temporary filesystem, runs real integration tests, launches the production app container, and runs browser tests. Its containers and network are removed in `finally`; it never uses demo or application databases. It leaves the built image and verification reports/screenshots in `artifacts/`.

For an already-running disposable database, set `DATABASE_GRAPH_TEST_URL` and run `npm run test:integration`. The database name must be exactly `database_graph_test`; the test creates and drops its own fixture schemas and roles. Do not run it against valuable data. `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` optionally selects an installed Chromium for local browser testing.

For local development, run `npm run dev:server` and `npm run dev` in separate terminals. Vite forwards `/api` to port 8080.

### Test coverage and SonarCloud

`npm test` includes React interaction tests using jsdom and React Testing Library alongside the backend and model tests. These exercise real application and ecosystem components; HTTP responses and browser layout primitives are controlled at the test boundary. The Playwright suite checks rendering, sizing and scrolling in a real browser.

Test files run with at most two workers to reduce peak memory use. On memory-constrained development machines, run coverage, Docker builds and browser checks one at a time.

`npm run test:coverage` runs the existing Node test suite through c8 and starts a fresh coverage report. `npm run check` includes this unit/API-injection coverage run. Then `npm run test:adapters:coverage` runs the existing disposable PostgreSQL, MySQL and MariaDB integration tests and adds their coverage to the same report without clearing the unit results. The Docker/browser harness is instrumented by `test:docker:coverage` next, and `test:coverage:check` requires 100% of lines, branches, functions and statements in every included file. CI runs this complete order before publishing the report.

To generate a fresh combined report locally:

```sh
npm run test:coverage
npm run test:adapters:coverage
npm run test:docker:coverage
npm run test:coverage:check
```

Reports are written to `coverage/lcov.info`, `coverage/coverage-summary.json`. All server, shared and web TypeScript/TSX source files are included, even when no test imports them; declaration files are excluded. The host-side harness and browser evaluation helpers are included. The production container is exercised externally; this does not instrument the container process itself.

The Verify workflow uploads the coverage report as `database-graph-coverage`. After verification succeeds, a separate SonarCloud job downloads that same report and imports it using `sonar.javascript.lcov.reportPaths` in [sonar-project.properties](../sonar-project.properties). It scans main-branch pushes, ordinary same-repository pull requests and manual runs on main. Fork and Dependabot pull requests still run verification and publish coverage artifacts, but skip authenticated Sonar analysis because GitHub does not grant them the required OIDC permission. Release verification calls skip Sonar analysis.

To activate coverage reporting for the existing SonarCloud project:

1. In the SonarCloud organization settings, enable **Secretless analysis for GitHub Actions** for the GitHub integration. The repository must remain bound to `SignalSafeSoftware_data-graph`.
2. In the project's **Administration → Analysis Method**, turn off **Automatic Analysis** after the CI workflow is ready. Automatic analysis does not import coverage reports and cannot run alongside CI analysis.
3. Run the Verify workflow or push the CI configuration. Confirm the **SonarCloud analysis** job succeeds and imports `coverage/lcov.info` before checking the project's Coverage metric.

The pinned official SonarSource authentication action exchanges GitHub's job identity for a short-lived token scoped to the bound project. Only the scanner step receives it; no persistent `SONAR_TOKEN` secret is required. The scanner waits for the project's configured quality gate; completion also requires reviewing the current code and dependency inventories. See [SonarCloud's JavaScript/TypeScript coverage setup](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/test-coverage/javascript-typescript-test-coverage) and [official secretless authentication action](https://github.com/SonarSource/sonarqube-auth-action).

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
