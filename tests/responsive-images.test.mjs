import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('image-variants.json references existing, smaller responsive WebP files', () => {
  const manifestPath = path.join(process.cwd(), 'src', 'data', 'image-variants.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const entries = Object.entries(manifest);
  assert.ok(entries.length > 0, 'Expected responsive image variants to be generated');

  for (const [origUrl, info] of entries) {
    const origPath = path.join(process.cwd(), 'public', origUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(origPath), `Missing original asset: ${origUrl}`);
    const origBytes = fs.statSync(origPath).size;
    assert.ok(Array.isArray(info.variants) && info.variants.length > 0, `No variants for ${origUrl}`);

    for (const [width, variantUrl] of info.variants) {
      assert.ok(width < info.w, `Variant width ${width} must be smaller than original ${info.w}`);
      const variantPath = path.join(process.cwd(), 'public', variantUrl.replace(/^\//, ''));
      assert.ok(fs.existsSync(variantPath), `Missing variant asset: ${variantUrl}`);
      const variantBytes = fs.statSync(variantPath).size;
      assert.ok(
        variantBytes < origBytes,
        `Variant ${variantUrl} (${variantBytes}B) should be smaller than ${origUrl} (${origBytes}B)`
      );
    }
  }
});
