// Örnek film: "Yerime kimi koyacaksın?"      node motor.mjs film ornek
//   Alanların açıklaması sablon/film.js'te.  Üç plan: selam (kendini tanıtır), yer (kenara çekilip yerini gösterir), acele (boş yere bakar, sessizce geri kayar)
const FPS = 30, sirala = L => { let kare = 0; return L.map(([ad, n, ek]) => { const p = { ad, t0: kare / FPS, sure: n / FPS, ...ek }; kare += n; return p; }); };

export const FILM = {
  ad: 'ornek', en: 1080, boy: 1920, fps: FPS, yazi: 'yazi.js', gorunum: 'cizim',
  kabul: [{ plan: 'acele', olcu: 'bos', neden: 'plan bilerek boş açılır, oyuncu sonra yandan başını uzatır' }],
  planlar: sirala([
    ['selam', 108],
    ['yer', 126],
    ['acele', 141],
  ]),
};
