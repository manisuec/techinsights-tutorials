# nodejs-redis-caching

A `cacheAside()` wrapper for Node.js and Redis, with runnable demos. It combines:

- stale-while-revalidate
- single-flight rebuilds, per process and across processes (Redis lock with a safe unlock)
- fail-open Redis calls
- delete-on-write invalidation with a delayed second delete
- pub/sub fan-out for in-process caches

It's the companion code for the two-part series **Redis Caching in Node.js** (Part 1: Cache-Aside and Stampede Protection; Part 2: Invalidation That Doesn't Lie).

## Run it

Requires Node 18+ and Docker.

```sh
docker compose up -d
npm install
npm run demo
```

Each demo tests one claim from the articles and prints PASS or FAIL:

| Script | What it shows |
|---|---|
| `npm run stampede` | 1,000 concurrent requests across 4 processes on a cold key trigger exactly 1 loader call |
| `npm run swr` | Once a value is stale, 50 readers get it in single-digit milliseconds while one background refresh replaces it |
| `npm run race` | The reader/writer race leaves a stale value after a single `DEL`; `invalidate()`'s delayed second delete removes it |
| `npm run fail-open` | With Redis unreachable, `cacheAside()` returns the loader's value instead of throwing |

Sample output:

```
== 1. Stampede protection ==
1000 requests across 4 processes, 1000 got a value
loader ran 1 time(s) in 432ms
PASS: one rebuild for the whole herd
```

## Using the wrapper

Copy `cache.js` into your project and replace `./logger` with your own logger.

```js
const { cacheAside, invalidate } = require('./cache');

const user = await cacheAside(`user:${id}`, () => db.users.findById(id), {
  freshSec: 60,   // served as-is
  staleSec: 300,  // served while one background refresh runs
  lockSec: 5,     // keep above your loader's p99
});

async function updateUser(id, patch) {
  const updated = await db.users.update(id, patch);
  await invalidate(`user:${id}`, { redeleteMs: 500 }); // keep above your loader's p99
  return updated;
}
```

Two assumptions to check before you use it in production: cached values are shared between concurrent callers, so treat them as read-only; and the lock assumes a single Redis primary (with Sentinel or Cluster, a failover can lose it).

## License

MIT, see [LICENSE](../LICENSE) at the repo root.
