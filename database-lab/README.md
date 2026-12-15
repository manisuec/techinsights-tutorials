# database-lab

Runnable experiments behind the post on PostgreSQL transactions, locks and indexes. Each script tests one claim from the post.

Requires Node 18+, `psql` and a **scratch** PostgreSQL 18 database. The scripts create and drop tables, so don't point them at data you care about.

## Run it

```sh
docker run -d --name pg-lab -e POSTGRES_PASSWORD=lab -p 5433:5432 postgres:18 \
  -c shared_buffers=1GB
export PGHOST=localhost PGPORT=5433 PGUSER=postgres PGPASSWORD=lab PGDATABASE=postgres
npm install
npm run race
```

`shared_buffers=1GB` matches the post, so the 5-million-row table stays in memory and the timings are comparable. Skip it and the index timings will include disk reads.

| Script | What it shows |
|---|---|
| `npm run race` | 50 buyers, 1 dish (then 10 dishes), ten runs each, across five approaches: read then write, a single `UPDATE`, `SELECT ... FOR UPDATE`, Repeatable Read and Serializable with retries. Prints `orders / stock left / retries` per run |
| `npm run deadlock` | Two carts holding the same two dishes. Opposite order gives `40P01 deadlock detected`, the same order lets both through |
| `npm run indexes` | Loads 500,000 users and 5 million orders, then runs `EXPLAIN ANALYZE` with no index, a composite index, PostgreSQL 18 skip scan, a dedicated index and an expression index on `lower(email)`. Takes a minute or two to load |
| `npm run insert-cost` | Inserts 500,000 rows into a table with only a primary key, then with four more indexes, five runs each. Run after `indexes` |

Expect the same shape as the post, not the same milliseconds. The race results (50 orders against 1) don't depend on hardware.

## Clean up

```sh
docker rm -f pg-lab
```
