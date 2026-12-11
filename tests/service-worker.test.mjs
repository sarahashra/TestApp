import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('legacy worker retires itself and only removes Angular caches', async () => {
  const handlers = {};
  let skipped = false;
  let unregistered = false;
  const deleted = [];
  const self = {
    addEventListener: (name, handler) => { handlers[name] = handler; },
    skipWaiting: async () => { skipped = true; },
    registration: { unregister: async () => { unregistered = true; } },
  };
  const caches = {
    keys: async () => ['ngsw:/:db:control', 'ngsw:/:assets:app', 'unrelated-cache'],
    delete: async name => { deleted.push(name); },
  };
  vm.runInNewContext(await readFile('public/ngsw-worker.js', 'utf8'), { self, caches });
  let pending;
  handlers.install({ waitUntil: promise => { pending = promise; } });
  await pending;
  assert.equal(skipped, true);
  handlers.activate({ waitUntil: promise => { pending = promise; } });
  await pending;
  assert.equal(unregistered, true);
  assert.deepEqual(deleted.sort(), ['ngsw:/:assets:app', 'ngsw:/:db:control']);
  assert.equal(handlers.fetch, undefined);
});
