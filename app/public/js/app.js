// L'app : la barre unique (chercher ou planter), la fiche, la liste. Marche même sans 3D.
import { EXEMPLES, STADES, TYPES_LIENS } from './exemples.js';
import { chercher, preparer } from './recherche.js';
import { creerSession } from './session.js';
import { choix as qualite, eco, libelle, pourquoi, suivant } from './qualite.js';

const $ = (s) => document.querySelector(s);
const demo = new URLSearchParams(location.search).has('exemple');
let foret = { troncs: [], notes: [], liens: [] }, index = [], tronc = 'tryhackme', scene = null, liste = false, ouverte = null, venant = null, neuve = null;
const note = (id) => foret.notes.find((n) => n.id === id);
const troncDe = (n) => (n.tronc === 'a-ranger' ? null : foret.troncs.find((t) => t.id === n.tronc));
const domaineDe = (n, d = n.domaine) => troncDe(n)?.domaines.find((x) => x.id === d);
const couleurDe = (n) => domaineDe(n)?.couleur ?? '#d9c7a0';
const lieu = (n) => (n.tronc === 'a-ranger' ? 'À ranger' : [troncDe(n)?.nom, [domaineDe(n)?.nom, n.domaine2 && domaineDe(n, n.domaine2)?.nom].filter(Boolean).join(' + ')].filter(Boolean).join(' · '));
const elt = (nom, props = {}, ...enfants) => { const e = Object.assign(document.createElement(nom), props); e.append(...enfants.filter((x) => x != null)); return e; };

async function appel(chemin, corps) {
  const r = await fetch(chemin, corps ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Glandee': '1' }, body: JSON.stringify(corps) } : {});
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.erreur || `Erreur ${r.status}`); return d;
}

// ---------- Données ----------
async function rafraichir(ajout = null) {
  foret = demo ? EXEMPLES : await appel('/api/foret');
  index = preparer(foret.notes, (n) => lieu(n));
  if (foret.sauvegarde) afficherSauvegarde(foret.sauvegarde);
  afficherRangeur(foret.rangeur); if (foret.session) session.montrer(foret.session);
  if (foret.illisibles?.length) dire(`${foret.illisibles.length} note(s) illisible(s) : ${foret.illisibles[0]}`);
  neuve = ajout;
  if (ouverte && !note(ouverte)) fermerFiche(); else if (ouverte) { const h = $('#fiche').scrollTop, brut = $('#f-brut').open, actif = document.activeElement; ouvrirFiche(ouverte); $('#fiche').scrollTop = h; $('#f-brut').open = brut; if (actif === champ) champ.focus(); }
  dessinerTroncs(); dessinerListe(); majBarre();
  await planterArbre();
}
const visibles = (t) => foret.notes.filter((n) => n.tronc === t || (n.tronc === 'a-ranger' && t === 'tryhackme'));
async function planterArbre() {
  if (!scene) return;
  const t = foret.troncs.find((t) => t.id === tronc);
  const notes = visibles(tronc), ids = new Set(notes.map((n) => n.id));
  await scene.charger({ tronc, nom: t.nom, domaines: t.domaines, notes, liens: foret.liens.filter((l) => ids.has(l.de) && ids.has(l.vers)) }, neuve);
}
function dessinerTroncs() {
  const pleins = foret.troncs.filter((t) => t.id === 'tryhackme' || foret.notes.some((n) => n.tronc === t.id));
  $('#troncs').hidden = pleins.length < 2;
  $('#troncs').replaceChildren(...pleins.map((t) => { const b = elt('button', { type: 'button', textContent: t.nom, onclick: () => changerTronc(t.id) }); b.setAttribute('aria-pressed', t.id === tronc); return b; }));
}
async function changerTronc(id) { tronc = id; fermerFiche(); scene?.poser(); dessinerTroncs(); await planterArbre(); }

// ---------- Aller à une note ----------
async function aller(id, lien = null) {
  const n = note(id); if (!n) return;
  fermerPropositions();
  if (!scene || liste) { venant = ouverte; ouvrirFiche(id); return; }
  const chez = n.tronc === 'a-ranger' ? 'tryhackme' : n.tronc;
  if (chez !== tronc) await changerTronc(chez);
  if (!scene.arbre?.notes.has(id)) { ouvrirFiche(id); return; }
  if (scene.etat.mode === 'note' && scene.etat.note === id) { ouvrirFiche(id); return; }
  scene.voyager(id, lien);
}
const crochets = {
  surDepart(de, vers, lien) {
    fermerFiche(); $('#barre').classList.add('loin');
    $('#trajet-de').textContent = de ? note(de)?.titre ?? '' : foret.troncs.find((t) => t.id === tronc).nom;
    $('#trajet-vers').textContent = note(vers)?.titre ?? ''; $('#trajet-type').textContent = lien ? TYPES_LIENS[lien.type] : ''; $('#trajet').hidden = false;
  },
  surArrivee(id, de) { $('#trajet').hidden = true; $('#barre').classList.remove('loin'); venant = de; ouvrirFiche(id); },
  surForet() { $('#trajet').hidden = true; $('#barre').classList.remove('loin'); majBarre(); },
  surChoix: (id) => aller(id),
  surPanne() { scene = null; basculerListe(true); dire("La carte graphique a coupé l'affichage. Tes notes restent là, en liste."); },
};

// ---------- Fiche ----------
function ouvrirFiche(id) {
  const n = note(id); if (!n) return;
  ouverte = id; const st = STADES[n.stade], range = n.tronc !== 'a-ranger';
  $('#f-lieu').textContent = lieu(n); $('#f-stade').textContent = range ? `${st.nom} : ${st.sens}` : "Enregistrée telle quelle. Elle se range toute seule.";
  $('#f-titre').textContent = n.titre; $('#f-quoi').textContent = n.quoi; $('#f-quoi').hidden = !n.quoi;
  $('#f-desc').textContent = n.description; $('#f-desc').hidden = !n.description;
  $('#f-cmd').textContent = n.commande; $('#f-commande').hidden = !n.commande;
  $('#f-tags').textContent = n.tags?.length ? n.tags.map((t) => `#${t}`).join('  ') : ''; $('#f-tags').hidden = !n.tags?.length;
  $('#f-origine').textContent = `« ${n.origine} »`; $('#f-brut').hidden = !range || !n.origine; $('#f-brut').open = false;
  const c = n.correction; $('#f-correction').hidden = !c;
  if (c) $('#f-correction').replaceChildren(...[c.juste && elt('strong', { textContent: 'Corrigé' }), c.juste && elt('span', { textContent: c.juste }), c.juste && c.faux && elt('small', { textContent: `Tu avais dit : ${c.faux}` }), c.doute && elt('strong', { textContent: 'Pas sûr' }), c.doute && elt('span', { textContent: c.doute })].filter(Boolean));
  const siens = foret.liens.filter((l) => (l.de === id && note(l.vers)) || (l.vers === id && note(l.de)));
  $('#f-ou').hidden = !siens.length;
  $('#f-liens').replaceChildren(...siens.map((l) => {
    const a = note(l.de === id ? l.vers : l.de);
    const b = elt('button', { type: 'button', onclick: () => aller(a.id, l) }, elt('small', { textContent: TYPES_LIENS[l.type] + (a.id === venant ? ' · tu viens de là' : '') }), elt('strong', { textContent: a.titre }), elt('span', { textContent: l.raison }));
    b.dataset.vers = a.id; b.dataset.type = l.type; b.style.setProperty('--dom', couleurDe(a)); if (demo) return b;
    const x = elt('button', { type: 'button', className: 'couper', textContent: '×', title: 'Couper ce lien. Il ne reviendra pas.', onclick: () => couper(l, a.titre) }); x.setAttribute('aria-label', `Couper le lien vers ${a.titre}`);
    return elt('div', { className: 'lien' }, b, x);
  }));
  $('#f-jeter').hidden = demo; $('#retour').firstChild.textContent = liste ? 'Fermer ' : "Revoir l'arbre ";
  const f = $('#fiche'); f.style.setProperty('--dom', couleurDe(n)); f.inert = false; f.classList.add('ouverte'); f.scrollTop = 0;
  $('#f-titre').focus({ preventScroll: true });
}
async function couper(l, titre) {
  const paire = { de: l.de, vers: l.vers };
  try { await appel('/api/liens/couper', paire); dire(`Lien vers « ${titre} » coupé. Il ne reviendra pas.`, ['Annuler', () => appel('/api/liens/remettre', paire)]); } catch (e) { dire(e.message); }
}
function fermerFiche() { ouverte = null; $('#fiche').classList.remove('ouverte'); $('#fiche').inert = true; }
function reculer() {
  if (!$('#propositions').hidden) { fermerPropositions(); $('#champ').blur(); return; }
  const o = ouverte; fermerFiche();
  if (liste) { if (!o) basculerListe(false); return; }
  scene?.sortir();
}
$('#retour').onclick = reculer;
$('#f-copier').onclick = async () => { try { await navigator.clipboard.writeText($('#f-cmd').textContent); dire('Commande copiée.'); } catch { getSelection().selectAllChildren($('#f-cmd')); dire('Commande sélectionnée : fais Ctrl+C.'); } };
$('#f-jeter').onclick = async () => {
  const id = ouverte, t = note(id).titre;
  try { await appel(`/api/notes/${id}/jeter`, {}); reculer(); dire(`« ${t} » est dans la corbeille.`, ['Annuler', () => appel(`/api/notes/${id}/restaurer`, {})]); } catch (e) { dire(e.message); }
};

// ---------- Barre unique ----------
$('#qualite').textContent = `Qualité : ${libelle}`; $('#qualite').title = `${pourquoi}. Clique pour passer à « ${suivant} ».`;
$('#qualite').onclick = () => { if (champ.value.trim()) return dire('Finis ou efface ta note avant de changer la qualité.'); try { localStorage.setItem('glandee.qualite', suivant); localStorage.removeItem('glandee.auto'); } catch {} const u = new URL(location); u.searchParams.delete('q'); location.replace(u); };
let choix = 0, options = [];
const champ = $('#champ');
function proposer() {
  const q = champ.value.trim();
  if (!q) return fermerPropositions();
  const r = chercher(index, q).slice(0, 6), mots = q.split(/\s+/).length;
  options = r.map((x) => ({ type: 'note', n: x.n }));
  if (!demo) options.push({ type: 'planter' });
  // Une vraie phrase se plante. Un ou deux mots, ça se cherche.
  choix = !demo && (mots >= 6 || !r.length) ? options.length - 1 : 0;
  dessinerPropositions(q);
}
function dessinerPropositions(q) {
  const z = $('#propositions'); z.hidden = !options.length; $('#message').hidden = true; champ.setAttribute('aria-expanded', String(!z.hidden));
  z.replaceChildren(...options.map((o, i) => {
    const li = elt('li', { id: `p-${i}`, onpointerdown: (e) => { e.preventDefault(); choix = i; valider(); }, onpointermove: () => { if (choix !== i) { choix = i; surligner(); } } },
      ...(o.type === 'note' ? [elt('strong', { textContent: o.n.titre }), elt('small', { textContent: lieu(o.n) })] : [elt('strong', { textContent: 'Planter cette note' }), elt('small', { textContent: q.length > 70 ? q.slice(0, 70) + '…' : q })]));
    li.setAttribute('role', 'option'); if (o.type === 'note') li.style.setProperty('--dom', couleurDe(o.n)); else li.className = 'planter'; return li;
  }));
  surligner();
}
function surligner() { [...$('#propositions').children].forEach((e, i) => e.setAttribute('aria-selected', String(i === choix))); champ.setAttribute('aria-activedescendant', `p-${choix}`); }
function fermerPropositions() { options = []; $('#propositions').hidden = true; champ.setAttribute('aria-expanded', 'false'); champ.removeAttribute('aria-activedescendant'); }
let envoi = false;
async function valider() {
  const o = options[choix]; if (!o || envoi) return;
  if (o.type === 'note') { champ.value = ''; champ.blur(); return aller(o.n.id); }
  envoi = true; const texte = champ.value;
  try {
    const r = await appel('/api/notes', { texte });
    champ.value = ''; fermerPropositions(); champ.blur();
    dire(r.masques.length ? `Plantée. ${r.masques.length} secret masqué, jamais enregistré.` : 'Plantée.', ['Annuler', () => appel(`/api/notes/${r.note.id}/jeter`, {})]);
  } catch (e) { dire(`Pas enregistrée, ton texte est toujours là. ${e.message === 'Failed to fetch' ? "Le serveur local ne répond pas : relance Glandée depuis le Bureau." : e.message}`); }
  finally { envoi = false; }
}
champ.addEventListener('input', proposer);
champ.addEventListener('focus', proposer);
champ.addEventListener('blur', () => fermerPropositions());
champ.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'Enter') { e.preventDefault(); valider(); }
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) { e.preventDefault(); choix = (choix + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length; surligner(); }
});
function majBarre() { const vide = !foret.notes.length; $('#vide').hidden = !vide || liste || demo; champ.placeholder = vide ? "Écris ce que tu viens d'apprendre" : "Cherche une note, ou écris ce que tu viens d'apprendre"; }

addEventListener('keydown', (e) => {
  if ($('#bilan').open) return;
  if (e.key === 'Escape') { e.preventDefault(); return reculer(); }
  if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); champ.focus(); champ.select(); return; }
  if (e.target === champ || e.ctrlKey || e.metaKey || e.altKey) return;
  const f = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
  if (f && scene && !liste && !ouverte) { scene.tourner(...f); e.preventDefault(); return; }
  if (e.key.length === 1 && e.key !== ' ') champ.focus(); // tape n'importe où : la lettre arrive dans la barre
});

const session = creerSession({ appel, dire, elt, aller });

// ---------- Liste ----------
function dessinerListe() {
  const z = $('#liste-notes'); const groupes = new Map();
  for (const n of foret.notes) { const k = `${n.tronc}/${n.domaine}`; if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(n); }
  const rang = (n) => (n.tronc === 'a-ranger' ? -1 : foret.troncs.findIndex((t) => t.id === n.tronc) * 100 + (troncDe(n)?.domaines.findIndex((d) => d.id === n.domaine) ?? 0));
  z.replaceChildren(...[...groupes.values()].sort((a, b) => rang(a[0]) - rang(b[0])).map((g) => {
    const s = elt('section', {}, elt('h2', { textContent: g[0].tronc === 'a-ranger' ? `À ranger (${g.length})` : `${troncDe(g[0])?.nom} · ${domaineDe(g[0])?.nom ?? '?'} (${g.length})` }));
    s.style.setProperty('--dom', couleurDe(g[0]));
    s.append(...g.map((n) => elt('button', { type: 'button', onclick: () => aller(n.id) }, elt('strong', { textContent: n.titre }), elt('span', { textContent: n.quoi || '' }))));
    return s;
  }));
  if (!foret.notes.length) z.append(elt('p', { textContent: "Aucune note pour l'instant. Écris la première dans la barre du bas." }));
}
function basculerListe(oui) {
  if (!scene && !oui) return dire("La 3D n'est pas disponible, la liste reste ouverte.");
  if (scene?.etat.voyage) return;
  liste = oui; $('#liste').hidden = !oui; $('#vers-liste').textContent = oui ? 'Arbre' : 'Liste'; $('#vers-liste').setAttribute('aria-pressed', String(oui));
  scene?.montrer(!oui); majBarre();
  if (!oui && ouverte) { const id = ouverte; fermerFiche(); aller(id); }
}
$('#vers-liste').onclick = () => basculerListe(!liste);

// ---------- Rangement automatique ----------
const enListe = (t) => (t.length < 2 ? t.join('') : `${t.slice(0, -1).join(', ')} et ${t.at(-1)}`);
// Une note vient d'être rangée : où, reliée à quoi, et ce qui était faux.
function annoncer({ faits, dictee, relance }) {
  session.surRangee({ faits, dictee, relance });
  const r = faits.find((f) => f.correction) ?? faits[0], n = note(r.id); if (!n) return;
  const crees = faits.flatMap((f) => f.crees), voir = ['Voir', () => aller(r.id)], neuf = crees.length ? ` Nouveau ${enListe(crees)}.` : '';
  if (r.correction?.juste) return dire(`Correction : ${r.correction.juste}${neuf}`, voir, 20000);
  if (r.correction?.doute) return dire(`Pas sûr : ${r.correction.doute}`, voir, 20000);
  if (session.active && !crees.length) return; // en session, on se tait
  if (faits.length > 1) return dire(`${faits.length} notes rangées : ${enListe(faits.map((f) => note(f.id)?.titre).filter(Boolean))}.${neuf}`, voir, 15000);
  if (r.fusion) return dire(`Même idée que « ${n.titre} » : je l'ai complétée.`, ['Séparer', () => appel(`/api/notes/${r.id}/defusionner`, {})]);
  const amis = r.reliees.map((id) => note(id)?.titre).filter(Boolean);
  dire(`« ${n.titre} » rangée dans ${domaineDe(n)?.nom ?? lieu(n)}${amis.length ? `, reliée à ${enListe(amis)}` : ''}.${neuf}`, voir);
}
function afficherRangeur(e) {
  session.panne(e);
  const z = $('#rangeur'); z.textContent = !e?.reste ? '' : e.encours ? `Rangement en cours (${e.reste})` : `${e.reste} à ranger`;
  z.classList.toggle('souci', Boolean(e?.reste && e.erreur && !e.encours));
  z.title = e?.erreur ? `${e.erreur}\nTa note est enregistrée.${e.prochain ? ` Nouvel essai à ${new Date(e.prochain).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.` : ''}` : '';
}

// ---------- Messages et sauvegarde ----------
let minuteur;
function dire(texte, action, duree = action ? 9000 : 6000) {
  const z = $('#message'); z.replaceChildren(texte); clearTimeout(minuteur);
  if (action) z.append(elt('button', { type: 'button', textContent: action[0], onclick: async () => { z.hidden = true; try { await action[1](); } catch (e) { dire(e.message); } } }));
  z.hidden = false; minuteur = setTimeout(() => { z.hidden = true; }, duree);
}
function afficherSauvegarde(s) {
  const z = $('#sauvegarde'), h = (d) => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const pb = [s.erreurDisque && `Disque E : ${s.erreurDisque}`, s.erreurGithub && `GitHub : ${s.erreurGithub}`].filter(Boolean);
  z.classList.toggle('souci', pb.length > 0);
  z.textContent = pb.length ? 'Sauvegarde en retard' : s.attente ? 'Sauvegarde en cours' : s.disque ? `Sauvegardé à ${h(s.disque)}` : '';
  z.title = pb.length ? `${pb.join('\n')}\nNouvel essai automatique toutes les 5 minutes.` : 'Copie complète sur le disque E, TryHackMe sur GitHub.';
}

// ---------- Démarrage ----------
export async function demarrer() {
  $('#session').hidden = $('#session-etat').hidden = demo;
  if (demo) { document.title = 'Glandée, exemple'; $('#sauvegarde').textContent = "Arbre d'exemple"; }
  await rafraichir();
  try {
    if (new URLSearchParams(location.search).has('sans3d')) throw new Error('3D désactivée');
    const { creerScene } = await import('./scene.js');
    await document.fonts.ready;
    scene = creerScene({ toile: $('#scene'), zoneNoms: $('#noms'), ...crochets });
    await planterArbre();
  } catch (e) { console.warn('3D indisponible :', e); scene = null; basculerListe(true); }
  $('#attente').hidden = true; majBarre();
  if (!demo) {
    const flux = new EventSource('/api/flux?raccourci'); let coupe = false;
    flux.addEventListener('foret', async (e) => {
      const d = JSON.parse(e.data), suivie = d.rangee && ouverte === d.rangee.ancien;
      if (suivie) ouverte = d.rangee.faits[0].id; // la fiche ouverte suit la note qui change de place
      try { await rafraichir(d.ajout ?? null); if (d.rangee) { if (suivie && !liste) { scene?.poser(); fermerFiche(); } annoncer(d.rangee); } } catch (x) { dire(x.message); }
    });
    flux.addEventListener('session', (e) => session.montrer(JSON.parse(e.data)));
    flux.addEventListener('prof', (e) => session.surProf(JSON.parse(e.data)));
    flux.addEventListener('taire', () => session.seTaire());
    flux.addEventListener('bascule', () => session.basculer());
    flux.addEventListener('fin-demandee', (e) => session.finDemandee(JSON.parse(e.data)));
    flux.addEventListener('bilan', (e) => { $('#message').hidden = true; session.bilan(JSON.parse(e.data)); });
    flux.addEventListener('aller', (e) => { const q = JSON.parse(e.data).q, r = chercher(index, q)[0]; if (r) aller(r.n.id); else dire(`Aucune note trouvée pour « ${q} ».`); });
    flux.addEventListener('rangeur', (e) => afficherRangeur(JSON.parse(e.data)));
    flux.addEventListener('sauvegarde', (e) => afficherSauvegarde(JSON.parse(e.data)));
    flux.onerror = () => { coupe = true; }; flux.onopen = () => { if (coupe) { coupe = false; rafraichir().catch(() => {}); } };
  }
  if (!demo) { session.montrer(foret.session ?? { active: false }); if (new URLSearchParams(location.search).has('ecoute')) { history.replaceState(null, '', '/'); if (!session.active) session.basculer(); } }
  window.cerveau = { get etat() { return scene?.etat; }, get orbite() { return scene.orbite; }, get rendu() { return scene.rendu; }, get camera() { return scene.camera; }, get ratio() { return scene.ratio; }, get scene() { return scene; }, get foret() { return foret; }, qualite: { choix: qualite, eco, pourquoi }, voyager: (id) => scene.voyager(id), sortir: () => scene.sortir(), set gel(v) { scene.gel = v; } };
}
