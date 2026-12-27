// L'envoi GitHub, contre un dépôt local jetable : rien ne part sur internet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, mkdir, rename } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ouvrirCoffre } from '../app/coffre.mjs';
import { creerSauvegarde } from '../app/sauvegarde.mjs';

test('publie le sujet choisi, garde le reste, bloque un secret, rattrape une coupure', async () => {
  const d = await mkdtemp(path.join(os.tmpdir(), 'glandee-git-')), nu = d + '-nu.git';
  const git = (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', nu]); git('init', '-q', '-b', 'main'); git('config', 'user.name', 'essai'); git('config', 'user.email', 'essai@exemple.invalid'); git('remote', 'add', 'origin', nu);
  await writeFile(path.join(d, '.gitignore'), 'prive/\n'); await mkdir(path.join(d, 'notes')); await writeFile(path.join(d, 'notes/LISEZMOI.md'), 'x'); git('add', '-A'); git('commit', '-q', '-m', 'debut');
  const c = await ouvrirCoffre(d), s = creerSauvegarde({ racine: d, git: true });
  const distant = () => execFileSync('git', ['--git-dir', nu, 'ls-tree', '-r', '--name-only', 'main'], { encoding: 'utf8' });
  await c.ajouter({ titre: 'Nmap', tronc: 'TryHackMe', domaine: 'Réseau', stade: 2, origine: 'brute' }); await c.ajouter({ titre: 'Prix', tronc: 'Business', domaine: 'Offre', stade: 1 }); await c.ajouter({ texte: 'pas rangée' });
  await s.maintenant(); assert.equal(s.etat.erreurGithub, null);
  assert.match(distant(), /notes\/tryhackme\/nmap\.md/); assert.doesNotMatch(distant(), /prive|prix|rangee/);
  // Secret ajouté à la main dans un fichier
  const f = path.join(d, 'notes/tryhackme/main.md'); await writeFile(f, 'flag THM{oups}'); await s.maintenant();
  assert.match(s.etat.erreurGithub, /bloqué/); assert.doesNotMatch(distant(), /main\.md/); assert.equal(s.etat.attente, true);
  await writeFile(f, 'propre');
  // Coupure réseau, puis retour
  await rename(nu, nu + '.x'); await s.maintenant(); assert.ok(s.etat.erreurGithub); await rename(nu + '.x', nu); await s.maintenant();
  assert.equal(s.etat.erreurGithub, null); assert.match(distant(), /main\.md/);
  await c.jeter('nmap'); await s.maintenant(); assert.doesNotMatch(distant(), /nmap\.md/);
});
