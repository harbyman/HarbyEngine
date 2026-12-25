// denetle.mjs: 3. aşama.   node 3-denetim/denetle.mjs <film> [plan ...] [--kayit <klasör>]
//   Ekrana gidecek kaydı ölçer.  "dur" bulgusu olan planın çekimi başlamaz (çıkış kodu 1).  Sonuç kayit/denetim.json; plan verilirse yalnız o plan yenilenir.
//   Bilerek bırakılan bir kusur film.js'te adıyla yazılır:  kabul: [{ plan: 'B1', kim: 'ada', olcu: 'temas', neden: 'kolunu kavuşturuyor' }]   (plan, kim, eklem boş bırakılırsa hepsi)
import fs from 'node:fs';
import path from 'node:path';
import { filmYolu, filmYukle, secilenPlanlar, komut } from '../1-oyun/oyna.mjs';
import { govdeYukle } from '../1-oyun/govde.mjs';
import { kayitOku, HZ } from '../1-oyun/kayit.mjs';
import { bedenOkuyucu } from './beden.mjs';
import { olc, SINIR, AD } from './olculer.mjs';
import { kadraj, titreme, TITREME } from './kadraj.mjs';
import { kisiler } from './kisiler.mjs';

const BELLEK = /allocat|out of memory/i; // 134: bellek yetmedi, kusur değil; motor yer açılınca yeniden dener
const tr = (x, n = 2) => x.toFixed(n).replace('.', ','),
  eklemAdi = e => {
    const m = /^(left|right)(.+)$/.exec(e);
    return m ? `${AD[m[1]]} ${AD[m[2]] || m[2]}` : AD[e] || e;
  };
// aynı ölçünün art arda adımları tek bulgu (0,1 sn'ye kadar boşluk sayılmaz)
function araliklar(L) {
  const G = new Map();
  for (const b of L) {
    const n = [b.olcu, b.eklem, b.ek || ''].join('|');
    (G.get(n) || G.set(n, []).get(n)).push(b);
  }
  const o = [];
  for (const g of G.values()) {
    let c = null;
    for (const b of g.sort((a, z) => a.k - z.k)) {
      if (!c || b.k - c.k1 > 6) o.push((c = { ...b, k0: b.k, k1: b.k, tepe: b.k }));
      c.k1 = b.k;
      if (b.deger > c.deger) {
        c.deger = b.deger;
        c.tepe = b.k;
      }
    }
  }
  return o;
}

async function planDenetle(FILM, p, kayit, GOVDE) {
  const K = kayitOku(kayit, p.ad),
    ham = [];
  if (Math.abs(K.H.sure - p.sure) > 1e-6 || Math.abs(K.H.t0 - p.t0) > 1e-6)
    throw new Error(`kayıt film.js'e uymuyor (${K.H.t0} + ${K.H.sure})`);
  if (K.B.some(x => !Number.isFinite(x))) throw new Error('kayıtta sayı olmayan değer var');
  const izler = {};
  for (const [kim, O] of Object.entries(K.H.oyuncu)) {
    const g = (GOVDE[kim] ??= await govdeYukle({ model: O.model, kim: O.beden }));
    for (let k = 0; k < K.H.adim; k++) {
      const q = K.al(k, O.don.ofset, O.don.dugum.length * 4);
      for (let i = 0; i < q.length; i += 4)
        if (Math.abs(Math.hypot(q[i], q[i + 1], q[i + 2], q[i + 3]) - 1) > 1e-3)
          throw new Error(`${kim}, ${O.don.dugum[i / 4]}: dönüş birim değil (adım ${k})`);
    }
    const r = olc(g, bedenOkuyucu(g, K, kim)),
      gor = O.deger ? O.deger.ad.indexOf('gorunur') : -1;
    izler[kim] = r.R;
    if (gor >= 0)
      r.R.forEach((x, k) => {
        x.gizli = K.al(k, O.deger.ofset + gor, 1)[0] < 0.5;
      }); // gorunur 0: ekranda yok; gizliyken yer değiştirmesi kusur değil
    if (!r.sinandi) console.log(`  ${p.ad}: ${kim} için beden haritası yok, kol teması ölçülmedi`);
    ham.push(
      ...araliklar(r.bulgu.filter(b => !r.R[b.k].gizli && !r.R[Math.max(0, b.k - 1)].gizli)).map(b => ({ kim, ...b })),
      ...(O.kararsiz || [])
        .filter(x => x.mm > SINIR.iki.sinir)
        .map(x => ({ kim, olcu: 'iki', eklem: x.dugum, deger: x.mm, k0: 0, k1: K.H.adim - 1, tepe: Math.round(x.an * HZ) })),
    );
  }
  ham.push(...araliklar(kisiler(K, izler, SINIR.kisi.sinir)), ...kadraj(FILM, K, izler));
  const T = titreme(FILM, K);
  for (const [n, birim, ne] of [
    ['sarsinti', 'px/kare', 'kamera titriyor'],
    ['yon', 'kez/sn', 'kamera sürekli yön değiştiriyor'],
  ])
    if (T[n] > TITREME[n])
      ham.push({
        duzey: 'uyar',
        olcu: 'titreme',
        kim: '',
        eklem: 'kamera',
        k0: 0,
        k1: K.H.adim - 1,
        tepe: 0,
        deger: T[n],
        sinir: TITREME[n],
        birim,
        ne,
      });
  const bulgular = ham.map(b => {
    const s = SINIR[b.olcu] || b,
      kb = (FILM.kabul || []).find(
        a => a.olcu === b.olcu && (!a.plan || a.plan === p.ad) && (!a.kim || a.kim === b.kim) && (!a.eklem || a.eklem === b.eklem),
      ),
      an = b.k0 / HZ,
      son = b.k1 / HZ;
    return {
      duzey: kb ? 'kabul' : s.duzey,
      olcu: b.olcu,
      kim: b.kim,
      eklem: b.eklem,
      bas: +an.toFixed(3),
      son: +son.toFixed(3),
      tepe: +(b.tepe / HZ).toFixed(3),
      deger: +b.deger.toFixed(2),
      sinir: s.sinir,
      neden: kb?.neden,
      mesaj: `${b.kim ? b.kim + ', ' : ''}${eklemAdi(b.eklem)}, ${tr(an)}${son > an ? '-' + tr(son) : ''} sn: ${s.ne}${b.ek ? ` (${AD[b.ek] || b.ek})` : ''}${s.birim ? `, en çok ${tr(b.deger, 1)} ${s.birim} (sınır ${s.sinir})` : ''}`,
    };
  });
  const sira = { dur: 0, uyar: 1, kabul: 2 };
  bulgular.sort((a, b) => sira[a.duzey] - sira[b.duzey] || a.bas - b.bas);
  return { gecti: !bulgular.some(b => b.duzey === 'dur'), kayitOzeti: K.H.ozet, kamera: T, bulgular };
}

try {
  const { film, adlar, kayit: kY } = komut(process.argv.slice(2), 'node 3-denetim/denetle.mjs'),
    klasor = filmYolu(film),
    FILM = await filmYukle(klasor),
    kayit = kY || path.join(klasor, 'kayit'),
    yol = path.join(kayit, 'denetim.json'),
    T = performance.now(),
    GOVDE = {};
  for (const a of FILM.kabul || [])
    if (!SINIR[a.olcu] && !['kamera', 'bos', 'titreme'].includes(a.olcu)) throw new Error('film.js kabul: bilinmeyen ölçü: ' + a.olcu);
    else if (!a.neden) throw new Error('film.js kabul: neden yazılmamış: ' + a.olcu);
  let eski = {};
  try {
    eski = JSON.parse(fs.readFileSync(yol, 'utf8')).planlar || {};
  } catch {}
  const planlar = {};
  for (const p of FILM.planlar) if (eski[p.ad]) planlar[p.ad] = eski[p.ad];
  let kaldi = 0;
  for (const p of secilenPlanlar(FILM, adlar)) {
    let r;
    try {
      r = await planDenetle(FILM, p, kayit, GOVDE);
    } catch (e) {
      if (BELLEK.test(e.message)) throw e;
      r = { gecti: false, bulgular: [{ duzey: 'dur', olcu: 'kayit', mesaj: e.message }] };
    }
    planlar[p.ad] = r;
    if (!r.gecti) kaldi++;
    const say = d => r.bulgular.filter(b => b.duzey === d).length;
    console.log(
      `  ${p.ad.padEnd(10)}${r.gecti ? 'geçti ' : 'KALDI '} dur ${say('dur')}, uyarı ${say('uyar')}${say('kabul') ? `, kabul ${say('kabul')}` : ''}`,
    );
    for (const d of ['dur', 'uyar']) {
      const L = r.bulgular.filter(b => b.duzey === d);
      for (const b of L.slice(0, 12)) console.log(`      ${d === 'dur' ? '✗' : '·'} ${b.mesaj}`);
      if (L.length > 12) console.log(`      ... ${L.length - 12} bulgu daha: ${yol}`);
    }
  }
  fs.writeFileSync(yol, JSON.stringify({ film: FILM.ad, gecti: FILM.planlar.every(p => planlar[p.ad]?.gecti), planlar }, null, 1));
  if (kaldi || !process.env.MOTOR_ALT)
    console.log(kaldi ? `${kaldi} plan KALDI, çekim başlamaz` : `denetim geçti (${((performance.now() - T) / 1000).toFixed(1)} sn)`);
  if (kaldi) process.exitCode = 1;
} catch (e) {
  console.error('HATA:', e.message);
  process.exitCode = BELLEK.test(e.message) ? 134 : 1;
}
