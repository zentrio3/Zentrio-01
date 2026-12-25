/**
 * Post-build cache-buster:
 * 1. Generates a unique build version string.
 * 2. Writes apps/web/dist/version.json (uncached metadata for deploy freshness).
 * 3. Stamps apps/web/dist/sw.js CACHE_NAME so every deploy automatically replaces old SW caches.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const distDir = path.resolve(__dirname, '..', 'apps', 'web', 'dist');
const now = new Date();
const stamp = now.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const hash = crypto.randomBytes(3).toString('hex');
const version = `${stamp}-${hash}`;

// 1. Write version.json
const versionPayload = {
  version,
  builtAt: now.toISOString(),
};
fs.writeFileSync(path.join(distDir, 'version.json'), JSON.stringify(versionPayload, null, 2), 'utf8');

// 2. Stamp dist/sw.js CACHE_NAME
const swPath = path.join(distDir, 'sw.js');
if (fs.existsSync(swPath)) {
  const raw = fs.readFileSync(swPath, 'utf8');
  const next = raw.replace(
    /const CACHE_NAME = 'zentrio-pwa-[^']+';/,
    `const CACHE_NAME = 'zentrio-pwa-${version}';`
  );
  if (next === raw) {
    throw new Error('Could not locate CACHE_NAME placeholder in apps/web/dist/sw.js');
  }
  fs.writeFileSync(swPath, next, 'utf8');
} else {
  throw new Error('apps/web/dist/sw.js not found — run astro build first.');
}

console.log(`✅ Stamped build version: ${version} (version.json + dist/sw.js)`);
