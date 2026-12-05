import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { updateOptimizedUploads } from '../server/optimized-uploads.mjs';

test('updates only the exact original upload and leaves user edits intact', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nisa-upload-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const uploadsDir = path.join(root, 'uploads');
  const bundledDir = path.join(root, 'bundled');
  fs.mkdirSync(uploadsDir);
  fs.mkdirSync(bundledDir);
  const hash = (value) => createHash('sha256').update(value).digest('hex');
  const entries = ['original.webp', 'edited.webp'].map((name) => ({ path: name, previous: hash('original'), optimized: hash('small') }));
  for (const entry of entries) fs.writeFileSync(path.join(bundledDir, entry.path), 'small');
  fs.writeFileSync(path.join(uploadsDir, 'original.webp'), 'original');
  fs.writeFileSync(path.join(uploadsDir, 'edited.webp'), 'user edit');
  assert.equal(updateOptimizedUploads({ uploadsDir, bundledDir, entries }), 1);
  assert.equal(fs.readFileSync(path.join(uploadsDir, 'original.webp'), 'utf8'), 'small');
  assert.equal(fs.readFileSync(path.join(uploadsDir, 'edited.webp'), 'utf8'), 'user edit');
  assert.equal(updateOptimizedUploads({ uploadsDir, bundledDir, entries }), 0);
});
