// kayit.mjs: plan kaydını yazar ve okur (biçim: KAYIT.md).  Bir yandan <plan>.json (harita), bir yandan <plan>.bin (Float32, adım adım).
import fs from 'node:fs';
import path from 'node:path';
export const SURUM = 1,
  HZ = 60;

// Kanal kanal kurulur: ekle(boy, k => sayılar) bir yer ayırır ve ofsetini döner.
export class KayitYazici {
  constructor(adim) {
    this.adim = adim;
    this.kanal = 0;
    this.parca = [];
  }
  ekle(boy, oku) {
    const ofset = this.kanal;
    this.parca.push([ofset, boy, oku]);
    this.kanal += boy;
    return ofset;
  }
  yaz(klasor, baslik) {
    const B = new Float32Array(this.adim * this.kanal);
    for (const [of, boy, oku] of this.parca)
      for (let k = 0; k < this.adim; k++) {
        const v = oku(k);
        if (v.length !== boy) throw new Error(`kayıt: ${baslik.plan} ofset ${of}: ${boy} sayı beklendi, ${v.length} geldi`);
        for (let i = 0; i < boy; i++) {
          if (!Number.isFinite(v[i])) throw new Error(`kayıt: ${baslik.plan} adım ${k}, kanal ${of + i}: sayı değil`);
          B[k * this.kanal + of + i] = v[i];
        }
      }
    fs.mkdirSync(klasor, { recursive: true });
    const yol = path.join(klasor, baslik.plan),
      H = { surum: SURUM, ...baslik, hz: HZ, adim: this.adim, kanal: this.kanal };
    // önce geçici ada, sonra yerine: yarım kalmış kayıt okunmaz
    fs.writeFileSync(yol + '.bin.yeni', B);
    fs.writeFileSync(yol + '.json.yeni', JSON.stringify(H, null, 1));
    fs.renameSync(yol + '.bin.yeni', yol + '.bin');
    fs.renameSync(yol + '.json.yeni', yol + '.json');
    return H;
  }
}

export function kayitOku(klasor, plan) {
  const yol = path.join(klasor, plan);
  if (!fs.existsSync(yol + '.json')) throw new Error(`kayıt yok: ${yol}.json`);
  const H = JSON.parse(fs.readFileSync(yol + '.json', 'utf8')),
    b = fs.readFileSync(yol + '.bin');
  if (H.surum !== SURUM) throw new Error(`${plan}: kayıt sürümü ${H.surum}, beklenen ${SURUM}`);
  if (b.length !== H.adim * H.kanal * 4) throw new Error(`${plan}: ${b.length} bayt, başlığa göre ${H.adim * H.kanal * 4} olmalı`);
  const B = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  return { H, B, al: (k, ofset, boy) => B.subarray(k * H.kanal + ofset, k * H.kanal + ofset + boy) };
}
