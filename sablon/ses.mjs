// ses.mjs: filmin sesi (5. aşama okur).  Alanların hepsi: 5-ses/SES.md
//   bas: filmde başladığı an    kazanc: dB ya da [[an, dB], ...]    fade: [giriş, çıkış]    vur: aynı sesi birçok anda çalar    kis: { kim: sozAdlari(SATIRLAR), dB: -8 } söz varken kısılır
import { sozKanallari } from '../../5-ses/soz.mjs';
import { SATIRLAR } from './satirlar.js';

export const SES = {
  hedef: { lufs: -16, tepe: -2 },
  kanallar: [
    ...sozKanallari(SATIRLAR),
    // { ad: 'müzik', dosya: 'ses/muzik.mp3', kazanc: -20, fade: [0.5, 1.0], kis: { kim: sozAdlari(SATIRLAR), dB: -8 } },      (sozAdlari da 5-ses/soz.mjs'ten)
  ],
};
