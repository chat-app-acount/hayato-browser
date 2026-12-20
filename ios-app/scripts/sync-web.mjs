// Web版のファイルを www/ へコピーする（iPadアプリの中身はWeb版と共通）
//
// 注意: リポジトリ直下の icons/ や iOS の AppIcon/Splash PNG は
// バイナリのため GitHub に存在しない（クリーンな clone / CI には無い）。
// そのため、存在しない PNG はここで生成して補い、失敗しないようにする。
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const iosApp = join(here, '..');
const www = join(iosApp, 'www');
mkdirSync(www, { recursive: true });

for (const f of ['index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'icon.svg']) {
  cpSync(join(root, f), join(www, f));
}

// --- PNG 生成（依存なし・単色＋中央の円） ---
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function makePng(size) {
  // 背景 #10141c、中央に青い円（icon.svg の雰囲気に合わせた簡易版）
  const bg = [0x10, 0x14, 0x1c];
  const fg = [0x3b, 0x82, 0xf6];
  const raw = Buffer.alloc(size * (1 + size * 3));
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.32;
  let p = 0;
  for (let y = 0; y < size; y++) {
    raw[p++] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const c = dx * dx + dy * dy <= r * r ? fg : bg;
      raw[p++] = c[0];
      raw[p++] = c[1];
      raw[p++] = c[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function ensurePng(path, size) {
  if (existsSync(path)) return false;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, makePng(size));
  console.log(`generated missing PNG: ${path} (${size}x${size})`);
  return true;
}

// www/icons: ルートに icons/ があればコピー、無ければ生成
const rootIcons = join(root, 'icons');
if (existsSync(rootIcons)) {
  cpSync(rootIcons, join(www, 'icons'), { recursive: true });
} else {
  console.log('icons/ not found (CI clone) - generating placeholder icons');
  for (const [name, size] of [
    ['icon-120.png', 120],
    ['icon-152.png', 152],
    ['icon-167.png', 167],
    ['icon-192.png', 192],
    ['icon-512.png', 512],
    ['apple-touch-icon.png', 180],
  ]) {
    ensurePng(join(www, 'icons', name), size);
  }
}

// iOS アセット（AppIcon / Splash）もバイナリのため CI には無い。無ければ生成。
const assets = join(iosApp, 'ios', 'App', 'App', 'Assets.xcassets');
ensurePng(join(assets, 'AppIcon.appiconset', 'icon-512.png'), 512);
ensurePng(join(assets, 'AppIcon.appiconset', 'icon-1024.png'), 1024);
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  ensurePng(join(assets, 'Splash.imageset', name), 2732);
}

console.log('www synced');
