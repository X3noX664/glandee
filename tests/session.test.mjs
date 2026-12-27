// La session avec une fausse oreille et une fausse IA : ordres, contexte, écart, reprise après coupure.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ouvrirCoffre } from '../app/coffre.mjs';
import { creerRangeur } from '../app/rangeur.mjs';
import { decoupeur, estQuestion } from '../app/prof.mjs';
import { creerSession, comprendre, nettoyer, estEcho, estVocabulaire, sansEcho } from '../app/session.mjs';

const neuf = () => mkdtemp(path.join(os.tmpdir(), 'glandee-s-'));
const N = (titre, o = {}) => ({ titre, tronc: 'TryHackMe', domaine: 'Réseau', stade: 1, quoi: `Ce qu est ${titre}.`, tags: [], liens: [], ...o });
async function monter(d, phrases, ia, { prof = () => 'Réponse du prof.', ...plus } = {}) {
  const coffre = await ouvrirCoffre(d), vus = [], questions = [], auProf = []; let session;
  const demander = async (q, consigne) => { if (consigne) return '{"retenir":["a"],"flou":[],"revoir":[],"questions":[{"q":"x","r":"y"}]}'; questions.push(q); return JSON.stringify(ia(q)); };
  const rangeur = creerRangeur({ coffre, demander, attentes: [1e9], contexte: (i) => session.contexte(i), surRangee: (r, mot) => vus.push(['rangee', session.rangee(r, mot)]), surEcartee: (n) => session.ecartee(n), surQuestion: (n) => session.questionTrouvee(n) });
  const enDirect = async (m, _, surTexte, signal) => { auProf.push(m); const t = await prof(m, signal); for (const x of t.match(/[\s\S]{1,7}/g)) surTexte(x); return t; };
  const oreille = { charger: async () => {}, alleger: async () => {}, dormir: async () => {}, transcrire: async () => { const p = phrases.shift(); if (p instanceof Error) throw p; return p ?? ''; } };
  session = creerSession({ coffre, rangeur, oreille, demander, enDirect, diffuser: (t, x) => vus.push([t, x]), surNote: () => rangeur.reveiller(), attenteFin: 3000, ...plus });
  return { coffre, session, vus, questions, auProf, dit: () => vus.filter(([t, x]) => t === 'prof' && x.phrase).map(([, x]) => x.phrase) };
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
test('après « fin de session », une phrase en file n est ni notée ni rouvrante', async () => {
  const { coffre, session } = await monter(await neuf(), ['fin de session', 'chose privée'], () => ({ notes: [N('X')] })); await session.debut(); await session.audio(son); await session.audio(son);
  await new Promise((r) => setTimeout(r, 120)); assert.equal(coffre.foret().notes.length, 0); assert.equal(session.publique().active, false); await assert.rejects(session.audio(son), { code: 409 });
});
test('session oubliée : elle se ferme seule', async () => {
  const { session, vus } = await monter(await neuf(), [], () => ({}), { inactivite: 40 }); await session.debut(); await new Promise((r) => setTimeout(r, 200)); assert.equal(session.publique().active, false); assert.ok(vus.some(([t, x]) => t === 'fin-demandee' && x.seule));
});
test('le mot d appel et l écho de la confirmation sont retirés, pas le reste', () => {
  for (const [a, x] of [['Hermès hacking, SSH écoute', 'SSH écoute'], ['Ok Hermès hacking. note ça', 'note ça'], ["D'amès hacking, bonjour", 'bonjour'], ['Hermès à king, bonjour', 'bonjour'], ['Hermès hacking !', ''], ["OK, c'est noté. Nmap scanne", 'Nmap scanne'], ["OK, c'est noté.", ''], ['Hermès a envoyé un message', 'Hermès a envoyé un message'], ['Le hacking éthique', 'Le hacking éthique'], ['Les termes du contrat', 'Les termes du contrat'], ['Ok donc SSH', 'Ok donc SSH']]) assert.equal(nettoyer(a), x, a);
});
test('elle ne note jamais sa propre voix, et garde ta phrase dite en même temps', async () => {
  assert.equal(estEcho('SSH écoute sur le port 22', "C'est noté, mais corrigé. SSH écoute sur le port 22. Le port 21 est celui du FTP."), true); assert.equal(estEcho('Hydra casse les mots de passe', "OK, c'est noté."), false);
  const { coffre, session } = await monter(await neuf(), ["OK, c'est noté.", "Ok c'est noter. Hydra teste des mots de passe", "Je t'écoute", 'Le port 21 est celui du FTP'], () => ({ notes: [N('Hydra')] })); await session.debut();
  for (const e of ["OK, c'est noté.", "OK, c'est noté.", "Je t'écoute.", 'SSH écoute sur le port 22. Le port 21 est celui du FTP.']) await session.audio(son, e); await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(coffre.foret().notes.map((n) => n.origine), ['Hydra teste des mots de passe']);
});
const attendre = (ms = 150) => new Promise((r) => setTimeout(r, ms));
test('questions et affirmations bien séparées', () => {
  for (const t of ['Tu en penses quoi des containers ?', 'Pourquoi on utilise le port 445', "J'ai pas compris le Kerberoasting", 'Du coup comment ça marche', 'Explique-moi SMB', 'Est-ce que tu m\'attends ?', "Et donc c'est quoi un hash"]) assert.equal(estQuestion(t), true, t);
  for (const t of ['SSH écoute sur le port 22.', "Là j'ai appris pourquoi le port 445 est risqué", 'Un container, en gros, c\'est un peu comme une VM', 'Note que sudo -l montre les droits', 'Commande utile : nmap -sV']) assert.equal(estQuestion(t), false, t);
});
test('une question reçoit une réponse, et ne devient pas une note', async () => {
  const { coffre, session, dit, auProf } = await monter(await neuf(), ['Un container partage le noyau', "C'est quoi la différence avec une VM ?", 'fin de session'], () => ({ notes: [N('Container')] }), { prof: () => 'Une VM a son propre noyau. Imagine un immeuble et une maison. Tu vois ?' }); await session.debut();
  for (let i = 0; i < 3; i++) await session.audio(son); while (!session.bilan()) await attendre(10); const b = await session.bilan();
  assert.deepEqual(dit(), ['Une VM a son propre noyau.', 'Imagine un immeuble et une maison.', 'Tu vois ?']); assert.equal(coffre.foret().notes.length, 1); assert.equal(b.questions[0].r, 'Une VM a son propre noyau. Imagine un immeuble et une maison. Tu vois ?'); assert.ok(auProf[0].includes('Enzo : Un container partage le noyau'));
});
test('le prof pose une question, ta réponse lui revient, et une bonne réponse est notée', async () => {
  let k = 0; const { coffre, session, auProf, questions } = await monter(await neuf(), ['Pourquoi hors ligne ?', 'parce que tu as déjà le ticket chez toi'], () => ({ notes: [N('Hors ligne')] }), { prof: () => (k++ ? 'Exactement. [NOTER]' : 'Bonne question. À ton avis ?') }); await session.debut();
  await session.audio(son); await attendre(60); await session.audio(son); await attendre(); assert.equal(auProf.length, 2); assert.ok(auProf[1].includes('Prof : Bonne question. À ton avis ?')); assert.equal(coffre.foret().notes[0].origine, 'parce que tu as déjà le ticket chez toi'); assert.ok(questions[0].includes('Le prof a dit : Bonne question. À ton avis ?'));
});
test('tu parles pendant sa réponse : il s arrête et tient compte des deux phrases', async () => {
  let k = 0; const { session, dit, vus, auProf } = await monter(await neuf(), ['Pourquoi SMB ?', 'et comment on le protège ?'], () => ({ notes: [] }), { prof: (_, sig) => (k++ ? 'Voilà les deux.' : new Promise((ok, non) => sig.addEventListener('abort', () => non(Object.assign(new Error('x'), { interrompu: true }))))) }); await session.debut();
  await session.audio(son); await attendre(40); await session.audio(son); await attendre(); assert.deepEqual(dit(), ['Voilà les deux.']); assert.ok(auProf[1].includes('Enzo : Pourquoi SMB ?')); assert.ok(vus.some(([t]) => t === 'taire'));
});
test('« ok » n interrompt pas, « stop » le fait taire, « note ça » garde son explication', async () => {
  const { coffre, session, vus } = await monter(await neuf(), ["C'est quoi SMB ?", "Ok d'accord.", 'Note ça.', 'Stop.'], () => ({ notes: [N('SMB')] }), { prof: () => 'SMB partage des fichiers.' }); await session.debut();
  await session.audio(son); await attendre(60); const n = () => vus.filter(([t]) => t === 'taire').length, a = n(); await session.audio(son); await attendre(40); assert.equal(n(), a);
  await session.audio(son); await attendre(); assert.equal(coffre.foret().notes[0].origine, 'Explication du prof : SMB partage des fichiers.'); await session.audio(son); await attendre(40); assert.equal(n(), a + 1); assert.equal(session.publique().active, true);
});
test('question sans point d interrogation : le rangeur la repasse au prof ; IA muette : il le dit', async () => {
  const a = await monter(await neuf(), ['les containers t en penses quoi'], () => ({ rien: false, question: true, notes: [] })); await a.session.debut(); await a.session.audio(son); await attendre(); assert.deepEqual(a.dit(), ['Réponse du prof.']); assert.equal(a.coffre.foret().notes.length, 0);
  const b = await monter(await neuf(), ['Pourquoi ?'], () => ({}), { prof: async () => { throw new Error('hors ligne'); } }); await b.session.debut(); await b.session.audio(son); await attendre(); assert.match(b.dit()[0], /injoignable/);
});
test('une relance de prof, mais jamais deux de suite', async () => {
  let k = 0; const { session, vus } = await monter(await neuf(), ['a un', 'b deux', 'c trois'], () => ({ relance: 'Et pourquoi ?', notes: [N(`Note ${k++}`)] }), { prof: () => '[NOTER]' }); await session.debut(); for (let i = 0; i < 3; i++) { await session.audio(son); await attendre(120); }
  assert.deepEqual(vus.filter(([t]) => t === 'rangee').map(([, x]) => x.relance), ['Et pourquoi ?', '', 'Et pourquoi ?']);
});
test('découpage : phrases entières, adresses intactes, marqueurs jamais prononcés', () => {
  const r = [], d = decoupeur((p) => r.push(p)); for (const c of 'Oui. Lance nmap sur 10.10.10.5 pour voir. **Ensuite** tu lis `-sV` ? [NOTER]') d.ajouter(c); const m = d.finir();
  assert.deepEqual(r, ['Oui. Lance nmap sur 10.10.10.5 pour voir.', 'Ensuite tu lis -sV ?']); assert.ok(m.has('NOTER'));
});
test('sans casque : ses mots partent, les tiens restent', () => {
  const dite = "Un container partage le noyau de ta machine, alors qu'une VM embarque un système complet. Imagine un immeuble : chaque appartement a sa porte, mais tout le monde partage les mêmes fondations. Du coup, si quelqu'un casse les fondations, qui est touché ?";
  const entendu = dite.replace('a sa porte', 'à sa porte');
  assert.equal(sansEcho(entendu, dite), '');
  assert.equal(sansEcho(`${entendu} Bah tous les appartements, donc tous les containers.`, dite), 'Bah tous les appartements, donc tous les containers.');
  assert.equal(sansEcho(entendu.replace('Imagine un immeuble : chaque', "Attends, c'est quoi le noyau exactement ? Chaque"), dite), "Attends, c'est quoi le noyau exactement ?");
  assert.equal(sansEcho('Hydra teste des mots de passe', dite), 'Hydra teste des mots de passe');
});
test('après une question du prof, rien ne se perd : autre sujet, silence du prof ou interruption', async () => {
  for (const suite of [() => '[NOTER]', () => '[RIEN]', (_, sig) => new Promise((ok, non) => sig.addEventListener('abort', () => non(Object.assign(new Error('x'), { interrompu: true }))))]) {
    let k = 0; const { coffre, session } = await monter(await neuf(), ['Pourquoi Nmap ?', 'SSH écoute sur le port 21', 'Pourquoi SMB ?'], () => ({ notes: [N('SSH')] }), { prof: (m, sig) => (k++ === 1 ? suite(m, sig) : 'Voilà. Tu vois ?') }); await session.debut();
    for (let i = 0; i < 3; i++) { await session.audio(son); await attendre(80); } await attendre(); assert.deepEqual(coffre.foret().notes.map((n) => n.origine), ['SSH écoute sur le port 21']);
  }
});
test('rouvrir pendant la fermeture : même session, rien de perdu, pas de bilan entre les deux', async () => {
  const { coffre, session, vus } = await monter(await neuf(), ['Nmap scanne', 'Hydra teste'], () => ({ notes: [N('X')] })); await session.debut(); await session.audio(son); const d = session.publique().debut; session.fin();
  await session.debut(); assert.equal(session.publique().active, true); assert.equal(session.publique().debut, d); await session.audio(son); await attendre(); assert.equal(coffre.foret().notes.length, 2); assert.equal(vus.filter(([t]) => t === 'bilan').length, 0);
  await session.fin(); await session.bilan(); assert.equal(vus.filter(([t]) => t === 'bilan').length, 1);
});
test('question, fermeture immédiate : la réponse arrive ; à la réouverture le prof se souvient', async () => {
  const { session, dit, auProf, vus } = await monter(await neuf(), ["C'est quoi SMB ?", 'un partage de fichiers'], () => ({ notes: [N('SMB')] }), { prof: async () => { await attendre(60); return 'Un partage réseau. À ton avis, sur quel port ?'; } }); await session.debut(); await session.audio(son); await session.fin(); await session.bilan();
  assert.deepEqual(dit(), ['Un partage réseau.', 'À ton avis, sur quel port ?']); assert.equal(vus.find(([t]) => t === 'bilan')[1].court, true);
  await session.debut(); await session.audio(son); await attendre(); assert.equal(auProf.length, 2); assert.ok(auProf[1].includes('Prof : Un partage réseau. À ton avis, sur quel port ?')); assert.ok(auProf[1].includes("Enzo : C'est quoi SMB ?"));
});
test('question sans « ? » puis fermeture : le prof répond quand même', async () => {
  const { session, dit } = await monter(await neuf(), ['les containers t en penses quoi'], () => ({ question: true, notes: [] })); await session.debut(); await session.audio(son); await session.fin(); await session.bilan(); assert.deepEqual(dit(), ['Réponse du prof.']);
});
test('la liste de mots récitée par la transcription est jetée, tes mots non', () => {
  const aide = 'Conteneur vs VM, SSH port 22, FTP port 21, Détection de version des services. Session TryHackMe. Nmap -sV, sudo -l, SUID, Metasploit, netcat.';
  for (const t of ['Session TryHackMe.', 'Session TryHackMe. Session TryHackMe.', 'Conteneur vs VM, SSH port 22, FTP port 21, Détection de version des services.', 'Session TryHackMe. SSH port 22, FTP port 21, Détection de version des services.']) assert.equal(estVocabulaire(t, aide), true, t);
  for (const t of ['Netcat.', 'SSH port 22', 'Metasploit lance un exploit', 'Session TryHackMe sur les réseaux', 'SUID, netcat']) assert.equal(estVocabulaire(t, aide), false, t);
});
