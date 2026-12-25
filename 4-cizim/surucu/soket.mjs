// soket.mjs: sayfadan gelen kareler için en küçük WebSocket alıcısı (RFC 6455, sıkıştırmasız).  İleti = 4 bayt kare numarası + kareBayt bayt; cevap = JSON.
// Neden soket: Chromium fetch gövdesini küçük parçalarla yolluyor, 8 MB'lık bir kare 350 ms sürüyordu.
import crypto from 'node:crypto';

function cerceveYaz(soket, op, veri) {
  const n = veri.length,
    bas = n < 126 ? Buffer.from([0x80 | op, n]) : Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
  soket.write(Buffer.concat([bas, veri]));
}

// http sunucusuna eklenir.  kareGeldi(k, buf) sözünün sonucu sayfaya cevap olarak döner.
export function kareSoketi(sunucu, { yol = '/kare', kareBayt, kareGeldi }) {
  const acik = new Set();
  sunucu.on('upgrade', (istek, soket) => {
    acik.add(soket);
    soket.on('close', () => acik.delete(soket));
    const anahtar = istek.headers['sec-websocket-key'];
    if (istek.url !== yol || !anahtar) return soket.destroy();
    soket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto
        .createHash('sha1')
        .update(anahtar + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64')}\r\n\r\n`,
    );
    soket.setNoDelay(true);
    soket.on('error', () => {});
    soket.on('end', () => soket.end()); // http soketi yarı açık kalabilir: selam vermeden düşen tarayıcının ardından sunucu hiç kapanmıyordu
    const boy = 4 + kareBayt,
      cevapla = o => {
        if (!soket.destroyed) cerceveYaz(soket, 1, Buffer.from(JSON.stringify(o)));
      },
      kapat = neden => {
        cerceveYaz(soket, 8, Buffer.concat([Buffer.from([3, 234]), Buffer.from(neden).subarray(0, 120)]));
        soket.end();
      };
    let artik = Buffer.alloc(0),
      ileti = Buffer.allocUnsafe(boy),
      dolu = 0,
      kalan = 0,
      maske = null,
      m = 0,
      son = false,
      op = 0;
    const bitti = () => {
      if (dolu !== boy) return kapat(`ileti ${dolu} bayt, ${boy} bekleniyordu`);
      const k = ileti.readUInt32LE(0),
        kare = ileti.subarray(4);
      ileti = Buffer.allocUnsafe(boy);
      dolu = 0;
      Promise.resolve(kareGeldi(k, kare)).then(
        c => cevapla({ k, ...c }),
        e => cevapla({ k, hata: e.message }),
      );
    };
    soket.on('data', parca => {
      let b = artik.length ? Buffer.concat([artik, parca]) : parca,
        i = 0;
      for (;;) {
        if (!maske) {
          // çerçeve başı: 2 bayt + uzunluk + 4 bayt maske
          if (b.length - i < 2) break;
          const kisa = b[i + 1] & 127,
            ek = kisa === 126 ? 2 : kisa === 127 ? 8 : 0;
          if (b.length - i < 6 + ek) break;
          son = !!(b[i] & 128);
          op = b[i] & 15;
          kalan = ek === 0 ? kisa : ek === 2 ? b.readUInt16BE(i + 2) : Number(b.readBigUInt64BE(i + 2));
          maske = b.subarray(i + 2 + ek, i + 6 + ek);
          m = 0;
          i += 6 + ek;
          if (op === 8) {
            soket.end();
            return;
          }
          if (op > 2 && op !== 0) {
            kapat('beklenmeyen çerçeve');
            return;
          }
          if (dolu + kalan > boy) {
            kapat(`ileti ${boy} bayttan uzun`);
            return;
          }
        }
        const n = Math.min(kalan, b.length - i),
          [a0, a1, a2, a3] = maske,
          M = [a0, a1, a2, a3];
        for (let j = 0; j < n; j++) ileti[dolu + j] = b[i + j] ^ M[(m + j) & 3];
        dolu += n;
        i += n;
        m += n;
        kalan -= n;
        if (kalan) break;
        maske = null;
        if (son) bitti();
        if (soket.destroyed || i >= b.length) break;
      }
      artik = i < b.length ? Buffer.from(b.subarray(i)) : Buffer.alloc(0);
    });
  });
  return {
    birak: () => {
      for (const s of acik) s.destroy();
    },
  }; // sunucu kapanırken: closeAllConnections yükseltilmiş soketleri görmez
}
