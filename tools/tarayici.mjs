#!/usr/bin/env node
// tarayici.mjs: çizimi yapan tarayıcıyı (Chromium'un penceresiz hâli, ~110 MB) bu klasöre kurar.   npm run tarayici
//   Yeri .chromium/: bilgisayardaki başka Playwright kurulumlarına dokunmaz; klasör silinince iz kalmaz.
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { TARAYICILAR } from '../ortak/ortam.mjs';
const al = createRequire(import.meta.url);
let cli;
try {
  cli = path.join(path.dirname(al.resolve('playwright/package.json')), 'cli.js');
} catch {
  console.error('Önce: npm install');
  process.exit(1);
}
process.exit(
  spawnSync(process.execPath, [cli, 'install', '--only-shell', 'chromium'], {
    stdio: 'inherit',
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: TARAYICILAR },
  }).status ?? 1,
);
