// Two carts with the same two dishes. Needs: npm i pg, and PGHOST/PGUSER/PGDATABASE
// pointing at a SCRATCH database: it drops and recreates the "shop_deadlock" schema.
import pg from "pg";
const pool = new pg.Pool({ max: 2, options: "-c search_path=shop_deadlock" });
await pool.query(`
  DROP SCHEMA IF EXISTS shop_deadlock CASCADE; CREATE SCHEMA shop_deadlock;
  CREATE TABLE shop_deadlock.dishes (id int PRIMARY KEY, name text, stock int CHECK (stock >= 0));
  INSERT INTO shop_deadlock.dishes VALUES (7, 'biryani', 100), (8, 'naan', 100);`);

async function cart(dishIds) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    for (const id of dishIds) {
      await db.query("UPDATE dishes SET stock = stock - 1 WHERE id = $1 AND stock > 0", [id]);
      await new Promise((resolve) => setTimeout(resolve, 50)); // let the other cart take its first row
    }
    await db.query("COMMIT");
    return "ok";
  } catch (err) {
    await db.query("ROLLBACK");
    return `${err.code} ${err.message}`;
  } finally {
    db.release();
  }
}
console.log("opposite order:", await Promise.all([cart([7, 8]), cart([8, 7])]));
console.log("same order:    ", await Promise.all([cart([7, 8]), cart([7, 8])]));
await pool.end();
