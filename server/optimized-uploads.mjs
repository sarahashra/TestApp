import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Replace only the exact original files, never uploads edited by a store owner.
export function updateOptimizedUploads({ uploadsDir, bundledDir, entries }) {
  let updated = 0;
  for (const entry of entries) {
    if (path.isAbsolute(entry.path) || entry.path.split(/[\\/]/).includes('..')) throw new Error('Invalid optimized upload path');
    const destination = path.join(uploadsDir, entry.path);
    const source = path.join(bundledDir, entry.path);
    if (!fs.existsSync(destination) || !fs.existsSync(source)) continue;
    if (digest(fs.readFileSync(destination)) !== entry.previous) continue;
    const optimized = fs.readFileSync(source);
    if (digest(optimized) !== entry.optimized) throw new Error(`Invalid optimized upload: ${entry.path}`);
    const temporary = `${destination}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, optimized, { flag: 'wx' });
      fs.renameSync(temporary, destination);
      updated++;
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  }
  return updated;
}
