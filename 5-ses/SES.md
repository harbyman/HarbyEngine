# 5. aşama: ses, birleştirme, son denetim

`node motor.mjs film <ad>` üçünü de sırayla çalıştırır. Tek tek:

```
node 5-ses/karistir.mjs filmler/<ad>             # ses.mjs → cikti/ses.wav
node 5-ses/birlestir.mjs filmler/<ad> [--ad r1]  # planlar + ses → cikti/<ad>_r1.mp4, görüntü yeniden kodlanmaz
node 5-ses/denetle.mjs <dosya.mp4>               # kare sayısı, renk, siyah / donuk / çakan kare, ses düzeyi
```

## `ses.mjs`

```js
export const SES = {
  hedef: { lufs: -16, tepe: -2 },
  kanallar: [
    { ad: 'müzik', dosya: 'ses/muzik.wav', kazanc: [[0, -40], [1.2, -18], [4, -6]], fade: [0.02, 0.4], kis: { kim: ['söz'], dB: -8 } },
    { ad: 'söz', dosya: 'ses/replik.mp3', bas: 1.0, filtre: 'highpass=f=80', soz: true },
    { ad: 'adım', dosya: 'ses/adim.wav', vur: [{ t: 2.1, kazanc: -12, pan: -0.3 }, { t: 2.6, kazanc: -14 }] },
  ],
};
```

Bütün anlar film saatindedir (sn), kazançlar dB. "Eğri" yazan alan tek sayı ya da `[[an, değer], ...]` alır.

| Alan | Ne yapar |
|---|---|
| `bas` | filmde başladığı an |
| `al` | kaynağın kullanılacak aralığı: `[ilk, son]` |
| `kazanc` | eğri, dB |
| `fade` | `[giriş, çıkış]`, sn |
| `pan` | -1 sol, 1 sağ |
| `filtre` | ffmpeg ses süzgeci |
| `vur` | aynı sesi birçok anda çalar: `[{ t, kazanc, pan }, ...]` |
| `kis` | `{ kim, dB, in, cik }`: adı verilen kanal ses verirken bu kanal kısılır, sözden biraz önce başlar |
| `tepe` | sesi önce bu tepeye getirir (dB); farklı kaynaklar aynı ölçekten başlar |
| `kapi` | eğri, Hz: kapının arkasından gelen ses. Kapı kapalıyken 300, açıldıkça 3000 |
| `oda` | `{ sure, koyu, islak }`: oda yankısı. Sönme (sn; 0.03 dolap, 0.1 oda, 0.3 mermer salon), yankının üst sınırı (Hz), karışım (0-1) |
| `genislik` | eğri: 0 tek noktadan, 1 olduğu gibi |
| `soz: true` | karışımda sözün altındaki sesten kaç dB yukarıda kaldığını ve en dar yerini yazar |

## Sözler

Filmin sözleri `satirlar.js`'teyse kanalları elle yazılmaz: `...sozKanallari(SATIRLAR)` her sözü kendi anında çalar, kurgunun kestiği yerde keser. `sozAdlari(SATIRLAR)` müziğin `kis` listesine girer: `kis: { kim: sozAdlari(SATIRLAR), dB: -8 }`. Bir söze özel kanal alanı satırın `ses` alanına yazılır. İkisi de `5-ses/soz.mjs`'te.

Yanlış yazılmış alan, eksik dosya ve filmden uzun kanal karıştırmayı açık bir mesajla durdurur. Çalışan örnek: `filmler/ornek/ses.mjs`.

Filmde bilerek duran, kararan ya da susan yer varsa `film.js`'e yazılır, denetim onu kusur saymaz: `izin: [[t0, t1, 'siyah']]`; tür `siyah`, `donuk` ya da `sessiz`.
