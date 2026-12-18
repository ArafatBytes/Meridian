// Run after `expo export -p web`: write .br and .gz copies of the text assets so
// Caddy can serve them with `file_server { precompressed br gzip }` (Brotli is
// ~20% smaller than gzip and costs the server nothing per request).
//
//   node scripts/web/postexport.mjs dist-web
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const dir = path.resolve(process.argv[2] || 'dist-web');
if (!fs.existsSync(path.join(dir, 'index.html'))) {
  console.error(`postexport: ${dir} has no index.html`);
  process.exit(1);
}

const EXT = new Set(['.js', '.css', '.html', '.json', '.webmanifest', '.svg', '.ttf', '.ico', '.map']);
let files = 0, raw = 0, br = 0;

function walk(d) {
  for (const name of fs.readdirSync(d)) {
    const p = path.join(d, name);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (EXT.has(path.extname(name)) && fs.statSync(p).size > 1024) compress(p);
  }
}

function compress(p) {
  const data = fs.readFileSync(p);
  const b = zlib.brotliCompressSync(data, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length },
  });
  fs.writeFileSync(p + '.br', b);
  fs.writeFileSync(p + '.gz', zlib.gzipSync(data, { level: 9 }));
  files++; raw += data.length; br += b.length;
}

walk(dir);
console.log(`postexport: ${files} files, ${(raw / 1024).toFixed(0)} KB -> ${(br / 1024).toFixed(0)} KB brotli`);
