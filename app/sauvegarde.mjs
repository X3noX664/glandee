// Deux copies de secours : le disque E (tout) et GitHub (le code et les sujets publiés seulement).
import { execFile } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { contientSecret } from './secrets.mjs';

export function creerSauvegarde({ racine, disque, git, prevenir = () => {} }) {
  const etat = { disque: null, github: null, attente: false, erreurDisque: null, erreurGithub: null };
  const lancer = (...args) => new Promise((ok, non) => execFile('git', args, { cwd: racine, timeout: 60000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } },
    (e, out, err) => (e ? non(new Error((err || e.message).trim().split('\n').pop())) : ok(out.trim()))));

  async function versDisque() {
    if (!disque) return;
    const d = new Date(), jour = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await stat(path.parse(disque).root); // disque débranché : erreur claire
    const neuf = path.join(disque, `${jour}.en-cours`), final = path.join(disque, jour), vieux = path.join(disque, `${jour}.ancien`);
    await rm(neuf, { recursive: true, force: true }); await mkdir(neuf, { recursive: true });
    for (const p of ['notes', 'prive']) await cp(path.join(racine, p), path.join(neuf, p), { recursive: true, filter: (f) => !f.endsWith('.tmp') }).catch((e) => { if (e.code !== 'ENOENT') throw e; });
    // La copie du jour n'est remplacée qu'une fois la nouvelle complète.
    await rm(vieux, { recursive: true, force: true });
    await rename(final, vieux).catch((e) => { if (e.code !== 'ENOENT') throw e; });
    await rename(neuf, final); await rm(vieux, { recursive: true, force: true });
  }

  async function versGithub() {
    if (!git) return;
    await lancer('add', '-A', '--', 'notes');
    const changes = (await lancer('-c', 'core.quotepath=off', 'diff', '--cached', '--name-only', '--diff-filter=ACMR', '--', 'notes')).split('\n').filter(Boolean);
    // Deuxième barrière : on relit ce qui va partir en public.
    for (const f of changes) {
      const s = contientSecret(await readFile(path.join(racine, f), 'utf8'));
      if (s.length) { await lancer('reset', '-q', '--', 'notes'); throw new Error(`Envoi bloqué : ${s[0]} repéré dans ${f}`); }
    }
    const modifie = await lancer('diff', '--cached', '--name-only', '--', 'notes');
    if (modifie) await lancer('commit', '-q', '-m', `Notes : ${modifie.split('\n').filter((f) => f.endsWith('.md')).length || 1} mise(s) à jour`, '--', 'notes');
    await lancer('push', '-q', 'origin', 'HEAD:main');
  }

  let minuteur = null, encours = null, refaire = false;
  async function maintenant() {
    if (encours) { refaire = true; return encours; }
    encours = (async () => {
      do {
        refaire = false;
        try { await versDisque(); if (disque) etat.disque = new Date().toISOString(); etat.erreurDisque = null; } catch (e) { etat.erreurDisque = e.message; }
        try { await versGithub(); if (git) etat.github = new Date().toISOString(); etat.erreurGithub = null; } catch (e) { etat.erreurGithub = e.message; }
      } while (refaire);
      etat.attente = Boolean(etat.erreurDisque || etat.erreurGithub);
      prevenir(etat);
      if (etat.attente) planifier(5 * 60000); // pas de réseau : on réessaie plus tard
    })().finally(() => { encours = null; });
    return encours;
  }
  function planifier(ms = 15000) { etat.attente = true; clearTimeout(minuteur); minuteur = setTimeout(maintenant, ms); minuteur.unref?.(); }
  const derniere = async () => (await readdir(disque).catch(() => [])).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).sort().pop() ?? null;
  return { etat, planifier, maintenant, derniere };
}
