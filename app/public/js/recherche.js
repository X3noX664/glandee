// Recherche locale, tolérante : accents, espaces en trop (« n map ») et fautes de frappe.
const net = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const colle = (s) => net(s).replace(/[^a-z0-9]+/g, '');
const mots = (s) => net(s).split(/[^a-z0-9]+/).filter(Boolean);
const VIDES = new Set(['le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'd', 'l', 'et', 'ou', 'a', 'au', 'en', 'sur', 'va', 'c', 'est', 'quoi', 'comment']);

export function preparer(notes, lieu) {
  return notes.map((n) => ({ n, titre: colle(n.titre), mTitre: mots(n.titre), tags: (n.tags ?? []).map(colle), commande: colle(n.commande), mCorps: new Set(mots(`${n.quoi} ${n.description} ${n.origine ?? ''} ${lieu(n)}`)), corps: colle(`${n.quoi} ${n.description}`) }));
}
// Distance de frappe, abandonnée dès qu'elle dépasse max.
function ecart(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let min = i;
    for (let j = 1; j <= b.length; j++) { c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (c[j] < min) min = c[j]; }
    if (min > max) return max + 1; p = c;
  }
  return p[b.length];
}
const tolerance = (m) => (m.length >= 8 ? 2 : m.length >= 5 ? 1 : 0);

export function chercher(index, q) {
  const tout = colle(q); if (!tout) return [];
  const m = mots(q), utiles = m.filter((x) => !VIDES.has(x)), qs = utiles.length ? utiles : m;
  const r = [];
  for (const e of index) {
    let s = 0;
    if (e.titre === tout) s = 100; else if (e.titre.startsWith(tout)) s = 85; else if (tout.length > 2 && e.titre.includes(tout)) s = 70;
    else if (e.tags.includes(tout)) s = 65; else if (tout.length > 3 && e.commande.includes(tout)) s = 60;
    else if (tout.length > 4 && ecart(tout, e.titre, tolerance(tout)) <= tolerance(tout)) s = 58;
    let somme = 0, vus = 0;
    for (const x of qs) {
      let v = 0;
      if (e.mTitre.some((t) => t === x)) v = 10; else if (e.mTitre.some((t) => t.startsWith(x))) v = 8; else if (e.tags.some((t) => t.startsWith(x))) v = 7;
      else if (tolerance(x) && e.mTitre.some((t) => ecart(x, t, tolerance(x)) <= tolerance(x))) v = 6;
      else if (e.mCorps.has(x)) v = 4; else if (x.length > 3 && e.corps.includes(x)) v = 2;
      if (v) vus++; somme += v;
    }
    if (vus === qs.length || (qs.length > 3 && vus / qs.length >= 0.6)) s = Math.max(s, (somme / qs.length) * 5);
    if (s > 0) r.push({ n: e.n, s });
  }
  return r.sort((a, b) => b.s - a.s || (a.n.titre < b.n.titre ? -1 : 1));
}
