// yazi.js: üst başlık her planda değişir: [{ t0, t1, metin }]
import { FILM } from './film.js';
import { SATIRLAR } from './satirlar.js';

const AD = { gel: 'Yürüyüp gelmek', otur: 'Oturup kalkmak', bardak: 'Bardaktan içmek', iki: 'İki kişi konuşmak', irkil: 'İrkilmek', yaklas: 'Sır vermek' };
export const YAZI = { ust: FILM.planlar.map(p => ({ t0: p.t0, t1: p.t0 + p.sure, metin: AD[p.ad] })), satirlar: SATIRLAR };
