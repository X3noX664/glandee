// Les cinq stades du gland, et la larve.
import * as THREE from '/vendor/three.module.js';
import { matiereDessin, matiereContour, matiereGlandEco, matiereTraitGlandEco } from './matieres.js';
import { Q } from './qualite.js';

const V2 = (x, y) => new THREE.Vector2(x, y);
const contour = matiereContour(0.028);
const contourFin = matiereContour(0.016);

function profil(points, n = Q.eco ? 7 : 40, seg = Q.eco ? 10 : 44) {
  const c = new THREE.SplineCurve(points.map(([x, y]) => V2(x, y)));
  const p = c.getPoints(n); p.forEach((v) => (v.x = Math.max(v.x, 0)));
  return new THREE.LatheGeometry(p, seg);
}
function piece(geo, mat, trait = contour) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, mat), new THREE.Mesh(geo, trait));
  return g;
}
// Formes et matières communes à tous les glands : jamais détruites quand l'arbre est redessiné.
export const partages = new Set([contour, contourFin]);
const cache = new Map();
const memo = (k, f) => { if (!cache.has(k)) { const v = f(); cache.set(k, v); partages.add(v); } return cache.get(k); };

// Corps et chapeau : profils tournés, du bas vers le haut.
const corps = (h, r) => profil([[0, -h], [0.05 * r, -h * 0.97], [r * 0.45, -h * 0.84], [r * 0.9, -h * 0.42], [r, 0], [r * 0.86, h * 0.36], [0, h * 0.45]]);
const chapeau = (r, bas, haut) => profil([[r * 0.82, bas + 0.02], [r * 1.1, bas], [r * 1.17, bas + (haut - bas) * 0.3], [r * 0.95, bas + (haut - bas) * 0.72], [r * 0.4, haut * 0.98], [0, haut]]);

function feuille(couleur, ombre, taille) {
  const s = new THREE.Shape(); s.moveTo(0, 0);
  const l = [[0.16, 0.18], [0.1, 0.3], [0.26, 0.42], [0.13, 0.56], [0.27, 0.7], [0.14, 0.83], [0.17, 0.96], [0, 1.12]];
  for (const [x, y] of l) s.quadraticCurveTo(x * 1.25, y - 0.1, x, y);
  for (const [x, y] of [...l].reverse().slice(1)) s.quadraticCurveTo(-x * 1.25, y + 0.08, -x, y);
  s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false, curveSegments: 6 });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 0.28 * p.getY(i) ** 2 + 0.5 * p.getX(i) ** 2);
  g.computeVertexNormals(); g.scale(taille, taille, taille);
  const bord = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#1f0f06' }));
  bord.scale.set(1.12, 1.05, 1); bord.position.set(0, -0.012, 0);
  const nerv = new THREE.Mesh(new THREE.BoxGeometry(0.014 * taille * 2, 0.95 * taille, 0.01), new THREE.MeshBasicMaterial({ color: ombre }));
  nerv.position.set(0, 0.46 * taille, -0.045 * taille); nerv.scale.z = 3.2; nerv.rotation.x = -0.24;
  const m = matiereDessin(couleur, ombre), devant = new THREE.Mesh(g, m), derriere = new THREE.Mesh(g, m);
  devant.position.z = 0.014; derriere.position.z = -0.014;
  const f = new THREE.Group(); f.add(devant, derriere, bord, nerv);
  return f;
}

export function gland(stade) {
  const g = new THREE.Group();
  const chap = () => memo('chap', () => matiereDessin('#b98347', '#6f4420', 1));
  if (stade === 1) {
    const vert = memo('b1', () => matiereDessin('#b4d15a', '#6d8f2c', 0, 0.8));
    const brun = memo('b2', () => matiereDessin('#c98d4a', '#80501f', 0, 0.3));
    g.add(piece(memo('g1', () => profil([[0, -0.27], [0.06, -0.24], [0.15, -0.08], [0.14, 0.08], [0, 0.2]])), vert, contourFin));
    // Écailles qui se recouvrent : rien n'est encore ouvert.
    for (let e = 0; e < 3; e++) for (let k = 0; k < 5; k++) {
      const ec = piece(memo('ec', () => { const s = new THREE.SphereGeometry(0.1, 16, 12); s.scale(0.78, 1.15, 0.34); return s; }), e === 2 ? vert : brun, contourFin);
      const a = ((k + e * 0.5) / 5) * Math.PI * 2;
      ec.position.set(Math.sin(a) * (0.12 - e * 0.012), 0.12 - e * 0.1, Math.cos(a) * (0.12 - e * 0.012));
      ec.rotation.set(0.12, a, 0, 'YXZ'); g.add(ec);
    }
  } else if (stade === 2) {
    g.add(piece(memo('g2', () => corps(0.3, 0.23)), memo('m2', () => matiereDessin('#a9cf4e', '#5f8b2a', 2, 1))));
    const c = piece(memo('c2', () => chapeau(0.245, -0.1, 0.24)), memo('mc2', () => matiereDessin('#a99a4c', '#675d26', 1)));
    g.add(c);
  } else if (stade === 3) {
    g.add(piece(memo('g3', () => corps(0.45, 0.28)), memo('m3', () => matiereDessin('#d9c04c', '#92802a', 2, 1))));
    g.add(piece(memo('c3', () => chapeau(0.29, 0, 0.3)), chap()));
  } else {
    const mur = memo('m4', () => matiereDessin('#c9732b', '#7a3714', 2, 1));
    g.add(piece(memo('g4', () => corps(0.55, 0.33)), mur));
    if (stade === 4) g.add(piece(memo('c4', () => chapeau(0.335, 0.06, 0.37)), chap()));
    if (stade === 5) {
      g.children[0].rotation.z = Math.PI * 0.86; // la pointe en haut : le germe sort
      const creme = memo('cr', () => matiereDessin('#fbf0cf', '#cdb27a'));
      const vert = memo('ti', () => matiereDessin('#a6cc52', '#5e8629'));
      const tige = new THREE.CatmullRomCurve3([[0.18, 0.46, 0], [0.24, 0.62, 0.05], [0.12, 0.8, 0.04], [0.15, 1.0, 0]].map((p) => new THREE.Vector3(...p)));
      g.add(piece(new THREE.TubeGeometry(tige, 24, 0.036, 10), vert, contourFin));
      const racine = new THREE.CatmullRomCurve3([[0.16, 0.45, 0.05], [0.42, 0.38, 0.14], [0.45, 0.02, 0.16], [0.36, -0.36, 0.1], [0.44, -0.7, 0.04]].map((p) => new THREE.Vector3(...p)));
      const gr = new THREE.TubeGeometry(racine, 40, 0.05, 10);
      const p = gr.attributes.position, u = gr.attributes.uv, q = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { // racine qui s'affine
        const c = racine.getPointAt(Math.min(u.getX(i), 1)); q.fromBufferAttribute(p, i).sub(c).multiplyScalar(1 - 0.8 * u.getX(i)).add(c); p.setXYZ(i, q.x, q.y, q.z);
      }
      g.add(piece(gr, creme, contourFin));
      for (const [rz, t] of [[-0.95, 0.5], [0.95, 0.46], [0.05, 0.34]]) {
        const f = feuille('#9ccc48', '#4f7d22', t); f.position.set(0.15, 0.98, 0.01); f.rotation.set(0.15, 0, rz); g.add(f);
      }
      for (const c of g.children) { c.position.multiplyScalar(0.8); c.position.y -= 0.3; c.scale.multiplyScalar(0.8); }
    }
  }
  return g;
}

// Brindille qui porte le gland devant l'ouverture, avec deux feuilles à la couleur du domaine.
export function brindille(info, couleur) {
  const g = new THREE.Group();
  const { P, D, Re, gland: G, note } = info;
  const h = [0, 0.22, 0.25, 0.31, 0.38, 0.5][note.stade];
  const H = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3().crossVectors(D, H).normalize();
  const c = new THREE.CatmullRomCurve3([
    P.clone().addScaledVector(D, Re * 0.9).addScaledVector(H, 0.62).addScaledVector(S, 0.1),
    P.clone().addScaledVector(D, Re + 0.7).addScaledVector(H, 0.98).addScaledVector(S, 0.16),
    G.clone().addScaledVector(H, h + 0.32).addScaledVector(S, 0.06), G.clone().addScaledVector(H, h - 0.04)]);
  if (note.stade !== 5) {
    g.add(piece(new THREE.TubeGeometry(c, 36, 0.045, 10), memo('br', () => matiereDessin('#9a6a3c', '#54331a', 2)), contourFin));
    const ombre = '#' + new THREE.Color().setStyle(couleur).multiplyScalar(0.45).getHexString();
    for (const [t, rz, k] of [[0.62, -1.15, 0.62], [0.72, 1.0, 0.52]]) {
      const f = feuille(couleur, ombre, k); f.position.copy(c.getPointAt(t));
      f.lookAt(f.position.clone().sub(D)); f.rotateZ(rz); g.add(f);
    }
  } else {
    // Le gland germé n'est plus suspendu : il pousse sur un éclat de bois.
    const e = new THREE.CatmullRomCurve3([P.clone().addScaledVector(D, Re * 0.9).addScaledVector(H, -0.72), P.clone().addScaledVector(D, Re + 0.8).addScaledVector(H, -0.95), G.clone().addScaledVector(H, -0.84), G.clone().addScaledVector(D, 0.6).addScaledVector(H, -0.78)]);
    g.add(piece(new THREE.TubeGeometry(e, 30, 0.13, 12), memo('br', () => matiereDessin('#9a6a3c', '#54331a', 2)), contourFin));
  }
  return g;
}

export function larve() {
  const g = new THREE.Group(), seg = [];
  const sph = new THREE.SphereGeometry(1, Q.larve[0], Q.larve[1]);
  const creme = matiereDessin('#fdf0bd', '#d8b568', 0, 0.7), jaune = matiereDessin('#fbdc74', '#d9a83c', 0, 0.8);
  for (let i = 0; i < 9; i++) {
    const s = piece(sph, i === 0 ? jaune : creme, contourFin);
    const r = i === 0 ? 0.155 : 0.135 - Math.abs(i - 3) * 0.007;
    s.scale.setScalar(r); s.userData.r = r; seg.push(s); g.add(s);
  }
  const noir = new THREE.MeshBasicMaterial({ color: '#1d0d06' }), blanc = new THREE.MeshBasicMaterial({ color: '#ffffff' }), rose = new THREE.MeshBasicMaterial({ color: '#f59a78' });
  const tete = seg[0];
  const rond = (m, x, y, z, r, p = 0.5) => { const o = new THREE.Mesh(sph, m); o.position.set(x, y, z); o.scale.set(r, r * 1.2, r * p); tete.add(o); };
  for (const s of [-1, 1]) {
    rond(noir, s * 0.36, 0.2, 0.88, 0.22); rond(blanc, s * 0.36 + 0.06, 0.32, 0.97, 0.08); rond(blanc, s * 0.36 - 0.07, 0.12, 0.99, 0.04);
    rond(rose, s * 0.63, -0.16, 0.76, 0.14, 0.3);
  }
  const sourire = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 20, Math.PI), noir);
  sourire.position.set(0, -0.12, 0.985); sourire.rotation.z = Math.PI; tete.add(sourire);
  g.userData.animer = (t) => seg.forEach((s, i) => {
    const o = Math.sin(t * 2.6 - i * 0.75);
    s.position.set(Math.sin(t * 0.9 - i * 0.42) * 0.045 * i * 0.6, s.userData.r + Math.max(0, o) * 0.05, -i * 0.155);
  });
  g.userData.animer(0);
  return g;
}

// ---------- Version éco : tous les glands d'un stade en un seul dessin ----------
function fusion(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.geo.attributes.position.count; ni += p.geo.index.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let v = 0, i = 0; const c = new THREE.Color();
  for (const { geo, couleur } of parts) {
    const n = geo.attributes.position.count; c.setStyle(couleur, THREE.LinearSRGBColorSpace);
    pos.set(geo.attributes.position.array, v * 3); nor.set(geo.attributes.normal.array, v * 3);
    for (let k = 0; k < n; k++) col.set([c.r, c.g, c.b], (v + k) * 3);
    for (let k = 0; k < geo.index.count; k++) idx[i + k] = geo.index.array[k] + v;
    v += n; i += geo.index.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('couleur', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
const feuilleEco = (rz, t) => {
  const g = new THREE.SphereGeometry(1, 8, 6); g.scale(0.14 * t / 0.5, 0.42 * t / 0.5, 0.03); g.translate(0, 0.42 * t / 0.5, 0);
  g.rotateZ(rz); g.translate(0.15, 0.98, 0.01); return { geo: g, couleur: '#9ccc48' };
};
function geometrieGlandEco(stade) {
  const p = [];
  if (stade === 1) {
    p.push({ geo: profil([[0, -0.27], [0.06, -0.24], [0.15, -0.08], [0.14, 0.08], [0, 0.2]]), couleur: '#b4d15a' }, { geo: chapeau(0.15, -0.02, 0.2), couleur: '#c98d4a' });
  } else if (stade === 2) {
    p.push({ geo: corps(0.3, 0.23), couleur: '#a9cf4e' }, { geo: chapeau(0.245, -0.1, 0.24), couleur: '#a99a4c' });
  } else if (stade === 3) {
    p.push({ geo: corps(0.45, 0.28), couleur: '#d9c04c' }, { geo: chapeau(0.29, 0, 0.3), couleur: '#b98347' });
  } else if (stade === 4) {
    p.push({ geo: corps(0.55, 0.33), couleur: '#c9732b' }, { geo: chapeau(0.335, 0.06, 0.37), couleur: '#b98347' });
  } else {
    const corpsG = corps(0.55, 0.33); corpsG.rotateZ(Math.PI * 0.86);
    const tige = new THREE.CatmullRomCurve3([[0.18, 0.46, 0], [0.24, 0.62, 0.05], [0.12, 0.8, 0.04], [0.15, 1.0, 0]].map((q) => new THREE.Vector3(...q)));
    const racine = new THREE.CatmullRomCurve3([[0.16, 0.45, 0.05], [0.42, 0.38, 0.14], [0.45, 0.02, 0.16], [0.36, -0.36, 0.1], [0.44, -0.7, 0.04]].map((q) => new THREE.Vector3(...q)));
    p.push({ geo: corpsG, couleur: '#c9732b' }, { geo: new THREE.TubeGeometry(tige, 8, 0.04, 5), couleur: '#a6cc52' }, { geo: new THREE.TubeGeometry(racine, 10, 0.04, 5), couleur: '#fbf0cf' },
      feuilleEco(-0.95, 0.5), feuilleEco(0.95, 0.46), feuilleEco(0.05, 0.34));
    for (const x of p) { x.geo.scale(0.8, 0.8, 0.8); x.geo.translate(0, -0.3, 0); }
  }
  return fusion(p);
}

// liste : [{ pos: Vector3, yaw: nombre, stade: 1 à 5 }]. Un dessin pour le gland, un pour son contour à l'encre.
export function glandsEco(liste) {
  const g = new THREE.Group(), mat = matiereGlandEco(), trait = matiereTraitGlandEco(0.03);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), un = new THREE.Vector3(1, 1, 1);
  for (let st = 1; st <= 5; st++) {
    const siens = liste.filter((n) => n.stade === st); if (!siens.length) continue;
    const geo = geometrieGlandEco(st);
    const corps3d = new THREE.InstancedMesh(geo, mat, siens.length), encre = new THREE.InstancedMesh(geo, trait, siens.length);
    siens.forEach((n, i) => { M.compose(n.pos, q.setFromAxisAngle(Y, n.yaw), un); corps3d.setMatrixAt(i, M); encre.setMatrixAt(i, M); });
    corps3d.frustumCulled = encre.frustumCulled = false;
    g.add(corps3d, encre);
  }
  return g;
}

// Une brindille droite par note, de l'ouverture jusqu'au-dessus du gland.
export function brindillesEco(liste) {
  const geo = new THREE.CylinderGeometry(0.045, 0.045, 1, 5, 1, true); geo.translate(0, 0.5, 0);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#8a5a30' }), Math.max(1, liste.length));
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3();
  liste.forEach((n, i) => {
    d.subVectors(n.fin, n.debut); const L = d.length();
    M.compose(n.debut, q.setFromUnitVectors(Y, d.divideScalar(L)), new THREE.Vector3(1, L, 1)); m.setMatrixAt(i, M);
  });
  m.count = liste.length; m.frustumCulled = false;
  return m;
}
