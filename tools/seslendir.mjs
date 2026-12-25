#!/usr/bin/env node
// seslendir.mjs: isteğe bağlı.  Senaryoyu (vo/lines.json) kendi ElevenLabs hesabınla seslendirir, kayıtları vo/takes/ altına koyar.
//   node tools/seslendir.mjs <film> [--dene] [--yalniz ID,ID] [--yeni]      sonra:  node motor.mjs soz <film>
//     --dene     hiçbir şey göndermez: ne seslendirilecek, kaç harf tutar, sesler tanımlı mı
//     --yalniz   yalnız bu kayıtlar          --yeni   var olanın üstüne yazmaz, yanına yeni bir deneme koyar (_t2, _t3 ...); beğendiğini lines.json'da "take": 2 diye seç
//   Söylenen dil Türkçe sayılır; başka dil için ortam değişkeni SOZ_DIL (en, de ...)
//   Anahtar yalnız ortam değişkeninden okunur (ELEVENLABS_API_KEY), hiçbir dosyaya yazılmaz.  Ücret senin hesabındandır.
//   Sesler: sesler.json (motorun klasöründe; paylaşılmaz, .gitignore'da)      { "ADA": { "id": "<ses kimliği>", "stil": 0.3, "denge": 0.5 } }      stil: 0-1 abartı      denge: 0 yaratıcı, 0.5 doğal, 1 düz
//   Bir kayıt ya tek kişidir ({ id, who, tts, lines }) ya karşılıklı konuşmadır ({ id, konusma: [{ who, tts, lines }, ...] }): birbirine cevap verenler tek kayıtta okunur.
import fs from 'node:fs';
import path from 'node:path';
import { MOTOR } from '../ortak/ortam.mjs';
const MODEL = process.env.SES_MODEL || 'eleven_v4',
  DIL = process.env.SOZ_DIL || 'tr',
  API = 'https://api.elevenlabs.io',
  BICIM = 'output_format=mp3_44100_128';
try {
  const A = process.argv.slice(2),
    i = A.indexOf('--yalniz'),
    film = A.find((a, n) => !a.startsWith('--') && (i < 0 || n !== i + 1)),
    dene = A.includes('--dene'),
    yeni = A.includes('--yeni'),
    yalniz = i < 0 ? null : (A[i + 1] ?? '').split(',');
  if (!film) throw new Error('kullanım: node tools/seslendir.mjs <film> [--dene] [--yalniz ID,ID] [--yeni]');
  const klasor = [film, path.join(MOTOR, 'filmler', film)].find(k => fs.existsSync(path.join(k, 'film.js')));
  if (!klasor) throw new Error('film yok: ' + film);
  const liste = path.join(klasor, 'vo', 'lines.json');
  if (!fs.existsSync(liste)) throw new Error('senaryo yok: ' + liste);
  const takes = path.join(klasor, 'vo', 'takes'),
    L = JSON.parse(fs.readFileSync(liste, 'utf8')).filter(k => !yalniz || yalniz.includes(k.id)),
    parca = k => k.konusma ?? [k];
  const yer = path.join(MOTOR, 'sesler.json'),
    SES = fs.existsSync(yer) ? JSON.parse(fs.readFileSync(yer, 'utf8')) : {},
    kimler = [...new Set(L.flatMap(k => parca(k).map(p => p.who)))],
    sessiz = kimler.filter(w => !SES[w]?.id);
  const IS = [];
  for (const k of L) {
    let n = 1;
    while (fs.existsSync(path.join(takes, `${k.id}_t${n}.mp3`))) n++;
    if (n > 1 && !yeni) {
      console.log(`${k.id}: kaydı var, geçildi`);
      continue;
    }
    for (const p of parca(k)) if (!p.tts?.trim()) throw new Error(`${k.id}: ${p.who} için "tts" yazılmamış`);
    IS.push({ k, dosya: path.join(takes, `${k.id}_t${n}.mp3`), harf: parca(k).reduce((a, p) => a + p.tts.length, 0) });
  }
  for (const { k, dosya, harf } of IS)
    console.log(
      `${k.id}: ${parca(k)
        .map(p => p.who)
        .join(' > ')}, ${harf} harf -> ${path.relative(MOTOR, dosya)}`,
    );
  console.log(`toplam ${IS.reduce((a, x) => a + x.harf, 0)} harf, ${IS.length} kayıt`);
  if (sessiz.length) {
    const m = `sesi tanımlanmamış: ${sessiz.join(', ')}.  sesler.json:  { ${sessiz.map(w => `"${w}": { "id": "<ses kimliği>" }`).join(', ')} }`;
    if (!dene) throw new Error(m);
    console.log(m);
  }
  if (dene || !IS.length) process.exit(0);
  const anahtar = process.env.ELEVENLABS_API_KEY;
  if (!anahtar) throw new Error('ELEVENLABS_API_KEY ortam değişkeni yok');
  const iste = async (yol, govde) => {
    const r = await fetch(`${API}${yol}?${BICIM}`, {
      method: 'POST',
      headers: { 'xi-api-key': anahtar, 'Content-Type': 'application/json' },
      body: JSON.stringify(govde),
    });
    if (!r.ok) throw new Error(`seslendirme olmadı (${r.status}): ${(await r.text()).slice(0, 240)}`);
    return r;
  };
  fs.mkdirSync(takes, { recursive: true });
  for (const { k, dosya } of IS) {
    if (k.konusma) {
      const d = await (
        await iste('/v1/text-to-dialogue/with-timestamps', {
          model_id: MODEL,
          language_code: DIL,
          settings: { stability: k.denge ?? 0.5 },
          inputs: k.konusma.map(p => ({ text: p.tts, voice_id: SES[p.who].id })),
        })
      ).json();
      fs.writeFileSync(dosya, Buffer.from(d.audio_base64, 'base64'));
      fs.writeFileSync(dosya.replace(/\.mp3$/, '.json'), JSON.stringify({ voice_segments: d.voice_segments, alignment: d.alignment }));
    } // kimin ne zaman konuştuğu: `soz` oradan keser
    else {
      const s = SES[k.who],
        r = await iste(`/v1/text-to-speech/${encodeURIComponent(s.id)}`, {
          text: k.tts,
          model_id: MODEL,
          language_code: DIL,
          voice_settings: { stability: k.denge ?? s.denge ?? 0.5, similarity_boost: 0.75, style: s.stil ?? 0, use_speaker_boost: true },
        });
      fs.writeFileSync(dosya, Buffer.from(await r.arrayBuffer()));
    }
    console.log('yazıldı: ' + path.relative(MOTOR, dosya));
  }
  console.log(`sırada:  node motor.mjs soz ${film}`);
} catch (e) {
  console.error('HATA:', e.message);
  process.exitCode = 1;
}
