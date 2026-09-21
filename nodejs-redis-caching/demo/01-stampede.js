// 4 processes x 250 concurrent requests for one cold key.
// Without protection that's 1,000 database queries. With cacheAside() it should be 1.
const { fork } = require('node:child_process');

const PROCESSES = 4;
const REQUESTS_PER_PROCESS = 250;
const KEY = 'demo:stampede';
const COUNTER = 'demo:stampede:loads';

if (process.argv[2] === 'worker') {
  const { cacheAside, redis } = require('../cache');

  // Pretend database query: 300ms, and count every call in Redis so all processes share the tally.
  const loader = async () => {
    await redis.incr(COUNTER);
    await new Promise(r => setTimeout(r, 300));
    return { name: 'Ada', loadedBy: process.pid };
  };

  (async () => {
    const results = await Promise.all(
      Array.from({ length: REQUESTS_PER_PROCESS }, () => cacheAside(KEY, loader)),
    );
    process.send(results.filter(r => r?.name === 'Ada').length);
    process.exit(0);
  })();
} else {
  const { redis } = require('../cache');

  (async () => {
    await redis.del(KEY, COUNTER, `lock:${KEY}`);
    const started = Date.now();

    const answered = await Promise.all(
      Array.from({ length: PROCESSES }, () => new Promise((resolve, reject) => {
        const child = fork(__filename, ['worker']);
        child.on('message', resolve);
        child.on('error', reject);
      })),
    );

    const loads = Number(await redis.get(COUNTER));
    const total = PROCESSES * REQUESTS_PER_PROCESS;
    console.log('\n== 1. Stampede protection ==');
    console.log(`${total} requests across ${PROCESSES} processes, ${answered.reduce((a, b) => a + b, 0)} got a value`);
    console.log(`loader ran ${loads} time(s) in ${Date.now() - started}ms`);
    console.log(loads === 1 ? 'PASS: one rebuild for the whole herd' : 'FAIL: expected exactly 1 load');
    process.exit(loads === 1 ? 0 : 1);
  })();
}
