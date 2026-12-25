// tamekran.js: tek üçgenle bütün ekranı dolduran geçişler (karartma, ışıltı, renk, birikim) ve hedef dokuları
import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
export const gecis = (fragmentShader, uniforms, o = {}) =>
  new THREE.ShaderMaterial({
    vertexShader: VS,
    fragmentShader,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])),
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    ...o,
  });
// piksel cinsinden ölçülerin (netliğin en geniş dairesi, örnek aralığı) çarpanı: kısa kenar 1080 iken 1.  Dikey 1080x1920 ile yatay 1920x1080 aynı ölçüyü alır, taslak küçülür
export const pikselOlcegi = (en, boy) => Math.min(en, boy) / 1080;
export const hedef = (en, boy, tur = THREE.HalfFloatType, o = {}) =>
  new THREE.WebGLRenderTarget(Math.max(2, en), Math.max(2, boy), { type: tur, depthBuffer: false, ...o });
export class TamEkran {
  constructor(renderer) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    this.r = renderer;
    this.m = new THREE.Mesh(g);
    this.m.frustumCulled = false;
    this.m.matrixAutoUpdate = false;
    this.s = new THREE.Scene();
    this.s.matrixWorldAutoUpdate = false;
    this.s.add(this.m);
    this.k = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  ciz(malzeme, nereye) {
    this.m.material = malzeme;
    this.r.setRenderTarget(nereye);
    this.r.render(this.s, this.k);
  }
}
