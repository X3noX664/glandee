// La 3D, seule. Elle ne connaît ni la recherche ni la fiche : elle montre un tronc et voyage dedans.
import * as THREE from '/vendor/three.module.js';
import { construireArbre, lianes } from './arbre.js';
import { gland, brindille, larve, partages, glandsEco, brindillesEco } from './glands.js';
import { Q, choix, eco } from './qualite.js';
import { partage, matiereCiel, matiereSol, matiereSeve } from './matieres.js';

const lisse = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const borne = (x, a, b) => Math.min(b, Math.max(a, x));
const doux = matchMedia('(prefers-reduced-motion: reduce)');
const HAUT = new THREE.Vector3(0, 1, 0);

export function creerScene({ toile, zoneNoms, surDepart, surArrivee, surForet, surChoix, surPanne }) {
  const rendu = new THREE.WebGLRenderer({ canvas: toile, antialias: Q.antialias, powerPreference: eco ? 'default' : 'high-performance' });
  let ratio = Math.min(devicePixelRatio, Q.ratio);
  rendu.setPixelRatio(ratio);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(48, 1, 0.03, 160);
  const ciel = new THREE.Mesh(new THREE.SphereGeometry(110, ...Q.ciel), matiereCiel());
  ciel.renderOrder = 9; scene.add(ciel); // en dernier : seulement là où rien ne le cache
  const sol = new THREE.Mesh(new THREE.CircleGeometry(26, Q.sol), matiereSol());
  sol.rotation.x = -Math.PI / 2; scene.add(sol);
  const ver = larve(); ver.rotation.y = 0.35; scene.add(ver);
  const vers = Array.from({ length: Q.vers }, () => { const v = larve(); v.visible = false; scene.add(v); return v; });
  const soleil = new THREE.DirectionalLight('#fff3d6', 2.6); soleil.position.set(6, 7, 4.5); scene.add(soleil, new THREE.HemisphereLight('#dfe8c0', '#4a3020', 1.5));

  let arbre = null, vivant = null, liane = null, pousse = 1, noms = [], etiquettes = [], choisiLe = -1e9, sale = true, enAttente = null, chantier = 0;
  const etat = { mode: 'foret', note: null, venant: null, voyage: null, tronc: null, derniere: [] };
  const DEPART = { cap: 0.16, site: 0.06, dist: 20 };
  const orbite = { ...DEPART, vCap: DEPART.cap, vSite: DEPART.site, vDist: DEPART.dist };
  const centre = new THREE.Vector3(0.2, 6.9, 0.6);
  const posOrbite = (o = new THREE.Vector3()) => o.set(centre.x + Math.sin(orbite.vCap) * Math.cos(orbite.vSite) * orbite.vDist, Math.max(0.6, centre.y + Math.sin(orbite.vSite) * orbite.vDist), centre.z + Math.cos(orbite.vCap) * Math.cos(orbite.vSite) * orbite.vDist);
  const mat = new THREE.Matrix4(), regard = new THREE.Quaternion(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), qA = new THREE.Quaternion();
  const viser = (de, vers, q) => q.setFromRotationMatrix(mat.lookAt(de, vers, HAUT));
  const souris = { x: 0, y: 0, sx: 0, sy: 0 };
  let decalage = 0, largeur = 1, hauteur = 1, actif = true, dedans = null;

  const jeter = (g) => g.traverse((o) => {
    if (o.geometry && !partages.has(o.geometry)) o.geometry.dispose();
    for (const m of [o.material].flat()) if (m && !partages.has(m)) { m.map?.dispose(); m.dispose(); }
    if (o.isInstancedMesh) o.dispose();
  });

  // Le nouvel arbre est prêt et compilé avant que l'ancien disparaisse.
  async function charger(foret, neuve = null) {
    if (etat.voyage) { enAttente = [foret, neuve]; return; }
    const tour = ++chantier, a = construireArbre(foret), g = new THREE.Group();
    g.add(a.groupe);
    for (const info of a.notes.values()) {
      info.cap = Math.atan2(info.P.x - info.gland.x, info.P.z - info.gland.z);
      if (eco) continue;
      const o = gland(info.note.stade); o.position.copy(info.gland); o.rotation.y = info.cap;
      info.objet = o; g.add(o, brindille(info, info.branche.domaine.couleur));
    }
    if (eco) {
      const l = [...a.notes.values()], haut = [0, 0.22, 0.25, 0.31, 0.38, 0.5];
      g.add(glandsEco(l.map((n) => ({ pos: n.gland, yaw: n.cap, stade: n.note.stade }))),
        brindillesEco(l.map((n) => ({ debut: n.P.clone().addScaledVector(n.D, n.Re * 0.9).add(new THREE.Vector3(0, 0.62, 0)), fin: n.gland.clone().add(new THREE.Vector3(0, haut[n.note.stade] + 0.32, 0)) }))));
    }
    const li = lianes(foret.liens, a.notes, neuve); if (li) g.add(li);
    await rendu.compileAsync(g, camera, scene);
    if (tour !== chantier) { jeter(g); return; }
    if (etat.voyage) { jeter(g); enAttente = [foret, neuve]; return; }
    const ancien = vivant; scene.add(g); if (ancien) { scene.remove(ancien); jeter(ancien); }
    vivant = g; arbre = a; liane = li; dedans = null; marquer();
    pousse = li?.userData.neuves && !doux.matches ? 0 : 1; if (li) li.material.uniforms.pousse.value = pousse;
    vers.forEach((v, i) => { const p = a.gites[i]; v.visible = Boolean(p); if (p) { v.position.copy(p.pos); v.quaternion.copy(p.q); v.scale.setScalar(p.taille); } });
    if (etat.tronc !== foret.tronc) Object.assign(orbite, DEPART);
    etat.tronc = foret.tronc;
    ver.position.copy(a.entree.point).add(new THREE.Vector3(0.12, -a.entree.rInt * 0.97, a.entree.longueur - 0.12));
    if (etat.mode === 'note' && !a.notes.has(etat.note)) { etat.mode = 'foret'; etat.note = null; }
    creerNoms(neuve);
    if (etat.mode === 'foret') surForet();
  }
  const marquer = () => { sale = true; };

  // ---------- Voyage ----------
  function voyager(id, lien = null) {
    const b = arbre?.notes.get(id);
    if (!b || etat.voyage || (etat.mode === 'note' && etat.note === id)) return false;
    const de = etat.mode === 'note' ? etat.note : null;
    const courbe = de ? arbre.chemin(de, id) : arbre.cheminEntree(camera.position, id);
    courbe.arcLengthDivisions = 600; courbe.updateArcLengths();
    const L = courbe.getLength(), duree = doux.matches ? 0.01 : de ? borne(0.75 + L / 17, 1.05, 1.75) : 2.3;
    let seve = null;
    if (!doux.matches) {
      const pts = courbe.getSpacedPoints(Math.ceil(L * 3)).map((p) => p.add(new THREE.Vector3(0, -0.2, 0)));
      seve = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.009, 6), matiereSeve(b.branche.domaine.couleur));
      scene.add(seve);
    }
    const fin = new THREE.Quaternion(); viser(b.oeil, b.gland, fin);
    etat.voyage = { courbe, L, duree, t: 0, depart: camera.quaternion.clone(), fin, id, de, seve, images: [], fov0: camera.fov };
    etat.mode = 'voyage'; zoneNoms.hidden = true; viserLiane(id);
    surDepart(de, id, lien);
    return true;
  }
  function avancerVoyage(dt) {
    const v = etat.voyage; v.t += dt; v.images.push(dt);
    const k = Math.min(1, v.t / v.duree), s = lisse(k);
    v.courbe.getPointAt(s, camera.position);
    v.courbe.getPointAt(Math.min(1, s + Math.max(0.012, 0.9 / v.L)), tmpA);
    if (tmpA.distanceToSquared(camera.position) > 1e-4) viser(camera.position, tmpA, qA); else qA.copy(v.fin);
    qA.slerp(v.fin, lisse(borne((s - (1 - 1.5 / v.L)) / (1.5 / v.L), 0, 1)));
    regard.copy(v.depart).slerp(qA, lisse(borne(k / 0.24, 0, 1)));
    camera.quaternion.copy(regard);
    const vit = 16 * k * k * (1 - k) * (1 - k);
    partage.vitesse.value = vit * borne(v.L / v.duree / 7, 0.35, 1);
    camera.fov = THREE.MathUtils.lerp(v.fov0, 50, k) + 38 * vit;
    if (v.seve) {
      v.seve.material.uniforms.tete.value = Math.min(1.05, s + 0.16 * Math.sin(Math.PI * Math.min(1, k * 1.2)) + 0.02);
      v.seve.material.uniforms.force.value = (1 - borne((k - 0.86) / 0.14, 0, 1)) * (v.de ? 1 : borne((k - 0.42) / 0.1, 0, 1));
    }
    if (k >= 1) arriver();
  }
  function arriver() {
    const v = etat.voyage; etat.voyage = null; marquer();
    if (basculerSiSaccade(v)) return;
    if (v.seve) { scene.remove(v.seve); v.seve.geometry.dispose(); v.seve.material.dispose(); }
    partage.vitesse.value = 0; etat.derniere = v.images;
    if (v.sortie) { viserLiane(null); etat.mode = 'foret'; etat.note = null; etat.venant = null; zoneNoms.hidden = false; surForet(); }
    else { camera.quaternion.copy(v.fin); etat.mode = 'note'; etat.venant = v.de; etat.note = v.id; surArrivee(v.id, v.de); }
    if (enAttente) { const [f, n] = enAttente; enAttente = null; charger(f, n); }
  }
  function sortir() {
    if (etat.mode !== 'note') return false;
    const n = arbre.notes.get(etat.note);
    orbite.vCap = orbite.cap; orbite.vSite = orbite.site; orbite.vDist = orbite.dist;
    const c = new THREE.CatmullRomCurve3([camera.position.clone(), n.P.clone().addScaledVector(n.D, n.Re + 0.5).add(new THREE.Vector3(0, -0.35, 0)), n.gland.clone().addScaledVector(n.D, 2.6).add(new THREE.Vector3(0, 0.4, 0)), posOrbite()], false, 'centripetal');
    etat.voyage = { sortie: true, courbe: c, t: 0, duree: doux.matches ? 0.01 : 1.5, depart: camera.quaternion.clone(), images: [], fov0: camera.fov };
    etat.mode = 'voyage'; return true;
  }
  function avancerSortie(dt) {
    const v = etat.voyage; v.t += dt; v.images.push(dt);
    const k = Math.min(1, v.t / v.duree);
    v.courbe.getPointAt(lisse(k), camera.position); viser(camera.position, centre, qA);
    camera.quaternion.copy(v.depart).slerp(qA, lisse(borne((k - 0.25) / 0.6, 0, 1)));
    camera.fov = THREE.MathUtils.lerp(v.fov0, 48, k);
    if (k >= 1) arriver();
  }

  // ---------- Noms ----------
  function creerNoms(neuve) {
    zoneNoms.replaceChildren(); noms = [];
    for (const br of arbre.branches) {
      const e = document.createElement('div'); e.className = 'domaine'; e.textContent = br.domaine.nom; e.style.setProperty('--dom', br.domaine.couleur);
      zoneNoms.append(e); noms.push({ e, p: br.courbe.getPointAt(1).clone().add(new THREE.Vector3(0, 1.75, 0)), rang: 0 });
    }
    // Une réserve d'étiquettes réutilisées : 1000 notes ne créent pas 1000 éléments à l'écran.
    etiquettes = Array.from({ length: Math.min(Q.etiquettes, arbre.notes.size) }, () => {
      const e = document.createElement('button'); e.type = 'button'; e.className = 'note'; e.hidden = true; zoneNoms.append(e);
      const t = { e, info: null, l: 0 }; e.onclick = () => t.info && surChoix(t.info.note.id); e.onpointerenter = e.onfocus = () => viserLiane(t.info?.note.id); e.onpointerleave = e.onblur = () => viserLiane(null); return t;
    });
    recente = neuve; marquer();
    zoneNoms.hidden = etat.mode !== 'foret';
  }
  // Les notes les plus proches du centre de l'écran gagnent une étiquette, la nouvelle d'abord.
  let recente = null;
  function choisirEtiquettes(ms) {
    if (ms - choisiLe < 120 && !sale) return; choisiLe = ms;
    const cand = [];
    for (const n of arbre.notes.values()) {
      tmpB.copy(n.gland).project(camera);
      if (tmpB.z < 1 && Math.abs(tmpB.x) < 1.05 && Math.abs(tmpB.y) < 1.05) cand.push([n.note.id === recente ? -1 : tmpB.x * tmpB.x + tmpB.y * tmpB.y, n]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    const garde = new Set(cand.slice(0, etiquettes.length).map((c) => c[1])), libres = [];
    for (const t of etiquettes) if (t.info && garde.has(t.info)) garde.delete(t.info); else libres.push(t);
    for (const t of libres) {
      const n = garde.values().next().value ?? null; if (n) garde.delete(n);
      t.info = n; t.e.hidden = !n; t.l = 0; if (n) { t.e.textContent = n.note.titre; t.e.classList.toggle('neuve', n.note.id === recente); }
    }
  }
  function placerNoms(ms) {
    choisirEtiquettes(ms);
    const pris = [], tous = [...noms, ...etiquettes.filter((t) => t.info).sort((a, b) => (b.info.note.id === recente) - (a.info.note.id === recente))];
    for (const n of tous) {
      if (n.info) tmpB.copy(n.info.gland).y -= 0.8; else tmpB.copy(n.p);
      tmpB.project(camera);
      const x = (tmpB.x * 0.5 + 0.5) * largeur; let y = (-tmpB.y * 0.5 + 0.5) * hauteur, libre = tmpB.z < 1;
      const l = (n.l ||= n.e.offsetWidth), gene = () => pris.some((p) => Math.abs(p.x - x) < (p.l + l) / 2 + 6 && Math.abs(p.y - y) < 30);
      for (let i = 0; i < 3 && gene(); i++) y += 18;
      if (gene()) libre = false; // trop serré : approche-toi, ou cherche
      if (libre) pris.push({ x, y, l });
      n.e.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      n.e.style.visibility = libre ? 'visible' : 'hidden';
    }
  }

  // ---------- Souris ----------
  let prise = null;
  // Survoler une note ne laisse que ses lianes.
  function viserLiane(id) {
    const v = liane?.userData.rang.get(id) ?? -1; if (!liane || liane.material.uniforms.visee.value === v) return;
    liane.material.uniforms.visee.value = v; marquer();
  }
  // Le gland visé : celui dont le centre, à l'écran, est le plus près du curseur, dans son rayon.
  function viseGland(e) {
    let meilleur, mieux = 1; const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    for (const n of arbre?.notes.values() ?? []) {
      tmpB.copy(n.gland).project(camera); if (tmpB.z >= 1) continue;
      const r = Math.max(16, (0.85 / (camera.position.distanceTo(n.gland) * tan)) * hauteur * 0.5);
      const k = Math.hypot((tmpB.x * 0.5 + 0.5) * largeur - e.clientX, (-tmpB.y * 0.5 + 0.5) * hauteur - e.clientY) / r;
      if (k < mieux) { mieux = k; meilleur = n.note.id; }
    }
    return meilleur;
  }
  toile.addEventListener('pointerdown', (e) => { marquer(); prise = { x: e.clientX, y: e.clientY, cap: orbite.cap, site: orbite.site, bouge: false }; toile.setPointerCapture(e.pointerId); });
  toile.addEventListener('pointermove', (e) => {
    if (prise || etat.mode === 'note') marquer();
    souris.x = (e.clientX / largeur) * 2 - 1; souris.y = (e.clientY / hauteur) * 2 - 1;
    if (prise && etat.mode === 'foret') {
      const dx = e.clientX - prise.x, dy = e.clientY - prise.y;
      if (Math.hypot(dx, dy) > 5) prise.bouge = true;
      orbite.cap = prise.cap - dx * 0.006; orbite.site = borne(prise.site + dy * 0.004, -0.2, 1.1);
    } else if (etat.mode === 'foret') { const id = viseGland(e); toile.style.cursor = id ? 'pointer' : 'grab'; viserLiane(id); }
  });
  toile.addEventListener('pointerup', (e) => { const p = prise; prise = null; if (p && !p.bouge && etat.mode === 'foret') { const id = viseGland(e); if (id) surChoix(id); } });
  toile.addEventListener('pointercancel', () => { prise = null; });
  toile.addEventListener('wheel', (e) => { e.preventDefault(); marquer(); if (etat.mode === 'foret') orbite.dist = borne(orbite.dist * Math.exp(e.deltaY * 0.0011), 9, 34); }, { passive: false });
  const tourner = (dc, ds) => { marquer(); if (etat.mode === 'foret') { orbite.cap += dc; orbite.site = borne(orbite.site + ds, -0.2, 1.1); } };

  function tailler() {
    largeur = innerWidth; hauteur = innerHeight;
    rendu.setSize(largeur, hauteur, false); camera.aspect = largeur / hauteur; camera.updateProjectionMatrix(); [...noms, ...etiquettes].forEach((n) => (n.l = 0)); marquer();
  }
  addEventListener('resize', tailler);

  // ---------- Boucle ----------
  let avant = 0, lent = 0, repos = 0;
  function image(ms) {
    if (!arbre) return;
    const brut = Math.max(0, ms - avant) / 1000; // l'horloge peut reculer au retour de la liste
    const calme = !etat.voyage && !prise && Math.abs(orbite.vDist - orbite.dist) < 0.01 && Math.abs(orbite.vCap - orbite.cap) < 0.001;
    const place = etat.mode === 'note' && largeur > 860 ? 215 : 0;
    const immobile = calme && Math.abs(souris.x - souris.sx) + Math.abs(souris.y - souris.sy) < 0.02 && Math.abs(decalage - place) < 1;
    if (eco) { if (immobile && !sale && pousse >= 1) { avant = ms; return; } } // éco : au repos, rien n'est redessiné
    else if (calme && brut < (immobile ? 0.026 : 0.0125)) return;
    avant = ms; const dt = Math.min(brut, 0.05);
    // Si la carte graphique ne suit pas, on baisse la finesse, jamais la fluidité.
    if ((etat.voyage || (eco && prise)) && brut > 0.02 && brut < 0.2) { if (++lent > Q.patience && ratio > Q.ratioMin) { ratio = Math.max(Q.ratioMin, ratio * Q.rampe); rendu.setPixelRatio(ratio); tailler(); lent = 0; } } else if (etat.voyage) lent = Math.max(0, lent - 0.5);
    repos += dt; partage.temps.value = repos;
    if (pousse < 1 && !etat.voyage) { pousse = Math.min(1, pousse + dt / 1.4); if (liane) liane.material.uniforms.pousse.value = lisse(pousse); }
    if (Q.anime && !doux.matches) { ver.userData.animer(repos); vers.forEach((v, i) => v.visible && v.userData.animer(repos * 0.9 + i * 2.1)); for (const n of arbre.notes.values()) n.objet.rotation.z = Math.sin(repos * 1.1 + n.u * 9) * 0.035; }
    if (etat.voyage) (etat.voyage.sortie ? avancerSortie : avancerVoyage)(api.gel ? 0 : dt);
    else if (etat.mode === 'foret') {
      const k = 1 - Math.exp(-dt * 9);
      orbite.vCap += (orbite.cap - orbite.vCap) * k; orbite.vSite += (orbite.site - orbite.vSite) * k; orbite.vDist += (orbite.dist - orbite.vDist) * k;
      posOrbite(camera.position); viser(camera.position, centre, camera.quaternion); camera.fov = 48;
    } else {
      const n = arbre.notes.get(etat.note), k = 1 - Math.exp(-dt * 5);
      souris.sx += (souris.x - souris.sx) * k; souris.sy += (souris.y - souris.sy) * k;
      camera.position.copy(n.oeil); viser(n.oeil, n.gland, camera.quaternion);
      camera.translateX(souris.sx * 0.05); camera.translateY(-souris.sy * 0.04); camera.fov = 50;
    }
    const d = etat.mode === 'note' || !!(etat.voyage && !etat.voyage.sortie && (etat.voyage.de || etat.voyage.t / etat.voyage.duree > 0.45));
    if (d !== dedans) { dedans = d; arbre.groupe.traverse((o) => { if (o.userData.ordre) o.renderOrder = o.userData.ordre[d ? 1 : 0]; }); }
    decalage += (place - decalage) * (1 - Math.exp(-dt * 8));
    if (decalage > 0.5) camera.setViewOffset(largeur, hauteur, decalage, 0, largeur, hauteur); else if (camera.view) camera.clearViewOffset();
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    if (etat.mode === 'foret') placerNoms(ms);
    rendu.render(scene, camera); sale = false;
  }
  // En automatique, si un voyage saccade, l'app passe seule en éco, une seule fois.
  function basculerSiSaccade(v) {
    if (choix !== 'auto' || eco || v.sortie || v.images.length < 25) return false;
    const t = v.images.slice(1).sort((a, b) => a - b); if (t[t.length >> 1] < 0.034) return false;
    try { localStorage.setItem('glandee.auto', 'eco'); } catch { return false; }
    location.reload(); return true;
  }
  toile.addEventListener('webglcontextlost', (e) => { e.preventDefault(); rendu.setAnimationLoop(null); surPanne(); });
  toile.addEventListener('webglcontextrestored', () => location.reload());
  tailler(); posOrbite(camera.position); viser(camera.position, centre, camera.quaternion);
  rendu.setAnimationLoop(image);

  // Vue liste : la 3D s'arrête complètement, la carte graphique est libre.
  function montrer(oui) { if (oui === actif) return; actif = oui; toile.hidden = !oui; zoneNoms.hidden = !oui || etat.mode !== 'foret'; avant = performance.now(); marquer(); rendu.setAnimationLoop(oui ? image : null); }
  // Revenir à la vue d'ensemble sans trajet (après un changement de tronc par exemple).
  function poser() { if (!etat.voyage) { etat.mode = 'foret'; etat.note = null; zoneNoms.hidden = !actif; marquer(); } }
  const api = { charger, voyager, sortir, montrer, poser, tourner, etat, orbite, rendu, camera, gel: false, get ratio() { return ratio; }, get arbre() { return arbre; } };
  return api;
}
