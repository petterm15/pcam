// Copies the web app (repo root) into www/ for the iPhone app. The website itself needs no build.
import { cpSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
const root = new URL('..', import.meta.url).pathname, out = join(root, 'www');
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
const keep = n => /\.(html|js|mjs|css|webmanifest|png|svg|json|LICENSE)$/.test(n) && !/^(package(-lock)?\.json|capacitor\.config\.json|sw\.js|sb\d\.png)$/.test(n);
for (const n of readdirSync(root)) if (statSync(join(root, n)).isFile() && keep(n)) cpSync(join(root, n), join(out, n));
for (const d of ['lib', 'icons']) cpSync(join(root, d), join(out, d), { recursive: true });
console.log('www/ ready');
