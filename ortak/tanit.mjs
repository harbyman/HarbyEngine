// tanit.mjs: bir karakteri motorun gözünden anlatır.   node motor.mjs karakter <AD>      (models/<AD>.vrm)
//   Bedenini ölçer, yüzünde ve gözünde ne olduğuna, malzemelerinin ne sayıldığına bakar; eksik olanın filmde neye yol açacağını söyler.  Ekran kartı istemez.
import fs from 'node:fs';
import path from 'node:path';
import { govdeYukle, MODELLER } from '../1-oyun/govde.mjs';
import { sinif } from '../4-cizim/malzeme_tablo.js';
const tr = (x, n = 1) => Number(x).toFixed(n).replace('.', ','),
  cm = x => tr(x * 100);
const YUZ = [
  'Fcl_EYE_Close',
  'Fcl_EYE_Joy',
  'Fcl_EYE_Surprised',
  'Fcl_BRW_Joy',
  'Fcl_BRW_Surprised',
  'Fcl_BRW_Angry',
  'Fcl_BRW_Sorrow',
  'Fcl_MTH_A',
  'Fcl_MTH_I',
  'Fcl_MTH_U',
  'Fcl_MTH_E',
  'Fcl_MTH_O',
  'Fcl_MTH_Fun',
  'Fcl_MTH_Joy',
];

export async function tanit(ad) {
  const model = ad.replace(/\.vrm$/i, ''),
    g = await govdeYukle({ model }),
    h = g.vrm.humanoid,
    L = [],
    sorun = [],
    not = [],
    B = g.sk.prof,
    var_ = n => !!h.getRawBoneNode(n),
    dosya = path.join(MODELLER, model + '.vrm');
  const b = fs.readFileSync(dosya),
    j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))),
    meta = g.vrm.meta ?? {};
  L.push(
    `${model}: ${(b.length / 1048576).toFixed(1)} MB, boyu ${cm(g.olcu.boy)} cm, yüzü ${cm(g.yuzBoyu)} cm yükseklikte (kamera bunu nişan alır), dik duruşta kalçası ${g.ayakta.toFixed(3)}`,
  );
  L.push(
    `lisans: ${[].concat(meta.authors ?? []).join(', ') || 'yazarı yazılmamış'}; ${{ everyone: 'herkes kullanabilir', onlySeparatelyLicensedPerson: 'yalnız ayrıca izin verilen kişi', onlyAuthor: 'yalnız yazarı kullanabilir' }[meta.avatarPermission] ?? 'kullanım izni yazılmamış'}, değiştirme ${{ prohibited: 'yasak', allowModification: 'serbest', allowModificationRedistribution: 'serbest, dağıtılabilir' }[meta.modification] ?? 'yazılmamış'}, ticari kullanım ${{ personalNonProfit: 'yok', personalProfit: 'kişisel', corporation: 'serbest' }[meta.commercialUsage] ?? 'yazılmamış'}`,
  );
  L.push(
    '',
    'Bedeni (yarıçap, cm):',
    `  kalça ${B.hips.map(cm).join(' x ')}   bel ${B.waist.map(cm).join(' x ')}   göğüs ${B.chest.map(cm).join(' x ')}   boyun ${cm(B.neck)}   baş ${cm(B.head)}`,
    `  üst kol ${cm(B.upperArm)}   ön kol ${cm(B.foreArm)}   el ${cm(B.hand)}   uyluk ${cm(B.thigh)}   baldır ${cm(B.shin)}   ayak ${cm(B.foot)}`,
    `  tabanı ${tr(g.taban * 1000)} mm${g.topuk ? `, topuk duruşu ${tr(g.topuk, 2)} rad` : ''}`,
  );
  if (g.olcu.eksik.length) not.push(`ölçülemeyen parçalar için ortalama değer kullanıldı: ${g.olcu.eksik.join(', ')}`);
  const parmak = ['left', 'right']
      .flatMap(y => ['Thumb', 'Index', 'Middle', 'Ring', 'Little'].map(p => y + p + 'Proximal'))
      .filter(var_).length,
    uz = g.vrm.springBoneManager?.joints?.size ?? 0;
  L.push('', `Hareketi: ${Object.keys(h.humanBones).length} insan kemiği, ${parmak}/10 parmak, ${uz} saç ve etek yayı`);
  for (const n of ['chest', 'neck', 'leftToes', 'rightToes', 'leftShoulder', 'rightShoulder'])
    if (!var_(n))
      sorun.push(`${n} kemiği yok: ${/Toes/.test(n) ? 'ayak parmakları bükülmez, yürüyüş sert durur' : 'bükülme komşu kemiklerde kalır'}`);
  if (!var_('upperChest')) not.push('upperChest kemiği yok, gövdenin bükülmesi iki kemiğe dağılır');
  if (parmak < 10) sorun.push('parmak kemikleri eksik: el şekilleri görünmez');
  const F = new Set();
  g.vrm.scene.traverse(o => {
    for (const k in o.morphTargetDictionary ?? {}) F.add(k);
  });
  if (g.fcl) {
    const yok = YUZ.filter(k => !F.has(k));
    L.push(`Yüzü: VRoid yüzü, ${[...F].filter(k => /^Fcl_/.test(k)).length} biçim${yok.length ? `; olmayanlar: ${yok.join(', ')}` : ''}`);
  } else {
    L.push(
      `Yüzü: VRoid değil; ${F.size} biçim, VRM ifadeleri: ${Object.keys(g.vrm.expressionManager?.expressionMap ?? {}).join(', ') || 'yok'}`,
    );
    not.push('notadaki Fcl_* yüzleri en yakın VRM ifadesine çevrilir (Joy: happy, Sorrow: sad ...); ince mimikler kaybolur');
  }
  L.push(`Gözü: ${g.gozKemigi ? 'kemikle döner' : 'kendi başına dönmez'}`);
  if (!g.gozKemigi) not.push('bakış yalnız başla verilir');
  L.push('', 'Malzemeleri ve ne sayıldıkları:');
  for (const m of j.materials ?? []) {
    const S = sinif(m.name),
      kendi = (g.ayar.malzeme ?? []).find(([re]) => new RegExp(re).test(m.name));
    L.push(`  ${m.name.replace(' (Instance)', '').padEnd(34)} ${S[0]}${kendi ? `   (${model}.json: ${JSON.stringify(kendi[1])})` : ''}`);
  }
  console.log(L.join('\n'));
  if (not.length) console.log('\nBilgi:\n' + not.map(x => '  · ' + x).join('\n'));
  if (sorun.length) console.log('\nEksik:\n' + sorun.map(x => '  ✗ ' + x).join('\n'));
  console.log(
    `\nFilmde kullanmak için oyun.js: OYUNCU = { ad: { model: '${model}' } }.   Bir şey yanlış sayıldıysa models/${model}.json (alanları: 1-oyun/karakter.mjs'in başı)`,
  );
  return 0;
}
