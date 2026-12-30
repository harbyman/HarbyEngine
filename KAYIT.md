# Motorun düzeni ve kayıt biçimi

Beş aşama sırayla çalışır, birbirleriyle yalnız dosya üzerinden konuşur. Bir aşama değişince öbürlerine dokunulmaz.

| Aşama | Klasör | Ne yapar | Nerede çalışır | Ne bırakır |
|---|---|---|---|---|
| 1 Oyun | `1-oyun/` | beden, el, yüz, bakış, eşya, kamera | Node | `kayit/<plan>.json` + `.bin` |
| 2 Fizik | `2-fizik/` | saç ve etek, aynı kaydın içine | Node | aynı dosya |
| 3 Denetim | `3-denetim/` | çekilecek kaydı denetler, hatalıysa durur | Node | `kayit/denetim.json` |
| 4 Çizim | `4-cizim/` | yalnız okur ve çizer | tarayıcı, ekran kartı | `cikti/<plan>.mp4` (sessiz) |
| 5 Ses | `5-ses/` | sesi karıştırır, planları birleştirir, bitmiş dosyayı denetler | Node + ffmpeg | `cikti/<film>.mp4` |

Tek komut `motor.mjs`: girdisi değişmeyen aşamayı ve planı atlar. Ortak bir dosya (`oyun.js` gibi) değişince bütün planlar yeniden hesaplanır (birkaç saniye), ama yalnız hareketi gerçekten değişen plan denetlenir ve çekilir.

## Bir filmin klasörü: `filmler/<film>/`

| Dosya | İçinde |
|---|---|
| `film.js` | `export const FILM = { ad, en, boy, fps: 30, planlar: [{ ad, t0, sure, ... }] }`; ekran ve modül bağımlılığı yok, Node da tarayıcı da okur |
| | `en`, `boy`: dikey 1080x1920, yatay 1920x1080 |
| | planın `sahne: 'sokak.js'` alanı: o plan başka mekânda geçer; yazılmazsa `sahne.js` |
| | `yazi: 'yazi.js'`: ekrandaki yazılar; yazılmazsa filmde yazı yok |
| | `gorunum`: görünüşün ağır parçaları; `'cizim'` elle çizilmiş gibi (yeni film böyle açılır), yazılmazsa gölgeli üç boyutlu görünüş, `'yalin'` hiçbiri. Liste: `4-cizim/gorunum.js` |
| | `kabul: [{ plan?, kim?, eklem?, olcu, neden }]`: denetimin bulduğu ama bilerek bırakılan kusur; nedeni yazılmazsa denetim durur. `titreme` izni sarsıntıyı da geçirecekse `sarsinti: <px>` ister |
| | `izin: [[t0, t1, 'siyah']]`: bitmiş filmde bilerek kararan (`siyah`), duran (`donuk`) ya da susan (`sessiz`) aralık |
| `oyun.js` | planların oyunu ve kamerası (1. aşama okur) |
| `sahne.js` | oda, eşya, ışık (4. aşama okur). Döndürdüğü `sis` (bir `THREE.Fog`): açık havada uzak yumuşar, oyuncuya değmez. `malzeme.userData.net = true`: çizim stilinin yağlı boyası o yüzeye değmez (okunacak tabela). `nesne.userData.sallanir = true`: köşeleri malzemesinde oynayan parça (rüzgârda çimen) |
| `satirlar.js` | filmin sözleri: kim, ne zaman, hangi ses dosyası, kelime zamanları. Ağız, ses ve altyazı buradan okur |
| `yazi.js` | üst başlık, altyazı, filmin kendi yazı katmanı (4. aşama okur); alanları `4-cizim/yazi.js`'in başında |
| `ses.mjs` | ses kanalları (5. aşama okur) |
| `kayit/`, `cikti/` | üretilir, silinirse yeniden çıkar |

## Kayıt: plan başına iki dosya

`<plan>.bin`: Float32 (little endian), `adim × kanal` sayı, adım adım. `k`. adım planın başından `k / hz` saniye sonrasıdır; `hz` 60.
`<plan>.json`: o sayıların haritası. Bütün `ofset`ler bir adımın içindeki sayı sırasıdır.

```json
{
  "surum": 1, "film": "ornek", "plan": "selam", "t0": 0, "sure": 3.6,
  "hz": 60, "adim": 217, "kanal": 295, "ozet": "girdilerin özeti (sha1)",
  "kesme": [],
  "oyuncu": {
    "ada": {
      "model": "ORNEK",
      "yer":   { "ofset": 0 },
      "don":   { "ofset": 4, "dugum": ["J_Bip_C_Hips", "J_Bip_C_Spine"] },
      "konum": { "ofset": 700, "dugum": ["J_Bip_C_Hips"] },
      "yuz":   { "ofset": 703, "ad": ["Fcl_MTH_A", "Fcl_EYE_Close"] },
      "deger": { "ofset": 760, "ad": ["gorunur", "opak", "gozYasi", "islak"] }
    }
  },
  "kamera": { "ofset": 764, "ad": ["px", "py", "pz", "qx", "qy", "qz", "qw", "fov", "odak", "aciklik"] },
  "esya":   [{ "ad": "telefon", "ofset": 774 }],
  "deger":  { "ofset": 781, "ad": ["vurus", "pozlama"] }
}
```

- **yer:** `x, y, z, rotY` (metre, radyan); oyuncunun durduğu yer.
- **don:** düğümün kendi (yerel) dönüşü, dördey `x, y, z, w`. Ham VRM düğümleri: beden, parmak, göz, saç, etek. Kütüphanenin insan iskeleti, yay ve ifade güncellemesi 4. aşamada **çalışmaz**; sayılar son hâlidir.
- **konum:** yerel konum. Durağan hâlinden farklı olan her düğüm yazılır, yalnız kalça değil.
- **yuz:** yüz ağlarının biçim ağırlıkları, 0-1. Listede olmayan ağırlık sıfırdır.
- **deger:** adı konmuş tek sayılar. Filmin kendi değerleri dıştaki `deger`e girer.
- **esya:** `x, y, z, qx, qy, qz, qw`, dünya uzayında.
- **kamera:** `fov` dikey, derece. `odak` metre; `aciklik` 0 ise arka plan bulanıklığı yok.
- **kesme:** planın içindeki kesmelerin anı (sn). İki yanı birbirine karıştırılmaz.
- Aynı adlı iki düğüm varsa ikincisi `ad#2` yazılır (`scene.traverse` sırası).
- Kayıtta olmayan düğüm modelin durağan hâlinde kalır; plan değişince önceki planın yazdığı düğümler durağan hâline döndürülür.
- three-vrm yaylı kemiklerde `matrixAutoUpdate`'i kapatır: dönüşü yazan sayfa o kemiğin matrisini de yenilemelidir, yoksa saç ve etek yerinde sayar.
- `yer`in `y`'si oyuncunun durduğu zemindir (basamak, sahne). `oyuncu.<kim>.taban` (yalnız sıfırdan farklıysa): `sol, sag`, her ayağın altındaki zemin. `oyuncu.<kim>.donuk`: `can: 0` olan aralıklar (sn), denetim oraya donuk demez.
- `oyuncu.<kim>.beden`: insan süzgecinin beden haritası. `oyuncu.<kim>.malzeme` (varsa): karakterin malzeme dokunuşları (`models/<AD>.json`). `oyuncu.<kim>.kararsiz` (varsa): başlangıcı biraz değişince başka yerde duran saç tutamları, en çok kaç mm ve ne zaman. İkisini yalnız 3. aşama okur.

**Ara anı okumak:** `s = t × hz`, `i = floor(s)`, `u = s - i`. Dördeyler kısa yoldan (gerekirse işaret çevrilir) `slerp`, öbürleri doğrusal. `kesme` iki adımın arasına düşüyorsa karıştırılmaz: `t` kesmeden önceyse `i`, sonraysa `i + 1` alınır (yakın olan değil, kendi yanında kalan). Plan dışına taşan an uçtaki adıma sabitlenir.

**Isınma:** oyun plandan 1 sn önce başlar, saç ve etek onunla birlikte koşar; kayda yalnız planın kendisi yazılır. Çekimde ısıtma yok.

## 4. aşamanın sayfası ve sürücüsü

Sürücü (`4-cizim/cek.mjs`) sayfayı bir kere açar, planları art arda ister. Sayfa şunları verir:

| `window.` | |
|---|---|
| `hazir` | söz; motor ve modeller yüklenince biter |
| `bilgi` | `{ kart, en, boy, fps, planlar: [{ ad, kare }] }` |
| `planAc(ad)` | söz; kaydı ve mekânı yükler, gölgelendiricileri derler, eski mekânı gerçekten bırakır |
| `ciz(k)` | planın `k`. karesini (0'dan) tuvale çizer |
| `kareGonder(k)` | tuvali okumaya başlar, beklemez; piksel hazır olunca sürücüye yollar |
| `bosalt()` | söz; yoldaki bütün kareler gidince biter |

Kare, kartın içinde videonun kendi renk düzenine (YUV 4:2:0, BT.709, tv aralığı) çevrilir ve sıkıştırılmadan ffmpeg'e gider; JPEG ve base64 yok.

## Kurallar

- Sayfa bir hatayı yutmaz: doku yüklenmezse, malzeme tanınmazsa, kayıt modele uymazsa çekim durur ve nedenini yazar.
- Üretilen her şey `kayit/`, `cikti/` ya da `.onbellek/` içindedir; silinirse yeniden çıkar.

## Aşamaların komutları

Hepsi bu klasörden, ilk değer filmin klasörü, ardından istenirse plan adları. Başarısızlık her zaman 0'dan farklı çıkış kodudur; neden ekrana yazılır.

| Aşama | Komut |
|---|---|
| 1 + 2 | `node 1-oyun/oyna.mjs <film> [plan ...]` (oyunu hesaplar, `2-fizik`'i çağırır, kaydı yazar) |
| 3 | `node 3-denetim/denetle.mjs <film> [plan ...]` |
| 4 | `node 4-cizim/cek.mjs <film> [plan ...] [--boy 1920]` |
| 5 | `node 5-ses/karistir.mjs <film>`, `node 5-ses/birlestir.mjs <film> [--ad r1]`, `node 5-ses/denetle.mjs <dosya> --film <film>` |
