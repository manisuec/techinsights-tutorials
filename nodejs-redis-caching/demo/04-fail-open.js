// Fail open: with Redis unreachable, cacheAside() should fall through to the
// loader quickly instead of throwing or hanging.
const { spawnSync } = require('node:child_process');

if (process.argv[2] === 'child') {
  const { cacheAside } = require('../cache');
  (async () => {
    const t = Date.now();
    const value = await cacheAside('demo:fail-open', async () => ({ from: 'database' }));
    console.log(JSON.stringify({ value, ms: Date.now() - t }));
    process.exit(0);
  })().catch(err => {
    console.log(JSON.stringify({ error: err.message }));
    process.exit(1);
  });
} else {
  // Nothing listens on this port, so every Redis call fails.
  const out = spawnSync(process.execPath, [__filename, 'child'], {
    env: { ...process.env, REDIS_URL: 'redis://127.0.0.1:6399' },
    encoding: 'utf8',
    timeout: 10000,
  });
  const line = out.stdout.trim().split('\n').pop();
  const result = JSON.parse(line || '{}');

  console.log('\n== 4. Fail open ==');
  if (result.error) {
    console.log(`threw: ${result.error}`);
    console.log('FAIL');
    process.exit(1);
  }
  console.log(`Redis down: got ${JSON.stringify(result.value)} in ${result.ms}ms`);
  const ok = result.value?.from === 'database' && result.ms < 2000;
  console.log(ok ? 'PASS: slower, not broken' : 'FAIL');
  process.exit(ok ? 0 : 1);
}
