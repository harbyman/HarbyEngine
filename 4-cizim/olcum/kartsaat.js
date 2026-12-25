// kartsaat.js: bir karenin geçiş geçiş dökümü.  Her renderer.render çağrısı hedefine göre adlandırılır; işlemci süresi performance.now, kart süresi EXT_disjoint_timer_query_webgl2 ile.
//   const S = kartSaati(renderer, { sahne });   S.basla();  ...çiz...;  S.bitir();  await S.oku() -> [{ ad, cagri, cpuMs, kartMs, emir }]
// Sayfaya bağımlılığı yok.  Kart saati bir anda tek sorgu tutabildiği için gölge haritası ayrı ad alırken dıştaki sorgu kapanıp yeniden açılır.
export function kartSaati(renderer, { sahne = null, adlar = {} } = {}) {
  const gl = renderer.getContext(),
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let acik = false,
    ad = null,
    sorgu = null,
    t0 = 0;
  const satir = new Map(),
    bekleyen = [],
    yigin = [];
  const al = a => {
    if (!satir.has(a)) satir.set(a, { ad: a, cagri: 0, cpuMs: 0, kartMs: 0, emir: 0 });
    return satir.get(a);
  };
  const kapat = () => {
    if (!ad) return;
    al(ad).cpuMs += performance.now() - t0;
    if (ext && sorgu) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      bekleyen.push([ad, sorgu]);
      sorgu = null;
    }
    ad = null;
  };
  const ac = a => {
    ad = a;
    t0 = performance.now();
    if (ext) {
      sorgu = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, sorgu);
    }
  };
  const gir = a => {
      if (ad) yigin.push(ad);
      kapat();
      ac(a);
    },
    cik = () => {
      kapat();
      if (yigin.length) ac(yigin.pop());
    };
  const etiket = (sc, cam) => {
    const rt = renderer.getRenderTarget(),
      b = rt ? `${rt.width}x${rt.height}` : 'tuval',
      s = sahne && sc === sahne ? 'sahne' : 'dörtgen',
      k = `${s} ${b}${sc.overrideMaterial ? ' tek malzeme' : ''}`;
    return adlar[k] || k;
  };
  const cizO = renderer.render,
    golO = renderer.shadowMap.render;
  renderer.render = function (sc, cam) {
    if (!acik) return cizO.call(renderer, sc, cam);
    const a = etiket(sc, cam),
      e0 = renderer.info.render.calls;
    gir(a);
    al(a).cagri++;
    const oto = renderer.info.autoReset;
    cizO.call(renderer, sc, cam);
    al(a).emir += oto ? renderer.info.render.calls : renderer.info.render.calls - e0;
    cik();
  };
  renderer.shadowMap.render = function (...x) {
    if (!acik || !(renderer.shadowMap.autoUpdate || renderer.shadowMap.needsUpdate) || !x[0].length)
      return golO.apply(renderer.shadowMap, x);
    gir('gölge haritası');
    al('gölge haritası').cagri++;
    golO.apply(renderer.shadowMap, x);
    cik();
  };
  return {
    var: !!ext,
    basla() {
      satir.clear();
      bekleyen.length = 0;
      acik = true;
    },
    bitir() {
      acik = false;
    },
    bolum(a, f) {
      if (!acik) return f();
      gir(a);
      al(a).cagri++;
      try {
        return f();
      } finally {
        cik();
      }
    },
    async oku() {
      gl.flush();
      for (const [a, q] of bekleyen) {
        let d = 0;
        while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
          if (++d > 4000) throw new Error('kart saati: sorgu dönmedi');
          await new Promise(r => setTimeout(r, 1));
        }
        al(a).kartMs += gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(q);
      }
      bekleyen.length = 0;
      const kopuk = ext ? gl.getParameter(ext.GPU_DISJOINT_EXT) : false;
      return { kopuk, satir: [...satir.values()] };
    },
  };
}
