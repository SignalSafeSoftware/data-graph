# SignalSafe Database Graph

A standalone, read-only PostgreSQL and MySQL/MariaDB schema explorer. Open a URL, sign in with database credentials, and navigate tables and foreign keys. No DeliveryPlus installation, database migrations, agents, or application integrations are required.

## Run with Docker

The published image is **`ghcr.io/signalsafesoftware/data-graph`**, with support for Linux AMD64 and ARM64. No source checkout or local build is required when adding it to an existing database stack.

### Add to an existing Compose file

Add this service alongside your PostgreSQL or MySQL/MariaDB service, like Adminer:

```yaml
services:
  data-graph:
    image: ghcr.io/signalsafesoftware/data-graph:0.1.0
    ports:
      - "127.0.0.1:8081:8080"
    environment:
      DATABASE_GRAPH_DEFAULT_SERVER: database # Your database service name
    init: true
    read_only: true
    cap_drop: [ALL]
    security_opt: [no-new-privileges:true]
    mem_limit: 384m
    pids_limit: 80
    restart: unless-stopped
```

```sh
docker compose pull data-graph
docker compose up -d data-graph
```

Open **http://localhost:8081**. Choose an adapter and enter the server, port, optional database, username, password, and TLS mode. Data Graph takes database credentials through its login page; the app service does not need a database password in Compose.

Compose services share the project's default network automatically. If your database uses a custom network, attach `data-graph` to that same network. The image has no dependency on a DeliveryPlus network. Inside a container, `localhost` refers to that container: use the database service's DNS name and internal port (usually 5432 for PostgreSQL or 3306 for MySQL/MariaDB), not a host-mapped port. Merely adding this service does not start, migrate, or modify a database.

### Try the sample databases

The complete [compose.example.yaml](compose.example.yaml) starts Data Graph and a populated sample database for each supported engine. Run it from a checkout of this repository so the SQL fixtures and certificate setup under [examples/databases](examples/databases/README.md) are available:

```sh
docker compose --project-name data-graph-demo -f compose.example.yaml up -d --wait
```

Open **http://localhost:8081** and use one of these demo logins. See the [screenshot gallery](#screenshots) for the canvas, grouping, prefix colors and SQL results for each engine.

| Engine     | Adapter         | Server     | Port   | Database | Username   | Password   | Connection security             |
| ---------- | --------------- | ---------- | ------ | -------- | ---------- | ---------- | ------------------------------- |
| PostgreSQL | PostgreSQL      | `postgres` | `5432` | `pagila` | `postgres` | `postgres` | Local network · TLS off         |
| MySQL      | MySQL / MariaDB | `mysql`    | `3306` | `sakila` | `root`     | `root`     | TLS · verify server certificate |
| MariaDB    | MySQL / MariaDB | `mariadb`  | `3306` | `sakila` | `root`     | `root`     | Local network · TLS off         |

[Pagila](https://github.com/devrimgunduz/pagila) and [Sakila](https://dev.mysql.com/doc/sakila/en/) contain a DVD-rental schema with populated tables, views, indexes and foreign keys. The bundled, pinned SQL fixtures initialize automatically the first time each data volume is created. Health checks wait for the sample data to finish loading before starting the editor.

MySQL keeps its current password authentication and uses a generated local certificate. Data Graph mounts only the public CA certificate and verifies the server name; the private keys stay with the MySQL services. Choose the MySQL TLS setting shown above. The database services have no published host ports, and the editor binds to loopback. These recognizable credentials are public demo defaults for this sample stack.

To use another editor port:

```sh
DATA_GRAPH_EXAMPLE_PORT=8082 docker compose --project-name data-graph-demo -f compose.example.yaml up -d --wait
```

Database contents and the demo certificates persist in this example project's named volumes. To stop the sample:

```sh
docker compose --project-name data-graph-demo -f compose.example.yaml down
```

To discard this sample's databases and reload the original fixtures on the next start, remove its volumes:

```sh
docker compose --project-name data-graph-demo -f compose.example.yaml down --volumes
```

### Connect to a database on the host

For a database running on the Docker host, the app-only [compose.yaml](compose.yaml) defaults the server field to `host.docker.internal` and includes the host-gateway mapping:

```sh
docker compose pull
docker compose up -d
```

Use a version tag such as `0.1.0` for a pinned release. Each stable release also updates its minor tag (`0.1`) and `latest`. To update, change the version in your Compose file and run the pull/up commands again.

Stop with `docker compose stop data-graph`. Data Graph has no persistent server volumes. Editor workspaces are saved in this browser; connection profiles are not saved. Restarting the app invalidates all sessions.

### Build locally

For development or testing an unpublished release:

```sh
docker build -t ghcr.io/signalsafesoftware/data-graph:0.1.0 .
docker compose up -d --pull never
```

### Publish a container release

The `Publish container image` GitHub Actions workflow runs on version tags such as `v0.1.0`. It calls the existing Verify workflow before building and publishing `linux/amd64` and `linux/arm64` images to `ghcr.io/<repository-owner>/data-graph`. The tag must match `package.json`'s version. Registry authentication uses the repository's `GITHUB_TOKEN`; no Docker Hub credentials are needed.

Once this repository is on GitHub and the release checks pass, push the matching version tag:

```sh
git tag v0.1.0
git push origin v0.1.0
```

After the first publication, set the GHCR package visibility to **Public** if consumers should pull it without logging in. New container packages are private by default; public images allow anonymous pulls. See [GitHub's container registry documentation](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry). Verify the published version with `docker buildx imagetools inspect ghcr.io/signalsafesoftware/data-graph:0.1.0` before using it in another project.

## Screenshots

These screenshots show the published `0.1.0` image running with [compose.example.yaml](compose.example.yaml), using the bundled Pagila and Sakila sample databases. The examples contain populated DVD-rental tables and foreign-key relationships.

The **Canvas** screenshots focus on `actor` and its direct foreign-key neighbor, `film_actor`, using **Layout → Graph → Neighborhood**. Under **Layout → Canvas**, enable **Group tables by prefix** and **Color tables by prefix** to organize the same relationship into labeled, colored groups. The grouped examples use custom prefix rules and colors from **Settings → Table groups**, with Actor in green and Film in blue. These controls change the view without changing the database. The **SQL** screenshots show the first ten rows of a read-only query joining `film_actor`, `actor` and `film`, ordered by actor and film identifiers, with results displayed in the shared data-table.

<details open>
<summary><strong>PostgreSQL · Pagila</strong></summary>

**Focused canvas.** Inspect PostgreSQL’s `actor` table and its foreign-key relationship with `film_actor`.

![PostgreSQL Pagila canvas focused on actor and its film_actor relationship](docs/screenshots/postgresql-canvas.jpg)

**Groups and prefix colors.** Related table prefixes appear in labeled groups with matching colors.

![PostgreSQL Pagila canvas organized into labeled, prefix-colored table groups](docs/screenshots/postgresql-groups-colors.jpg)

**SQL results.** Join films and actors through `film_actor` and inspect the first ten results from Pagila.

![PostgreSQL Pagila SQL join showing the first ten film and actor results](docs/screenshots/postgresql-sql.jpg)

</details>

<details>
<summary><strong>MySQL · Sakila</strong></summary>

**Focused canvas.** Inspect Sakila’s `actor` and `film_actor` relationship through the MySQL adapter.

![MySQL Sakila canvas focused on actor and its film_actor relationship](docs/screenshots/mysql-canvas.jpg)

**Groups and prefix colors.** Use the same canvas grouping and color controls with MySQL metadata.

![MySQL Sakila canvas organized into labeled, prefix-colored table groups](docs/screenshots/mysql-groups-colors.jpg)

**SQL results.** Inspect the first ten joined film and actor rows over the example's certificate-verified MySQL TLS connection.

![MySQL Sakila SQL join showing the first ten film and actor results](docs/screenshots/mysql-sql.jpg)

</details>

<details>
<summary><strong>MariaDB · Sakila</strong></summary>

**Focused canvas.** Inspect MariaDB’s `actor` table alongside its `film_actor` relationship.

![MariaDB Sakila canvas focused on actor and its film_actor relationship](docs/screenshots/mariadb-canvas.jpg)

**Groups and prefix colors.** Organize MariaDB tables using the shared prefix-grouping controls.

![MariaDB Sakila canvas organized into labeled, prefix-colored table groups](docs/screenshots/mariadb-groups-colors.jpg)

**SQL results.** Inspect the first ten joined film and actor rows from MariaDB's populated Sakila database.

![MariaDB Sakila SQL join showing the first ten film and actor results](docs/screenshots/mariadb-sql.jpg)

</details>

## Shared editor workspace

The app uses the same published command bar, sidebar layout, layout menu, panels, tabs and selection status bar as SignalSafe's content and slide editors. Sandstone is the default theme; Flatly, Slate, and light/dark variants are available under Layout. This remains a standalone app with no DeliveryPlus dependency.

- **Tables tree:** expand Tables, then a table, to see its columns. Select a table for table properties; select a column for its type, nullability, primary key, default, identity/generated status, comment and relationships. Search matches table or column names. Arrow keys, Home/End, Enter and Space navigate the tree.
- **Canvas:** pan/zoom, move table cards, use the minimap, or choose Fit all and Auto layout. Clicking a column row selects the same column as the tree and Schema tab. Neighborhood isolates the selected table and its adjacent relations.
- **Table tabs:** click a table icon in the tree to open its dedicated tab. Existing table tabs are reused. Each starts in Data mode; Schema and Data icon buttons switch views while retaining the table context and query state. Close table returns to Canvas.
- **Schema:** the ecosystem data-table package displays the complete column dataset with types, nullability, key icons and defaults. Activating a column opens its properties.
- **Data:** the same package supplies server-side filtering, multi-column sorting (Shift-click sort headers), paging, refresh and clear-filter controls. The host's column-visibility menu uses the package toolbar slot. Data is read-only; table rows are never persisted in browser storage. Column visibility, filters, sorting and page settings are remembered separately for each database, login, table and view, including after closing a tab. Both views use the package compact theme. NULL and empty strings remain distinct; text values are bounded per page. Database keys break sorting ties where available; concurrent changes or missing unique keys can shift offset pages.

- **Settings:** editable table groups. Appearance, schema scope, archive visibility, grid, minimap, and group orientation live in Layout.
- **Source:** the actual schema metadata as read-only JSON. No row data or passwords are included.
- **Properties:** the right sidebar follows the same selection in every tab. Relationship links navigate to the related table.
- **Status bar:** the current database/table/column breadcrumb and schema counts. Layout → Panels controls the shared sidebars.
- **Database picker:** the database icon opens a searchable modal listing accessible databases, table/schema counts and status. Server, port, username, connection security, and PostgreSQL version appear to the left of the list. Select loads the chosen database before closing; failed selections preserve the current editor. New connection opens the login form within the dialog.
- **Refresh:** reads the live catalog and keeps card positions for unchanged relation IDs. A removed column falls back to its table; a removed table falls back to database properties.
- **Export menu:** SVG and tiled PDF diagrams, SQL definition references, Markdown documentation, and JSON snapshots. SQL exports require dialect/dependency review and are not executable backups.
- **JSON snapshots:** downloads schema metadata, including server/database/user labels, never passwords or row data.
- **Table groups:** Settings → Table groups edits display names and case-sensitive prefixes. The longest matching prefix wins; unmatched tables appear under Other tables. Apply saves groups per database and database user in this browser. The canvas uses these same groups, wrapping large groups into compact labeled borders. Group chevrons in the tree and canvas collapse or expand that group’s tables and connected foreign-key edges together. Layout → Expand all groups and Collapse all groups share this same visibility state. Group headings use small, flat, left-aligned labels with a minimum readable size while zooming. Collapsing a group compacts the following groups; expanding it makes room again. Grouped views omit the matching prefix from table names; properties, tooltips, Source and exports retain the exact database identifiers. Hidden groups keep a compact canvas header for restoring them. Individual table expansion remains independent of group visibility. Layout → Group orientation switches between rows with stacked groups and columns with groups side by side. Auto layout restores the calculated positions after dragging. Grouping never renames database objects.
- **New connection:** inside the database picker, open a connection form prefilled with the current server, port, database, user and TLS settings. Enter the password to connect to another server or use another account. Cancel or a failed login preserves the current editor.
- **Disconnect:** closes the database connection and removes the session cookie.

The editor layout organizes and inspects metadata; properties and Source are read-only. It does not execute ALTER TABLE or other database writes. Appearance, layout, and selection changes apply to this view only.

Foreign-key arrows point from referencing columns to referenced columns. Relationship names appear as horizontal, wrapping HTML labels, using the scenario editor’s shared sizing helper and Bootstrap theme styles. Labels never rotate with vertical route segments. Routes use orthogonal channels around table cards, with lane-congestion penalties to reduce shared lines and crossings. Crossings can remain in densely connected graphs or after overlapping cards are dragged together. Composite keys connect each corresponding column pair. Self references and cycles are supported. Identical table names in different schemas remain distinct. The tree includes ordinary and partitioned tables, views, materialized views, and foreign-table metadata accessible to the login. The relational canvas shows foreign keys; the tree and Tools tab inspect additional object dependencies.

Only relations the login can SELECT (including column-level SELECT grants) appear. Foreign keys to relations outside that visible set are omitted. Views have catalog-reported nullability and do not gain inferred keys. PostgreSQL privileges do not automatically hide catalog definitions; use the same trust expectations as other database administration tools.

## Sessions and transport

- Credentials are sent once to the app server and kept only in its database client memory. They are never returned by the API, placed in a URL, written to disk, or stored in browser storage.
- Opaque 256-bit session IDs use HttpOnly, SameSite=Strict cookies. Server sessions expire after 30 minutes idle; browser cookies expire after 30 minutes. At most 32 database sessions are retained. Disconnect, expiry, shutdown, or a driver connection error closes the client.
- PostgreSQL connections enforce `default_transaction_read_only=on`; MySQL/MariaDB connections enforce `SET SESSION TRANSACTION READ ONLY`. Schema reads use a repeatable-read, read-only transaction, a statement timeout, and fixed catalog queries. The Data view uses a bounded, parameterized SELECT endpoint.
- Connection identifiers reject NUL bytes before connecting, preventing PostgreSQL startup-parameter injection through username or database values.
- Login is rate-limited; mutation requests require a same-origin custom header. Credential and driver errors are not logged or exposed. Responses are not cached.
- The supplied Compose files bind to loopback. For access from another machine, use an authenticated HTTPS reverse proxy and set `DATABASE_GRAPH_SECURE_COOKIES=true`. The external Host header must be preserved. No proxy is trusted automatically.
- The database TLS selector supports local TLS-off connections and certificate-verified TLS. For a private CA, mount its PEM file read-only and set `NODE_EXTRA_CA_CERTS=/path/to/ca.pem`. There is no certificate-verification bypass mode. MySQL caching_sha2_password accounts require TLS with a trusted certificate; automatic RSA-key retrieval over an unencrypted connection is not enabled.
- Like Adminer, this service can connect to database hosts reachable from its server. Keep it on a trusted administrative network and use a dedicated SELECT-only database role. It has no separate application-user account system.

The SQL tab intentionally accepts SQL text through the authenticated `/api/sql` endpoint. It validates a single SELECT or WITH query, rejects statement batches and SELECT INTO, bounds the result set, and executes inside a read-only transaction on a fresh connection using the session’s own database credentials. The transaction is rolled back after execution. The parser is not a general SQL sandbox: use a database role limited to SELECT and only the function privileges you intend to expose.

## Configuration

| Variable                        | Default                                       | Purpose                                                                                 |
| ------------------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------- |
| `DATABASE_GRAPH_DEFAULT_SERVER` | `localhost` (Compose: `host.docker.internal`) | Prefill the server field; this is not a stored connection.                              |
| `DATABASE_GRAPH_SECURE_COOKIES` | `false`                                       | Set `true` when served over HTTPS; enforces HTTPS Origin comparison and Secure cookies. |
| `HOST`                          | `0.0.0.0`                                     | App listen address inside the container.                                                |
| `PORT`                          | `8080`                                        | App listen port.                                                                        |

## Development and verification

Node.js 24.15 or newer is required.

```sh
npm ci
npm run check
npm run format:check
npx playwright install chromium
npm run test:docker
```

`test:docker` builds the production image, creates an isolated Docker network and a memory-limited PostgreSQL 16 container with a temporary filesystem, runs real integration tests, launches the production app container, and runs browser tests. Its containers and network are removed in `finally`; it never uses demo or application databases. It leaves the built image and verification reports/screenshots in `artifacts/`.

For an already-running disposable database, set `DATABASE_GRAPH_TEST_URL` and run `npm run test:integration`. The database name must be exactly `database_graph_test`; the test creates and drops its own fixture schemas and roles. Do not run it against valuable data. `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` optionally selects an installed Chromium for local browser testing.

For local development, run `npm run dev:server` and `npm run dev` in separate terminals. Vite forwards `/api` to port 8080.

### Test coverage and SonarCloud

`npm test` includes React interaction tests using jsdom and React Testing Library alongside the backend and model tests. These exercise real application and ecosystem components; HTTP responses and browser layout primitives are controlled at the test boundary. The Playwright suite checks rendering, sizing and scrolling in a real browser.

Test files run with at most two workers to reduce peak memory use. On memory-constrained development machines, run coverage, Docker builds and browser checks one at a time.

`npm run test:coverage` runs the existing Node test suite through c8 and starts a fresh coverage report. `npm run check` includes this unit/API-injection coverage run. Then `npm run test:adapters:coverage` runs the existing disposable PostgreSQL, MySQL and MariaDB integration tests and adds their coverage to the same report without clearing the unit results. CI runs these commands in that order, so SonarCloud receives the combined unit and adapter integration coverage.

To generate a fresh combined report locally:

```sh
npm run test:coverage
npm run test:adapters:coverage
```

Reports are written to `coverage/lcov.info`, `coverage/lcov-report/index.html` and `coverage/coverage-summary.json`. All server, shared and web TypeScript/TSX source files are included, even when no test imports them; declaration files are excluded. The separate production Docker/browser checks still run in CI, but their execution is not included in this host-side LCOV report.

The Verify workflow uploads the coverage report as `database-graph-coverage`. After verification succeeds, a separate SonarCloud job downloads that same report and imports it using `sonar.javascript.lcov.reportPaths` in [sonar-project.properties](sonar-project.properties). It scans main-branch pushes, ordinary same-repository pull requests and manual runs on main. Fork and Dependabot pull requests still run verification and publish coverage artifacts, but skip authenticated Sonar analysis because GitHub does not grant them the required OIDC permission. Release verification calls skip Sonar analysis.

To activate coverage reporting for the existing SonarCloud project:

1. In the SonarCloud organization settings, enable **Secretless analysis for GitHub Actions** for the GitHub integration. The repository must remain bound to `SignalSafeSoftware_data-graph`.
2. In the project's **Administration → Analysis Method**, turn off **Automatic Analysis** after the CI workflow is ready. Automatic analysis does not import coverage reports and cannot run alongside CI analysis.
3. Run the Verify workflow or push the CI configuration. Confirm the **SonarCloud analysis** job succeeds and imports `coverage/lcov.info` before checking the project's Coverage metric.

The pinned official SonarSource authentication action exchanges GitHub's job identity for a short-lived token scoped to the bound project. Only the scanner step receives it; no persistent `SONAR_TOKEN` secret is required. Existing quality-gate conditions remain unchanged. See [SonarCloud's JavaScript/TypeScript coverage setup](https://docs.sonarsource.com/sonarqube-cloud/analyzing-source-code/test-coverage/javascript-typescript-test-coverage) and [official secretless authentication action](https://github.com/SonarSource/sonarqube-auth-action).

## Architecture and graph reuse

- `shared/contracts.ts`: strict Zod contracts used at both HTTP boundaries.
- `server/catalog.ts`: PostgreSQL catalog adapter; no ORM or application-model dependency.
- `server/sessions.ts`: bounded, expiring server-side connections.
- `server/app.ts`: login, schema refresh, logout, static files, and HTTP protections.
- `web/graph.ts`: table/column graph mapping, FK handles, neighborhood filtering, and layout.
- `web/Explorer.tsx`: composition of the actual shared editor shell, tabs, canvas and status bar.
- `web/DatabaseTree.tsx`, `web/Properties.tsx`, `web/EditorViews.tsx`: database-specific tree, table/column properties, column grid, settings and read-only source.
- `web/Appearance.tsx`: shared site-theme loading with self-contained Bootswatch palettes.
- `web/selection.ts`: one table/column selection model across all views.

The interaction composition follows SignalSafe's [tree-spec-editor](https://github.com/SignalSafeSoftware/tree-spec-editor) and [React canvas](https://github.com/SignalSafeSoftware/tree-spec-editor-react): controlled graph state, custom React Flow nodes and handles, selection-driven inspector, contextual fit, minimap, and layout commands. Database Graph uses the supported `@xyflow/react` package and its own relational schema model. It does not encode tables as scenario choices, fork TreeSpec's domain model, or import DeliveryPlus code.

Scope: PostgreSQL and MySQL/MariaDB, read-only schema and data browsing, one signed-in database per browser session. There is no schema editing, row editing, migration execution, permanent password storage, or cross-database FK inference.

## Catalog model and capabilities

The shared strict catalog contract normalizes relations (tables, views and materialized views), columns, indexes, constraints and foreign-key relationships. Each graph includes a provider descriptor with an engine identifier, display label, a read-only invariant and explicit inspection capabilities. The PostgreSQL and MySQL/MariaDB adapters expose their supported features explicitly. The interface hides unsupported feature sections instead of treating unsupported metadata as an empty catalog.

The tree separates views from tables and exposes searchable, selectable Indexes and Constraints under each relation. Properties show index methods, key expressions, predicates and definitions, and constraint kinds, columns, validation and deferral state. View SQL is returned only for roles with ownership privileges; it is otherwise unavailable. Foreign-key constraints referencing inaccessible relations are omitted. Schema refresh preserves object selections by catalog identity and falls back to the containing relation when an object disappears. All metadata queries run in a read-only repeatable-read transaction; there are no schema-editing endpoints.

### Read-only access inspection

Users are PostgreSQL roles with LOGIN; Roles lists NOLOGIN roles, including built-in roles. Roles and memberships are server-wide. Permissions are limited to the current database, accessible user schemas, and the relations visible in the graph. Column objects appear when explicit column ACLs exist. Archive filtering also removes their permission entries. No password, password hash or authentication secret is queried or returned.

Role properties show direct memberships, admin options and applicable direct, immediately inherited and PUBLIC grants. Inheritance is resolved by PostgreSQL's `pg_has_role(..., 'USAGE')`, including indirect membership and NOINHERIT semantics, rather than inferred from membership edges. These lists describe ACL grants, not all possible access: superuser privileges and predefined roles can confer additional access. Ownership is presented separately. Default ACL entries describe the object's current default ACL, not ALTER DEFAULT PRIVILEGES rules for future objects.

Effective privileges use PostgreSQL privilege inquiry functions for the connected user only. Other roles' effective access is not simulated. Database/schema privileges, table/view grants and explicit column grants are inspected; sequence, routine and future-default grants are not yet included. Effective privilege flags do not guarantee an operation succeeds: schema USAGE, row-security policies, view security and other database rules still apply. Row-security enabled/forced flags are shown. Policy expressions are returned only with ownership privileges; row data is never loaded. Selecting or navigating access objects does not execute SET ROLE, GRANT, REVOKE or any database write.

## Inspection tools and saved state

The **Tools** tab provides Dependencies, Compare, Access analysis, Insights, and Workspaces. The command bar provides selection Back/Forward (Alt+Left/Right), and Export. Layout controls remain in Layout.

- **Dependencies:** references and impact traversal up to eight levels, with links to each object. PostgreSQL uses catalog dependencies, including views. Dynamic SQL and SQL-text routine bodies may not have engine-recorded dependencies. MySQL/MariaDB currently reports declared foreign keys and trigger attachments only.
- **Additional objects:** PostgreSQL sequences (configuration only, never values), enums, domains, functions/procedures, triggers, partitions and row-security policies. MySQL/MariaDB exposes routines and triggers. These have searchable tree sections and shared read-only properties. Unsupported sections are hidden.
- **Comparison:** save/import/download metadata snapshots or compare another accessible database on the same server without switching the current connection. Added/removed/changed objects use names, not engine IDs. Only shared supported feature families are compared. SQL types are compared literally, not translated between dialects. Snapshot imports use strict validation and an 8 MB limit.
- **Access analysis:** PostgreSQL direct, inherited and PUBLIC grant paths, ownership, superuser and RLS context. Only the connected user's effective privilege flags are authoritative. Policy expressions are inspected, never evaluated; SELECT access does not imply visible rows. MySQL/MariaDB exposes visible users, roles, memberships and declared global/database/table/column grants; effective object privileges are derived from grants, enabled/default roles and visible restrictions.
- **Insights:** catalog estimates for sizes/row counts, analyze time, index scan counts, invalid indexes and unvalidated constraints. Unknown values stay unknown. Zero scans are informational and are not proof that an index is unused; statistics can reset. No table scans or automatic cleanup occur.
- **Workspaces:** last session restores automatically per adapter/server/database/user. Named workspaces preserve positions, viewport, grouping, filters, selected object and tree expansion. Theme/variant are browser-wide.
- **Layout → Focused diagrams:** opens a dialog to select tables with optional one-hop neighbors and save focused diagrams locally.
- **Exports:** SVG preserves full text; PDF tiles large diagrams across readable pages (100-page limit). If the bundled font cannot represent an identifier, PDF reports an error and SVG remains available. SQL is a definition reference, including fragments for some object kinds, not a restore script. Exports and saved snapshots can contain schema definitions and permission metadata; they contain no table rows or connection passwords.

Browser storage is versioned and strictly validated. Corrupt or full storage produces a visible message and leaves the saved data unchanged. Library limits: 30 workspaces, 30 diagrams, 20 snapshots, 8 MB total. Passwords must be entered for every new server session. Restarting the app still invalidates sessions.

### Adapter integration tests

`npm run test:adapters` starts and removes isolated PostgreSQL 16, MySQL 8.4, and MariaDB 11.4 containers. CI uses `npm run test:adapters:coverage` to run that same suite and add its results to the LCOV report, alongside the existing production Docker/browser checks.

Run `npm run test:integration:mysql` with `DATABASE_GRAPH_MYSQL_TEST_URL=mysql://.../database_graph_test` for a disposable MySQL/MariaDB database. It verifies views, indexes, constraints, routines, triggers, picker counts, comparison/session isolation and rejected writes. PostgreSQL integration tests similarly require `DATABASE_GRAPH_TEST_URL` and cover roles, policies, partitions, types, dependencies and read-only sessions. Never use either suite against application/demo data.

### MySQL and MariaDB access metadata

Users, Roles and Permissions use the shared tree and properties inspector. Account identities retain both user and host; two accounts with the same username remain distinct. Locked users remain users. MySQL role accounts can appear in both sections when login is enabled; roles are identified from membership metadata, not guessed from account locking. An unassigned MySQL locked account remains in Users because the server does not preserve whether CREATE USER or CREATE ROLE originally created it. MariaDB role flags come from explicit non-secret properties in `mysql.global_priv`.

With inspection privileges, server account and membership catalogs are visible. Otherwise the editor falls back to applicable-role and Information Schema grant metadata, reports the limited scope and still opens the schema. No password/hash/authentication columns, complete privilege JSON documents or SHOW GRANTS output are queried. Only safe account-property JSON expressions are selected in MariaDB. Neither SET ROLE nor account/permission changes are executed.

The inspector shows declared global, current-database and visible table/column grants, grant options, memberships and roles currently enabled for the connected account. Grantor identities are unavailable in these metadata views and are labeled Not reported. Other users’ active roles are not inferred. Effective analysis distinguishes current-session roles, login defaults, no-role access, and hypothetical root-role selections. Nested roles, global/database/table/column scopes, MySQL wildcard rules and partial revokes are evaluated from metadata. MariaDB scenarios allow one selected root role at a time. Unknown or incomplete metadata remains Unknown; it is never treated as denied. Proxy authentication, dynamic/routine privileges and view execution behavior remain outside this object-privilege calculation. MySQL/MariaDB do not acquire PostgreSQL superuser, ownership or row-security semantics in the shared model.

### Effective access explanations

In **Tools → Access analysis**, choose an account, object, privilege and role context. Opening the tool with a user or permission selected in the tree initializes that selection. Grant-path links update the properties inspector while preserving the analysis context. Each matching grant shows its source scope, full inherited role chain, grant option, and whether it is active, inactive, partially revoked or unknown. Role and object links open their existing properties. The permission inspector summarizes the connected session using this same evaluator.

- **Current connected session** uses the engine's ENABLED_ROLES metadata. Other accounts' live session roles cannot be observed.
- **Login defaults / role contents** uses recorded default roles and MySQL activate_all_roles_on_login; inspecting a role includes its nested contents. This is a modeled login context, not another user's existing session.
- **No roles** isolates direct/PUBLIC grants.
- **Hypothetical selected roles** evaluates directly granted or mandatory root roles locally, including their nested roles. It never executes SET ROLE. MariaDB permits one root role; MySQL permits combinations.

Results say Allowed by metadata, Not granted in this context, or Unknown. Not granted requires complete supported metadata; restricted inspection does not manufacture a denial. A column grant does not imply a whole-table grant. Privileges outside the supported static object privileges are not asserted. Account locking, login/authentication, proxy mapping, view-definer behavior, statement validity, routines and newer engine-specific deny rules can affect actual execution; this is read-only catalog reasoning, not an execution probe. Imported snapshots predating analysis metadata ask for a refresh.

MySQL reads only the Restrictions subdocument from User_attributes, never the full document; MariaDB reads only default-role/account flags from privilege JSON. All added catalog reads run in the existing read-only transaction. No application rows are queried to test access, no authentication data is read, and no roles, grants, accounts or server settings are changed.

### Access canvas

Select a user, role or permission in the tree to open the access diagram in Canvas. Switch between table relationships and access metadata in **Layout → Canvas**. Cards use the same selection and read-only properties inspector; Fit all, Auto layout, grid and minimap apply to the active diagram. Access positions and viewport are saved with local workspaces. SVG exports the displayed access diagram; PDF remains a table-diagram export.

Selecting a user highlights declared grant paths through immediately usable roles. Unrelated nodes fade; inactive, restricted or uncertain paths are dashed. PostgreSQL membership inheritance options are respected, including per-membership options on PostgreSQL 16+. MySQL/MariaDB use the connected session's enabled roles, or login defaults when inspecting another account; another account's current session is never inferred. This diagram explains visible grants, not authentication, ownership/superuser bypass, complete row visibility or unobservable grants. Use Access analysis for privilege-specific restrictions and provenance.

Use **Layout → Canvas → Selected user's access paths only** to hide unrelated principals and permission objects and compact and fit the user's paths automatically. Related inactive or uncertain paths retain their dashed styling. Selecting another user updates the focus; inspecting a role or permission keeps the current user as the focus. The option and focused user are saved with the workspace; disabling it restores the overview layout.

**Layout → Canvas → Active access paths only** hides inactive, restricted and uncertain paths and fits the remaining confirmed active paths. It uses the current focused user, stays anchored during role or permission inspection, and is saved with the workspace. If no confirmed active paths are visible, the user card remains with an explicit empty-state message; missing paths do not imply denied access. Disable the option to restore the broader diagram.

Both table and access diagrams now share **Layout → Canvas → Group by table prefix** and **Layout → Group orientation → Compact group grid**. Access permission cards use the same prefix rules as their tables, with separate groups for accounts/roles and database/schema permissions. Group borders support collapse/expand and **Focus group**; inspecting a permission in a focused user diagram preserves the zoom. Compact packing wraps large groups instead of arranging every object in a single strip. Existing saved table layouts remain available; use Auto layout after selecting the compact grid.

At overview zoom, edge labels are hidden in both diagrams to keep group blocks clear; they reappear when zoomed in. Routing entry/exit lanes are constrained to the available gutter so compact layouts retain orthogonal routes around neighboring cards.

Group focus also isolates relevant connections: table focus keeps relationships touching that group, and access focus keeps incoming grants and their membership chains. **Layout → Graph → Fit all** restores the complete set of connections. Group focus is temporary and does not change database metadata or saved prefix rules.

The Database field is optional when connecting. Leaving it blank opens the database picker after authentication. PostgreSQL initially connects to its `postgres` maintenance database; MySQL connects without a selected database. Selecting a database uses the current session credentials.
