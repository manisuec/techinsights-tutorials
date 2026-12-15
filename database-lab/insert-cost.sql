-- What four extra indexes cost on insert. Run after indexes.sql, in the same SCRATCH database.
\set copy_rows 'INSERT INTO orders_copy (user_id, restaurant_id, created_at, total) SELECT user_id, restaurant_id, created_at, total FROM orders LIMIT 500000;'
DROP TABLE IF EXISTS orders_copy;
CREATE TABLE orders_copy (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id bigint,
  restaurant_id int NOT NULL, created_at timestamptz NOT NULL, total numeric(10,2) NOT NULL);
\echo '--- primary key only, five runs'
\timing on
:copy_rows
\timing off
TRUNCATE orders_copy;
\timing on
:copy_rows
\timing off
TRUNCATE orders_copy;
\timing on
:copy_rows
\timing off
TRUNCATE orders_copy;
\timing on
:copy_rows
\timing off
TRUNCATE orders_copy;
\timing on
:copy_rows
\timing off
TRUNCATE orders_copy;
CREATE INDEX ON orders_copy (user_id);
CREATE INDEX ON orders_copy (restaurant_id, created_at);
CREATE INDEX ON orders_copy (created_at);
CREATE INDEX ON orders_copy (total);
\echo '--- primary key plus four indexes, five runs'
\timing on
:copy_rows
\timing off
TRUNCATE orders_copy;
\timing on
:copy_rows
\timing off
TRUNCATE orders_copy;
\timing on
:copy_rows
\timing off
TRUNCATE orders_copy;
\timing on
:copy_rows
\timing off
TRUNCATE orders_copy;
\timing on
:copy_rows
\timing off
DROP TABLE orders_copy;
