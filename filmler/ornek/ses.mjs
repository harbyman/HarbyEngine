// ses.mjs: filmin sesi.  Sesler ses/ içinde; hepsi kodla üretildi: sözler tools/mirilti.mjs, müzik ve ayak sesi ses_uret.mjs.  Alanlar: 5-ses/SES.md
import { sozKanallari, sozAdlari } from '../../5-ses/soz.mjs';
import { SATIRLAR } from './satirlar.js';

export const SES = {
  hedef: { lufs: -16, tepe: -2 },
  kanallar: [
    ...sozKanallari(SATIRLAR),
    { ad: 'adım', dosya: 'ses/adim.wav', vur: [[4.06, -13], [4.34, -15], [4.60, -13], [4.88, -15], [10.02, -15], [10.28, -14], [10.46, -16], [10.64, -15]].map(([t, kazanc]) => ({ t, kazanc })) },      // ayakların yere değdiği anlar (oyun.js)
    { ad: 'müzik', dosya: 'ses/muzik.wav', kazanc: -9, kis: { kim: sozAdlari(SATIRLAR), dB: -7 } },
  ],
};
