// Glandée, serveur local. Écoute uniquement sur ce PC (127.0.0.1).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirCoffre } from './coffre.mjs';
import { creerSauvegarde } from './sauvegarde.mjs';
import { creerRangeur, demanderClaude } from './rangeur.mjs';
import { creerOreille } from './oreille.mjs';
import { creerSession } from './session.mjs';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.GLANDEE_PORT || 4310);
const RACINE = path.resolve(process.env.GLANDEE_RACINE || path.join(ICI, '..'));
const ESSAI = Boolean(process.env.GLANDEE_RACINE); // données d'essai : ni GitHub ni disque E
const PUBLIC = path.join(ICI, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
const HOTES = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

const coffre = await ouvrirCoffre(RACINE);
const ecoutes = new Set();
const diffuser = (type, d = {}) => { for (const r of ecoutes) r.write(`event: ${type}\ndata: ${JSON.stringify(d)}\n\n`); };
const sauvegarde = creerSauvegarde({
  racine: RACINE, git: !ESSAI, disque: ESSAI ? process.env.GLANDEE_DISQUE || null : 'E:\\glandee-sauvegarde',
  prevenir: (e) => diffuser('sauvegarde', e),
});
const change = (d) => { sauvegarde.planifier(); diffuser('foret', d); };
// En essai, l'IA est coupée sauf demande : les tests ne consomment pas ton abonnement.
const rangeur = !ESSAI || process.env.GLANDEE_RANGEUR === 'oui'
  ? creerRangeur({ coffre, surEtat: (e) => diffuser('rangeur', e), contexte: (id) => session.contexte(id), surEcartee: (n) => { session.ecartee(n); change({}); }, surQuestion: (n) => { session.questionTrouvee(n); change({}); },
    surRangee: (r, mot) => { const { dictee, relance } = session.rangee(r, mot); change({ ajout: r.faits[0].note.id, rangee: { ancien: r.ancien, dictee, relance, faits: r.faits.map((f) => ({ id: f.note.id, crees: f.crees, reliees: f.reliees, correction: f.correction, fusion: f.fusion })) } }); } })
  : { etat: null, async reveiller() {}, separer() {} };
const session = creerSession({ coffre, rangeur, oreille: creerOreille(), demander: demanderClaude, diffuser, surNote: (id) => { change({ ajout: id }); rangeur.reveiller(); } });

async function lire(req, max) {
  const m = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw Object.assign(new Error('Trop long.'), { code: 413 }); m.push(c); }
  return Buffer.concat(m);
}
const echoDe = (req) => { try { return decodeURIComponent(req.headers['x-echo'] ?? '').slice(0, 1500); } catch { return ''; } };
async function corps(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) throw Object.assign(new Error('JSON attendu'), { code: 415 });
  const m = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 65536) throw Object.assign(new Error('Note trop longue (64 Ko maximum).'), { code: 413 }); m.push(c); }
  try { const v = JSON.parse(Buffer.concat(m).toString('utf8')); if (v && typeof v === 'object' && !Array.isArray(v)) return v; } catch {}
  throw Object.assign(new Error('JSON invalide'), { code: 400 });
}

async function api(req, chemin) {
  if (req.method === 'GET' && chemin === '/api/foret') return { ...coffre.foret(), sauvegarde: sauvegarde.etat, rangeur: rangeur.etat, session: session.publique() };
  if (req.method !== 'POST') return null;
  // Un site ouvert ailleurs ne peut ni poser cet en-tête, ni se faire passer pour l'app.
  const o = req.headers.origin;
  if (req.headers['x-glandee'] !== '1' || (o && !HOTES.has(o.replace(/^http:\/\//, '')))) throw Object.assign(new Error('Interdit'), { code: 403 });
  if (chemin === '/api/session/son') { if (req.headers['content-type'] !== 'audio/pcm') throw Object.assign(new Error('Son attendu'), { code: 415 }); return session.audio(await lire(req, 1.5e6), echoDe(req)); }
  const d = await corps(req);
  if (chemin === '/api/session/debut') return session.debut(d);
  // Ctrl+Alt+G : une seule fenêtre obéit, la dernière ouverte. Aucune ? Le raccourci en ouvre une.
  if (chemin === '/api/session/bascule') { const f = [...ecoutes].findLast((r) => r.raccourci); f?.write('event: bascule\ndata: {}\n\n'); return { fenetre: Boolean(f) }; }
  if (chemin === '/api/session/fin') return session.fin();
  if (chemin === '/api/session/questions') return session.questions();
  if (chemin === '/api/notes') { const r = await coffre.ajouter(d); change({ ajout: r.note.id }); rangeur.reveiller(); return r; }
  if (chemin === '/api/liens/couper' || chemin === '/api/liens/remettre') { const r = await coffre[chemin.endsWith('couper') ? 'delier' : 'relier'](d); change({}); return r; }
  if (chemin === '/api/liens') { const r = await coffre.lier(d); if (!r.deja) change(); return r; }
  if (chemin === '/api/sauver') { await sauvegarde.maintenant(); return sauvegarde.etat; }
  const m = /^\/api\/notes\/([a-z0-9-]+)\/(jeter|restaurer|defusionner)$/.exec(chemin);
  if (m) { const r = await coffre[m[2]](m[1]); change(m[2] === 'restaurer' ? { ajout: r.note.id } : {}); if (m[2] === 'restaurer') rangeur.reveiller(); if (r.phrase) { const x = await coffre.ajouter({ texte: r.phrase }); change({ ajout: x.note.id }); rangeur.separer(x.note.id, m[1]); } return r; }
  return null;
}

const serveur = http.createServer(async (req, res) => {
  const fin = (code, contenu, type = 'text/plain; charset=utf-8') => {
    res.writeHead(code, {
      'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'",
    });
    res.end(req.method === 'HEAD' ? undefined : contenu);
  };
  if (!HOTES.has(req.headers.host)) return fin(403, 'Interdit');
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (url.pathname === '/sante') return fin(200, '{"app":"glandee"}', TYPES['.json']);
    if (url.pathname === '/api/flux' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 1500\n\n'); res.raccourci = url.searchParams.has('raccourci'); ecoutes.add(res); req.on('close', () => ecoutes.delete(res)); return;
    }
    if (url.pathname.startsWith('/api/')) {
      const r = await api(req, url.pathname);
      return r ? fin(200, JSON.stringify(r), TYPES['.json']) : fin(404, '{"erreur":"Introuvable"}', TYPES['.json']);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return fin(405, 'Non autorisé');
    const f = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
    if (!f.startsWith(PUBLIC + path.sep)) return fin(403, 'Interdit');
    fin(200, await readFile(f), TYPES[path.extname(f)] || 'application/octet-stream');
  } catch (e) {
    if (req.url.startsWith('/api/')) { if (!Number.isInteger(e.code)) console.error(e); return fin(Number.isInteger(e.code) ? e.code : 500, JSON.stringify({ erreur: Number.isInteger(e.code) ? e.message : `Écriture impossible : ${e.code || e.message}` }), TYPES['.json']); }
    if (e instanceof URIError) return fin(400, 'Adresse invalide');
    fin(e.code === 'ENOENT' || e.code === 'EISDIR' ? 404 : 500, 'Introuvable');
  }
});
serveur.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} déjà pris : l'app tourne sans doute déjà.` : e); process.exit(1); });
serveur.listen(PORT, '127.0.0.1', () => { console.log(`Glandée : http://127.0.0.1:${PORT}`); if (!ESSAI) sauvegarde.planifier(4000); rangeur.reveiller(); session.reprendre(); });
setInterval(() => { for (const r of ecoutes) r.write(': \n\n'); }, 25000).unref();
