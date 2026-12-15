// Web版のファイルを www/ へコピーする（iPadアプリの中身はWeb版と共通）
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const www = join(here, '..', 'www');
mkdirSync(www, { recursive: true });
for (const f of ['index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icon.svg']) {
  cpSync(join(root, f), join(www, f));
}
cpSync(join(root, 'icons'), join(www, 'icons'), { recursive: true });
console.log('www synced');
