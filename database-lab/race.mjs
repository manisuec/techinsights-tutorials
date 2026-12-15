// Reproduces the overselling numbers. Needs: npm i pg, and PGHOST/PGUSER/PGDATABASE
// pointing at a SCRATCH database: it drops and recreates the "shop" schema.
import pg from "pg";
const BUYERS = 50, RUNS = 10;
const pool = new pg.Pool({ max: BUYERS, options: "-c search_path=shop" });
class SoldOut extends Error {}

await pool.query(`
  DROP SCHEMA IF EXISTS shop CASCADE; CREATE SCHEMA shop;
  CREATE TABLE shop.dishes (id int PRIMARY KEY, price numeric CHECK (price > 0), stock int CHECK (stock >= 0));
  CREATE TABLE shop.orders (id int GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id int);
  CREATE TABLE shop.order_items (order_id int REFERENCES shop.orders, dish_id int REFERENCES shop.dishes);
  INSERT INTO shop.dishes VALUES (7, 250, 1), (8, 40, 100);`);

async function inTransaction(work, level = "READ COMMITTED") {
  const db = await pool.connect();
  try {
    await db.query(`BEGIN ISOLATION LEVEL ${level}`);
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (err) {
    await db.query("ROLLBACK");
    throw err;
  } finally {
    db.release();
  }
}
async function createOrder(db, userId, dishId) {
  const { rows } = await db.query("INSERT INTO orders (user_id) VALUES ($1) RETURNING id", [userId]);
  await db.query("INSERT INTO order_items VALUES ($1, $2)", [rows[0].id, dishId]);
  return rows[0].id;
}
const readThenWrite = (userId, dishId, lock = "") => async (db) => {
  const { rows } = await db.query(`SELECT stock FROM dishes WHERE id = $1 ${lock}`, [dishId]);
  if (rows[0].stock < 1) throw new SoldOut();
  await db.query("UPDATE dishes SET stock = $1 WHERE id = $2", [rows[0].stock - 1, dishId]);
  return createOrder(db, userId, dishId);
};
let retries = 0;
async function withRetry(work, level) {
  for (;;) {
    try { return await inTransaction(work, level); }
    catch (err) { if (err.code !== "40001") throw err; retries++; }
  }
}
const modes = {
  "read then write": (u, d) => inTransaction(readThenWrite(u, d)),
  "single UPDATE": (u, d) => inTransaction(async (db) => {
    const { rowCount } = await db.query("UPDATE dishes SET stock = stock - 1 WHERE id = $1 AND stock > 0", [d]);
    if (rowCount === 0) throw new SoldOut();
    return createOrder(db, u, d);
  }),
  "FOR UPDATE": (u, d) => inTransaction(readThenWrite(u, d, "FOR UPDATE")),
  "repeatable read + retry": (u, d) => withRetry(readThenWrite(u, d), "REPEATABLE READ"),
  "serializable + retry": (u, d) => withRetry(readThenWrite(u, d), "SERIALIZABLE"),
};
// open every connection first, so the buyers really do arrive together
await Promise.all(Array.from({ length: BUYERS }, () => pool.query("SELECT pg_sleep(0.05)")));
for (const stock of [1, 10]) for (const [name, order] of Object.entries(modes)) {
  const seen = [];
  for (let i = 0; i < RUNS; i++) {
    await pool.query("TRUNCATE orders, order_items"); await pool.query("UPDATE dishes SET stock = $1 WHERE id = 7", [stock]);
    retries = 0;
    const results = await Promise.allSettled(Array.from({ length: BUYERS }, (_, u) => order(u, 7)));
    const odd = results.find((r) => r.reason && !(r.reason instanceof SoldOut)); if (odd) throw odd.reason;
    const { rows: [r] } = await pool.query("SELECT (SELECT count(*) FROM orders) AS orders, (SELECT stock FROM dishes WHERE id = 7) AS left");
    seen.push(`${r.orders}/${r.left}/${retries}`);
  }
  console.log(`stock ${stock}, ${name} (orders/stock left/retries):`, seen.join(" "));
}
await pool.end();
