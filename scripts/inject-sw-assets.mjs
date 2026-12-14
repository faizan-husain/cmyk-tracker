import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const distDir = resolve('dist');
const assetsDir = join(distDir, 'assets');
const swPath = join(distDir, 'sw.js');

const assetEntries = readdirSync(assetsDir).map((name) => `'./assets/${name}'`);
const swContent = readFileSync(swPath, 'utf8');
const updated = swContent.replace('/* __PRECACHE_ASSETS__ */', assetEntries.join(',\n  '));
writeFileSync(swPath, updated, 'utf8');
console.log(`Injected ${assetEntries.length} asset(s) into dist/sw.js`);
