// kilit.js: elin ucu dünyadaki bir çizgiyi şaşmadan izlesin: cama yazmak, tuşa basmak, masaya dokunmak.
// Bilek insan sınırına dayanınca parmağın ucu hedeften kayar.  Burada çözülmüş pozda sapma ölçülür, elin hedefi o kadar geri itilir ve yeniden çözülür.
//   const iz = t => (t > 1.2 && t < 3 ? [0.1 * t, 1.35, 0.4] : null);        // ucun yeri, planın saatiyle; null: el serbest
//   const ada = ucKilidi(duz => oynat('ada', nota({ ..., hands: { right: [ ..., { t: 1.0, d: 0.3, s: 'point', at: c => { const p = iz(Math.min(3, Math.max(1.2, c.t))) , e = duz(c.t); return c.W(p.map((v, k) => v + e[k]), [0, 0.3, 0.9], [0, -0.9, 0.4], { a: 'tip', lag: 0 }); } } ] } }), DURUS, YUZ), { sure, temas }), { iz, sure });
//   uc: 'righttip' 'lefttip' (işaret parmağı) · 'rightpalm' 'leftpalm'      yeter: bu kadar metre sapma yeterli
const HZ = 60,
  ON = 1;

export function ucKilidi(coz, { iz, sure, uc = 'righttip', tur = 5, yeter = 0.0012 }) {
  const N = Math.ceil((sure + ON) * HZ) + 2,
    an = i => i / HZ - ON,
    E = Array.from({ length: N }, () => [0, 0, 0]),
    kilitli = [];
  const duz = t => {
    const x = Math.max(0, Math.min(N - 1, (t + ON) * HZ)),
      i = Math.min(N - 2, Math.floor(x)),
      u = x - i;
    return E[i].map((a, k) => a + (E[i + 1][k] - a) * u);
  };
  for (let i = 0; i < N; i++) {
    const h = iz(an(i));
    if (h) kilitli.push([i, h]);
  }
  let o = coz(duz);
  if (!kilitli.length) return o;
  if (!o.bilgi(an(kilitli[0][0])).uc[uc])
    throw new Error(`ucKilidi: '${uc}' diye bir uç yok (olanlar: ${Object.keys(o.bilgi(0).uc).join(' ')})`);
  for (let n = 0; n < tur; n++) {
    let en = 0;
    for (const [i, h] of kilitli) {
      const p = o.bilgi(an(i)).uc[uc],
        e = [h[0] - p.x, h[1] - p.y, h[2] - p.z];
      en = Math.max(en, Math.hypot(...e));
      E[i] = E[i].map((a, k) => a + 0.9 * e[k]);
    }
    // serbest anlarda düzeltme birden kesilmesin: baş ve sonda en yakın kilitli an, aradaki boşlukta ikisinin arası
    const ilk = kilitli[0][0],
      son = kilitli.at(-1)[0];
    for (let i = 0; i < ilk; i++) E[i] = E[ilk];
    for (let i = son + 1; i < N; i++) E[i] = E[son];
    for (let q = 1; q < kilitli.length; q++) {
      const a = kilitli[q - 1][0],
        b = kilitli[q][0];
      for (let i = a + 1; i < b; i++) E[i] = E[a].map((v, k) => v + ((E[b][k] - v) * (i - a)) / (b - a));
    }
    if (en < yeter) break;
    o = coz(duz);
  }
  return o;
}
