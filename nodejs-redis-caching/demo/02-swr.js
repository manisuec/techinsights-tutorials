// Stale-while-revalidate: once a value is stale, readers get it instantly
// while a single background refresh replaces it.
const { cacheAside, redis } = require('../cache');

const KEY = 'demo:swr';
const sleep = ms => new Promise(r => setTimeout(r, ms));

let version = 0;
let loads = 0;
const slowLoader = async () => {
  loads++;
  await sleep(500);
  return { version: ++version };
};

const timed = async fn => {
  const t = Date.now();
  const value = await fn();
  return { value, ms: Date.now() - t };
};

(async () => {
  await redis.del(KEY);
  const opts = { freshSec: 1, staleSec: 30 };

  console.log('\n== 2. Stale-while-revalidate ==');
  const cold = await timed(() => cacheAside(KEY, slowLoader, opts));
  console.log(`cold read:  v${cold.value.version} in ${cold.ms}ms (caller waits for the loader)`);

  await sleep(1100); // now past freshUntil, still before staleUntil

  const burst = await Promise.all(
    Array.from({ length: 50 }, () => timed(() => cacheAside(KEY, slowLoader, opts))),
  );
  const slowest = Math.max(...burst.map(r => r.ms));
  console.log(`stale burst: 50 reads, all v${burst[0].value.version}, slowest ${slowest}ms (nobody waits)`);

  await sleep(700); // let the background refresh finish
  const fresh = await timed(() => cacheAside(KEY, slowLoader, opts));
  console.log(`after refresh: v${fresh.value.version} in ${fresh.ms}ms`);
  console.log(`loader ran ${loads} time(s): 1 cold load + 1 background refresh`);

  const ok = slowest < 100 && fresh.value.version === 2 && loads === 2;
  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
})();
