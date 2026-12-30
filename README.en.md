# HarbyEngine

*[Türkçe](README.md)*

You write your film as code: where each character looks, where the hands go, what they say, where the camera stands. The engine works out the movement, swings hair and cloth, catches mistakes, renders on your graphics card, mixes the sound and leaves you a finished mp4. Characters are VRM models, so anything you make in VRoid Studio can act right away.

![Five frames from the sample film](belgeler/ornek.jpg)

There are no stock animations and no timeline editor. Movement comes from a handful of keys in a text file.

## How fast is it?

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="belgeler/hiz.en.koyu.png">
  <img src="belgeler/hiz.en.png" width="800" alt="Time to render a 30-second film. Unoptimized Three.js: 8 minutes 25 seconds. Old Harby Engine: 3 minutes 59 seconds. New Harby Engine: 1 minute 23 seconds.">
</picture>

The same film on the same computer: a 904-frame dance scene with two characters. The time runs from starting the program to a finished silent video, including the movement.
The first bar is not the speed of three.js itself; it is the first method we wrote, with no optimization at all. The old version was never published; the new one is what you find here.

The engine was written in Turkish: commands, file names and messages are Turkish. You only need a few of them; the [messages](#messages-you-will-see) and the [glossary](#glossary) are translated below.

## Made with this engine

Our new films are on the [harbyman channel](https://www.youtube.com/@harbymanltd).

Made something yourself? [Leave a link here](https://github.com/harbyman/HarbyEngine/issues) and we will add it to the list.

## Install

First, two programs: [Node.js](https://nodejs.org) 22.15 or newer, and [FFmpeg](https://ffmpeg.org).

| System | FFmpeg |
|---|---|
| Windows | `winget install Gyan.FFmpeg`, then open a new terminal |
| macOS | `brew install ffmpeg-full`, then `export PATH="$(brew --prefix ffmpeg-full)/bin:$PATH"` (the plain `ffmpeg` package cannot draw text) |
| Linux | `sudo apt install ffmpeg` |

Then get the engine. Without git, use **Code > Download ZIP** on the GitHub page, unpack it and start from `npm install` in that folder:

```
git clone https://github.com/harbyman/HarbyEngine.git
cd HarbyEngine
npm install
npm run tarayici
npm run kontrol
```

`tarayici` ("browser") downloads the headless Chromium that does the rendering into this folder (about 110 MB). `kontrol` ("check") looks for everything the engine needs and tells you how to install what is missing; it answers in English unless your system is set to Turkish.

- On Windows, if you see `npm.ps1 cannot be loaded`, type `npm.cmd` instead of `npm`.
- On Linux, if the browser does not start: `npx playwright install-deps chromium`. The Node that comes with your distribution may be too old; `node -v` should show 22.15 or newer.

## Your first film

```
node motor.mjs film ornek
```

This renders the 12.5 second sample film to `filmler/ornek/cikti/ornek.mp4`. It takes about a minute on a GTX 1650.

To see the ready-made movements, run `node motor.mjs bak tarifler`: walking in, sitting and standing up, drinking from a cup, two people talking, being startled, sharing a secret. Their code is in `filmler/tarifler/oyun.js`, written to be copied.

![Six frames from the ready-made movements](belgeler/tarifler.jpg)

### If you don't write code

Open this folder with Claude Code, Codex or any other AI tool that can read your files and run commands, and say what you want:

> Let's make a 12-second video with this engine.

Inside there is a guide written for it (`AGENTS.md`) and four skills: finding the idea with you, building the scene, writing the flow, watching the result and fixing it. The guide is in Turkish like the rest of the engine; your assistant will still talk to you in your language. It can do the installation too.

### Starting your own film

```
node motor.mjs yeni myfilm
node motor.mjs bak myfilm
node motor.mjs film myfilm
```

`yeni` ("new") copies the template: one character, one room, three seconds. `bak` ("look") previews the movement in a few seconds without the graphics card (`filmler/myfilm/cikti/bak/merhaba.jpg`); this is where you fix acting and framing. `film` renders everything, and next time only the shots that changed.

The files of a film:

| File | What it holds | What to change first |
|---|---|---|
| `yazi.js` | on-screen text | `ust`: the title at the top |
| `vo/lines.json` | the script | `script`: what is said. Then run `node tools/mirilti.mjs myfilm --yaz` |
| `satirlar.js` | which line comes when | `bas`: the second it starts |
| `film.js` | name, size, shots | `['merhaba', 90]`: length of the shot, 30 frames are 1 second |
| `oyun.js` | who does what, where the camera is | `GOR` and `EL`: when she notices the camera, when she raises her hand |
| `sahne.js` | room, light, props | `ISIK`: the light |
| `ses.mjs` | music, effects, voices | `kanallar`: the channels |

If a line is longer than the film, `bak` says so (`! 'merhaba' sözü ...`): make the shot longer or start the line earlier.

### Writing the acting

Every entry in `oyun.js` says "when, what, how fast":

```js
const GOR = 0.62, EL = 0.95;                                  // when she notices the camera, when she raises her hand (seconds)

eyes:  [[-1, 'pencere'], [GOR, 'cam', 0.06]],                 // looking at the window (pencere); the eyes go to the camera
aim:   [[-1, 'pencere'], [GOR + 0.08, 'cam', 0.38]],          // the head follows a little later, and slower
hands: { right: [{ t: -1, s: 'soft', at: hang }, { t: EL, d: 0.52, s: 'open', at: salla(EL + 0.50) }] },
mood:  [[-1, 'dalgin'], [GOR + 0.04, 'gordu', 0.12], [GOR + 0.48, 'sicak', 0.35]],
```

The eyes, head, body (`body`), face and hand of one reaction are separate keys. Written relative to the same moment, one number moves the whole reaction.

The body finds the movement in between: eyes lead the head, the head leads the chest, the chest leads the hips, and a planted foot stays planted. The engine tries to keep joints within what a person can do and to steer hands around the body; the movement check catches what slips through and tells you. All fields are described at the top of `1-oyun/cekirdek/nota.js`; working examples are `sablon/oyun.js` and `filmler/ornek/oyun.js`. Walking is in `1-oyun/cekirdek/yuruyus.js`.

### The look

A new film starts in the drawn style: two-tone light, painted cloth, pen-like outlines and an oil-painted room. The line that picks it is `gorunum: 'cizim'` in `film.js`; delete it to get the shaded 3D look. To compare the two on one frame:

```
node 4-cizim/cek.mjs filmler/myfilm --foto 1.5 --gorunum yeni
```

The picture lands in `filmler/myfilm/cikti/gorunum/foto/`; the film itself does not change. The parts can be switched one by one, the list is in `4-cizim/gorunum.js`.

![Left: the 3D look. Middle: the drawn style. Right: the room with a window](belgeler/gorunus.jpg)

The room on the right is a ready recipe: a sunbeam, dust in the air, light bouncing off the floor, worn edges. To try it, copy `filmler/tarifler/pencere.js` into your film's folder as `sahne.js`.

### Comment card

When you answer a viewer's comment, show it in place of the title. In `yazi.js`:

```js
kart: [{ t0: 0.4, t1: 3, ad: 'ece', metin: 'Loved it, when is the next one?', begeni: 12 }],
```

`t0` and `t1` are the seconds it is on screen, `ad` is the name, `metin` the comment, `begeni` the likes. The other fields are at the top of `4-cizim/kart.js`.

## Use your own character

Try the second character that comes along first: in `filmler/ornek/oyun.js` write `ORNEK2` instead of `ORNEK`, then run `node motor.mjs film ornek`. Same film, different actor:

![The same film with the second character](belgeler/ornek2.jpg)

Your own goes in the same way:

1. Prepare your character as **VRM 1.0**. The easiest way is [VRoid Studio](https://vroid.com/en/studio), which is free; choose VRM 1.0 when exporting.
2. Put the file into `models/`, for example `models/MYCHARACTER.vrm`
3. See how the engine understands it:

   ```
   node motor.mjs karakter MYCHARACTER
   ```

   It measures the body, lists the facial expressions and what each material is taken for, and tells you if something is missing that will show in a film.
4. Change the name in your film's `oyun.js`:

   ```js
   export const OYUNCU = { ada: { model: 'MYCHARACTER' } };
   ```
5. Run `node motor.mjs bak myfilm`, and `node motor.mjs film myfilm` when you like it.

The acting in the sample and the template is written relative to the character's measured height, so short and tall characters can play the same scene.

If something looks wrong, put a settings file with the same name next to the model and write only what you need:

```json
{
  "topuk": 0.47,
  "malzeme": [["Belt", { "tur": "metal" }]],
  "yay": [["Skirt", { "stiffness": 4, "dragForce": 0.6 }]]
}
```

`topuk` is the angle of a high heel (measured if you leave it out), `malzeme` picks cloth, leather or metal by material name, `yay` is the stiffness of hair and skirt. A VRoid skirt moves with the legs when the character bends, crouches or stands up; `"etek": false` turns that off for one character. For long hair that falls over the face, use `"tara": "hair"`. All fields are listed at the top of `1-oyun/karakter.mjs`.

Before you use a character made by someone else, check its license; the `karakter` command also shows the permissions stored in the file.

## Sound

Characters can speak in three ways. In all of them the script is the film's `vo/lines.json`: `id` names the recording, `who` is the character speaking, `script` is the line and its caption, `ad` is the line's name in the film. `mirilti` holds the pitch and speed of the babble and `tts` the text for a synthetic voice; ignore what you do not use. To place a new line, write its name into `satirlar.js`; lip movement and captions follow by themselves:

```js
export const SATIRLAR = {
  merhaba: { ...SOZ.merhaba, bas: 1.12 },      // bas: the second it starts in the film
};
```

**Babble.** Needs nothing installed. The character chirps like the little people in games: you cannot make out the words, but the melody of the sentence is there. This is the voice in the sample film:

```
node tools/mirilti.mjs myfilm --yaz
```

**Your own voice.** Save the recording as `filmler/myfilm/vo/takes/ADA_t1.wav`; you create the `takes` folder yourself (mp3 and m4a work too; `ADA` is the `id` in `lines.json`). This needs Python 3; if the packages live in a virtual environment, put the path of its Python into the `MOTOR_PY` environment variable:

```
pip install numpy faster-whisper
node motor.mjs soz myfilm
```

`soz` cuts the recording into lines, finds the time of each word, compares what it heard with your script and prints the entries to paste into `satirlar.js`. It runs on your computer and sends the audio nowhere. The first run downloads a speech model (about 1.5 GB). The default language is Turkish: set the environment variable `SOZ_DIL=en` for English.

**Synthetic voice (optional).** If you have an ElevenLabs account, `tools/seslendir.mjs` can read the script. It takes the key from the `ELEVENLABS_API_KEY` environment variable and uses your own credits. A file named `sesler.json` in this folder says who speaks with which voice: `{ "ADA": { "id": "<ElevenLabs voice id>" } }`. The language is Turkish unless you set `SOZ_DIL=en`. Run it with `--dene`, which sends nothing, first to see how many characters it would use:

```
node tools/seslendir.mjs myfilm --dene
```

To move a line in time, change only its `bas` in `satirlar.js`; lips, sound and caption move together.

## Commands

| Command | What it does |
|---|---|
| `node motor.mjs yeni <name>` | starts a new film from the template |
| `node motor.mjs bak <name> [shot]` | preview without the graphics card; `--video` gives the whole film with sound |
| `node motor.mjs hesap <name>` | computes and checks the movement, renders nothing |
| `node motor.mjs film <name>` | everything; `--taslak` is a fast draft, half size and silent (`cikti/<name>_taslak.mp4`) |
| `node motor.mjs soz <name>` | brings recorded lines into the film |
| `node motor.mjs yan <name>` | side by side with a reference clip (`orijinal/klip.mp4`) |
| `node motor.mjs teslim <name>` | measures the finished file; if it passes, copies it to `releases/` |
| `node motor.mjs karakter <NAME>` | describes a model as the engine sees it |
| `node motor.mjs durum <name>` | which shots are up to date, and why the others are not |

`teslim` checks the finished video: are the title and captions on screen, did the movement pass its checks, does the camera shake, are there black or frozen frames, is the loudness right (−16 LUFS). If you leave something out on purpose, write the reason in `film.js`.

## How it works

Five stages run in order and talk to each other only through files. The format is in [KAYIT.md](KAYIT.md), the sound fields are in [5-ses/SES.md](5-ses/SES.md) (both in Turkish).

| Stage | What it does | Where |
|---|---|---|
| `1-oyun` | from written acting to body, hands, face and camera | Node |
| `2-fizik` | hair and cloth | Node |
| `3-denetim` | stops the render if an elbow jumps or a hand enters the body, warns if the camera shakes; also the preview | Node |
| `4-cizim` | light, shadow, motion blur and depth of field with three.js | Chromium, graphics card |
| `5-ses` | mixing, joining, final check | FFmpeg |

Measured on a GTX 1650 (4 GB): the 3 second template takes 15 s, the 12.5 second sample 40 to 75 s (depending on free memory), a 30 second film with two characters about a minute and a half.

## Good to know

- Tested on Windows 11 with Node 24 and an NVIDIA card. macOS, Linux, AMD and Intel cards have not been tried; please open an issue if something breaks.
- With an NVIDIA card the video is encoded on the card; otherwise FFmpeg's software encoder takes over.
- Rendering needs at least 2.6 GB of free memory. Without it the engine waits up to 10 minutes and starts as soon as you close other programs; after that it stops with an error. Films with more than four characters in one shot get slow.

## Known issues

- **A camera cut inside one shot.** The shake check can take the cut for a camera shake, and then `teslim` does not pass. Write what comes after the cut as a separate shot in `film.js`.
- **Skirts in a deep sit.** When the knees come close to the chest, the front of a VRoid skirt can bunch up between the legs. Raise the seat, film from the side, or try `"etek": false` for that character.
- **No see-through or wet characters.** If a film asks for a character that fades like a ghost or gets wet in the rain, the render stops and says why.
- **Characters made outside VRoid Studio have not been tried.** Facial movement is mapped to the model's own VRM expressions, so fine expressions may be lost. Check with `node motor.mjs karakter <NAME>` first.

## Messages you will see

| Message | Meaning |
|---|---|
| `geçti`, `SONUÇ: GEÇTİ` | passed, result: passed |
| `KALDI`, `TESLİM EDİLMEDİ` | failed, not delivered; the lines with `✗` say why |
| `HATA: ...` | error; the text after it says what and where |
| `✗`, `dur` | the movement check stops the render |
| `·`, `uyarı`, `!` | warning, the film still renders |
| `not: ...`, `süzgeç N kol-karesi düzeltti` | for your information, nothing to do |
| `güncel, atlandı`, `değişmemiş` | up to date, skipped |
| `değişti: ...` | redone because this changed |
| `boş bellek ... bekleniyor` | waiting for free memory |
| `açılış`, `çizim`, `ses`, `toplam` | start-up, rendering, sound, total time |
| `TESLİM EDİLDİ: ...` | delivered; the path of the finished film |
| `lisans: ... herkes kullanabilir` | the model's license: everyone may use it (`yalnız yazarı kullanabilir`: only its author may) |

## Glossary

| Turkish | English | Turkish | English |
|---|---|---|---|
| `oyun` | acting | `yer`, `don` | position, rotation |
| `oyuncu` | actor | `hedef` | target (camera), goal |
| `sahne` | set | `sure` | duration |
| `satirlar` | lines | `bas`, `kes` | start time, cut time |
| `yazi`, `ust` | text, title at the top | `kazanc` | gain (dB) |
| `ses` | sound | `kis` | duck under another channel |
| `kare` | frame | `vur` | hits: play a sound at many times |
| `kayit` | the computed movement | `ana`, `on`, `kenar` | key, fill and rim light |
| `cikti` | output | `lambalar` | small lamps |
| `sablon` | template | `golge` | shadow |
| `filmler` | films | `netlik`, `aciklik` | focus, aperture |
| `yuz`, `mood` | face, expression | `kabul`, `neden` | accepted flaw, reason |
| `topuk`, `taban` | heel, sole | `yay` | spring |
| `malzeme`, `tur` | material, type | `ayakta`, `yuzBoyu` | standing hip height, face height |

## License

The code is shared under the MIT license ([LICENSE](LICENSE)). It belongs to [harbyman](https://github.com/harbyman). The sample characters are licensed separately: both come under the VRM Public License 1.0, with the permissions stored in the files. We made `ORNEK`; it is built by `tools/karakter_uret.mjs`, where you can change its colors and proportions. `ORNEK2` is a sample model by pixiv. Other projects and fonts used here: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
