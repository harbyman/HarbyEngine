// rigkit: a tiny forward-kinematics / two-bone IK layer over the VRM normalized humanoid (T-pose = identity), for seated and walking bodies.
// Everything is in the CHARACTER frame (x = the character's left, y up, z = forward) of the actor's root; the cast places the root.
//   const sk = makeSkel(vrm)                         rest offsets read from the normalized bone nodes
//   buildPose(sk, P) -> pose  { root, bones{name:[x,y,z]}, hands:{left:'relaxed',right:'relaxed'} }   P = the parameter object (see DEFAULT_P)
// Pure functions of (sk, P).  The arms are solved with swing-only two-bone IK (elbow toward `pole`), the hand takes an explicit finger / palm frame.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const PARENT = {
  spine: 'hips',
  chest: 'spine',
  upperChest: 'chest',
  neck: 'upperChest',
  head: 'neck',
  leftShoulder: 'upperChest',
  leftUpperArm: 'leftShoulder',
  leftLowerArm: 'leftUpperArm',
  leftHand: 'leftLowerArm',
  rightShoulder: 'upperChest',
  rightUpperArm: 'rightShoulder',
  rightLowerArm: 'rightUpperArm',
  rightHand: 'rightLowerArm',
  leftUpperLeg: 'hips',
  leftLowerLeg: 'leftUpperLeg',
  leftFoot: 'leftLowerLeg',
  leftToes: 'leftFoot',
  rightUpperLeg: 'hips',
  rightLowerLeg: 'rightUpperLeg',
  rightFoot: 'rightLowerLeg',
  rightToes: 'rightFoot',
};
const ORDER = ['hips', ...Object.keys(PARENT)];
const _e = new THREE.Euler(),
  _m = new THREE.Matrix4(),
  _m0 = new THREE.Matrix4(),
  _v = new THREE.Vector3(),
  _v2 = new THREE.Vector3(),
  _q = new THREE.Quaternion();
const eq = (e, out = Q()) => out.setFromEuler(_e.set(e[0], e[1], e[2], 'XYZ'));
const toEuler = q => {
  _e.setFromQuaternion(q, 'XYZ');
  return [_e.x, _e.y, _e.z];
};

export function makeSkel(vrm) {
  const h = vrm.humanoid,
    rest = {};
  for (const n of ORDER) {
    const node = h.getNormalizedBoneNode(n);
    rest[n] = node ? node.position.clone() : V();
  }
  const sk = { rest, hipsRest: rest.hips.clone(), q: {}, wp: {}, wq: {} };
  for (const n of ORDER) {
    sk.q[n] = Q();
    sk.wp[n] = V();
    sk.wq[n] = Q();
  }
  const len = a => rest[a].length();
  sk.L = { thigh: len('leftLowerLeg'), shin: len('leftFoot'), upperArm: len('leftLowerArm'), foreArm: len('leftHand') };
  sk.jointDy = rest.leftUpperLeg.y; // hip joint above/below the hips bone (negative)
  return sk;
}
// forward kinematics from sk.q + hips position
export function fk(sk, hipsPos) {
  sk.wp.hips.copy(hipsPos);
  sk.wq.hips.copy(sk.q.hips);
  for (const n of ORDER) {
    if (n === 'hips') continue;
    const p = PARENT[n];
    sk.wq[n].copy(sk.wq[p]).multiply(sk.q[n]);
    sk.wp[n].copy(sk.rest[n]).applyQuaternion(sk.wq[p]).add(sk.wp[p]);
  }
}

// hand frame: fingers along f, palm normal n (both unit-ish, character frame) -> world rotation
const REST_HAND = { left: [V(1, 0, 0), V(0, -1, 0)], right: [V(-1, 0, 0), V(0, -1, 0)] };
const basis = (f, n, out) => {
  const b = V().crossVectors(f, n);
  out.makeBasis(f, n, b);
  return out;
};
export function handQuat(side, f, n) {
  const F = V(...f).normalize(),
    N = V(...n);
  N.addScaledVector(F, -N.dot(F)).normalize();
  basis(F, N, _m);
  basis(REST_HAND[side][0], REST_HAND[side][1], _m0);
  return Q().setFromRotationMatrix(_m.multiply(_m0.transpose()));
}

// ---------------------------------------------------------------------------------------------- the body model
// radii in metres at scale 1, fitted to the OUTER surface of the rest-pose meshes (clothes included), minus ~1 cm so that only real
// clipping is reported.  [rx, rz] = half-width / half-depth of an elliptical cross section, a number = a circle.
// Hiçbiri burada yazmaz: karakter.mjs her modeli ilk yüklenişinde ölçer ve kendi adıyla ekler.
//   { hips, waist, chest: [yarı en, yarı derinlik], neck, head, shoulder, upperArm, foreArm, hand, thigh, shin, foot: yarıçap }  metre
export const BODY = {};
export const profileOf = k => {
  if (!(k in BODY)) throw new Error(`bedeni ölçülmemiş oyuncu: ${k}`);
  return k;
};
// solids the ARM solver keeps the elbow / forearm out of (character frame): the torso ellipses and both thighs
const _sd = V();
function armObstacles(sk) {
  const B = sk.prof;
  if (!B) return null;
  const el = (a, b, r, bone) => {
    const q = sk.wq[bone];
    return {
      a: sk.wp[a].clone(),
      b: sk.wp[b].clone(),
      rx: r[0],
      rz: r[1],
      ux: V(1, 0, 0).applyQuaternion(q),
      uz: V(0, 0, 1).applyQuaternion(q),
    };
  };
  const o = [
    el('hips', 'spine', B.hips, 'hips'),
    el('spine', 'chest', B.waist, 'spine'),
    el('chest', 'upperChest', B.chest, 'chest'),
    { ...el('upperChest', 'neck', B.chest, 'upperChest') },
  ];
  for (const s of ['left', 'right']) o.push({ a: sk.wp[s + 'UpperLeg'].clone(), b: sk.wp[s + 'LowerLeg'].clone(), r: B.thigh });
  return o;
}
function obstacleDepth(p, r, o) {
  // > 0 = a sphere (p, r) overlaps the solid
  const ab = _sd.subVectors(o.b, o.a),
    l2 = ab.lengthSq(),
    u = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, V().subVectors(p, o.a).dot(ab) / l2));
  const d = V().copy(o.a).addScaledVector(ab, u).sub(p).negate();
  if (o.rx) {
    const reff = Math.sqrt(o.rx * o.rz),
      l = Math.sqrt(l2) || 1,
      pa = V().subVectors(p, o.a).dot(ab) / l,
      ax = u === 0 ? Math.min(0, pa) : u === 1 ? Math.max(0, V().subVectors(p, o.b).dot(ab) / l) : 0;
    const x = d.dot(o.ux),
      z = d.dot(o.uz),
      rho = Math.sqrt((x / o.rx) ** 2 + (z / o.rz) ** 2 + (ax / reff) ** 2);
    return r + (1 - rho) * reff;
  }
  return r + o.r - d.length();
}

// ---------------------------------------------------------------------------------------------- anatomical arm solve
// Joint limits (radians), measured in the bone-local frames of the normalized VRM (T-pose = identity).  Every arm goes through these, so no
// authored hand frame can ever twist the forearm / wrist past what a human arm does.
const DEG = Math.PI / 180;
export const ARM_LIM = {
  roll: 78 * DEG, // total forearm roll (lowerArm twist + hand twist) about the forearm axis, 0 = palm-down in the T frame (palm to the thigh when hanging)
  foreShare: 0.62, // share of the roll carried by the lower-arm bone, the rest by the hand bone (so the wrist never carries the whole twist)
  flex: 70 * DEG,
  ext: 60 * DEG,
  dev: 25 * DEG, // wrist flexion (toward the palm) / extension / radial-ulnar deviation
  elbow: 150 * DEG, // maximum elbow flexion (it is a pure hinge, it can not bend backwards)
  swivel: 0.34, // cost (deg of hand error per deg) of moving the elbow away from the authored pole
  avoid: 1500, // cost (deg per metre of overlap) of the elbow / arm / forearm sinking into the torso or thighs
  reach: 0.985, // share of the arm's full length a target may pull the wrist to (the elbow keeps ~20 deg: a natural hang; a locked-straight
  //   elbow is what read as a "broken arm").  An arm spec with straight: true (a stopped punch) may go to 0.995.
  reachStraight: 0.995,
  avoidUpper: 0.25, // the UPPER arm may press against the torso (a fold, arms at the sides): its overlap costs a quarter of the forearm's
};
// High heels.  THETA = plantar flexion of the heeled standing foot: the toe box keeps its pose, the ankle
// rises and moves toward the toes (heelOffset), the pelvis follows.  Applied inside buildPose for P.heel > 0 (set per actor).
// Sayılar modelin kendi ayakkabısında ölçülür (karakter.mjs, ayakOlc): bu açıda topuk, parmak kökü ve uç aynı düzlemde.
export const HEEL = {}; // models/<AD>.json: topuk
export const TABAN = {}; // iskeletin zemininin altında kalan taban kalınlığı (m)
export function heelOffset(sk, theta, side = 'left') {
  // [x, y, z] the ankle's move off its flat position (character frame), rotation about the MTP joint
  const o = sk.rest[side + 'Toes'];
  if (!o || theta <= 0) return [0, 0, 0];
  const c = Math.cos(theta),
    sn = Math.sin(theta),
    ay = -o.y,
    az = -o.z; // -o: MTP -> ankle (up and back); plantar flexion tips it further up and forward
  return [0, o.y + (ay * c - az * sn), o.z + (az * c + ay * sn)];
}
const _ma = new THREE.Matrix4(),
  _mb = new THREE.Matrix4(),
  _cc = V(),
  _aa = V();
const rotAxis = (axis, ang) => Q().setFromAxisAngle(axis, ang);
const wrapA = a => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};
// swing-twist of q about the unit axis ax (q = swing * twist): the twist angle, wrapped to (-pi, pi]
function twistAngle(q, ax) {
  const d = q.x * ax.x + q.y * ax.y + q.z * ax.z;
  return wrapA(2 * Math.atan2(d, q.w));
}
// the rotation taking the orthonormal pair (a0, b0) onto (a1, b1)
function pairQuat(a0, b0, a1, b1) {
  _ma.makeBasis(a1, b1, _cc.crossVectors(a1, b1));
  _mb.makeBasis(a0, b0, _aa.crossVectors(a0, b0));
  _mb.transpose();
  return Q().setFromRotationMatrix(_ma.multiply(_mb));
}

// x in (-pi, pi] clamped to [lo, hi] CONTINUOUSLY around the circle: inside the range it is x, beyond hi it ramps back down to 0 at +-pi (a plain clamp
// would jump from +hi to lo when the wanted angle crosses 180 deg, flipping the hand in one frame)
function foldClamp(x, lo, hi) {
  if (x >= lo && x <= hi) return x;
  return x > hi ? hi * (1 - (x - hi) / (Math.PI - hi)) : lo * (1 - (lo - x) / (Math.PI + lo));
}

// two-bone arm IK with human limits.  T target wrist (hand bone) position, pole elbow direction hint (character frame); writes sk.q for upperArm / lowerArm / hand.
//   * the elbow is a pure hinge (flexion only, never backwards): the upper arm is rolled so that its hinge axis is the normal of the shoulder-elbow-wrist plane
//   * the requested hand frame (f = fingers, n = palm normal) is reached by a forearm roll (<= ARM_LIM.roll, shared between the lower arm and the hand bone) and a limited wrist swing;
//     what does not fit is dropped, and the elbow swivels (around the shoulder-wrist axis) to the position that leaves the least error
function solveArm(sk, side, A) {
  const up = side + 'UpperArm',
    lo = side + 'LowerArm',
    ha = side + 'Hand',
    sh = side + 'Shoulder',
    sg = side === 'left' ? 1 : -1;
  const S = sk.wp[up],
    Pq = sk.wq[sh],
    PqI = Pq.clone().invert();
  const L1 = sk.L.upperArm,
    L2 = sk.L.foreArm;
  const d = V().subVectors(V(...A.t), S);
  const Dmin = Math.sqrt(L1 * L1 + L2 * L2 - 2 * L1 * L2 * Math.cos(Math.PI - ARM_LIM.elbow));
  const Dask = d.length(),
    Dmax = (L1 + L2) * (A.straight ? ARM_LIM.reachStraight : ARM_LIM.reach);
  let D = Math.max(Dmin, Math.min(Dask, Dmax));
  const dn = d.normalize();
  const cosA = Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))),
    sinA = Math.sqrt(1 - cosA * cosA);
  const pole = V(...A.pole);
  const m0 = pole.addScaledVector(dn, -pole.dot(dn));
  if (m0.lengthSq() < 1e-6) m0.set(0, -1, 0).addScaledVector(dn, dn.y);
  m0.normalize();
  const W = V().copy(S).addScaledVector(dn, D);
  const r1 = sk.rest[lo].clone().normalize(),
    r2 = sk.rest[ha].clone().normalize();
  const hl = V(0, -sg, 0); // the elbow hinge axis in the lower-arm frame (flexion = positive turn about it)
  const Wq3 = A.q ? A.q.clone() : handQuat(side, A.f, A.n);
  const pn = V(0, -1, 0),
    zz = V(0, 0, 1),
    obst = sk.obst,
    B = sk.prof;
  const ms2 = V();
  let best = null;
  const tryAlpha = al => {
    const m = m0.clone().applyAxisAngle(dn, al);
    const E = V()
      .copy(S)
      .addScaledVector(dn, L1 * cosA)
      .addScaledVector(m, L1 * sinA);
    const d1 = V().subVectors(E, S).normalize(),
      d2 = V().subVectors(W, E).normalize();
    const ne = V().crossVectors(m, dn).normalize(); // the normal of the arm plane: the bend turns d1 toward d2 about it
    const Wq1 = pairQuat(r1, hl, d1, ne);
    const u2 = d2.clone().applyQuaternion(Wq1.clone().invert());
    const th = Math.atan2(V().crossVectors(r2, u2).dot(hl), r2.dot(u2));
    const qhin = rotAxis(hl, th);
    const Wf = Wq1.clone().multiply(qhin); // the forearm frame without roll
    const Wq3a = A.along ? handQuat(side, [d2.x, d2.y, d2.z], A.n) : Wq3; // along: the fingers continue the FOREARM (a straight wrist: a fist's knuckles lead)
    const Hn = Wf.clone().invert().multiply(Wq3a); // the wanted hand relative to it:  Hn = Rot(axis, tau) * Swing
    const tau = -twistAngle(Hn.clone().invert(), r2);
    const tc = foldClamp(tau, -ARM_LIM.roll, ARM_LIM.roll);
    const Sw = rotAxis(r2, tau).invert().multiply(Hn); // pure swing (axis perpendicular to the forearm)
    const v = r2.clone().applyQuaternion(Sw);
    let fl = Math.atan2(v.dot(pn), v.dot(r2)),
      dv = Math.atan2(v.z, v.dot(r2));
    fl = foldClamp(fl, -ARM_LIM.ext, ARM_LIM.flex);
    dv = foldClamp(dv, -ARM_LIM.dev, ARM_LIM.dev);
    const v2 = r2.clone().addScaledVector(pn, Math.tan(fl)).addScaledVector(zz, Math.tan(dv)).normalize();
    const Sw2 = Q().setFromUnitVectors(r2, v2);
    const rho = tc * ARM_LIM.foreShare;
    const qlo = qhin.clone().multiply(rotAxis(r2, rho));
    const qh = rotAxis(r2, tc - rho).multiply(Sw2);
    const got = Wq1.clone().multiply(qlo).multiply(qh);
    const err = (2 * Math.acos(Math.min(1, Math.abs(got.dot(Wq3a))))) / DEG;
    let hit = 0;
    if (obst) {
      const ms = V();
      // anatomy: the upper arm RESTS against the torso (a hang, a fold), so only its AXIS is kept out of the torso (radius 0), at a quarter cost;
      //   with the full radius every hanging arm "overlapped" the chest (shoulder joint x 0.107 < chest 0.09 + arm 0.052) and the solver swung the elbows out (akimbo)
      for (const u of [0.5, 0.85]) {
        ms.copy(S).addScaledVector(E.clone().sub(S), u);
        for (const o of obst) hit += ARM_LIM.avoidUpper * Math.max(0, obstacleDepth(ms, 0, o) - 0.004);
      }
      hit += ARM_LIM.avoidUpper * Math.max(0, ...obst.map(o => obstacleDepth(E, B.upperArm * 0.5, o) - 0.004));
      for (const [u, r] of [
        [0.2, B.foreArm],
        [0.4, B.foreArm],
        [0.6, B.foreArm],
        [0.8, B.foreArm],
      ]) {
        ms.copy(E).addScaledVector(W.clone().sub(E), u);
        for (const o of obst) hit += Math.max(0, obstacleDepth(ms, r, o) - 0.004);
      }
    }
    if (sk.desk) {
      // the desk top: the elbow and forearm stay above it
      const dk = sk.desk,
        ps = [
          [E, B.upperArm],
          [ms2.copy(S).addScaledVector(E.clone().sub(S), 0.8), B.upperArm],
          [ms2.clone().copy(E).addScaledVector(W.clone().sub(E), 0.25), B.foreArm],
          [E.clone().addScaledVector(W.clone().sub(E), 0.5), B.foreArm],
          [E.clone().addScaledVector(W.clone().sub(E), 0.8), B.foreArm],
        ];
      for (const [p, r] of ps)
        if (p.x > dk.x0 - r && p.x < dk.x1 + r && p.z > dk.z0 - r && p.z < dk.z1 + r) hit += Math.max(0, dk.top + 0.004 - (p.y - r));
    }
    const cost = err + (ARM_LIM.swivel * Math.abs(al)) / DEG + ARM_LIM.avoid * hit;
    if (!best || cost < best.cost) best = { cost, al, E, Wq1, qlo, qh, err };
  };
  // descent from the authored pole (alpha = 0): the nearest LOCAL minimum, so the elbow moves continuously as the targets move (a global search flips the elbow
  // between two distant solutions of nearly equal cost)
  {
    let a = 0;
    tryAlpha(0);
    let bc = best.cost;
    for (let step = 10 * DEG, it = 0; step > 1.5 * DEG && it < 40; it++) {
      let moved = false;
      for (const sgn of A.symTie ? (sg > 0 ? [1, -1] : [-1, 1]) : [1, -1]) {
        const b0 = best;
        tryAlpha(a + sgn * step);
        if (best !== b0 && best.cost < bc - 1e-9 && Math.abs(a + sgn * step) <= 100 * DEG) {
          a += sgn * step;
          bc = best.cost;
          moved = true;
          break;
        } else best = b0;
      }
      if (!moved) step /= 2;
    }
  }
  sk.q[up].copy(PqI).multiply(best.Wq1);
  sk.q[lo].copy(best.qlo);
  sk.q[ha].copy(best.qh);
  const elbowDeg = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2)))) / DEG; // interior angle: 180 = locked straight
  sk.hand = sk.hand || {};
  sk.hand[side] = {
    E: best.E,
    W: W.clone(),
    err: best.err,
    al: best.al / DEG,
    reach: Dask / (L1 + L2),
    elbow: elbowDeg,
    clipped: Dask > Dmax + 1e-6,
  };
}

// two-bone leg IK: ankle target T (character frame), knee toward `pole` (forward by default); the foot keeps the world orientation `Wq3` (flat)
function solveLeg(sk, side, T, pole = [0, 0, 1], pitch = 0, rot = null) {
  const up = side + 'UpperLeg',
    lo = side + 'LowerLeg',
    ft = side + 'Foot';
  const S = sk.wp[up],
    Pq = sk.wq.hips;
  const L1 = sk.L.thigh,
    L2 = sk.L.shin;
  const d = V().subVectors(V(...T), S);
  let D = d.length();
  D = Math.max(0.05, Math.min(D, (L1 + L2) * 0.9995));
  const dn = d.normalize();
  const cosA = Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))),
    sinA = Math.sqrt(1 - cosA * cosA);
  const pl = V(...pole);
  const m = pl.addScaledVector(dn, -pl.dot(dn));
  if (m.lengthSq() < 1e-6) m.set(0, 0, 1);
  m.normalize();
  const K = V()
    .copy(S)
    .addScaledVector(dn, L1 * cosA)
    .addScaledVector(m, L1 * sinA);
  const A = V().copy(S).addScaledVector(dn, D);
  const d1 = V().subVectors(K, S).normalize(),
    d2 = V().subVectors(A, K).normalize();
  const r1 = sk.rest[lo].clone().normalize(),
    r2 = sk.rest[ft].clone().normalize();
  // Diz bir menteşedir: uyluk ve baldır aynı eksende (bacak düzleminin normali) döner, diz yana kırılmaz.  sk.diz = 'eski': iki ayrı en kısa dönüş, yalnız kıyas için.
  let Wq1, Wq2;
  if (sk.diz === 'eski') {
    Wq1 = Q().setFromUnitVectors(r1, d1);
    Wq2 = Q().setFromUnitVectors(r2, d2);
  } else {
    const eksen = V().crossVectors(m, dn).normalize(),
      x1 = V(1, 0, 0).addScaledVector(r1, -r1.x).normalize(),
      x2 = V(1, 0, 0).addScaledVector(r2, -r2.x).normalize();
    Wq1 = pairQuat(r1, x1, d1, eksen);
    Wq2 = pairQuat(r2, x2, d2, eksen);
  }
  sk.q[up].copy(Pq).invert().multiply(Wq1);
  sk.q[lo].copy(Wq1).invert().multiply(Wq2);
  sk.q[ft].copy(Wq2).invert(); // world identity (flat foot)
  if (rot) {
    const [rx, ry, rz] = rot;
    const R = Q()
      .setFromAxisAngle(V(0, 1, 0), ry)
      .multiply(Q().setFromAxisAngle(V(1, 0, 0), rx))
      .multiply(Q().setFromAxisAngle(V(0, 0, 1), rz));
    sk.q[ft].multiply(R);
  } // opt-in world foot orientation (character frame, [pitch, yaw, roll]): a cross-legged foot rolled onto its outer edge
  if (pitch) sk.q[ft].multiply(Q().setFromAxisAngle(V(1, 0, 0), -pitch)); // heel-toe: pitch > 0 = toes up (heel strike), < 0 = heel raised (push-off), about the character's x axis
}

export const DEFAULT_P = {
  hipsY: null, // absolute hips bone height (m); null = standing (rest + lift)
  hipZ: 0,
  hipX: 0, // pelvis shift (m, character frame)
  pelvis: [0, 0, 0], // hips bone euler
  lean: 0,
  twist: 0,
  tilt: 0, // spine (x forward, y turn left+, z lean)
  head: [0, 0, 0], // head euler on top of the neck
  neck: [0, 0, 0],
  shL: [0, 0, 0],
  shR: [0, 0, 0],
  armL: null,
  armR: null, // { t:[x,y,z] wrist target, pole:[x,y,z], f:[..], n:[..] } (character frame)
  footRotL: null,
  footRotR: null, // optional world foot orientation [pitch, yaw, roll] (rad) for a foot that is NOT flat (cross-legged sitting)
  footL: null,
  footR: null, // ankle targets (character frame); null = leave the legs standing / walking
  kneeOut: 0.18, // knee direction hint, outward share
  pitchL: 0,
  pitchR: 0, // foot pitch (rad): + toes up, - heel up (heel-toe walk)
  lift: 0, // grounding: the boots' lowest point (m)
  heel: 0, // high-heel plantar flexion (rad, HEEL[k]); the foot targets stay the FLAT ankle positions (+ the pelvis rise in lift)
};

// P -> pose
export function buildPose(sk, P) {
  const q = sk.q;
  for (const n of ORDER) q[n].identity();
  const hipsY = P.hipsY != null ? P.hipsY : sk.hipsRest.y + P.lift;
  // --- torso
  q.hips.copy(eq(P.pelvis));
  q.spine.copy(eq([P.lean * 0.4, P.twist * 0.3, P.tilt * 0.3]));
  q.chest.copy(eq([P.lean * 0.35, P.twist * 0.35, P.tilt * 0.35]));
  q.upperChest.copy(eq([P.lean * 0.25, P.twist * 0.35, P.tilt * 0.35]));
  q.neck.copy(eq(P.neck));
  q.head.copy(eq(P.head));
  q.leftShoulder.copy(eq(P.shL));
  q.rightShoulder.copy(eq(P.shR));
  const ov = P.qOverride,
    applyOv = () => {
      if (ov) for (const n in ov) q[n].copy(ov[n]);
    }; // move/: bones written directly (quaternions); re-applied after every stage that may touch them
  applyOv();
  const hp = V(P.hipX, hipsY, P.hipZ);
  fk(sk, hp);
  const th = P.heel || 0;
  for (const [s, T] of [
    ['left', P.footL],
    ['right', P.footR],
  ])
    if (T) {
      const off = th ? heelOffset(sk, th, s) : [0, 0, 0]; // the authored y already carries the pelvis rise (lift); the ankle also moves toward the toes
      solveLeg(
        sk,
        s,
        [T[0], T[1], T[2] + off[2]],
        (s === 'left' ? P.kneeDirL : P.kneeDirR) || [s === 'left' ? P.kneeOut : -P.kneeOut, 0, 1],
        (s === 'left' ? P.pitchL || 0 : P.pitchR || 0) - th,
        s === 'left' ? P.footRotL : P.footRotR,
      );
    }
  if (th)
    for (const s of ['left', 'right']) {
      // the toe box keeps its (flat) pose: the toes bone counter-rotates
      if (!P[s === 'left' ? 'footL' : 'footR']) q[s + 'Foot'].multiply(Q().setFromAxisAngle(V(1, 0, 0), th));
      q[s + 'Toes'].multiply(Q().setFromAxisAngle(V(1, 0, 0), -th));
    }
  for (const [s, p] of [
    ['left', P.parmakL],
    ['right', P.parmakR],
  ])
    if (p) q[s + 'Toes'].multiply(Q().setFromAxisAngle(V(1, 0, 0), -p)); // topuk kalkarken parmaklar yerde kalır (yuruyus.js)
  applyOv();
  fk(sk, hp); // the legs first (the arms keep out of the thighs), then the arms
  sk.obst = armObstacles(sk);
  if (sk.obst && P.obstExtra) sk.obst.push(...P.obstExtra);
  sk.desk = P.desk || null; // obstExtra (optional, character frame): another body the arm keeps out of
  for (const [s, A] of [
    ['left', P.armL],
    ['right', P.armR],
  ])
    if (A) solveArm(sk, s, P.symTie && !A.symTie ? { ...A, symTie: true } : A);
  applyOv();
  fk(sk, hp); // refresh the world positions after the IK (the penetration check reads them)
  const bones = {};
  for (const n of ORDER) bones[n] = toEuler(q[n]);
  return {
    root: { pos: [0, 0, 0], rotY: 0, hip: [P.hipX, hipsY - sk.hipsRest.y, P.hipZ] },
    bones,
    hands: { left: 'relaxed', right: 'relaxed' },
    ankleY: sk.rest.hips.y + sk.rest.leftUpperLeg.y + sk.rest.leftLowerLeg.y + sk.rest.leftFoot.y,
  };
}
