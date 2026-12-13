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

Open **http://localhost:8081** and use one of these demo logins. See the [screenshot gallery](docs/screenshots.md) for the canvas, grouping, prefix colors and SQL results for each engine.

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

## Documentation

- [User guide: workspace, configuration, catalog, access and saved state](docs/user-guide.md)
- [Architecture and ownership](docs/architecture.md)
- [Development, recursive tests, complete coverage and disposable checks](docs/testing.md)
- [Screenshots and sample provenance](docs/screenshots.md)
- [Container release procedure](docs/release.md)
- [Vendored package provenance and retention](vendor/README.md)
- [Evaluation and implementation receipt](docs/evaluation.md)

For local development, use Node.js 24.15 or newer, run `npm ci --ignore-scripts`, then start `npm run dev:server` and `npm run dev` in separate terminals. Run `npm run check` and `npm run format:check`; the complete verification sequence is documented above.
