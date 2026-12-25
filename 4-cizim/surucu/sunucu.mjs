// sunucu.mjs: tek yerel sunucu.  GET: izinli klasörlerden dosya.  /kare: sayfanın çizdiği ham kareler (ağ soketi, soket.mjs).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { kareSoketi } from './soket.mjs';

const TUR = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.vrm': 'model/gltf-binary',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.wav': 'audio/wav',
};

function yanitla(yanit, kod, govde, tur = 'application/json; charset=utf-8') {
  if (yanit.writableEnded || yanit.destroyed) return;
  const b = Buffer.from(typeof govde === 'string' ? govde : JSON.stringify(govde));
  yanit.writeHead(kod, { 'Content-Type': tur, 'Content-Length': b.length, 'Cache-Control': 'no-store' });
  yanit.end(b);
}

function dosyaVer(yanit, yol, kokler) {
  const kok = /\/(\.git|sesler\.json)(\/|$)/.test(yol) ? null : kokler.find(([on]) => yol.startsWith(on));
  if (!kok) return yanitla(yanit, 404, 'bulunamadı: ' + yol, 'text/plain; charset=utf-8');
  const taban = path.resolve(kok[1]),
    tam = path.resolve(taban, yol.slice(kok[0].length));
  if (!tam.startsWith(taban + path.sep)) return yanitla(yanit, 403, 'klasör dışına çıkan yol', 'text/plain; charset=utf-8');
  const s = fs.statSync(tam, { throwIfNoEntry: false });
  if (!s?.isFile()) return yanitla(yanit, 404, 'bulunamadı: ' + yol, 'text/plain; charset=utf-8');
  yanit.writeHead(200, {
    'Content-Type': TUR[path.extname(tam).toLowerCase()] || 'application/octet-stream',
    'Content-Length': s.size,
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(tam)
    .on('error', () => yanit.destroy())
    .pipe(yanit);
}

// Bir film sahnesini yanındaki filmden alabilsin (ör. ../ornek/sahne.js): kardeş klasörler /<ad>/ altında verilir.  Listenin sonuna konur, asıl kökler önce gelir.
export const kardesFilmler = filmDir =>
  fs
    .readdirSync(path.dirname(filmDir), { withFileTypes: true })
    .filter(d => d.isDirectory() && fs.existsSync(path.join(path.dirname(filmDir), d.name, 'film.js')))
    .map(d => [`/${d.name}/`, path.join(path.dirname(filmDir), d.name)]);

// kokler: [['/motor/', klasör], ...]   kareGeldi(k, buf): kare işlenince sayfaya dönecek cevap (söz)
export async function sunucuAc({ kokler, kareBayt, kareGeldi }) {
  const s = http.createServer((istek, yanit) => {
    let yol;
    try {
      yol = decodeURIComponent(istek.url.split(/[?#]/, 1)[0]);
    } catch {
      return yanitla(yanit, 400, { hata: 'geçersiz adres' });
    }
    dosyaVer(yanit, yol, kokler);
  });
  const soketler = kareSoketi(s, { kareBayt, kareGeldi });
  await new Promise((coz, reddet) => {
    s.once('error', reddet);
    s.listen(0, '127.0.0.1', coz);
  });
  return {
    adres: `http://127.0.0.1:${s.address().port}`,
    kapat: () =>
      new Promise(coz => {
        s.close(() => coz());
        soketler.birak();
        s.closeAllConnections();
      }),
  };
}
