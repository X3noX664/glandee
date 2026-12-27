// La session avec une fausse oreille et une fausse IA : ordres, contexte, écart, reprise après coupure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ouvrirCoffre } from '../app/coffre.mjs';
import { creerRangeur } from '../app/rangeur.mjs';
import { creerSession, comprendre } from '../app/session.mjs';

const neuf = () => mkdtemp(path.join(os.tmpdir(), 'glandee-s-'));
const N = (titre, o = {}) => ({ titre, tronc: 'TryHackMe', domaine: 'Réseau', stade: 1, quoi: `Ce qu est ${titre}.`, tags: [], liens: [], ...o });
async function monter(d, phrases, ia) {
  const coffre = await ouvrirCoffre(d), vus = [], questions = []; let session;
  const demander = async (q, consigne) => { if (consigne) return '{"retenir":["a"],"flou":[],"revoir":[],"questions":[{"q":"x","r":"y"}]}'; questions.push(q); return JSON.stringify(ia(q)); };
  const rangeur = creerRangeur({ coffre, demander, attentes: [1e9], contexte: (i) => session.contexte(i), surRangee: (r) => session.rangee(r), surEcartee: (n) => session.ecartee(n) });
  const oreille = { reveiller: async () => {}, dormir: async () => {}, transcrire: async () => { const p = phrases.shift(); if (p instanceof Error) throw p; return p ?? ''; } };
  session = creerSession({ coffre, rangeur, oreille, demander, diffuser: (t, x) => vus.push([t, x]), surNote: () => rangeur.reveiller(), attenteFin: 3000 });
  return { coffre, session, vus, questions };
}
const son = Buffer.alloc(3200);

test('ordres reconnus, et rien d autre', () => {
  for (const t of ['Fin de session.', 'Ok, fin de la session', 'Allez, arrête la session !']) assert.equal(comprendre(t).type, 'fin', t);
  for (const t of ['À la fin de session TCP, le client envoie un FIN', 'Sudo -l montre les droits', 'Le sujet du certificat contient le nom de domaine et bien plus encore dans la pratique quotidienne', "On va sur le port 80 avec le navigateur"]) assert.equal(comprendre(t).type, 'note', t);
  assert.equal(comprendre('Va sur Nmap.').q, 'nmap'); assert.equal(comprendre('Montre-moi la note Kerberoasting').q, 'kerberoasting');
  assert.equal(comprendre('Sujet du jour : les bases du réseau.').sujet, 'les bases du réseau'); assert.equal(comprendre("Le sujet d'aujourd'hui, c'est Kerberos").sujet, 'Kerberos');
});
test('session complète : notes, fusion, écart, sujet, bilan', async () => {
  const d = await neuf(), { coffre, session, vus, questions } = await monter(d, ['Sujet du jour : scan', 'nmap', 'attends', 'encore nmap', 'fin de session'], (q) => (q.includes('attends\n</phrase>') ? { rien: true, notes: [] } : q.includes('encore nmap\n</phrase>') ? { rien: false, notes: [N('Nmap', { fusion: 'nmap', ajout: 'Un détail.' })] } : { rien: false, notes: [N('Nmap')] }));
  await session.debut(); for (let i = 0; i < 5; i++) await session.audio(son);
  while (!session.bilan()) await new Promise((r) => setTimeout(r, 10)); const b = await session.bilan();
  assert.equal(b.sujet, 'scan'); assert.deepEqual(b.notes.map((n) => [n.id, n.fusion]), [['nmap', true]]); assert.equal(b.ecartees[0].texte, 'attends'); assert.deepEqual(b.retenir, ['a']);
  const n = coffre.foret().notes[0]; assert.equal(coffre.foret().notes.length, 1); assert.equal(n.description, 'Un détail.'); assert.equal(n.origine, 'nmap\nencore nmap');
  assert.ok(questions[1].includes('Phrase précédente : nmap')); assert.equal((await readdir(path.join(d, 'prive/session-audio'))).length, 0); assert.ok(vus.some(([t]) => t === 'bilan'));
  assert.equal((await session.questions()).questions.length, 1);
  const r = await coffre.defusionner('nmap'); assert.equal(r.phrase, 'encore nmap'); assert.equal(coffre.foret().notes[0].description, '');
});
test('hors session, « rien à apprendre » n efface jamais une note tapée', async () => {
  const { coffre, session } = await monter(await neuf(), [], () => ({ rien: true, notes: [] })); await session.entendu('texte tapé');
  await new Promise((r) => setTimeout(r, 100)); assert.equal(coffre.foret().notes.length, 1);
});
test('transcription en panne : le son reste, repris au redémarrage', async () => {
  const d = await neuf(), a = await monter(d, [new Error('panne'), new Error('panne')], () => ({ notes: [N('X')] })); await a.session.debut(); await a.session.audio(son); await new Promise((r) => setTimeout(r, 60));
  assert.equal((await readdir(path.join(d, 'prive/session-audio'))).length, 1); assert.equal(a.session.publique().erreur, 'panne');
  const b = await monter(d, ['phrase sauvée'], () => ({ notes: [N('Sauvée')] })); assert.equal(await b.session.reprendre(), 1); await new Promise((r) => setTimeout(r, 200));
  assert.equal(b.coffre.foret().notes[0].id, 'sauvee'); assert.equal((await readdir(path.join(d, 'prive/session-audio'))).length, 0);
});
test('un long texte donne plusieurs notes reliées entre elles', async () => {
  const L = { type: 'prerequis', force: 5, sens: 'avant', raison: 'Le premier explique pourquoi le second marche.' };
  const { coffre, session } = await monter(await neuf(), [], () => ({ notes: [N('Un'), N('Deux', { liens: [{ id: '#1', ...L }] })] })); await session.entendu('long texte'); await new Promise((r) => setTimeout(r, 150));
  assert.deepEqual(coffre.foret().notes.map((n) => n.id), ['un', 'deux']); assert.deepEqual([coffre.foret().liens[0].de, coffre.foret().liens[0].vers], ['un', 'deux']);
});
test('une phrase personnelle ne fusionne pas dans une note publiée', async () => {
  const d = await neuf(); let k = 0; const { coffre, session } = await monter(d, [], () => ({ notes: [k++ ? N('Client', { fusion: 'nmap', ajout: 'chez Durand', personnel: true }) : N('Nmap')] }));
  await session.entendu('a'); await new Promise((r) => setTimeout(r, 100)); await session.entendu('b'); await new Promise((r) => setTimeout(r, 100));
  assert.equal(coffre.foret().notes.find((n) => n.id === 'client').tronc, 'perso'); assert.ok(!(await readFile(path.join(d, 'notes/tryhackme/nmap.md'), 'utf8')).includes('Durand'));
});
