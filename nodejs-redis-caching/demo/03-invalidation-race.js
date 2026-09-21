// The race from the "Delete on write" section:
//   a reader loads the old row, the writer commits and deletes,
//   the reader writes the old row back into the cache.
// invalidate() schedules a second delete that cleans this up.
const { cacheAside, invalidate, redis } = require('../cache');

const KEY = 'demo:user:42';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// A fake "database" with one row.
const db = { user42: { photo: 'old.jpg' } };

async function slowRead() {
  const row = { ...db.user42 }; // SELECT happens here, before the update commits
  await sleep(200);             // ...and the result travels back slowly
  return row;
}

async function runScenario(label, secondDelete) {
  db.user42 = { photo: 'old.jpg' };
  await redis.del(KEY);

  // Reader starts a load that will see the old row.
  const reader = cacheAside(KEY, slowRead, { freshSec: 300, staleSec: 0 });

  // Writer commits the new photo while the reader is in flight, then invalidates.
  await sleep(50);
  db.user42 = { photo: 'new.jpg' };
  if (secondDelete) {
    await invalidate(KEY, { redeleteMs: 400 });
  } else {
    await redis.del(KEY);
  }

  await reader;
  await sleep(500); // wait past the second delete

  const after = await cacheAside(KEY, async () => ({ ...db.user42 }), { freshSec: 300, staleSec: 0 });
  console.log(`${label}: cache serves ${after.photo}`);
  return after.photo;
}

(async () => {
  console.log('\n== 3. Invalidation race ==');
  const plain = await runScenario('single DEL          ', false);
  const fixed = await runScenario('invalidate() (2 DEL)', true);
  const ok = plain === 'old.jpg' && fixed === 'new.jpg';
  console.log(ok ? 'PASS: single delete leaves the stale row, the delayed second delete removes it' : 'FAIL');
  await redis.del(KEY);
  process.exit(ok ? 0 : 1);
})();
