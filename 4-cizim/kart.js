// kart.js: yorum kartı.  Üst başlığın yerinde, bir izleyici yorumu gibi duran beyaz kart; kart varken üst başlık çizilmez.
//   yazi.js'te   kart: [{ t0, t1, ad: 'ece', metin: 'Çok güzel olmuş', begeni: 12 }, ...]
//     t0, t1    film saatinde (sn); aynı anda iki kart yazılırsa son başlayan görünür
//     nereden   'ust' (yazılmazsa), 'sol', 'sag': kart hangi yandan girer          kay, egim   kartı yana kaydırır (px), yatırır (derece)
//     yigin     kaç kart altında dursun: bu kart listede kendinden önceki n kartın üstüne düşer
//     soluk     metnin sonuna gri eklenen söz ('... devamı')                       yazitipi    'kod': eşit aralıklı harf
// Tasarım ölçüsü 1080 genişlik.  Bağımlılığı yok: Node da okur (sınaması tools/sina_kart.mjs).
export const KART = { en: 912, ust: 238, orta: 540, giris: 4 / 30 };
const UI = '"Segoe UI", "Helvetica Neue", Arial, sans-serif',
  KOD = 'Consolas, "Cascadia Mono", Menlo, monospace',
  RENK = ['#7C8AA5', '#A5847C', '#7CA58C', '#9A7CA5', '#A59C7C', '#6F9BA8'],
  ALAN = ['t0', 't1', 'ad', 'metin', 'begeni', 'nereden', 'kay', 'egim', 'yigin', 'soluk', 'yazitipi'],
  BOYLAR = [
    [45, 54],
    [37, 46],
    [31, 40],
  ]; // punto, satır aralığı: uzun yorum küçülür
const yumusak = u => 1 - (1 - Math.max(0, Math.min(1, u))) ** 3;

export function kartDenetle(L) {
  if (!Array.isArray(L)) throw new Error('yazi: kart bir liste olmalı');
  L.forEach((k, i) => {
    for (const a of Object.keys(k)) if (!ALAN.includes(a)) throw new Error(`yazi: kart ${i}: bilinmeyen alan '${a}' (${ALAN.join(', ')})`);
    if (!(k.t1 > k.t0)) throw new Error(`yazi: kart ${i} ('${k.ad}'): t1, t0'dan büyük olmalı`);
    if (!k.ad || !k.metin) throw new Error(`yazi: kart ${i}: ad ve metin gerek`);
    if ((k.yigin || 0) > i) throw new Error(`yazi: kart ${i} ('${k.ad}'): altında ${k.yigin} kart isteniyor, listede ondan önce ${i} kart var`);
  });
  return L;
}
// t anında görünen kart: listedeki sırası, yoksa -1
export function kartAni(L, t) {
  let n = -1;
  L.forEach((k, i) => {
    if (t >= k.t0 - 1e-6 && t < k.t1 - 1e-6 && (n < 0 || k.t0 >= L[n].t0)) n = i;
  });
  return n;
}
// girişi: 0 daha gelmedi, 1 yerinde
export const kartGirisi = (k, t) => yumusak((t - k.t0 + 1 / 30) / KART.giris);

const font = (k, punto) => (k.yazitipi === 'kod' ? `600 ${Math.round(punto * 0.86)}px ${KOD}` : `600 ${punto}px ${UI}`);
// satırlar: [[{ yazi, soluk }...], ...]
export function kartDuzeni(g, k) {
  const en = KART.en - 34 - 92 - 26 - 104,
    soz = [...k.metin.split(' ').map(yazi => ({ yazi })), ...(k.soluk ? k.soluk.split(' ').map(yazi => ({ yazi, soluk: 1 })) : [])];
  let son;
  for (const [punto, aralik] of BOYLAR) {
    g.font = font(k, punto);
    const S = [[]],
      olc = L => g.measureText(L.map(p => p.yazi).join(' ')).width;
    for (const p of soz) {
      if (S.at(-1).length && olc([...S.at(-1), p]) > en) S.push([]);
      S.at(-1).push(p);
    }
    son = { punto, aralik, satir: S, boy: Math.max(132, 28 + 44 + S.length * aralik + 26) };
    if (S.length <= 3) break;
  }
  return son;
}

function kalp(g, x, y, s) {
  g.beginPath();
  g.moveTo(x, y + 0.34 * s);
  g.bezierCurveTo(x - 0.62 * s, y - 0.08 * s, x - 0.42 * s, y - 0.56 * s, x, y - 0.2 * s);
  g.bezierCurveTo(x + 0.42 * s, y - 0.56 * s, x + 0.62 * s, y - 0.08 * s, x, y + 0.34 * s);
  g.closePath();
}
function birKart(g, k, y, u, golgeli = 0) {
  const D = kartDuzeni(g, k),
    x0 = -KART.en / 2,
    yan = k.nereden === 'sol' ? -1 : k.nereden === 'sag' ? 1 : 0;
  g.save();
  g.globalAlpha = Math.min(1, u * 1.6);
  g.translate(KART.orta + (k.kay || 0) + yan * (1 - u) * 620, y + D.boy / 2 - (yan ? 0 : (1 - u) * 46));
  g.rotate((((k.egim || 0) + yan * (1 - u) * 7) * Math.PI) / 180);
  if (!yan) g.scale(1 + 0.1 * (1 - u), 1 + 0.1 * (1 - u));
  g.translate(0, -D.boy / 2);
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowBlur = 26;
  g.shadowOffsetY = 8;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(x0, 0, KART.en, D.boy, 34);
  g.fill();
  g.shadowColor = 'transparent';
  const ax = x0 + 34 + 46,
    ay = 28 + 46,
    tx = x0 + 34 + 92 + 26;
  let h = 0;
  for (const c of k.ad) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  g.fillStyle = RENK[h % RENK.length];
  g.beginPath();
  g.arc(ax, ay, 46, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = `600 46px ${UI}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(k.ad[0].toUpperCase(), ax, ay + 2);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#111114';
  g.font = `800 36px ${UI}`;
  g.fillText(k.ad, tx, 28 + 33);
  g.font = font(k, D.punto);
  D.satir.forEach((S, i) => {
    let x = tx;
    const yy = 28 + 44 + D.aralik * 0.815 + i * D.aralik;
    for (const p of S) {
      g.fillStyle = p.soluk ? '#8a8a90' : '#0b0b0d';
      g.fillText(p.yazi, x, yy);
      x += g.measureText(p.yazi + ' ').width;
    }
  });
  if (k.begeni !== undefined) {
    const hx = x0 + KART.en - 34 - 34,
      hy = D.boy / 2 - 16;
    kalp(g, hx, hy, 46);
    g.fillStyle = '#ed4956';
    g.fill();
    g.fillStyle = '#4a4a50';
    g.font = `700 31px ${UI}`;
    g.textAlign = 'center';
    g.fillText(String(k.begeni), hx, hy + 54);
    g.textAlign = 'left';
  }
  if (golgeli) {
    g.fillStyle = `rgba(20,20,26,${golgeli})`;
    g.beginPath();
    g.roundRect(x0, 0, KART.en, D.boy, 34);
    g.fill();
  }
  g.restore();
}
// i. kart ve altındakiler
export function kartCiz(g, L, i, t) {
  const n = L[i].yigin || 0;
  for (let j = i - n; j < i; j++) birKart(g, L[j], KART.ust + 6 * (j - i + n), 1, 0.12);
  birKart(g, L[i], KART.ust + 6 * n, kartGirisi(L[i], t));
}
