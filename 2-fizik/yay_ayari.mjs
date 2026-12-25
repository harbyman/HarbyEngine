// yay_ayari.mjs: saç ve etek yaylarının ayarı.  Tablo kurulmadan ÖNCE uygulanır; sonra değişen ayarı hesap görmez.
//   Sıra: modelin kendi ayarı -> karakterin ayarı (models/<AD>.json, "yay") -> filmin ayarı (oyun.js, OYUNCU.<kim>.yay(eklem, ad)).
//   "yay": [["Skirt", { "stiffness": 4, "dragForce": 0.6, "gravityPower": 1 }]]      havalanan etek: stiffness ve dragForce artar;  saniyelerce sallanan etek: dragForce 0.25
// Eteğin iki ucu var: yumusak 0 -> stiffness / dragForce, 1 -> userData.yumusak {stiffness, dragForce}; arası adım adım oyundan gelir.

function karakterinki(j, L) {
  for (const [desen, s] of L ?? [])
    if (new RegExp(desen, 'i').test(j.bone.name))
      for (const k in s) {
        if (k === 'yumusak') j.yumusak = s[k];
        else if (!(k in j.settings)) throw new Error(`models/<AD>.json yay: bilinmeyen alan '${k}'`);
        else if (k === 'gravityDir') j.settings.gravityDir.set(...s[k]);
        else j.settings[k] = s[k];
      }
}
// rüzgârın kaçta kaçını alır: saç hepsini, kumaş üçte birini, gerisi (göğüs, takı) hiç
export const ruzgarPayi = ad =>
  /hair|sac|tendril|curl|_tail_/i.test(ad) ? 1 : /skirt|etek|train|veil|ribbon|coat|cape/i.test(ad) ? 0.35 : 0;

// Kol inikken yolunun tam üstüne düşen uzun tutamlar: önde mi arkada mı kalacağı başlangıcın tesadüfüydü (kol kalkınca havada takılıyordu).
// Dinlenmenin başında arkaya taranır, sonra bırakılır; kendi yeri önde olan tutam kendiliğinden öne döner.
export const TARA = {}; // { MODEL: /saç eklemlerinin adı/ }

export function yayAyarla(govde, film = null) {
  const m = govde.vrm.springBoneManager;
  if (!m) return;
  for (const j of m.joints) {
    karakterinki(j, govde.ayar?.yay);
    film?.(j, j.bone.name);
  }
}
// Film ayarlarında sık gereken: kol ve el çarpıştırıcılarını bu eklemden çıkarır (dans eden yumruk saçı dürtmesin).
export const kolCarpmasin = j => {
  j.colliderGroups = j.colliderGroups.filter(g =>
    g.colliders.every(c => {
      let o = c;
      while (o && !/J_Bip/.test(o.name)) o = o.parent;
      return !o || !/Arm|Hand/.test(o.name);
    }),
  );
};
