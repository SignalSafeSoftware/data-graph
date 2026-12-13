## Screenshots

These screenshots show the published `0.1.0` image running with [compose.example.yaml](../compose.example.yaml), using the bundled Pagila and Sakila sample databases. The examples contain populated DVD-rental tables and foreign-key relationships.

The **Canvas** screenshots focus on `actor` and its direct foreign-key neighbor, `film_actor`, using **Layout → Graph → Neighborhood**. Under **Layout → Canvas**, enable **Group tables by prefix** and **Color tables by prefix** to organize the same relationship into labeled, colored groups. The grouped examples use custom prefix rules and colors from **Settings → Table groups**, with Actor in green and Film in blue. These controls change the view without changing the database. The **SQL** screenshots show the first ten rows of a read-only query joining `film_actor`, `actor` and `film`, ordered by actor and film identifiers, with results displayed in the shared data-table.

<details open>
<summary><strong>PostgreSQL · Pagila</strong></summary>

**Focused canvas.** Inspect PostgreSQL’s `actor` table and its foreign-key relationship with `film_actor`.

![PostgreSQL Pagila canvas focused on actor and its film_actor relationship](screenshots/postgresql-canvas.jpg)

**Groups and prefix colors.** Related table prefixes appear in labeled groups with matching colors.

![PostgreSQL Pagila canvas organized into labeled, prefix-colored table groups](screenshots/postgresql-groups-colors.jpg)

**SQL results.** Join films and actors through `film_actor` and inspect the first ten results from Pagila.

![PostgreSQL Pagila SQL join showing the first ten film and actor results](screenshots/postgresql-sql.jpg)

</details>

<details>
<summary><strong>MySQL · Sakila</strong></summary>

**Focused canvas.** Inspect Sakila’s `actor` and `film_actor` relationship through the MySQL adapter.

![MySQL Sakila canvas focused on actor and its film_actor relationship](screenshots/mysql-canvas.jpg)

**Groups and prefix colors.** Use the same canvas grouping and color controls with MySQL metadata.

![MySQL Sakila canvas organized into labeled, prefix-colored table groups](screenshots/mysql-groups-colors.jpg)

**SQL results.** Inspect the first ten joined film and actor rows over the example's certificate-verified MySQL TLS connection.

![MySQL Sakila SQL join showing the first ten film and actor results](screenshots/mysql-sql.jpg)

</details>

<details>
<summary><strong>MariaDB · Sakila</strong></summary>

**Focused canvas.** Inspect MariaDB’s `actor` table alongside its `film_actor` relationship.

![MariaDB Sakila canvas focused on actor and its film_actor relationship](screenshots/mariadb-canvas.jpg)

**Groups and prefix colors.** Organize MariaDB tables using the shared prefix-grouping controls.

![MariaDB Sakila canvas organized into labeled, prefix-colored table groups](screenshots/mariadb-groups-colors.jpg)

**SQL results.** Inspect the first ten joined film and actor rows from MariaDB's populated Sakila database.

![MariaDB Sakila SQL join showing the first ten film and actor results](screenshots/mariadb-sql.jpg)

</details>
