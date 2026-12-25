// akis.mjs: bir planın kareleri.  Sayfa içindeki döngü çizer ve yollar (kare başına playwright turu yok); burası sırayı, siyah kareyi, süre sınırını ve düşen sayfayı yönetir.

const SIYAH = 0.5; // 0-255 ortalama ışık; altındaki kare siyah sayılır
const PENCERE = 2; // yolda en çok bu kadar kare; aktar.js'in üç yuvasından biri hep boş kalır

export function ortalamaIsik(kare, bicim) {
  let s = 0,
    n = 0;
  if (bicim === 'yuv420') {
    const L = (kare.length * 2) / 3;
    for (let i = 0; i < L; i += 31) {
      s += kare[i];
      n++;
    }
    return (Math.max(0, s / n - 16) * 255) / 219;
  }
  for (let i = 0; i < kare.length; i += 4 * 31) {
    s += 0.2126 * kare[i] + 0.7152 * kare[i + 1] + 0.0722 * kare[i + 2];
    n++;
  }
  return s / n;
}

// Sırasız gelen kareleri sırayla yazdırır.  ver() sözü, kare gerçekten yazılınca biter.
export class KareSiralayici {
  constructor({ bas, bit, yaz }) {
    this.bas = this.sonraki = bas;
    this.bit = bit;
    this.yaz = yaz;
    this.bekleyen = new Map();
    this.hata = null;
    this.calisiyor = false;
  }
  ver(k, kare) {
    if (this.hata) return Promise.reject(this.hata);
    if (!(k >= this.bas && k <= this.bit)) return Promise.reject(new Error(`kare aralık dışı: ${k}`));
    if (k < this.sonraki || this.bekleyen.has(k)) return Promise.resolve(); // yeniden açılan sayfanın yolladığı kopya
    return new Promise((coz, reddet) => {
      this.bekleyen.set(k, { kare, coz, reddet });
      if (!this.calisiyor) this.#yazdir();
    });
  }
  async #yazdir() {
    this.calisiyor = true;
    try {
      while (this.bekleyen.has(this.sonraki)) {
        const x = this.bekleyen.get(this.sonraki);
        await this.yaz(this.sonraki, x.kare);
        this.bekleyen.delete(this.sonraki++);
        x.coz();
      }
    } catch (e) {
      this.hata = e;
      for (const x of this.bekleyen.values()) x.reddet(e);
      this.bekleyen.clear();
    } finally {
      this.calisiyor = false;
    }
  }
  kalan() {
    const L = [];
    for (let k = this.sonraki; k <= this.bit; k++) if (!this.bekleyen.has(k)) L.push(k);
    return L;
  }
}

// SAYFANIN İÇİNDE çalışır.  Hata fırlatmaz, yerini söyleyerek döner: 'planAc' hatası (kayıt, doku, malzeme) yeniden açmakla düzelmez.
export async function sayfadaCek({ ad, kareler, pencere }) {
  const sn = () => performance.now(),
    sure = { ac: 0, ciz: 0, bekle: 0 },
    tekrar = [],
    yolda = [];
  let yer = 'planAc',
    son = null;
  const yolla = async (k, ikinci) => {
    const t = sn();
    son = k;
    await window.ciz(k);
    const cevap = Promise.resolve(window.kareGonder(k));
    cevap.catch(() => {});
    sure.ciz += sn() - t;
    yolda.push({ k, ikinci, cevap });
  };
  const ilkiniAl = async () => {
    const t = sn(),
      x = yolda.shift(),
      c = await x.cevap;
    sure.bekle += sn() - t;
    if (c?.yeniden) {
      if (x.ikinci) throw new Error(`kare ${x.k} üçüncü kez istendi`);
      tekrar.push(x.k);
      await yolla(x.k, true);
    }
  };
  try {
    const t = sn();
    await window.planAc(ad);
    sure.ac = sn() - t;
    yer = 'kare';
    for (const k of kareler) {
      while (yolda.length >= pencere) await ilkiniAl();
      await yolla(k, false);
    }
    while (yolda.length) await ilkiniAl();
    await window.bosalt();
    return { sure, tekrar, olcum: window.olcum?.() ?? null };
  } catch (e) {
    return {
      hata: String(e?.message || e),
      yigin: String(e?.stack || '')
        .split('\n')
        .slice(0, 4)
        .join(' | '),
      yer,
      kare: son,
    };
  }
}

// hedef: { ver(k, kare): söz, kalan(): [k...], dustu?: söz }     oturum: { tarayici, alici, yenidenAc() }
export async function planCek({ oturum, ad, hedef, bicim, siyahIzin = false, ilkMs, kareMs, sinyal, yaz }) {
  let kesin = null,
    gelen = 0,
    son = Date.now(),
    hak = 3,
    deneme = 0;
  const siyah = new Map(),
    toplam = { ac: 0, ciz: 0, bekle: 0, tekrar: [], olcum: null };
  oturum.alici = async (k, kare) => {
    try {
      if (ortalamaIsik(kare, bicim) < SIYAH) {
        const n = (siyah.get(k) || 0) + 1;
        siyah.set(k, n);
        son = Date.now();
        if (n === 1) return { yeniden: true };
        if (!siyahIzin) throw Object.assign(new Error(`kare ${k} iki denemede de siyah`), { kod: 'siyah' });
      }
      await hedef.ver(k, kare);
      gelen++;
      son = Date.now();
      return { tamam: true };
    } catch (e) {
      kesin ??= e;
      throw e;
    }
  };
  while (hedef.kalan().length) {
    deneme++;
    gelen = 0;
    son = Date.now();
    siyah.clear();
    let saat;
    const bekci = new Promise((_, reddet) => {
      saat = setInterval(() => {
        const sinir = gelen ? kareMs : ilkMs;
        if (Date.now() - son > sinir) reddet(new Error(`${sinir / 1000} sn kare gelmedi`));
      }, 250);
    });
    const t = oturum.tarayici,
      r = await Promise.race([
        t.sayfa.evaluate(sayfadaCek, { ad, kareler: hedef.kalan(), pencere: PENCERE }),
        t.dustu,
        bekci,
        ...(hedef.dustu
          ? [
              hedef.dustu.catch(e => {
                kesin ??= e;
                throw e;
              }),
            ]
          : []),
      ])
        .catch(e => ({ hata: e.message, yer: 'sayfa' }))
        .finally(() => clearInterval(saat));
    if (sinyal?.aborted) throw new Error('iptal edildi');
    if (kesin) throw kesin;
    if (t.durum?.derlenmedi) throw new Error(t.durum.derlenmedi);
    if (!r.hata) {
      for (const a of ['ac', 'ciz', 'bekle']) toplam[a] += r.sure[a];
      toplam.tekrar.push(...r.tekrar);
      toplam.olcum = r.olcum;
      continue;
    }
    if (r.yer === 'planAc') throw new Error(`[${ad}] ${r.hata}  (${r.yigin})`);
    if (!hak--) throw new Error(`[${ad}] üç kez yeniden açıldı, yine olmadı: ${r.hata}`);
    yaz(`[${ad}] ${r.kare ?? '-'}. karede: ${r.hata}  ${r.yigin || ''}; sayfa yeniden açılıyor, ${hedef.kalan().length} kare kaldı`);
    for (let k = 0; ; k++)
      try {
        await oturum.yenidenAc();
        break;
      } catch (e) {
        if (k === 2 || sinyal?.aborted) throw e;
        yaz(`[${ad}] sayfa açılamadı (${String(e.message).split('\n')[0]}), yeniden deneniyor`);
        await new Promise(r => setTimeout(r, 4000));
      }
  }
  return { ...toplam, deneme };
}
