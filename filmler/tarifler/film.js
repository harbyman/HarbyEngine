// Hazır hareketler defteri: her plan bir tarif.      node motor.mjs bak tarifler      tek tarif: node motor.mjs bak tarifler otur
//   gel     yürüyüp gelir, seni görür, el sallar          otur    oturuyor, aklına bir şey gelir, kalkar
//   bardak  elindeki bardaktan içer, yüzü değişir         iki     iki kişi: söyleyen ve dinleyen
//   irkil   bir ses duyar, sıçrar, toparlanır             yaklas  kameraya eğilir, sır verir
const FPS = 30, sirala = L => { let kare = 0; return L.map(([ad, n, ek]) => { const p = { ad, t0: kare / FPS, sure: n / FPS, ...ek }; kare += n; return p; }); };

export const FILM = {
  ad: 'tarifler', en: 1080, boy: 1920, fps: FPS, yazi: 'yazi.js',
  planlar: sirala([
    ['gel', 102],
    ['otur', 96],
    ['bardak', 105],
    ['iki', 135],
    ['irkil', 96],
    ['yaklas', 108],
  ]),
};
