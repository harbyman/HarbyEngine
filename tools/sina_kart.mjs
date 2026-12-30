// sina_kart.mjs: yorum kartının sınaması (kart.js).   node tools/sina_kart.mjs
import assert from 'node:assert/strict';
import { KART, kartDenetle, kartAni, kartDuzeni, kartGirisi, kartCiz } from '../4-cizim/kart.js';
let punto = 45;
const cagri = [],
  g = new Proxy({}, { get: (_, a) => (a === 'measureText' ? m => ({ width: m.length * punto * 0.52 }) : (...x) => cagri.push([a, ...x])), set: (_, a, v) => (a === 'font' && (punto = Number(/(\d+)px/.exec(v)[1])), true) });
const L = [
  { t0: 1, t1: 5, ad: 'ece', metin: 'Kısa', begeni: 3 },
  { t0: 2, t1: 4, ad: 'can', metin: 'Üstüne düşen', begeni: 1, yigin: 1, nereden: 'sag' },
];
kartDenetle(L);
assert.equal(kartAni(L, 0.99), -1); // daha gelmedi: üst başlık görünür
assert.equal(kartAni(L, 1), 0);
assert.equal(kartAni(L, 3), 1); // son başlayan
assert.equal(kartAni(L, 4), 0); // gidince alttaki yine görünür
assert.equal(kartAni(L, 5), -1);
assert.ok(kartGirisi(L[0], 1) > 0 && kartGirisi(L[0], 1.2) === 1);
assert.equal(kartDuzeni(g, L[0]).boy, 152);
const uzun = kartDuzeni(g, { ad: 'a', metin: 'kelime '.repeat(30).trim(), soluk: '... devamı' });
assert.ok(uzun.punto < 45 && uzun.satir.at(-1).at(-1).soluk === 1); // uzun yorum küçülür, soluk söz sonda
assert.ok(uzun.satir.every(s => s.map(p => p.yazi).join(' ').length * uzun.punto * 0.52 <= KART.en - 256));
kartCiz(g, L, 1, 3);
assert.deepEqual(cagri.filter(c => c[0] === 'fillText').map(c => c[1]).filter(m => m === 'ece' || m === 'can'), ['ece', 'can']); // yığında önce alttaki
assert.throws(() => kartDenetle([{ t0: 1, t1: 1, ad: 'a', metin: 'b' }]), /t1/);
assert.throws(() => kartDenetle([{ t0: 1, t1: 2, ad: 'a', metin: 'b', yigin: 1 }]), /altında/);
assert.throws(() => kartDenetle([{ t0: 1, t1: 2, ad: 'a', metin: 'b', renk: 1 }]), /bilinmeyen/);
console.log('kart: sınama geçti');
