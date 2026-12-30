# HarbyEngine

*[English](README.en.md)*

Filmini kod olarak yazarsın: kim nereye bakar, elini nereye koyar, ne söyler, kamera nerede durur. Motor hareketi hesaplar, saçı ve kumaşı sallar, hataları yakalar, ekran kartında çizer, sesi karıştırır ve bitmiş bir mp4 bırakır. Karakterler VRM modelidir: VRoid Studio'da yaptığın karakter doğrudan oynar.

![Örnek filmden beş kare](belgeler/ornek.jpg)

Hazır animasyon ve zaman çizelgesi yok. Hareket, metin dosyasına yazılan birkaç anahtardan çıkar.

## Ne kadar hızlı?

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="belgeler/hiz.koyu.png">
  <img src="belgeler/hiz.png" width="800" alt="30 saniyelik filmi çizme süresi. Optimizasyonsuz Three.js: 8 dakika 25 saniye. Eski Harby Engine: 3 dakika 59 saniye. Yeni Harby Engine: 1 dakika 23 saniye.">
</picture>

Aynı bilgisayarda aynı film: iki karakterli, 904 karelik bir dans sahnesi. Süre, programın açılışından sessiz video hazır olana kadar; hareket hesabı da içinde.
İlk çubuk three.js'in kendi hızı değil, bizim hiç optimize etmeden yazdığımız ilk yöntem. Eski sürüm yayımlanmadı; bu depodaki yenisi.

## Bu motorla neler yapıldı?

Yeni filmlerimiz [harbyman kanalında](https://www.youtube.com/@harbymanltd).

Sen de bir şey yaptıysan [linkini buraya bırak](https://github.com/harbyman/HarbyEngine/issues), listeye ekleyelim.

## Kurulum

Önce iki program: [Node.js](https://nodejs.org) 22.15 ya da yenisi ve [FFmpeg](https://ffmpeg.org).

| Sistem | FFmpeg |
|---|---|
| Windows | `winget install Gyan.FFmpeg`, sonra yeni bir terminal aç |
| macOS | `brew install ffmpeg-full`, sonra `export PATH="$(brew --prefix ffmpeg-full)/bin:$PATH"` (sade `ffmpeg` paketinde yazı basan parçalar yok) |
| Linux | `sudo apt install ffmpeg` |

Sonra motoru indir. Git yoksa GitHub sayfasındaki **Code > Download ZIP** ile inen dosyayı aç, o klasörde `npm install`dan başla:

```
git clone https://github.com/harbyman/HarbyEngine.git
cd HarbyEngine
npm install
npm run tarayici
npm run kontrol
```

`tarayici`, çizimi yapan penceresiz Chromium'u bu klasörün içine indirir (yaklaşık 110 MB). `kontrol` her şeyin yerinde olup olmadığına bakar, eksik olanın nasıl kurulacağını söyler.

- Windows'ta `npm.ps1 cannot be loaded` hatası alırsan `npm` yerine `npm.cmd` yaz.
- Linux'ta tarayıcı açılmazsa: `npx playwright install-deps chromium`. Dağıtımın kendi Node'u eski olabilir; `node -v` 22.15 ya da üstünü göstermeli.

## İlk film

```
node motor.mjs film ornek
```

12,5 saniyelik örnek film `filmler/ornek/cikti/ornek.mp4` olarak çıkar. GTX 1650 ile bir dakika civarı sürer.

Hazır hareketleri görmek için `node motor.mjs bak tarifler`: yürüyüp gelmek, oturup kalkmak, bardaktan içmek, iki kişi konuşmak, irkilmek, sır vermek. Kodları `filmler/tarifler/oyun.js`'te, kopyalayıp kullanman için yazıldı.

![Hazır hareketlerden altı kare](belgeler/tarifler.jpg)

### Kod bilmiyorsan

Bu klasörü Claude Code, Codex ya da dosyalarını okuyup komut çalıştırabilen başka bir yapay zekâ aracıyla aç ve ne istediğini söyle:

> Bu motorla 12 saniyelik bir video yapalım.

İçinde onun için yazılmış bir rehber var (`AGENTS.md`) ve dört beceri: fikri seninle bulmak, sahneyi kurmak, akışı yazmak, çıkanı izleyip düzeltmek. Kurulumu da ona yaptırabilirsin.

### Kendi filmini açmak

```
node motor.mjs yeni ilkfilm
node motor.mjs bak ilkfilm
node motor.mjs film ilkfilm
```

`yeni` şablonu kopyalar: bir karakter, bir oda, üç saniye. `bak` hareketi ekran kartı kullanmadan birkaç saniyede gösterir (`filmler/ilkfilm/cikti/bak/merhaba.jpg`); oyunu ve kadrajı burada düzeltirsin. `film` baştan sona çeker, yalnız değişen planı yeniden yapar.

Bir filmin dosyaları:

| Dosya | İçinde | İlk değiştireceğin yer |
|---|---|---|
| `yazi.js` | ekrandaki yazılar | `ust`: üst başlık |
| `vo/lines.json` | senaryo | `script`: söylenen söz. Sonra `node tools/mirilti.mjs ilkfilm --yaz` |
| `satirlar.js` | hangi söz ne zaman | `bas`: başladığı saniye |
| `film.js` | adı, ölçüsü, planları | `['merhaba', 90]`: planın uzunluğu, 30 kare 1 saniye |
| `oyun.js` | kim ne yapar, kamera nerede | `GOR` ve `EL`: kamerayı gördüğü ve elini kaldırdığı an |
| `sahne.js` | oda, ışık, eşya | `ISIK` |
| `ses.mjs` | müzik, efekt, sözlerin sesi | `kanallar` |

Söz filmden uzunsa `bak` söyler: planı uzat ya da `bas`'ı öne al.

### Oyun nasıl yazılır

`oyun.js`'te her satır "ne zaman, ne, ne kadar sürede" der:

```js
const GOR = 0.62, EL = 0.95;                                  // kamerayı gördüğü an, elini kaldırdığı an (saniye)

eyes:  [[-1, 'pencere'], [GOR, 'cam', 0.06]],                 // pencereye bakıyor; gözleri kameraya döner
aim:   [[-1, 'pencere'], [GOR + 0.08, 'cam', 0.38]],          // başı biraz sonra ve daha yavaş gelir
hands: { right: [{ t: -1, s: 'soft', at: hang }, { t: EL, d: 0.52, s: 'open', at: salla(EL + 0.50) }] },
mood:  [[-1, 'dalgin'], [GOR + 0.04, 'gordu', 0.12], [GOR + 0.48, 'sicak', 0.35]],
```

Bir tepkinin gözü, başı, bedeni (`body`), yüzü ve eli ayrı anahtarlardır; hepsi aynı ana bağlı yazılırsa tek sayıyı değiştirmek tepkinin bütününü kaydırır.

Aradaki hareketi beden kendisi bulur: göz başı, baş göğsü, göğüs kalçayı çeker, basan ayak yerinden oynamaz. Motor eklemleri insanın yapabileceği sınırlarda tutmaya, eli bedenin dışından dolaştırmaya çalışır; kaçanı denetim yakalar ve söyler. Bütün alanlar `1-oyun/cekirdek/nota.js`'in başında, çalışan örnekleri `sablon/oyun.js` ve `filmler/ornek/oyun.js`'te. Yürüyüş `1-oyun/cekirdek/yuruyus.js`'te.

### Görünüş

Yeni film çizim stiliyle açılır: iki tonlu ışık, boyalı kumaş, kalem gibi dış çizgi, yağlı boya oda. Seçen satır `film.js`'te `gorunum: 'cizim'`; satırı silersen gölgeli üç boyutlu görünüşe döner. Bir karedeki farkı görmek için:

```
node 4-cizim/cek.mjs filmler/ilkfilm --foto 1.5 --gorunum yeni
```

Resim `filmler/ilkfilm/cikti/gorunum/foto/` altına düşer, filmin kendisi değişmez. Parçaları tek tek açmak için liste `4-cizim/gorunum.js`'te.

![Solda üç boyutlu görünüş, ortada çizim stili, sağda pencereli oda](belgeler/gorunus.jpg)

Sağdaki oda hazır bir tarif: güneş huzmesi, havada uçuşan toz, yerden seken ışık, aşınmış köşeler. Denemek için `filmler/tarifler/pencere.js`'i filminin klasörüne `sahne.js` adıyla kopyala.

### Yorum kartı

Bir izleyici yorumuna cevap veriyorsan, üst başlığın yerine yorumu koy. `yazi.js`'te:

```js
kart: [{ t0: 0.4, t1: 3, ad: 'ece', metin: 'Çok güzel olmuş, devamı ne zaman?', begeni: 12 }],
```

`t0` ve `t1` göründüğü saniyelerdir. Öteki alanlar `4-cizim/kart.js`'in başında.

## Kendi karakterini koy

Önce yanında gelen ikinci karakterle dene: `filmler/ornek/oyun.js`'te `ORNEK` yerine `ORNEK2` yaz, sonra `node motor.mjs film ornek`. Aynı film, başka oyuncu:

![Aynı film, ikinci karakterle](belgeler/ornek2.jpg)

Seninki de aynı yoldan girer:

1. Karakterini **VRM 1.0** olarak hazırla. En kolay yol [VRoid Studio](https://vroid.com/en/studio): ücretsizdir, dışa aktarırken VRM 1.0 seçilir.
2. Dosyayı `models/` klasörüne koy: `models/KARAKTERIM.vrm`
3. Motorun onu nasıl gördüğüne bak:

   ```
   node motor.mjs karakter KARAKTERIM
   ```

   Bedenini ölçer, yüzünde hangi ifadelerin olduğunu, malzemelerinin ne sayıldığını yazar. Filmi etkileyecek bir eksik varsa söyler.
4. Filminin `oyun.js`'inde adını değiştir:

   ```js
   export const OYUNCU = { ada: { model: 'KARAKTERIM' } };
   ```
5. `node motor.mjs bak ilkfilm`, beğenince `node motor.mjs film ilkfilm`.

Örnek filmin ve şablonun oyunu karakterin ölçülmüş boyuna göre yazıldı; kısa ya da uzun karakter de aynı oyunu oynar.

Bir şey yanlış görünürse modelin yanına aynı adla bir ayar dosyası koy, yalnız gerekeni yaz:

```json
{
  "topuk": 0.47,
  "malzeme": [["Kemer", { "tur": "metal" }]],
  "yay": [["Skirt", { "stiffness": 4, "dragForce": 0.6 }]]
}
```

`topuk` topuklu ayakkabının açısıdır (yazılmazsa ölçülür), `malzeme` ada göre kumaş, deri, metal seçer, `yay` saçın ve eteğin sertliğidir. VRoid eteği eğilirken, çömelirken ve kalkarken bacakla birlikte hareket eder; bir karakterde istemezsen `"etek": false`. Yüzün önüne düşen uzun saç için `"tara": "hair"`. Alanların hepsi `1-oyun/karakter.mjs`'in başında.

Başkasının yaptığı bir karakteri kullanmadan önce lisansına bak; `karakter` komutu dosyanın içinde yazan izinleri de gösterir.

## Ses

Karakterler üç yoldan konuşur. Üçünde de senaryo filmin `vo/lines.json` dosyasındadır: `id` kaydın adı, `who` konuşan karakter, `script` söz ve altyazısı, `ad` o sözün filmdeki adı. `mirilti` mırıltının perdesini ve hızını, `tts` yapay sese verilecek metni tutar; kullanmıyorsan boş ver. Yeni bir sözü filme koymak için adını `satirlar.js`'e yazarsın; ağız hareketi ve altyazı kendiliğinden gelir:

```js
export const SATIRLAR = {
  merhaba: { ...SOZ.merhaba, bas: 1.12 },      // bas: filmde başladığı saniye
};
```

**Mırıltı.** Kurulum istemez. Karakter, oyunlardaki minik karakterler gibi cıvıldar: söz anlaşılmaz ama cümlenin ezgisi durur. Örnek filmdeki ses bu:

```
node tools/mirilti.mjs ilkfilm --yaz
```

**Kendi sesin.** Kaydı `filmler/ilkfilm/vo/takes/ADA_t1.wav` olarak koy; `takes` klasörünü sen açarsın (mp3 ve m4a da olur; `ADA`, `lines.json`'daki `id`). Python 3 gerekir; paketler sanal ortamdaysa onun Python'unun yolunu `MOTOR_PY` ortam değişkenine yaz:

```
pip install numpy faster-whisper
node motor.mjs soz ilkfilm
```

`soz` kaydı satırlara keser, kelimelerin zamanını bulur, duyduğunu senaryoyla karşılaştırır ve `satirlar.js`'e yapıştıracağın satırları yazar. Bilgisayarında çalışır, ses hiçbir yere gitmez. İlk seferde konuşma modeli iner (yaklaşık 1,5 GB).

**Yapay ses (isteğe bağlı).** ElevenLabs hesabın varsa `tools/seslendir.mjs` senaryoyu okutur. Anahtarı `ELEVENLABS_API_KEY` ortam değişkeninden alır, ücreti senin hesabındandır. Kimin hangi sesle konuşacağını bu klasöre koyacağın `sesler.json` söyler: `{ "ADA": { "id": "<ElevenLabs ses kimliği>" } }`. Dil Türkçe sayılır; başka dil için `SOZ_DIL=en`. Hiçbir şey göndermeyen `--dene` ile ne kadar harf tutacağına bak:

```
node tools/seslendir.mjs ilkfilm --dene
```

Bir sözü filmde kaydırmak için `satirlar.js`'te yalnız `bas` değişir; ağız, ses ve altyazı birlikte kayar.

## Komutlar

| Komut | Ne yapar |
|---|---|
| `node motor.mjs yeni <ad>` | şablondan yeni film açar |
| `node motor.mjs bak <ad> [plan]` | kartsız önizleme; `--video` bütün filmi sesiyle verir |
| `node motor.mjs hesap <ad>` | hareketi hesaplar ve denetler, çizmez |
| `node motor.mjs film <ad>` | baştan sona; `--taslak` yarı boyda, sessiz, hızlı deneme (`cikti/<ad>_taslak.mp4`) |
| `node motor.mjs soz <ad>` | seslendirilmiş sözleri filme alır |
| `node motor.mjs yan <ad>` | referans aldığın kliple yan yana koyar (`orijinal/klip.mp4`) |
| `node motor.mjs teslim <ad>` | bitmiş dosyayı ölçer; geçerse `releases/` altına kopyalar |
| `node motor.mjs karakter <AD>` | bir modeli motorun gözünden anlatır |
| `node motor.mjs durum <ad>` | hangi plan güncel, hangisi neden değil |

`teslim` şunları bitmiş videoda arar: başlık ve altyazı ekranda mı, hareket denetimden geçti mi, kamera titriyor mu, siyah ya da donuk kare var mı, ses düzeyi doğru mu (−16 LUFS). Bilerek bıraktığın şeyi `film.js`'e nedeniyle yazarsın.

## Nasıl çalışır

Beş aşama sırayla koşar ve birbirleriyle yalnız dosya üzerinden konuşur. Biçimi [KAYIT.md](KAYIT.md)'de, ses alanları [5-ses/SES.md](5-ses/SES.md)'de.

| Aşama | Ne yapar | Nerede |
|---|---|---|
| `1-oyun` | notadan bedene, ellere, yüze, kameraya | Node |
| `2-fizik` | saç ve kumaş | Node |
| `3-denetim` | ışınlanan dirsek ya da bedene giren el varsa çekimi durdurur, titreyen kamerada uyarır; kartsız önizleme | Node |
| `4-cizim` | three.js ile ışık, gölge, hareket bulanıklığı, alan derinliği | Chromium, ekran kartı |
| `5-ses` | karıştırma, birleştirme, son denetim | FFmpeg |

Ölçülen süreler (GTX 1650, 4 GB): 3 saniyelik şablon 15 sn, 12,5 saniyelik örnek 40-75 sn (boş belleğe göre), iki kişilik 30 saniyelik bir film yaklaşık 1,5 dakika.

## Bilmen gerekenler

- Windows 11, Node 24 ve NVIDIA kartla sınandı. macOS, Linux, AMD ve Intel kartlar denenmedi; sorun çıkarsa issue açabilirsin.
- NVIDIA kart varsa video kartta kodlanır, yoksa FFmpeg'in kendi kodlayıcısı devreye girer.
- Çizim en az 2,6 GB boş bellek ister. Yoksa 10 dakikaya kadar bekler, açık programları kapatırsan hemen başlar; açılmazsa hata verip durur. Dörtten çok karakterin aynı planda olduğu filmler yavaşlar.
- Dosya adları, komutlar ve hata mesajları Türkçe. İngilizce README'de karşılıkları var.

## Bilinen sorunlar

- **Tek plan içinde kamera kesmesi.** Titreme denetimi kesmeyi sarsıntı sanabilir, `teslim` de bu yüzden geçmez. Kesmeden sonrasını `film.js`'te ayrı plan olarak yaz.
- **Derin oturuşta etek.** Dizler göğse yaklaşınca VRoid eteğinin önü iki bacağın arasında toplanabilir. Oturağı yükselt, kadrajı yandan al ya da o karakterde `"etek": false` dene.
- **Yarı saydam ve ıslak karakter yok.** Hayalet gibi solan ya da yağmurda ıslanan bir karakter istenirse çekim durur ve nedenini yazar.
- **VRoid Studio dışında yapılmış karakterler denenmedi.** Yüz hareketleri modelin kendi VRM ifadelerine çevrilir, ince mimikler kaybolabilir. Önce `node motor.mjs karakter <AD>` ile bak.

## Lisans

Kod MIT lisansıyla paylaşılıyor ([LICENSE](LICENSE)). Sahibi [harbyman](https://github.com/harbyman). Örnek karakterlerin lisansı ayrıdır: ikisi de VRM Public License 1.0 ile gelir, izinleri dosyalarının içinde yazar. `ORNEK`'i biz yaptık; onu `tools/karakter_uret.mjs` üretir, renklerini ve ölçülerini orada değiştirebilirsin. `ORNEK2` pixiv'in örnek modelidir. Kullanılan başka projeler ve yazı tipleri: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
