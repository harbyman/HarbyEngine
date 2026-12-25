// sigar.mjs: sözler filme sığıyor mu.  Sığmayan sözü ses aşaması da reddeder, ama o çekimden sonradır; burada önceden ve ne yapılacağıyla söylenir.
//   sigmayan(klasör) -> ["'merhaba' sözü 3,23. saniyede bitiyor ...", ...]      önizleme, mirilti.mjs ve çekim öncesi sınama sorar
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const tr = x => x.toFixed(2).replace('.', ',');
export async function sigmayan(klasor) {
  const al = async f => await import(`${pathToFileURL(path.join(klasor, f)).href}?s=${fs.statSync(path.join(klasor, f)).mtimeMs}`);
  if (!fs.existsSync(path.join(klasor, 'satirlar.js'))) return [];
  const { FILM } = await al('film.js'),
    { SATIRLAR = {} } = await al('satirlar.js'),
    p = FILM.planlar.at(-1),
    son = p.t0 + p.sure,
    fps = FILM.fps ?? 30;
  return Object.entries(SATIRLAR)
    .map(([ad, s]) => [ad, s, s.kes ?? s.bas + s.sure])
    .filter(([, , b]) => b > son + 1e-3)
    .map(
      ([ad, s, b]) =>
        `'${ad}' sözü ${tr(b)}. saniyede bitiyor, film ${tr(son)} sn.  film.js'te '${p.ad}' planını en az ${Math.ceil((b - p.t0) * fps)} kareye uzat${son - s.sure > 0 ? ` ya da satirlar.js'te bas'ı en çok ${(Math.floor((son - s.sure) * 100) / 100).toFixed(2)} yap` : ''}`,
    );
}
