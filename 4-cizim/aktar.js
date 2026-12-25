// aktar.js: biten kareyi sayfadan sürücüye taşır.
//   doku (RGBA8, ekran renginde) → kartta çeviri → kart belleğinde yuva → çit → işçi (yolcu.js) → ağ soketi
// Çeviri kartta: videoya gidecek kare YUV 4:2:0 (BT.709, tv aralığı, soldan yerleşik renk) olarak iner; ffmpeg'in yapacağı işin aynısı, taşınan veri 8,3 MB yerine 3,1 MB.
// Fotoğraf için bicim 'rgba'.  Satırlar üstten alta yazılır, sürücü ters çevirmez.
// gonder(k, doku) okumayı başlatıp hemen döner; sözü, sürücü kareyi işleyince cevabıyla biter ({ tamam } ya da { yeniden }).
const VS = `#version 300 es
void main() { gl_Position = vec4( float( ( gl_VertexID << 1 ) & 2 ) * 2.0 - 1.0, float( gl_VertexID & 2 ) * 2.0 - 1.0, 0.0, 1.0 ); }`;
const BAS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D kare; uniform ivec2 boyut; out vec4 cik;
vec3 al( int x, int y ) { return texelFetch( kare, ivec2( clamp( x, 0, boyut.x - 1 ), boyut.y - 1 - clamp( y, 0, boyut.y - 1 ) ), 0 ).rgb; }
`;
const RGBA_FS = BAS + `void main() { cik = vec4( al( int( gl_FragCoord.x ), int( gl_FragCoord.y ) ), 1.0 ); }`;
// Her çıkış pikseli düzlemsel yuv420p dosyasının art arda dört baytı.
const YUV_FS =
  BAS +
  `
const vec3 K = vec3( 0.2126, 0.7152, 0.0722 );
float isik( int x, int y ) { return ( 16.0 + 219.0 * dot( al( x, y ), K ) ) / 255.0; }
float renk( int o ) {
  int yari = boyut.x / 2, tane = yari * ( boyut.y / 2 ); bool v = o >= tane; if ( v ) o -= tane;
  int x = ( o % yari ) * 2, y = ( o / yari ) * 2;
  vec3 c = ( al( x - 1, y ) + al( x - 1, y + 1 ) + al( x + 1, y ) + al( x + 1, y + 1 ) + 2.0 * ( al( x, y ) + al( x, y + 1 ) ) ) / 8.0;
  float L = dot( c, K ); return ( 128.0 + 224.0 * ( v ? ( c.r - L ) / 1.5748 : ( c.b - L ) / 1.8556 ) ) / 255.0;
}
void main() {
  int px = int( gl_FragCoord.x ) * 4, py = int( gl_FragCoord.y );
  if ( py < boyut.y ) cik = vec4( isik( px, py ), isik( px + 1, py ), isik( px + 2, py ), isik( px + 3, py ) );
  else { int o = ( py - boyut.y ) * boyut.x + px; cik = vec4( renk( o ), renk( o + 1 ), renk( o + 2 ), renk( o + 3 ) ); }
}`;
export const kareBayti = (en, boy, bicim) => (bicim === 'rgba' ? en * boy * 4 : (en * boy * 3) / 2);

export function aktarKur({ gl, en, boy, bicim = 'yuv420', yuva = 3 }) {
  if (bicim === 'yuv420' && (en % 4 || boy % 2)) throw new Error(`yuv420 için en 4'e, boy 2'ye bölünmeli: ${en}x${boy}`);
  const bayt = kareBayti(en, boy, bicim),
    w = bicim === 'rgba' ? en : en / 4,
    h = bicim === 'rgba' ? boy : (boy * 3) / 2,
    olcum = { cit: 0, okuma: 0, yollama: 0, kare: 0 };
  const golge = (tur, kod) => {
    const s = gl.createShader(tur);
    gl.shaderSource(s, kod);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('aktar: ' + gl.getShaderInfoLog(s));
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, golge(gl.VERTEX_SHADER, VS));
  gl.attachShader(p, golge(gl.FRAGMENT_SHADER, bicim === 'rgba' ? RGBA_FS : YUV_FS));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('aktar: ' + gl.getProgramInfoLog(p));
  const uKare = gl.getUniformLocation(p, 'kare'),
    uBoyut = gl.getUniformLocation(p, 'boyut'),
    vao = gl.createVertexArray(),
    hedef = gl.createTexture(),
    cerceve = gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, hedef);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, cerceve);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hedef, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const bosYuva = [],
    bosDizi = [];
  for (let i = 0; i < yuva; i++) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, bayt, gl.STREAM_READ);
    bosYuva.push(b);
    bosDizi.push(new Uint8Array(4 + bayt));
  }
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);

  const bekleyen = new Map(),
    bosalan = [];
  let yolda = 0,
    kopuk = null;
  const isci = new Worker(new URL('./yolcu.js', import.meta.url)),
    kop = m => {
      kopuk ??= new Error(m);
      for (const b of bekleyen.values()) b.reddet(kopuk);
      bekleyen.clear();
    };
  isci.onerror = e => kop('yolcu işçisi: ' + e.message);
  isci.onmessage = ({ data }) => {
    if (data.dizi) return bosDizi.push(data.dizi);
    if (data.kopuk) return kop(data.kopuk);
    const { k, ...cevap } = data.cevap,
      b = bekleyen.get(k);
    if (!b) return;
    bekleyen.delete(k);
    if (cevap.hata) b.reddet(new Error(`kare ${k}: ${cevap.hata}`));
    else b.coz(cevap);
  };
  isci.postMessage({ adres: `ws://${location.host}/kare` });
  const uyu = () => new Promise(r => setTimeout(r, 0));

  // Üç'ün (three) kart durumunu değiştirir; çağıran sonra renderer.resetState() der.
  async function gonder(k, doku) {
    if (kopuk) throw kopuk;
    const pbo = bosYuva.pop(),
      dizi = bosDizi.pop();
    if (!pbo || !dizi) throw new Error('aktar: boş yuva yok, cevap beklenmeden dördüncü kare istendi');
    yolda++;
    let yuvada = true;
    try {
      for (const d of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.SAMPLE_ALPHA_TO_COVERAGE]) gl.disable(d);
      gl.colorMask(true, true, true, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, cerceve);
      gl.viewport(0, 0, w, h);
      gl.useProgram(p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, doku);
      gl.bindSampler(0, null);
      gl.uniform1i(uKare, 0);
      gl.uniform2i(uBoyut, en, boy);
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, bayt, gl.STREAM_READ);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0); // yuva her karede yeniden ayrılır (bedeli yok): yoksa tarayıcı kare başına bir uyarı yazıp 256'dan sonra susuyor, gerçek hata görünmez oluyordu
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const cit = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let t = performance.now(),
        d;
      while ((d = gl.clientWaitSync(cit, 0, 0)) === gl.TIMEOUT_EXPIRED && !gl.isContextLost()) await uyu();
      gl.deleteSync(cit);
      if (gl.isContextLost() || d === gl.WAIT_FAILED) throw new Error('WebGL bağlamı kayboldu');
      olcum.cit += performance.now() - t;
      t = performance.now();
      new DataView(dizi.buffer).setUint32(0, k, true);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, dizi, 4, bayt);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      bosYuva.push(pbo);
      yuvada = false;
      olcum.okuma += performance.now() - t;
      t = performance.now();
      const cevap = new Promise((coz, reddet) => bekleyen.set(k, { coz, reddet }));
      isci.postMessage({ dizi }, [dizi.buffer]);
      const c = await cevap;
      olcum.yollama += performance.now() - t;
      olcum.kare++;
      return c;
    } finally {
      if (yuvada) {
        bosYuva.push(pbo);
        if (dizi.length) bosDizi.push(dizi);
      }
      yolda--;
      if (!yolda) for (const f of bosalan.splice(0)) f();
    }
  }
  // Yoldaki kareler bitince döner; kartta birikmiş hata varsa söyler (kare başına getError kartı bekletir, o yüzden plan sonunda bir kez).
  async function bosalt() {
    if (yolda) await new Promise(r => bosalan.push(r));
    const e = gl.getError();
    if (e) throw new Error('WebGL hatası 0x' + e.toString(16));
  }
  return { gonder, bosalt, olcum, bicim };
}
