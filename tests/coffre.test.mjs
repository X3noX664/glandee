// Le coffre, les secrets et la sauvegarde, sur des dossiers temporaires. node --test tests/coffre.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, cp, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ouvrirCoffre, versMarkdown, depuisMarkdown } from '../app/coffre.mjs';
import { masquer } from '../app/secrets.mjs';
import { creerSauvegarde } from '../app/sauvegarde.mjs';

const neuf = () => mkdtemp(path.join(os.tmpdir(), 'glandee-'));
const tout = async (d) => { let s = ''; for (const f of await readdir(d, { recursive: true, withFileTypes: true })) if (f.isFile()) s += await readFile(path.join(f.parentPath, f.name), 'utf8') + '\n'; return s; };
const nmap = { titre: 'Nmap -sV', tronc: 'TryHackMe', domaine: 'Réseau', stade: 2, quoi: 'Trouve les versions.', description: 'Ligne 1.\n\n- a\n- b', commande: 'nmap -sV 10.10.10.5', tags: ['nmap', 'scan'], origine: 'n map tiret s v' };

test('une note survit à un redémarrage, mot pour mot', async () => {
  const d = await neuf(), c = await ouvrirCoffre(d), { note } = await c.ajouter(nmap);
  const relu = (await ouvrirCoffre(d)).foret().notes[0];
  assert.deepEqual({ ...relu }, { ...note });
});
test('commandes tordues conservées', () => {
  for (const commande of ['echo "---"', "awk '{print $1}' f | grep -E '^#'", 'echo ```x```', 'a\n\n# b\n> c']) {
    const n = { titre: 'T "x": é', domaine: 'web', domaine2: null, stade: 3, tags: [], cree: 'a', modifie: 'b', quoi: '', description: '# pas un titre\n> ni une citation', commande };
    assert.equal(depuisMarkdown(versMarkdown(n)).commande, commande); assert.equal(depuisMarkdown(versMarkdown(n)).titre, n.titre);
  }
});
test('phrase brute et sujets privés jamais dans le dossier publié', async () => {
  const d = await neuf(), c = await ouvrirCoffre(d);
  await c.ajouter(nmap); await c.ajouter({ ...nmap, titre: 'Prix secret', tronc: 'Business', domaine: 'Offre', origine: 'je baisse le prix' }); await c.ajouter({ texte: 'pensée pas encore rangée' });
  await c.lier({ de: 'nmap-sv', vers: 'prix-secret', type: 'analogie', raison: 'raison confidentielle' });
  const pub = await tout(path.join(d, 'notes'));
  for (const mot of ['tiret s v', 'Prix secret', 'Business', 'je baisse', 'pensée', 'confidentielle', 'prix-secret']) assert.ok(!pub.includes(mot), mot);
  assert.ok(pub.includes('Nmap -sV')); assert.equal((await ouvrirCoffre(d)).foret().liens.length, 1);
});
test('secrets masqués avant le disque', async () => {
  const d = await neuf(), c = await ouvrirCoffre(d);
  const secrets = ['THM{ceci_est_un_flag}', 'ghp_' + 'a1B2'.repeat(9), '5f4dcc3b5aa765d61d8327deb882cf99', 'Hunter2!'];
  const r = await c.ajouter({ texte: `flag ${secrets[0]}, clé ${secrets[1]}, hash ${secrets[2]}, le mot de passe est ${secrets[3]} et nmap marche` });
  const disque = await tout(d); for (const s of secrets) assert.ok(!disque.includes(s), s);
  assert.equal(r.masques.length, 4); assert.ok(disque.includes('nmap marche'));
});
test('pas de faux secrets sur du cours normal', () => {
  for (const t of ['Le mot de passe est stocké haché dans la SAM.', 'nmap -p 80,443 10.10.10.5', 'hydra -l user -P rockyou.txt ssh://10.10.10.5', "awk '{print $1}'", 'Un mot de passe est faible quand il est court.', 'mysql -u root -p <motdepasse>', 'curl http://10.10.10.5:8080/a', 'Kerberos : le mot de passe du compte sert de clé']) assert.deepEqual(masquer(t).trouves, [], t);
});
test('nouveau domaine et nouveau sujet créés et annoncés', async () => {
  const c = await ouvrirCoffre(await neuf());
  assert.deepEqual((await c.ajouter({ ...nmap, domaine: 'Cloud' })).crees, ['domaine « Cloud »']);
  assert.deepEqual((await c.ajouter({ ...nmap, domaine: 'reseau' })).crees, []);
});
test('corbeille puis retour, liens compris', async () => {
  const d = await neuf(), c = await ouvrirCoffre(d); await c.ajouter(nmap); await c.ajouter({ ...nmap, titre: 'Port' });
  await c.lier({ de: 'port', vers: 'nmap-sv', type: 'prerequis', raison: 'r' });
  await c.jeter('port'); assert.equal(c.foret().liens.length, 0); await c.restaurer('port');
  const f = (await ouvrirCoffre(d)).foret(); assert.equal(f.notes.length, 2); assert.equal(f.liens.length, 1);
});
test('30 ajouts en même temps : aucun perdu, aucun écrasé', async () => {
  const d = await neuf(), c = await ouvrirCoffre(d); await Promise.all(Array.from({ length: 30 }, () => c.ajouter({ texte: 'même phrase' })));
  assert.equal((await ouvrirCoffre(d)).foret().notes.length, 30);
});
test('un fichier abîmé ne bloque pas les autres', async () => {
  const d = await neuf(), c = await ouvrirCoffre(d); await c.ajouter(nmap); await writeFile(path.join(d, 'notes/tryhackme/casse.md'), 'n importe quoi');
  const f = (await ouvrirCoffre(d)).foret(); assert.equal(f.notes.length, 1); assert.equal(f.illisibles.length, 1);
});
test('sauvegarde sur disque, restaurée ailleurs à l’identique', async () => {
  const d = await neuf(), s = await neuf(), ailleurs = await neuf(), c = await ouvrirCoffre(d);
  await c.ajouter(nmap); await c.ajouter({ texte: 'à ranger' });
  const b = creerSauvegarde({ racine: d, disque: s, git: false }); await b.maintenant(); await b.maintenant();
  assert.equal(b.etat.erreurDisque, null); await cp(path.join(s, await b.derniere()), ailleurs, { recursive: true });
  assert.deepEqual((await ouvrirCoffre(ailleurs)).foret(), c.foret());
});
