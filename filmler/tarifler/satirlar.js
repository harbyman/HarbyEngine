// satirlar.js: iki tarifte söz var.  bas: filmde başladığı an; planın başına (t0) göre yazılınca plan uzayıp kısalınca söz yerinde kalır
import SOZ from './veri/soz.json' with { type: 'json' };
import { FILM } from './film.js';

const t0 = ad => FILM.planlar.find(p => p.ad === ad).t0;
export const SATIRLAR = {
  soru:  { ...SOZ.soru, bas: t0('iki') + 0.45 },
  neyi:  { ...SOZ.neyi, bas: t0('iki') + 2.05 },
  sir:   { ...SOZ.sir, bas: t0('yaklas') + 1.30 },
};
