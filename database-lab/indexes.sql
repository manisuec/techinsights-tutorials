-- Reproduces the index numbers. Run in a SCRATCH database: psql -f indexes.sql
CREATE EXTENSION IF NOT EXISTS pg_prewarm;
CREATE TABLE users (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, email text NOT NULL);
CREATE TABLE orders (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id bigint,
  restaurant_id int NOT NULL, created_at timestamptz NOT NULL, total numeric(10,2) NOT NULL);
SELECT setseed(0.42);
INSERT INTO users (email) SELECT 'User' || g || '@example.com' FROM generate_series(1, 500000) g;
INSERT INTO orders (user_id, restaurant_id, created_at, total)
SELECT 1 + (random() * 499999)::int, 1 + floor(random() * 2000)::int,
       timestamptz '2026-01-01' + random() * interval '330 days', 100 + random() * 900
FROM generate_series(1, 5000000);
VACUUM ANALYZE;
SELECT pg_prewarm('orders');  -- the post used shared_buffers = 1GB, so the whole table stays cached

\echo '--- orders page, no index'
EXPLAIN ANALYZE SELECT * FROM orders WHERE restaurant_id = 12 ORDER BY created_at DESC LIMIT 20;
\echo '--- one day, no index'
EXPLAIN ANALYZE SELECT * FROM orders WHERE created_at >= '2026-11-20' AND created_at < '2026-11-21';
CREATE INDEX CONCURRENTLY orders_restaurant_created ON orders (restaurant_id, created_at);
\echo '--- orders page, indexed'
EXPLAIN ANALYZE SELECT * FROM orders WHERE restaurant_id = 12 ORDER BY created_at DESC LIMIT 20;
\echo '--- one day, skip scan (PostgreSQL 18)'
EXPLAIN ANALYZE SELECT * FROM orders WHERE created_at >= '2026-11-20' AND created_at < '2026-11-21';
CREATE INDEX orders_created ON orders (created_at);
\echo '--- one day, its own index'
EXPLAIN ANALYZE SELECT * FROM orders WHERE created_at >= '2026-11-20' AND created_at < '2026-11-21';
CREATE INDEX users_email ON users (email);
\echo '--- lower(email), plain index'
EXPLAIN ANALYZE SELECT * FROM users WHERE lower(email) = 'user4242@example.com';
CREATE INDEX users_email_lower ON users (lower(email)); ANALYZE users;
\echo '--- lower(email), expression index'
EXPLAIN ANALYZE SELECT * FROM users WHERE lower(email) = 'user4242@example.com';
