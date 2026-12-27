// Le coffre : une note = un fichier lisible. Publiable d'un côté, privé de l'autre.
//   notes/<tronc>/<id>.md     sujets publiés sur GitHub
//   prive/<tronc>/<id>.md     tous les autres sujets, et ce qui n'est pas encore rangé
//   prive/brut/<id>.txt       ta phrase d'origine, jamais publiée
import { mkdir, readFile, writeFile, readdir, rename, open, rm } from 'node:fs/promises';
import path from 'node:path';
import { masquer } from './secrets.mjs';

const PALETTE = ['#8fbf3f', '#e2702e', '#e8b92f', '#4fa3a5', '#c9524a', '#b98ad0', '#6f9fd8', '#d98fa6', '#a8a13a', '#5fae74', '#d6955b', '#8c8fd6'];
const DOMAINES_THM = ['Réseau', 'Linux', 'Windows', 'Active Directory', 'Pentest et exploitation', 'Web', 'Cryptographie', 'Défense et forensique', 'Scripting'];
export const A_RANGER = 'a-ranger';
const RESERVES = new Set(['brut', 'corbeille', A_RANGER]);
const LIENS = new Set(['prerequis', 'enchainement', 'defense', 'analogie']);

export const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '') || 'note';
const ligne = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const bloc = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);

// Écriture sûre : une coupure de courant laisse l'ancien fichier ou le nouveau, jamais un demi.
async function ecrire(fichier, contenu) {
  await mkdir(path.dirname(fichier), { recursive: true });
  const tmp = `${fichier}.${process.pid}.tmp`;
  const f = await open(tmp, 'w');
  try { await f.writeFile(contenu, 'utf8'); await f.sync(); } finally { await f.close(); }
  for (let i = 0; ; i++) {
    try { return await rename(tmp, fichier); } catch (e) { // antivirus ou synchro qui tient le fichier
      if (i >= 6 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 40 * (i + 1)));
    }
  }
}
const lireJson = async (f, defaut) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return defaut; throw e; } };

export function versMarkdown(n) {
  const tete = { titre: n.titre, domaine: n.domaine, ...(n.domaine2 ? { domaine2: n.domaine2 } : {}), stade: n.stade, tags: n.tags, cree: n.cree, modifie: n.modifie };
  const cloture = '`'.repeat(Math.max(3, ...[...n.commande.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return ['---', ...Object.entries(tete).map(([k, v]) => `${k}: ${JSON.stringify(v)}`), '---', '',
    `# ${n.titre}`, '', ...(n.quoi ? [`> ${n.quoi}`, ''] : []), ...(n.commande ? [`${cloture}bash`, n.commande, cloture, ''] : []), ...(n.description ? [n.description, ''] : [])].join('\n');
}
export function depuisMarkdown(texte) {
  const t = texte.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(t);
  if (!m) throw new Error('en-tête absent');
  const n = {};
  for (const l of m[1].split('\n')) { const i = l.indexOf(':'); if (i > 0) { const v = l.slice(i + 1).trim(); try { n[l.slice(0, i)] = JSON.parse(v); } catch { n[l.slice(0, i)] = v; } } }
  let corps = t.slice(m[0].length).trim();
  corps = corps.replace(/^# .*\n*/, '');
  const q = /^> (.*)\n*/.exec(corps); if (q) corps = corps.slice(q[0].length);
  const c = /^(`{3,})bash\n([\s\S]*?)\n\1(?:\n+|$)/.exec(corps); if (c) corps = corps.slice(c[0].length);
  return { titre: n.titre, domaine: n.domaine ?? null, domaine2: n.domaine2 ?? null, stade: n.stade, tags: n.tags ?? [], cree: n.cree, modifie: n.modifie, quoi: q?.[1] ?? '', commande: c?.[2] ?? '', description: corps.trim() };
}

export async function ouvrirCoffre(racine) {
  const P = (...a) => path.join(racine, ...a);
  const reglages = { publics: ['tryhackme'], ...(await lireJson(P('prive', 'reglages.json'), {})) };
  const estPublic = (t) => reglages.publics.includes(t);
  const dossier = (t) => (estPublic(t) ? P('notes', t) : P('prive', t));
  const fichierDe = (n) => path.join(dossier(n.tronc), `${n.id}.md`);
  const notes = new Map(), troncs = new Map(), illisibles = [];
  let liens = [], refus = await lireJson(P('prive', 'liens-refuses.json'), []);
  const corrections = await lireJson(P('prive', 'corrections.json'), {}); // tes erreurs corrigées restent chez toi
  const renommees = new Map(); // ancien id -> nouvel id, quand une note est rangée
  const suivre = (id) => { while (!notes.has(id) && renommees.has(id)) id = renommees.get(id); return id; };
  const paire = (x, y) => (l) => (l.de === x && l.vers === y) || (l.de === y && l.vers === x);
  let file = Promise.resolve(); // une écriture à la fois
  const enFile = (f) => { const p = file.then(f); file = p.catch(() => {}); return p; };

  const dom = (nom, i) => ({ id: slug(nom), nom, couleur: PALETTE[i % PALETTE.length] });
  for (const base of ['notes', 'prive']) for (const [id, t] of Object.entries(await lireJson(P(base, 'foret.json'), {}))) troncs.set(id, t);
  if (!troncs.has('tryhackme')) troncs.set('tryhackme', { nom: 'TryHackMe', domaines: DOMAINES_THM.map(dom) });

  for (const base of ['notes', 'prive']) {
    const sous = await readdir(P(base), { withFileTypes: true }).catch(() => []);
    for (const d of sous.filter((d) => d.isDirectory() && !['brut', 'corbeille'].includes(d.name))) {
      if (base === 'prive' && estPublic(d.name)) continue;
      for (const f of (await readdir(P(base, d.name))).filter((f) => f.endsWith('.md'))) {
        const id = f.slice(0, -3);
        try {
          const n = depuisMarkdown(await readFile(P(base, d.name, f), 'utf8'));
          notes.set(id, { ...n, id, tronc: d.name, stade: Math.min(5, Math.max(1, Number(n.stade) || 1)), titre: ligne(n.titre || id, 90), origine: await readFile(P('prive', 'brut', `${id}.txt`), 'utf8').catch(() => '') });
        } catch (e) { illisibles.push(`${base}/${d.name}/${f} : ${e.message}`); }
      }
    }
    liens.push(...await lireJson(P(base, 'liens.json'), []));
  }
  // Coupure au milieu d'un rangement : la version rangée existe déjà, l'originale est en trop.
  for (const n of [...notes.values()]) if (n.tronc === A_RANGER && [...notes.values()].some((x) => x.tronc !== A_RANGER && x.cree === n.cree && x.origine === n.origine)) { notes.delete(n.id); await rm(P('prive', A_RANGER, `${n.id}.md`), { force: true }); }

  async function ecrireStructure() {
    const partie = (pub) => Object.fromEntries([...troncs].filter(([id]) => estPublic(id) === pub));
    await ecrire(P('notes', 'foret.json'), JSON.stringify(partie(true), null, 2) + '\n');
    await ecrire(P('prive', 'foret.json'), JSON.stringify(partie(false), null, 2) + '\n');
  }
  async function ecrireLiens() {
    // Un lien vers un sujet privé trahirait son titre : il reste privé.
    const pub = (l) => [l.de, l.vers].every((i) => notes.has(i) && estPublic(notes.get(i).tronc));
    await ecrire(P('notes', 'liens.json'), JSON.stringify(liens.filter(pub), null, 2) + '\n');
    await ecrire(P('prive', 'liens.json'), JSON.stringify(liens.filter((l) => !pub(l)), null, 2) + '\n');
  }
  function trouverDomaine(tronc, nom) {
    const t = troncs.get(tronc), id = slug(nom);
    const deja = t.domaines.find((d) => d.id === id);
    if (deja) return { d: deja, cree: false };
    const d = dom(ligne(nom, 40), t.domaines.length); t.domaines.push(d); return { d, cree: true };
  }

  // Construit une note propre et masquée. range : elle a un titre, un sujet et un domaine.
  async function fabriquer(e, { origine: dite = e.origine ?? e.texte, cree = null } = {}) {
    const trouves = [], crees = [];
    const net = (v, f, max) => { const r = masquer(f(v, max)); trouves.push(...r.trouves); return r.texte; };
    const origine = net(dite, bloc, 8000);
    const range = Boolean(e.titre && e.tronc && e.domaine);
    if (!range && !origine) throw Object.assign(new Error('La note est vide.'), { code: 400 });
    const phrase = ligne(origine, 400);
    const titre = net(e.titre, ligne, 90) || (phrase.length > 58 ? phrase.slice(0, 58).replace(/\s+\S*$/, '') + '…' : phrase);
    let tronc = A_RANGER, domaine = null, domaine2 = null;
    if (range) {
      const nomTronc = net(e.tronc, ligne, 40); tronc = slug(nomTronc);
      if (RESERVES.has(tronc)) throw Object.assign(new Error('Nom de sujet réservé.'), { code: 400 });
      if (!troncs.has(tronc)) { troncs.set(tronc, { nom: nomTronc, domaines: [] }); crees.push(`sujet « ${nomTronc} »`); }
      const a = trouverDomaine(tronc, net(e.domaine, ligne, 40)); domaine = a.d.id; if (a.cree) crees.push(`domaine « ${a.d.nom} »`);
      if (e.domaine2) { const b = trouverDomaine(tronc, net(e.domaine2, ligne, 40)); domaine2 = b.d.id === domaine ? null : b.d.id; if (b.cree) crees.push(`domaine « ${b.d.nom} »`); }
    }
    const base = slug(titre); let id = base, i = 2;
    while (notes.has(id) || renommees.has(id) || await readFile(P('prive', 'corbeille', `${id}.json`)).then(() => true, () => false)) id = `${base}-${i++}`;
    const maintenant = new Date().toISOString();
    const n = {
      id, tronc, domaine, domaine2, titre, stade: Math.min(5, Math.max(1, Math.round(Number(e.stade)) || 1)),
      quoi: net(e.quoi, ligne, 300), description: range ? net(e.description, bloc, 6000) : origine, commande: net(e.commande, bloc, 2000),
      tags: (Array.isArray(e.tags) ? e.tags : []).map((t) => net(t, ligne, 30)).filter(Boolean).slice(0, 6), cree: cree ?? maintenant, modifie: maintenant, origine,
    };
    return { n, trouves, crees, range };
  }
  async function poser(n, range) {
    // La phrase brute d'abord : quoi qu'il arrive ensuite, elle est sauvée.
    if (n.origine) await ecrire(P('prive', 'brut', `${n.id}.txt`), n.origine);
    await ecrire(fichierDe(n), versMarkdown(n));
    notes.set(n.id, n);
    if (range) await ecrireStructure();
  }

  const ajouter = (e) => enFile(async () => {
    const { n, trouves, crees, range } = await fabriquer(e); await poser(n, range);
    return { note: n, masques: trouves, crees };
  });

  // Une note brute devient une note rangée et reliée. L'originale ne disparaît qu'une fois la nouvelle écrite.
  const ranger = (id, e) => enFile(async () => {
    const a = notes.get(id); if (!a || a.tronc !== A_RANGER) return null; // jetée entre-temps
    const { n, crees } = await fabriquer(e, { origine: a.origine, cree: a.cree });
    await poser(n, true);
    notes.delete(id); renommees.set(id, n.id);
    await rm(P('prive', A_RANGER, `${id}.md`), { force: true }); await rm(P('prive', 'brut', `${id}.txt`), { force: true });
    if (e.correction || e.doute) {
      const net = (v) => masquer(ligne(v, 400)).texte;
      corrections[n.id] = { ...(e.correction ? { faux: net(e.correction.faux), juste: net(e.correction.juste) } : {}), ...(e.doute ? { doute: net(e.doute) } : {}) };
      await ecrire(P('prive', 'corrections.json'), JSON.stringify(corrections, null, 2) + '\n');
    }
    const reliees = [];
    for (const l of e.liens ?? []) {
      if (!notes.has(l.id) || l.id === n.id || !LIENS.has(l.type) || refus.some(paire(n.id, l.id))) continue;
      const [de, vers] = l.avant ? [l.id, n.id] : [n.id, l.id];
      liens.push({ de, vers, type: l.type, raison: masquer(ligne(l.raison, 240)).texte }); reliees.push(l.id);
    }
    if (reliees.length) await ecrireLiens();
    return { ancien: id, note: n, crees, reliees, correction: corrections[n.id] ?? null };
  });

  const jeter = (ancien) => enFile(async () => {
    const id = suivre(ancien), n = notes.get(id); if (!n) throw Object.assign(new Error('Note introuvable.'), { code: 404 });
    const siens = liens.filter((l) => l.de === id || l.vers === id);
    await ecrire(P('prive', 'corbeille', `${id}.json`), JSON.stringify({ note: n, liens: siens, le: new Date().toISOString() }, null, 2));
    await rm(fichierDe(n), { force: true });
    notes.delete(id); liens = liens.filter((l) => !siens.includes(l));
    if (siens.length) await ecrireLiens();
    return { titre: n.titre };
  });

  const restaurer = (id) => enFile(async () => {
    const f = P('prive', 'corbeille', `${slug(renommees.get(id) ?? id)}.json`), c = await lireJson(f, null);
    if (!c) throw Object.assign(new Error('Rien à restaurer.'), { code: 404 });
    await ecrire(fichierDe(c.note), versMarkdown(c.note)); notes.set(c.note.id, c.note);
    const utiles = c.liens.filter((l) => notes.has(l.de) && notes.has(l.vers));
    if (utiles.length) { liens.push(...utiles); await ecrireLiens(); }
    await rm(f); return { note: c.note };
  });

  const lier = (l) => enFile(async () => {
    if (!notes.has(l.de) || !notes.has(l.vers) || l.de === l.vers) throw Object.assign(new Error('Lien impossible.'), { code: 400 });
    if (!LIENS.has(l.type) || !ligne(l.raison, 240)) throw Object.assign(new Error('Un lien demande un type connu et une raison.'), { code: 400 });
    if (liens.some(paire(l.de, l.vers))) return { deja: true };
    if (refus.some(paire(l.de, l.vers))) return { deja: true, refuse: true }; // coupé par toi : il ne revient pas
    liens.push({ de: l.de, vers: l.vers, type: l.type, raison: masquer(ligne(l.raison, 240)).texte }); await ecrireLiens(); return { ok: true };
  });

  // Couper un lien, pour de bon. relier() défait seulement ce geste.
  const delier = ({ de, vers }) => enFile(async () => {
    const l = liens.find(paire(de, vers)); if (!l) throw Object.assign(new Error('Lien introuvable.'), { code: 404 });
    refus.push(l); await ecrire(P('prive', 'liens-refuses.json'), JSON.stringify(refus, null, 2) + '\n');
    liens = liens.filter((x) => x !== l); await ecrireLiens(); return { ok: true };
  });
  const relier = ({ de, vers }) => enFile(async () => {
    const l = refus.find(paire(de, vers)); if (!l || !notes.has(l.de) || !notes.has(l.vers)) throw Object.assign(new Error('Rien à remettre.'), { code: 404 });
    liens.push(l); await ecrireLiens();
    refus = refus.filter((x) => x !== l); await ecrire(P('prive', 'liens-refuses.json'), JSON.stringify(refus, null, 2) + '\n'); return { ok: true };
  });

  const foret = () => ({
    troncs: [...troncs].map(([id, t]) => ({ id, nom: t.nom, domaines: t.domaines, publie: estPublic(id) })),
    notes: [...notes.values()].map((n) => (corrections[n.id] ? { ...n, correction: corrections[n.id] } : n)).sort((a, b) => (a.cree < b.cree ? -1 : a.cree > b.cree ? 1 : 0)), liens, illisibles,
  });
  return { ajouter, ranger, jeter, restaurer, lier, delier, relier, foret, racine, estPublic, attendre: () => file };
}
