# Bundled example databases

These files seed the complete Pagila and Sakila sample databases when the
Compose example creates empty database volumes. SQL is compressed to reduce the
checkout size. The official PostgreSQL, MySQL and MariaDB image entrypoints load
`*.sql.gz` files in filename order; no sample download is required at startup.

Keep these directories and their license notices together when redistributing
the Compose example.

## Pagila (PostgreSQL)

- Upstream: [devrimgunduz/pagila](https://github.com/devrimgunduz/pagila).
- Release: `pagila-v3.1.0`.
- Immutable revision: `fef9675714cfba1756df4719b5e36075a7ddf90e`.
- Files: `pagila-schema.sql` and `pagila-data.sql`, preserved byte for byte.
- License: the MIT-style notice in this pinned release's
  [LICENSE.txt](postgres/LICENSE.txt), preserved from upstream. Later Pagila
  releases use a different license notice; this bundle retains its own source
  revision's notice.
- Database name: `pagila`; object owner: `postgres`.

This release runs on the example's stock PostgreSQL 16 image. Newer Pagila
releases introduce PostgreSQL 18 UUID functions, pgvector and newer dump settings;
those extension and server requirements are unnecessary for this adapter demo.
The bundle includes the original functions, views, foreign keys, indexes,
partitioned payment tables and all sample rows. It uses `COPY FROM stdin`, with
no external data files or server-side program execution.

## Sakila (MySQL and MariaDB)

- Upstream: Oracle's [Sakila sample database](https://dev.mysql.com/doc/sakila/en/).
- Version: `1.5`, as recorded in both SQL file headers.
- Download: [sakila-db.tar.gz](https://downloads.mysql.com/docs/sakila-db.tar.gz).
- Retrieved: 2026-12-10.
- Download archive SHA-256: `7e4ca26ed9ee0986e01a529a6010ac302db82d4dab12adf8d9e8a267ca1f67cd`.
- Files: `sakila-schema.sql` and `sakila-data.sql`, preserved byte for byte.
- License: New BSD. Both SQL files retain Oracle's complete copyright, conditions
  and disclaimer; [LICENSE.txt](sakila/LICENSE.txt) repeats that notice for readers.
  See the [upstream SQL licensing statement](https://dev.mysql.com/doc/sakila/en/sakila-license.html).
- Database name: `sakila`, created and selected by the schema script.

Only the openly licensed SQL files are bundled. Oracle's additional documentation
and MySQL Workbench model from the archive are not redistributed. The original
version-conditional SQL handles engine-specific spatial features; both services
use the same complete sample database files.

## Integrity and compression

The hashes below describe the uncompressed upstream SQL and the distributed
Gzip bytes. Compression uses level 9, timestamp zero and no embedded filename;
the SQL content and upstream license headers are unchanged.

| File                               | Upstream SQL SHA-256                                               | Gzip SHA-256                                                       |
| ---------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `postgres/10-pagila-schema.sql.gz` | `8ce358e4c8014087b85296694a0893887bd7a4190e3ce407f2721b86b98e5707` | `0adf0aa4b600a8754837a0806618c6a97a5290a8dabb6c9932c43dabf0a4a946` |
| `postgres/20-pagila-data.sql.gz`   | `fb81bec377687c83e11d2a24916ae28656d85550bf0ada798305bf7e2af9823b` | `b3a332db90627b039a1fb1ba690da00d5f6ccaccef38ad737e9bf8354c406d91` |
| `sakila/10-sakila-schema.sql.gz`   | `b32170e1e2ad5828749b61a5ec896155bcd143104b076e5ee8a3a3b013f44915` | `8186b64299a0a290d6f1f34716f79d19291168adc43d7771e76e7d78157ea71a` |
| `sakila/20-sakila-data.sql.gz`     | `8c228c678cec6ea9e5145ea868f48be87982252e806a547dcddb67758cadf174` | `8777bd235a155016e025919a8ca10fe6f634d9f623ea9a7b3be1efb0f69d98cd` |
