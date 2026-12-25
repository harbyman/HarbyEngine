---
name: akis
description: Filmin akışını yazmak, yani hareketi, zamanlamayı, sözü, sesi ve kesmeleri. oyun.js, film.js ya da satirlar.js yazarken, hareket kukla gibi, tempo ölü ya da planlar kopuk göründüğünde kullan. Use when writing acting, timing, dialogue or cuts, or when movement looks stiff and the pacing feels dead.
---

# Akış: hareket, zaman, kesme

## Film bir sebepler zinciridir

Her an bir öncekinin sonucu olsun: bir şey olur, karakter fark eder, bir şey yapar, yüzü değişir. "Sonra" ile değil **"o yüzden"** ile bağlanan film akar.

Yazmadan önce vuruşları sırala, her birine saniye ver:

```
0,0  yerleşik: ne yapıyordu            1,0-2,0 sn
1,6  bir şey olur                      anlık
1,7  fark eder                         0,3-0,6 sn, burada acele etme
2,3  yapar                             1-3 sn
4,5  sonucu görür                      0,5-1 sn duruş
5,2  yüzü değişir                      kesmeden önce en az 0,8 sn
```

Her iki üç saniyede bir şey değişsin: bakış, duruş, söz ya da kadraj. Ama iki önemli şey aynı anda olmasın, seyirci birini kaçırır.

## Tepki gözden başlar

Göz, baş, göğüs, kalça, el: bu sırayla gelir. Hepsini tek ana bağla, tepkiyi kaydırmak için tek sayı değişsin:

```js
const GOR = 1.60;      // fark ettiği an
eyes:  [[-1, 'bardak'], [GOR, 'cam', 0.06]],                       // göz çabuk
blinks: [GOR - 0.04],                                              // bakış değişirken göz kırpılır
aim:   [[-1, 'bardak'], [GOR + 0.08, 'cam', 0.38]],                // baş arkadan, ağır
body: {
  lean:  [[-1, 0.06], [GOR + 0.05, -0.02, 0.20], [GOR + 0.45, 0.02, 0.5]],      // geri çekilir, oturur
  twist: [[-1, -0.10], [GOR + 0.15, 0.04, 0.45]],
  hipX:  [[-1, 0.02], [GOR + 0.20, -0.02, 0.6]],                   // ağırlık öbür ayağa
},
mood:  [[-1, 'dalgin'], [GOR + 0.04, 'gordu', 0.12], [GOR + 0.5, 'sicak', 0.35]],
```

İrkilme bunun tersidir: önce beden ve omuz sıçrar (0,1 sn), sonra göz ve baş ne olduğuna bakar.

Hazırlarını kullan: `node motor.mjs bak tarifler` yürüyüp gelmeyi, oturup kalkmayı, bardaktan içmeyi, iki kişiyi, irkilmeyi ve sır vermeyi gösterir. Kodları `filmler/tarifler/oyun.js`'te; kopyala, sayılarını filmine göre değiştir.

## Hareketin üç parçası

1. **Hazırlık** 0,15-0,25 sn: küçük ters hareket. Zıplayacak olan önce çöker, uzanacak olan önce geri çekilir.
2. **Hareket** 0,15-0,35 sn: kısa ve kararlı.
3. **Oturma** 0,3-0,5 sn: biraz taşar, yerine gelir. `e: 'over'` elde bunu kendiliğinden yapar.

Her hızlı harekette sor: **bunu kim durduruyor?** Yer mi, duvar mı, ikinci bir adım mı, uzun bir fren mi? Cevabı yoksa hareket tüy gibi durur. Kalça (`hipsY`) hızlı bir işten önce 1-3 santim iner; ağırlık (`hipX`) hep bir ayaktadır.

Yalnız kolun oynadığı jest kukla jestidir. Her jeste azıcık `twist`, `lean`, `shrug` ve `hipX` kat.

## Duran beden

- Nefes ve göz canlı, geri kalanı sakin. Sağa sola sallanan beden sarkaca benzer.
- Ellerin bir işi olsun: bardakta, dizde, cebin üstünde, ötekinin bileğinde.
- Komik olan çoğu zaman yalnız gözün oynamasıdır.

## Durak

Kırılmadan önce 0,3-0,6 saniye hiçbir şey yapma. Şakanın yeri o boşluktur. Kırılmadan sonra da hemen kesme: seyirci yüzü okusun.

## Söz

- Konuşulduğu gibi kısa yaz. Bir cümlede bir düşünce.
- İki kişi arasında 0,2-0,4 saniye bırak; tartışıyorlarsa üst üste bindir.
- **Dinleyen de oynar.** Gözü kaçar, kaşı kalkar, cevabı ağzından önce yüzüne gelir. Çoğu zaman söyleyenden çok dinleyen komiktir.
- Sözün başını planın içine göre yaz (`bas: t0('plan') + 0.45`), plan uzayınca söz yerinde kalsın. Söz bittikten sonra planı en az 0,4 saniye sürdür.

## Kesme

- **Sebepsiz kesme.** Kesme bir bakışın gittiği yere, başlayan bir harekete ya da bir tepkiye gider.
- Her planın saati kendi başında 0'dır, ama oyun 1 saniye önceden başlar. Sonraki planın `-1`'deki duruşunu öncekinin bittiği yerden yaz: aynı yer, aynı el, aynı bakış, aynı yüz. Hareketin ortasında kesiyorsan ilk hareketin anahtarını eksi zamana koy (`[-0.2, ...]`).
- Yeni planın boyu ya da açısı gözle görülür biçimde değişsin (boydan yüze, karşıdan yana). Azıcık değişen kadraj hata gibi durur.
- Süre: yer tanıtma 2-3 sn, söz kendi süresi + 0,6 sn, tepki 0,8-1,5 sn.
- On iki saniyeye üç ile beş plan iyi gelir. Tek plan da olur; oyun taşıyorsa hiç kesme.

## Ses

- Adım sesi ayağın yere değdiği andadır: `Y.basis` anları verir (`yuruyus`).
- Müzik sözün altında kısılır: `kis: { kim: sozAdlari(SATIRLAR), dB: -8 }`. Kırılma anında müziği kesmek en ucuz ve en iyi vurgudur.
- Boşluğu uğultuyla doldurma. Sessizlik de bir sestir.

## Son

Son planın son saniyesi filmden akılda kalan şeydir. Yüzünde ne kalsın istiyorsan onu tut ve orada bitir. Fazladan bir cümle ekleme.
