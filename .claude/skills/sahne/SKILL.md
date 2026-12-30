---
name: sahne
description: Filmin yerini, ışığını ve kadrajını kurmak. sahne.js yazarken, oda, eşya, ışık, renk ya da kamera seçerken, sahne boş, düz ya da karanlık göründüğünde kullan. Use when building the set, the light or the camera framing of a film.
---

# Sahneyi kurmak

## Önce üç cevap

Koda geçmeden yaz, birer cümle:

1. **Burası neresi, saat kaç?** "Gece yarısı bir mutfak" ile "mutfak" aynı yer değildir.
2. **Az önce burada ne oldu?** Yarım kalmış çay, devrilmiş sandalye, açık çekmece. Bir oda yaşandığı zaman oda olur.
3. **Karakter neye dokunuyor?** Yaslandığı tezgâh, oturduğu tabure, elindeki bardak. Hiçbir şeye dokunmayan karakter kartona benzer.

Sahnede bulunan her şey bu üç cevaptan birine hizmet etsin. Üç anlamlı eşya, yirmi rastgele eşyadan zengindir.

## Üç derinlik

- **Ön:** kameraya yakın, bulanık bir kenar (tezgâhın köşesi, kapı pervazı, bir yaprak). Kareye derinliği en ucuz bu verir.
- **Oyuncu:** ortada, arkasındaki duvardan en az 1,2-1,8 m önde.
- **Arka:** ışığı ve hikâyeyi taşıyan yer (pencere, lamba, raf). Yüzün tam arkasına parlak ya da kalabalık bir şey koyma.

## Ölçüler

Metre, y yukarı. **Parçanın verdiğin yeri onun ortasıdır:** 0,75 m boyunda bir masa ayağı `y = 0.375`'te durur.

| | |
|---|---|
| kapı 2,05 × 0,90 | tavan 2,6-3,0 |
| masa 0,75 yüksek | tezgâh 0,90 yüksek |
| sandalye oturağı 0,45 | raf derinliği 0,30 |
| bardak 0,09 | kitap 0,21 × 0,14 × 0,02 |

Örnek karakter kısadır (138 cm). Dokunacağı eşyayı onun bedenine göre yap: `node motor.mjs karakter <AD>` boyunu ve kalça yüksekliğini yazar. Oturağın üstü ayaktaki kalça yüksekliğinin yaklaşık 0,45'i olsun. Hem oyunun hem sahnenin kullandığı yerleri tek dosyaya yaz (`filmler/tarifler/olculer.js` gibi), iki ayrı sayı kalmasın.

## Yapı taşları

`const K = await makeKit({ renderer, AOU: ao, malzeme: ['oak', 'walnut', ...], pencere: false })`

| Parça | Yazılışı |
|---|---|
| kutu | `K.bx(en, boy, derinlik, malzeme, x, y, z, grup, gölgeAtar)` |
| silindir | `K.cyl(üstR, altR, boy, malzeme, x, y, z, grup, 32, gölgeAtar)` |
| torna (bardak, vazo, abajur) | `K.lathe([[r, y], ...], malzeme, x, y, z, grup, 40, gölgeAtar)` |
| boru, kablo, tel | `K.tube([[x, y, z], ...], r, malzeme, grup)` |
| küre | `K.ball(r, malzeme, x, y, z, grup, [1, 1, 1], 24)` |
| düz levha | `K.plane(en, boy, malzeme, x, y, z, dönüşY, grup)` |
| yeni malzeme | `K.std({ color: 0x9c6b58, roughness: 0.9 }, 0.4)` son sayı yansımanın gücü |
| parlayan malzeme | `K.std({ color: 0xffe2b8, emissive: 0xffa550, emissiveIntensity: 4 }, 0.4)` |

Hazır malzemeler: `oak oakGloss walnut walnutD plaster plasterW felt feltD leather leatherD brass gold copper steel iron black blackM rubber ceramic ceramicT clay paper leaf red teal`. Kullandığını `malzeme` listesine yaz.

- Gölge alan her malzeme `K.M` ya da `K.std`'den çıksın; düz three.js malzemesi çalışmaz.
- Kıpırdamayan her şeyi bir grupta topla, `K.bake(grup)` de: tek parça olur, çizim hızlanır.
- Kıpırdayan ya da yalnız bir planda görünen şey ayrı grupta, `oynayan` listesinde durur.
- Yazılı bir şey (tabela, kitap, ekran) tuvale çizilir: örneği `filmler/ornek/sahne.js` içindeki `yazi()`.

## Işık

**Işığın bir yönü ve bir sebebi olsun.** Nereden geldiğini seyirci karede görsün ya da tahmin etsin. `ISIK` içindeki sıra:

1. `ana` gölgeyi atan ışık. `yon`: geldiği taraf. Pencere solda ise `[-0.7, 0.5, 0.5]`. Tam önden verme, yüz düzleşir.
2. `gokyer` gölgede kalan tarafın rengi. Ana ışık sıcaksa bunu serin tut, ya da tersi. Karanlık kalan yüzü önce buradan aç.
3. `on` yüze çok hafif dolgu, 0,15-0,25.
4. `kenar` arkadan iki çizgi: saçı ve omzu duvardan ayırır. Karakter duvara karışıyorsa eksik olan budur.
5. `lambalar` karede görünen her lamba için bir satır; oyuncu yalnız bunları görür. Odayı aydınlatanı ayrıca `setLight(i, {...})` ile koy: ikisi aynı yerde, aynı renkte.

| Hava | `ana` | `gokyer` | `pozlama` |
|---|---|---|---|
| sabah, serin pencere | `0xfff2e0`, 0,95 | gök `0xcfe0f0`, yer `0xb09a84`, 0,50 | 1,08 |
| akşamüstü | `0xffc890`, 0,95, alçaktan (y 0,30) | gök `0x9fb0d8`, yer `0xa86f50`, 0,40 | 1,05 |
| gece, tek lamba | `0xffd0a0`, 0,62, lambadan | gök `0x5f74a8`, yer `0x4a3a3a`, 0,34 | 1,10 |
| stüdyo | `0xfff0dc`, 0,92 | gök `0xc4dce0`, yer `0x7a8f86`, 0,42 | 1,08 |

Işık plandan plana değişecekse `an({ ad })` ile `plan(ad)`'ın `yon`'u aynı tariften gelsin, yoksa gölge başka yöne düşer.

Gece karanlık demek değildir: yüz yine okunur, karanlık arka plandadır. Odayı ayrıca kıs: `SETU.uAmbK.value` şablonda 0,75, gecede 0,35.

Gölge yalnız `plan()`'daki `golge` küresinin içinde hesaplanır. Oyuncular içinde kalsın; kenarda duran lamba direği gibi ince şeylere gölge attırma, duvarda yarım kalır.

Pencereden güneş giren bir oda istiyorsan sıfırdan kurma: `filmler/tarifler/pencere.js`. Dört ayarı birbirinden ayrı: huzme ve toz (`GORUNUS.hava`, ışıkta `hava`), seken ışık (`sekmeKur`), aşınma ve kir (`SETU.uAsin`, 0,3-0,6 yeter), bardak izi (`SETU.uIz`). Huzmenin görünmesi için güneş yalnız pencereden girmeli (duvarlar ve tavan gölge atar) ve `plan()`'daki `golge` küresi pencereyi de içine almalı. Güneşin yüze gelip gelmediğini tek karede kontrol et; pencerenin çıtası tam gözün üstüne düşebilir.

Çizim stilinde (`gorunum: 'cizim'`) beden iki net tondur: eşyanın düz gölgesi sırtta ya da göğüste cetvel çizgisi gibi durur. Öyle olursa ışığı biraz döndür.

Üst üste efekt yığma; tek yön, serin gölge, ince kenar ve ayağın altında koyu temas çoğu sahneye yeter.

**Renk:** odada üç renk seç. Biri geniş alanlar, biri eşyalar, biri yalnız önemli olan şey için. Geniş alan soluk olsun; karakterin saçı ve kıyafeti ondan ayrılsın.

## Kadraj

Dikey filmde üst başlık karenin üstten altıda birinde (y 330), altyazı dörtte üçünde (y 1470) durur. Yüz ikisinin arasında kalsın. `filmler/tarifler/oyun.js` sonundaki `kare(...)` bunu kendisi hesaplar; filmine kopyala:

| Plan | `uzak` | `fov` | Ne zaman |
|---|---|---|---|
| boy | 4,2 | 34 | yeri tanıtmak, yürümek |
| bel | 2,6 | 32 | konuşmak, eliyle bir şey yapmak |
| yüz | 1,7 | 30 | tepki, kırılma |

- Kamera göz hizasında ya da biraz altında. Yukarıdan bakış karakteri küçültür, alttan bakış büyütür; sebebi varsa kullan.
- Tam karşıdan değil, bir adım yandan (`x: 0.2-0.4`): yüzün hacmi çıkar. Oturan birine daha yandan bak (`x: 1.5-2`), oturduğu şey görünsün.
- Kamera duruyorsa dursun. Yaklaşacaksa plan boyunca 10-20 santim yeter.
- İki kişi konuşurken kamera hep aynı tarafta kalsın, yoksa yer değiştirmiş sanılır.

## Bak

`node motor.mjs bak <ad>` odayı düz renkle çizer: yerler, boylar, kadraj buradan görülür. Işık ve malzeme için tek kare çek:

```
node motor.mjs hesap <ad>
node 4-cizim/cek.mjs filmler/<ad> <plan> --foto 1.5
```

Resim `filmler/<ad>/cikti/foto/` altına düşer (saat, filmin saatidir). Üç şeye bak: yüz okunuyor mu, ışığın nereden geldiği belli mi, karakter arkasından ayrılıyor mu?
