import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { createApp } from '../server/app.mjs';

test('bundled uploads use the same cache lifetime as persistent uploads', async () => {
  const directory = path.join(process.cwd(), 'dist', 'uploads');
  const filename = `cache-test-${randomUUID()}.txt`;
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, filename), 'bundled upload');
  const server = createApp({ store: {}, serveStatic: true }).listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const response = await fetch(`http://127.0.0.1:${server.address().port}/uploads/${filename}`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /max-age=86400/);
    assert.equal(await response.text(), 'bundled upload');
  } finally {
    server.close();
    await unlink(path.join(directory, filename));
  }
});
