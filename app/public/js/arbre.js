// Construit l'arbre : tronc, branches (domaines), galeries creuses et ouvertures vers les glands.
import * as THREE from '/vendor/three.module.js';
import { Q } from './qualite.js';
import { trousVides, ajouterTrou, matiereBois, matiereEcorce, matiereContour, matiereTranche, matiereRayon, matiereLiane } from './matieres.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, t) => a + (b - a) * t;
export const RAYON_TROU = 0.31;

// Tube le long d'une courbe. loc = coordonnées dans le bois (tour + longueur), sans couture.
function tube(courbe, t0, t1, rayon, nLong, nTour) {
  const pos = [], nor = [], loc = [], axe = [], uv = [], idx = [];
  const L = courbe.getLength();
  const T0 = courbe.getTangentAt(t0);
  const N = V(0, 0, 1);
  if (Math.abs(T0.dot(N)) > 0.9) N.set(1, 0, 0);
  N.addScaledVector(T0, -N.dot(T0)).normalize();
  const B = V(0, 0, 0), dir = V(0, 0, 0);
  for (let i = 0; i <= nLong; i++) {
    const t = mix(t0, t1, i / nLong);
    const P = courbe.getPointAt(t), T = courbe.getTangentAt(t);
    N.addScaledVector(T, -N.dot(T)).normalize();
    B.crossVectors(T, N);
    for (let j = 0; j <= nTour; j++) {
      const a = (j / nTour) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const r = rayon(t, a);
      dir.set(0, 0, 0).addScaledVector(N, c).addScaledVector(B, s);
      pos.push(P.x + dir.x * r, P.y + dir.y * r, P.z + dir.z * r);
      nor.push(dir.x, dir.y, dir.z);
      loc.push(c * r, s * r, t * L); axe.push(T.x, T.y, T.z);
      uv.push(j / nTour, t * L);
    }
  }
  const m = nTour + 1;
  for (let i = 0; i < nLong; i++) for (let j = 0; j < nTour; j++) {
    const a = i * m + j, b = a + m, c = b + 1, d = a + 1;
    idx.push(a, d, b, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('loc', new THREE.Float32BufferAttribute(loc, 3));
  g.setAttribute('axe', new THREE.Float32BufferAttribute(axe, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function creux(groupe, courbe, { ext, int, tExt, tInt, trous, nTour, coupe, g0 = 0 }) {
  // Maillage assez fin pour que le relief soit de la vraie matière, visible jusque dans la silhouette.
  const L = courbe.getLength();
  const tour = Math.min(nTour, Q.maille.tour);
  // Rien n'est rond ni droit dans un arbre : bosses, méplats et renflements, plus discrets au fond des galeries.
  const bosse = (t, a) => Math.sin(a * 2 + t * L * 0.9 + g0) * 0.045 + Math.sin(a * 3 - t * L * 1.7 + g0 * 2) * 0.035 + Math.sin(t * L * 1.25 + g0) * 0.045;
  const gExt = tube(courbe, tExt[0], tExt[1], (t, a) => ext(t, a) * (1 + bosse(t, a)), Math.ceil(L / Q.maille.ext), tour);
  const [ecorce, trait, bois] = [
    new THREE.Mesh(gExt, matiereEcorce(trous)),
    new THREE.Mesh(gExt, matiereContour(0.05, trous)),
    new THREE.Mesh(tube(courbe, tInt[0], tInt[1], (t, a) => int(t, a) * (1 + bosse(t, a) * 0.7), Math.ceil(L / Q.maille.int), Math.min(72, Q.maille.tour)), matiereBois(trous, coupe)),
  ];
  // Dehors, l'écorce est dessinée d'abord ; dedans, c'est le bois. La carte saute ce qui est caché.
  ecorce.userData.ordre = [0, 4]; bois.userData.ordre = [2, 0]; trait.userData.ordre = [3, 5];
  groupe.add(ecorce, trait, bois);
}

// Place de chaque branche autour du tronc : [cap en degrés, 0 = face à toi, hauteur]. L'ordre des domaines ne change jamais,
// donc un domaine garde sa place quand l'arbre grandit.
const PLACES = [[76, 5.4], [-78, 6.6], [166, 8.4], [118, 7.4], [-125, 5.6], [48, 8.9], [-48, 9.1], [150, 6.0], [-160, 7.2], [14, 7.7], [-100, 8.3], [92, 9.4]];
const PAR_BRANCHE = 20, MAX_A_RANGER = 10;

export function construireArbre(foret) {
  const groupe = new THREE.Group();
  const tronc = {
    courbe: new THREE.CatmullRomCurve3([V(0, -0.4, 0), V(0.1, 3, 0), V(-0.12, 6.4, -0.1), V(0.1, 10, 0.05), V(0.35, 13.2, 0)]),
    trous: trousVides(),
  };
  const rExtT = (t, a) => mix(1.75, 0.35, Math.pow(t, 1.8)) + Math.exp(-t * 17) * (0.75 + 0.55 * Math.cos(a * 5));
  const rIntT = (t) => mix(0.92, 0.12, Math.pow(t, 2.4));
  const LT = tronc.courbe.getLength();
  // Paramètre du tronc à une hauteur donnée.
  tronc.tAuNiveau = (y) => {
    let a = 0, b = 1;
    for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (tronc.courbe.getPointAt(m).y < y) a = m; else b = m; }
    return (a + b) / 2;
  };

  // La souche sciée, face à toi : l'entrée de l'arbre.
  const hE = 3.1, tE = tronc.tAuNiveau(hE), pE = tronc.courbe.getPointAt(tE);
  const RE = 1.42, rE = 0.7, LE = 3.6;
  const entree = {
    courbe: new THREE.LineCurve3(pE.clone(), pE.clone().add(V(0, 0, LE))),
    trous: trousVides(), t: tE, point: pE, longueur: LE, rInt: rE,
  };
  ajouterTrou(tronc.trous, pE, V(0, 0, 1), rE * 0.88, 0.5);
  creux(groupe, entree.courbe, {
    ext: () => RE, int: () => rE, tExt: [0.28, 1], tInt: [0.04, 1], trous: entree.trous, nTour: 128,
    coupe: { point: pE, axe: tronc.courbe.getTangentAt(tE), rayon: rIntT(tE) - 0.1 },
  });
  const tranche = new THREE.Mesh(new THREE.RingGeometry(rE * 0.93, RE * 1.09, Q.tranche[0], Q.tranche[1]), matiereTranche(rE, RE, Math.max(3, new Set(foret.notes.map((n) => n.domaine).filter(Boolean)).size)));
  tranche.position.copy(pE).add(V(0, 0, LE));
  groupe.add(tranche);

  // Branches : seulement les domaines qui ont des notes. Au-delà de 20, le domaine fait une deuxième branche.
  const branches = [], notes = new Map(), rayonDeJour = matiereRayon();
  const lots = [];
  foret.domaines.forEach((d, i) => {
    const siennes = attirer(foret.notes.filter((n) => n.domaine === d.id), foret.liens);
    for (let k = 0; k < siennes.length; k += PAR_BRANCHE) lots.push({ d, place: k === 0 ? i : null, notes: siennes.slice(k, k + PAR_BRANCHE) });
  });
  const prises = new Set(lots.filter((l) => l.place !== null).map((l) => l.place));
  for (const l of lots) if (l.place === null) { let p = foret.domaines.length; while (prises.has(p)) p++; prises.add(p); l.place = p; }

  for (const lot of lots) {
    const [cap, h] = PLACES[lot.place] ?? [(lot.place * 137.5) % 360, 5.2 + ((lot.place * 1.7) % 4.2)];
    const a = cap * Math.PI / 180, t = tronc.tAuNiveau(h), o = tronc.courbe.getPointAt(t);
    const long = 6.6 + 0.16 * Math.max(0, lot.notes.length - 3);
    const plat = V(Math.sin(a), 0, Math.cos(a)), dir = plat.clone().add(V(0, 0.26, 0)).normalize();
    const p2 = o.clone().addScaledVector(dir, 2.4), fin = o.clone().addScaledVector(plat, long).add(V(0, 2.5, 0)).addScaledVector(V(plat.z, 0, -plat.x), 0.7);
    const courbe = new THREE.CatmullRomCurve3([o.clone(), o.clone().addScaledVector(dir, 1.2), p2,
      p2.clone().lerp(fin, 0.36).add(V(0, -0.42 - 0.1 * Math.sin(lot.place * 2.3), 0)).addScaledVector(V(plat.z, 0, -plat.x), 0.34 * Math.cos(lot.place * 1.9)),
      p2.clone().lerp(fin, 0.7).add(V(0, -0.05, 0)).addScaledVector(V(plat.z, 0, -plat.x), -0.3 * Math.cos(lot.place * 1.9)), fin]);
    const br = {
      domaine: lot.d, g0: lot.place * 1.7, courbe, L: courbe.getLength(), t, trous: trousVides(),
      // Assez large pour qu'une ouverture tienne dans la galerie, puis la branche s'affine au bout.
      ext: (u) => mix(1.06, 0.8, u) - 0.5 * THREE.MathUtils.smoothstep(u, 0.86, 1),
      int: (u) => mix(0.6, 0.47, u) - 0.36 * THREE.MathUtils.smoothstep(u, 0.86, 1),
      coupe: { point: o, axe: tronc.courbe.getTangentAt(t), rayon: rIntT(t) - 0.1 },
    };
    ajouterTrou(tronc.trous, o, dir, br.int(0) * 0.84, 0.25);
    branches.push(br);
    // Jusqu'à 4 rangées autour de la branche. La face visible d'abord.
    const N = lot.notes.length, rangees = N <= 4 ? 1 : N <= 8 ? 2 : 4;
    lot.notes.forEach((n, k) => {
      const r = k % rangees, rang = Math.floor(k / rangees), nb = Math.ceil((N - r) / rangees);
      const u = nb === 1 ? 0.6 + r * 0.05 : mix(0.36, 0.8, rang / (nb - 1)) + (rangees > 1 ? r * 0.022 : 0);
      const T = courbe.getTangentAt(u), cote = r % 2 ? -1 : 1;
      const face = V(0, 0, 0).crossVectors(T, V(0, 1, 0)).normalize(); if (face.z < -0.15 || (Math.abs(face.z) <= 0.15 && face.x < 0)) face.negate();
      const montee = rangees === 1 ? (k % 2 ? 0.3 : -0.22) : r < 2 ? -0.2 : 1.15;
      percer(n, br, u, face.multiplyScalar(cote).add(V(0, montee, 0)), T);
    });
  }
  // Ce qui n'est pas encore rangé bourgeonne sur le tronc.
  const souche = { domaine: { id: 'a-ranger', nom: 'À ranger', couleur: '#d9c7a0' }, courbe: tronc.courbe, L: LT, ext: (u) => rExtT(u, 0.3), int: rIntT, trous: tronc.trous, tronc: true };
  foret.notes.filter((n) => !n.domaine).slice(-MAX_A_RANGER).forEach((n, k) => {
    const a = (k % 2 ? -0.42 : 0.42), u = tronc.tAuNiveau(5.3 + k * 0.5);
    percer(n, souche, u, V(Math.sin(a), 0, Math.cos(a)), tronc.courbe.getTangentAt(u));
  });

  function percer(n, br, u, vers, T) {
    const P = br.courbe.getPointAt(u), D = vers.addScaledVector(T, -vers.dot(T)).normalize();
    const Re = br.ext(u), Ri = br.int(u);
    ajouterTrou(br.trous, P, D, RAYON_TROU, 1.0);
    // Petite galerie de sortie à travers l'épaisseur du bois.
    const sortie = new THREE.LineCurve3(P.clone().addScaledVector(D, Ri * 0.3), P.clone().addScaledVector(D, Re + 0.18));
    const us = trousVides(); ajouterTrou(us, P.clone().addScaledVector(D, Re + 0.3), V(0, 1, 0), 0.0001, 0.4);
    groupe.add(new THREE.Mesh(tube(sortie, 0, 1, () => RAYON_TROU * 1.28, Q.sortie[0], Q.sortie[1]), matiereBois(us, { point: P, axe: T, rayon: Ri - 0.09 })));
    const jour = new THREE.Mesh(new THREE.CylinderGeometry(RAYON_TROU * 0.8, RAYON_TROU * 1.25, Re + Ri * 0.9, Q.cone, 1, true), rayonDeJour);
    jour.position.copy(P).addScaledVector(D, (Re - Ri * 0.9) / 2); jour.quaternion.setFromUnitVectors(V(0, 1, 0), D);
    jour.renderOrder = 10; groupe.add(jour);
    notes.set(n.id, { note: n, branche: br, u, P, D, Re, gland: P.clone().addScaledVector(D, Re + 1.5), oeil: P.clone().addScaledVector(D, Re - 0.66) });
  }

  creux(groupe, tronc.courbe, { ext: rExtT, int: rIntT, tExt: [0, 1], tInt: [0.1, 0.96], trous: tronc.trous, nTour: 168, g0: 1.3 });
  for (const br of branches) {
    creux(groupe, br.courbe, {
      ext: br.ext, int: br.int, tExt: [Math.min(0.12, 0.9 / br.L), 1], tInt: [0.02, 0.985], trous: br.trous, nTour: 96, coupe: br.coupe, g0: br.g0,
    });
    // Bout de branche refermé.
    const bout = new THREE.Mesh(new THREE.SphereGeometry(br.ext(1) * 1.0, Q.bout[0], Q.bout[1]), matiereEcorce(trousVides()));
    bout.geometry.setAttribute('loc', bout.geometry.attributes.position.clone());
    bout.geometry.setAttribute('axe', new THREE.Float32BufferAttribute(new Float32Array(bout.geometry.attributes.position.count * 3).fill(0.577), 3));
    bout.position.copy(br.courbe.getPointAt(1));
    groupe.add(bout);
  }

  groupe.add(feuillage(branches, tronc, [...notes.values()]));
  if (Q.plaques) groupe.add(plaques([{ courbe: tronc.courbe, L: LT, ext: rExtT, tronc: true, trous: tronc.trous }, ...branches]));
  const gites = Q.vers ? trouverGites(branches) : [];

  // --- Chemins : toujours par l'intérieur du bois ---
  const surBranche = (br, u0, u1) => {
    const n = Math.max(2, Math.ceil(Math.abs(u1 - u0) * br.L / 0.7)), pts = [];
    for (let i = 0; i <= n; i++) pts.push(br.courbe.getPointAt(mix(u0, u1, i / n)));
    return pts;
  };
  const surTronc = (t0, t1) => {
    const long = Math.abs(t1 - t0) * LT; if (long < 1) return [tronc.courbe.getPointAt((t0 + t1) / 2)];
    const marge = 0.45 / LT * Math.sign(t1 - t0), n = Math.max(1, Math.ceil(long / 0.9)), pts = [];
    for (let i = 0; i <= n; i++) pts.push(tronc.courbe.getPointAt(mix(t0 + marge, t1 - marge, i / n)));
    return pts;
  };
  const versNote = (br, uDe, a) => {
    const s = Math.sign(a.u - uDe) || 1, recul = Math.min(0.45 / br.L, Math.abs(a.u - uDe) / 2);
    return [...surBranche(br, uDe, a.u - s * recul), a.P.clone().addScaledVector(a.D, 0.04), a.oeil.clone()];
  };
  const arrivee = (b, tDepuis) => (b.branche.tronc
    ? [...surTronc(tDepuis, b.u), b.P.clone().addScaledVector(b.D, 0.04), b.oeil.clone()]
    : [...surTronc(tDepuis, b.branche.t), ...versNote(b.branche, 0.75 / b.branche.L, b)]);
  function chemin(deId, versId) {
    const a = notes.get(deId), b = notes.get(versId);
    let pts;
    if (a.branche === b.branche) {
      const s = Math.sign(b.u - a.u) || 1, recul = Math.min(0.4 / a.branche.L, Math.abs(b.u - a.u) / 3);
      pts = [a.oeil.clone(), ...versNote(a.branche, a.u + s * recul, b)];
    } else if (a.branche.tronc) pts = [a.oeil.clone(), ...arrivee(b, a.u)];
    else pts = [a.oeil.clone(), ...surBranche(a.branche, a.u - 0.4 / a.branche.L, 0.75 / a.branche.L), ...arrivee(b, a.branche.t)];
    return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  }
  function cheminEntree(depuis, versId) {
    const z = pE.clone();
    return new THREE.CatmullRomCurve3([depuis.clone(), z.clone().add(V(0, 0.05, LE + 2.6)), z.clone().add(V(0, 0, LE)), z.clone().add(V(0, 0, 2)), z.clone().add(V(0, 0.05, 0.7)),
      ...arrivee(notes.get(versId), tE)], false, 'centripetal');
  }

  return { groupe, tronc, entree, branches, notes, chemin, cheminEntree, tranche, gites };
}

// Les notes liées s'attirent : sur sa branche, une note vient se placer juste après celle à laquelle elle est reliée.
function attirer(notes, liens) {
  const ordre = [];
  for (const n of notes) {
    const amis = new Set(liens.flatMap((l) => (l.de === n.id ? [l.vers] : l.vers === n.id ? [l.de] : [])));
    const i = ordre.findLastIndex((x) => amis.has(x.id));
    if (i < 0) ordre.push(n); else ordre.splice(i + 1, 0, n);
  }
  return ordre;
}

// Une liane par lien, de gland à gland. Tout tient dans un seul maillage : un seul dessin, quel que soit le nombre.
export const COULEURS_LIENS = { prerequis: '#f2d27a', enchainement: '#d9482b', defense: '#3d86b8', analogie: '#9a68bd' };
export const TOUTES_LES_LIANES = 60;
export function lianes(liens, notes, neuve) {
  const rang = new Map([...notes.keys()].map((id, i) => [id, i])), utiles = liens.filter((l) => rang.has(l.de) && rang.has(l.vers));
  if (!utiles.length) return null;
  const pos = [], nor = [], infos = [], teinte = [], brin = [], idx = [], c = new THREE.Color(), [nl, nt] = Q.liane;
  for (const l of utiles) {
    const a = notes.get(l.de), b = notes.get(l.vers), base = pos.length / 3;
    const A = a.gland.clone().add(V(0, 0.55, 0)), B = b.gland.clone().add(V(0, 0.55, 0)), d = A.distanceTo(B), M = A.clone().lerp(B, 0.5);
    // Elle contourne le tronc et pend entre les deux, comme une vraie liane.
    const r = Math.hypot(M.x, M.z), loin = Math.max(r, d > 4 ? 3.4 : r); if (r < 0.2) M.set(A.z, M.y, -A.x).setLength(loin).setY((A.y + B.y) / 2); else { M.x *= loin / r; M.z *= loin / r; }
    M.y -= Math.min(1.5, 0.25 + d * 0.13);
    const ligne = new THREE.CatmullRomCurve3([A, A.clone().lerp(M, 0.5).add(V(0, -d * 0.03, 0)), M, B.clone().lerp(M, 0.5).add(V(0, -d * 0.03, 0)), B]);
    // Jamais droite : elle serpente, sauf à ses deux attaches.
    const g0 = base * 0.37, serpente = ligne.getSpacedPoints(12).map((p, i) => { const e = 0.17 * Math.sin((i / 12) * Math.PI); return p.add(V(Math.sin(i * 1.9 + g0) * e, Math.cos(i * 2.3 + g0) * e, Math.sin(i * 1.4 + g0 * 2) * e)); });
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(serpente), nl, 0.05, nt);
    c.setStyle(COULEURS_LIENS[l.type] ?? '#f2d27a', THREE.LinearSRGBColorSpace);
    const recent = l.de === neuve || l.vers === neuve ? 1 : 0, sens = l.vers === neuve ? 0 : 1, uv = g.attributes.uv;
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    for (let i = 0; i < uv.count; i++) { infos.push(rang.get(l.de), rang.get(l.vers), recent, sens ? 1 - uv.getX(i) : uv.getX(i)); teinte.push(c.r, c.g, c.b); brin.push(uv.getY(i), uv.getX(i) * d); }
    for (const i of g.index.array) idx.push(i + base);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('infos', new THREE.Float32BufferAttribute(infos, 4)); g.setAttribute('teinte', new THREE.Float32BufferAttribute(teinte, 3)); g.setAttribute('brin', new THREE.Float32BufferAttribute(brin, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, matiereLiane(utiles.length <= TOUTES_LES_LIANES)); m.frustumCulled = false;
  m.userData = { rang, neuves: utiles.some((l) => l.de === neuve || l.vers === neuve) };
  return m;
}

// Où dorment les vers : au fond des galeries, avant la première ouverture. Le dernier prend le soleil sur l'écorce.
function trouverGites(branches) {
  const poser = (br, u, rayon, sens, taille, dehors) => {
    const T = br.courbe.getTangentAt(u).multiplyScalar(sens), H = V(0, 1, 0).addScaledVector(T, -T.y).normalize();
    const pos = br.courbe.getPointAt(u).addScaledVector(H, dehors ? rayon : -rayon);
    return { pos, taille, q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, 0).crossVectors(H, T), H, T)) };
  };
  const g = branches.slice(0, 4).map((br, i) => poser(br, 0.24 + 0.02 * i, br.int(0.24) * 0.98, i % 2 ? 1 : -1, 0.5 + 0.07 * (i % 3), false));
  if (branches.length) g.push(poser(branches[0], 0.3, branches[0].ext(0.3) * 1.07, 1, 1.15, true));
  return g;
}

// Plaques d'écorce qui se décollent, et quelques-unes tombées au pied.
function plaques(tubes) {
  const forme = new THREE.Shape([[-0.5, -0.8], [-0.1, -1], [0.38, -0.85], [0.5, -0.2], [0.36, 0.3], [0.46, 0.75], [0.05, 1], [-0.4, 0.78], [-0.34, 0.2], [-0.52, -0.25]].map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(forme, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.06, bevelSegments: 1 });
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 0.55 * p.getX(i) ** 2 + 0.22 * Math.max(0, p.getY(i)) ** 2);
  g.computeVertexNormals();
  const max = tubes.length * Q.plaques * 3, corps = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ flatShading: true }), max), trait = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: '#1a0b06', side: THREE.BackSide }), max);
  let graine = 91; const al = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  const M = new THREE.Matrix4(), X = V(0, 0, 0), Y = V(0, 0, 0), R = V(0, 0, 0), e = V(1, 1, 1), col = new THREE.Color(); let n = 0;
  const poser = (P, taille) => {
    M.makeBasis(X, Y, R).scale(e.set(taille, taille * (0.8 + al() * 0.6), taille)).setPosition(P); corps.setMatrixAt(n, M);
    M.scale(e.set(1.13, 1.08, 1.3)); trait.setMatrixAt(n, M); corps.setColorAt(n++, col.set(['#8a5c38', '#a87748', '#6f4527', '#bb8b58'][Math.floor(al() * 4)]));
  };
  for (const b of tubes) for (let k = 0; k < Q.plaques * (b.tronc ? 3 : 1); k++) {
    const u = b.tronc ? 0.08 + al() * 0.75 : 0.2 + al() * 0.62, a = al() * 6.28;
    Y.copy(b.courbe.getTangentAt(u)); X.set(Math.abs(Y.y) > 0.8 ? 1 : 0, Math.abs(Y.y) > 0.8 ? 0 : 1, 0); R.crossVectors(X, Y).normalize().applyAxisAngle(Y, a);
    const P = b.courbe.getPointAt(u).addScaledVector(R, b.ext(u, 0.3) * 1.04 + 0.05);
    const gene = b.trous.trous.value.slice(0, b.trous.nTrous.value).some((t, i) => { const d = b.trous.axes.value[i], w = P.clone().sub(t), s = w.x * d.x + w.y * d.y + w.z * d.z; return s > 0 && w.addScaledVector(d, -s).length() < t.w + 0.5; });
    if (gene) continue;
    Y.applyAxisAngle(R, al() * 0.6 - 0.3); X.crossVectors(Y, R).normalize(); R.applyAxisAngle(X, 0.1 + al() * 0.28); Y.crossVectors(R, X);
    poser(P, 0.15 + al() * 0.17);
  }
  for (let k = 0; k < 16; k++) { const a = al() * 6.28, r = 2.6 + al() * 3; X.set(Math.cos(a), 0, Math.sin(a)); R.set(0.1, 1, 0.1).normalize(); Y.crossVectors(R, X).normalize(); X.crossVectors(Y, R); poser(V(Math.sin(a) * r, 0.05, Math.cos(a) * r), 0.16 + al() * 0.16); }
  corps.count = trait.count = n; corps.frustumCulled = trait.frustumCulled = false;
  const G = new THREE.Group(); G.add(corps, trait); return G;
}

// Le feuillage sert de repère : une couleur par domaine.
function feuillage(branches, tronc, notes) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 192;
  const x = c.getContext('2d');
  x.translate(64, 184); x.lineJoin = 'round';
  x.beginPath(); x.moveTo(0, 0);
  const lobes = [[26, -26], [16, -44], [42, -62], [20, -82], [46, -104], [22, -122], [32, -146], [0, -174]];
  for (const [a, b] of lobes) x.quadraticCurveTo(a * 1.25, b + 16, a, b);
  for (const [a, b] of [...lobes].reverse().slice(1)) x.quadraticCurveTo(-a * 1.25, b - 12, -a, b);
  x.closePath();
  x.fillStyle = '#fff'; x.fill(); x.lineWidth = 7; x.strokeStyle = '#2a1408'; x.stroke();
  x.lineWidth = 3.5; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -158);
  for (const y of [-40, -76, -112]) { x.moveTo(0, y); x.lineTo(24, y - 20); x.moveTo(0, y); x.lineTo(-24, y - 20); }
  x.globalAlpha = 0.55; x.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Q.aniso;

  const sources = branches.map((b) => ({ p: b.courbe.getPointAt(1), c: b.domaine.couleur, n: Math.round(150 * Q.feuilles), r: 1.7 }));
  sources.push({ p: tronc.courbe.getPointAt(1), c: '#7d9a3c', n: Math.round(190 * Q.feuilles), r: 2.1 });
  const SOL = Q.feuillesSol, total = sources.reduce((s, a) => s + a.n, 0);
  const g = new THREE.PlaneGeometry(0.42, 0.63); g.translate(0, 0.3, 0);
  const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide }), total + SOL);
  let graine = 7; const al = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  let i = 0, essais = 0;
  for (const s of sources) for (let k = 0; k < s.n; k++) {
    const d = V(al() * 2 - 1, al() * 1.5 - 0.6, al() * 2 - 1).normalize().multiplyScalar(s.r * Math.cbrt(0.12 + al() * 0.88));
    d.y *= 0.72;
    // Jamais de feuille entre l'oeil et un gland.
    const p = s.p.clone().add(d);
    const gene = notes.some((n) => { const w = p.clone().sub(n.P), a = Math.max(0, w.dot(n.D)); return a < 9 && w.addScaledVector(n.D, -a).length() < 0.9 + a * 0.22; });
    if (gene) { if (++essais < 6000) { k--; continue; } else break; }
    e.set(al() * 2.2 - 1.1, al() * 6.28, al() * 6.28); q.setFromEuler(e);
    const t = 0.8 + al() * 0.75;
    M.compose(p, q, V(t, t, t)); m.setMatrixAt(i, M);
    col.setStyle(s.c).multiplyScalar(0.34 + al() * 0.22 + 0.72 * Math.max(0, 0.5 + 0.5 * (d.x * 0.62 + d.y * 0.95 + d.z * 0.42) / s.r)); m.setColorAt(i++, col);
  }
  // Feuilles tombées au pied de l'arbre, à la couleur de la branche au-dessus.
  for (let k = 0; k < SOL && i < total + SOL; k++) {
    const s = sources[k % sources.length], a = al() * 6.28, r = 1.2 + 6.5 * Math.sqrt(al());
    const x = s.p.x * 0.55 + Math.cos(a) * r, z = s.p.z * 0.55 + Math.sin(a) * r;
    if (Math.hypot(x, z) < 2.4) continue;
    e.set(-1.57 + al() * 0.5 - 0.25, al() * 0.5 - 0.25, al() * 6.28); q.setFromEuler(e);
    M.compose(V(x, 0.05 + al() * 0.05, z), q, V(1, 1, 1).multiplyScalar(0.6 + al() * 0.5)); m.setMatrixAt(i, M);
    col.setStyle(s.c).multiplyScalar(0.42 + al() * 0.35); m.setColorAt(i++, col);
  }
  m.count = i;
  return m;
}
