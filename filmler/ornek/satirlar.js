// satirlar.js: filmin sözleri.  Kelime zamanları veri/soz.json'da; bas: sözün filmde başladığı an (sn)
import SOZ from './veri/soz.json' with { type: 'json' };

export const SATIRLAR = {
  merhaba: { ...SOZ.merhaba, bas: 1.14 },
  burasi:  { ...SOZ.burasi, bas: 5.04 },
  acele:   { ...SOZ.acele, bas: 10.72 },
};
