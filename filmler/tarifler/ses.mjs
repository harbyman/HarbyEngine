// ses.mjs: yalnız sözler.  Alanlar: 5-ses/SES.md
import { sozKanallari } from '../../5-ses/soz.mjs';
import { SATIRLAR } from './satirlar.js';

export const SES = { hedef: { lufs: -16, tepe: -2 }, kanallar: [...sozKanallari(SATIRLAR)] };
