/**
 * Synchronizes branding/image assets from client/public/images -> server/public/images
 * so fallback asset lookups and serverless packages never ship stale images.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const srcDir = path.join(root, 'client', 'public', 'images');
const destDir = path.join(root, 'server', 'public', 'images');

if (!fs.existsSync(srcDir)) {
  console.error(`[ASSET SYNC ERROR] Missing source images directory: ${srcDir}`);
  process.exit(1);
}

fs.rmSync(destDir, { recursive: true, force: true });
fs.mkdirSync(destDir, { recursive: true });

let count = 0;
for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
  if (entry.isFile()) {
    fs.copyFileSync(path.join(srcDir, entry.name), path.join(destDir, entry.name));
    count++;
  }
}
console.log(`[ASSET SYNC] Synced ${count} image files from client/public/images to server/public/images.`);
