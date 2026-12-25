---
name: izle
description: Çekilen filmi seyirci gözüyle izlemek, en zayıf yerini bulmak, düzeltmek ve teslim etmek. Her bak ve film komutundan sonra, "bitti" demeden önce, bir şey yanlış göründüğünde kullan. Use after every preview or render, before saying a film is done, and to diagnose what looks wrong.
---

# İzlemeden bitmez

Denetim eklemleri, siyah kareyi ve ses düzeyini ölçer. Şakanın oturup oturmadığını, yüzün oynayıp oynamadığını, sahnenin güzel olup olmadığını ölçemez. O senin işin.

## Nasıl bakılır

**Önizleme:** `node motor.mjs bak <ad>` sonrası her planın resmini aç: `filmler/<ad>/cikti/bak/<plan>.jpg`. Karelerin köşesinde planın saati yazar. Bir ana yakından bakmak için:

```
node motor.mjs bak <ad> <plan> --an 1.2,1.3,1.4,1.5
node motor.mjs bak <ad> <plan> --yakin ada
```

**Gerçek film:** video açamıyorsan kareye dök. Önce bütünü (saniyede 2 kare, soldan sağa), sonra önemli anı sık (saniyede 8 kare):

```
ffmpeg -y -v error -i filmler/<ad>/cikti/<ad>.mp4 -vf "fps=2,scale=240:-1,tile=8x4" -frames:v 1 filmler/<ad>/cikti/bak/film.jpg
ffmpeg -y -v error -ss 7.0 -t 1.5 -i filmler/<ad>/cikti/<ad>.mp4 -vf "fps=8,scale=300:-1,tile=6x2" -frames:v 1 filmler/<ad>/cikti/bak/an.jpg
```

Resim de açamıyorsan bunu kişiye söyle ve ondan bakmasını iste. Görmediğin film için "güzel oldu" deme.

## Neye bakılır

Baştan sona, seyirci gibi. Sonra şu beş soruya cevap ver:

1. İlk saniyede nerede olduğumu ve kime baktığımı anladım mı?
2. Sesi kapalıyken ne olduğu anlaşılıyor mu?
3. Yüz, hikâyenin istediği şeyi söylüyor mu, yoksa hep aynı mı duruyor?
4. **En zayıf iki saniye hangisi?** Her filmde vardır, bulmadan geçme.
5. Bunu bir arkadaşıma gösterir miydim?

## Görünen, sebebi, çaresi

| Görünen | Sebebi | Çaresi |
|---|---|---|
| kukla gibi | yalnız kol oynuyor, her şey aynı anda başlıyor | gözü öne al, başı 0,08 sn arkaya; jeste `twist`, `lean`, `hipX` kat |
| tüy gibi, yere basmıyor | hazırlık yok, kalça hiç inmiyor | hareketten önce `hipsY` 1-3 cm insin, sonra otursun |
| sağa sola sallanıyor | çok sayıda `hipX` ve `tilt` anahtarı | yarısını sil, bir yerde dursun |
| donuk | uzun süre tek anahtar | bakış değişsin, ağırlık öbür ayağa geçsin, planı kısalt |
| bakış boşa gidiyor | hedefin yüksekliği yanlış | yüz için `g.yuzBoyu`, kamera için `'cam'` |
| yüz hep yandan | iki kişi tam birbirine bakıyor | yüzün 35 cm önündeki noktaya baktır |
| el bedene giriyor | el gövdeye çok yakın | `c.C`'de öne (z) ya da dışa (x) 3-5 cm al, `pole` ile dirseği dışarı çevir |
| bardak ağza varmıyor | başın ölçüsü başka | `c.H`'de yüksekliği 2-3 cm değiştir, `--an` ile o ana bak |
| yüz karanlık | gölge tarafı dolgusuz | `gokyer.guc`, sonra `on.guc`; pozlamayı en son |
| karakter duvara karışıyor | kenar ışığı zayıf ya da renkler yakın | `kenar.guc`, duvarın rengini soldur |
| yazı yüzün üstünde | kadraj dar | `kare`'de `pay`'i büyüt ya da `uzak`'ı artır |
| şaka oturmadı | öncesinde durak yok, sonrasında yüz yok | kırılmadan önce 0,4 sn boşluk, sonra 0,8 sn yüz |
| planlar kopuk | sonraki plan başka duruştan başlıyor | öncekinin son duruşunu `-1`'e yaz |

Denetim "dur" diyorsa sayının yanında oyuncuyu, eklemi ve anı yazar. O ana `--an` ile bak, anahtarı düzelt. Bilerek yaptıysan `film.js`'e nedeniyle yaz: `kabul: [{ plan, kim, olcu, neden }]`.

## Düzeltme

- **En zayıftan başla,** bir seferde bir şey değiştir, yeniden bak.
- İyi olan yeri önce kendine yaz, düzeltirken ona dokunma.
- Eskisiyle kıyasla: `node motor.mjs film <ad> --ad r2` yeni sürümü ayrı adla yazar. "Geliştirdim" sandığın şey geri de gitmiş olabilir.
- Aynı kusur birkaç planda varsa sebep ortaktadır (malzeme, ışık, yüz tanımı); orada düzelt.
- İki deneme sonuç vermediyse sayılarla uğraşmayı bırak, hareketi başka türlü kur.

## Teslim

`node motor.mjs teslim <ad>` geçince dosya `releases/` altındadır. Kişiye kısa ve doğru söyle: filmin yeri, ne yaptığın, kendi gözünle neresini beğendiğin, neresinin daha iyi olabileceği. Eksik kalan bir şey varsa ilk cümlede söyle; sonradan bulunması güveni azaltır.
