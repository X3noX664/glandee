// Lance l'oreille (oreille.py) avec le Python de Hermes, et lui passe les sons un par un.
import { spawn } from 'node:child_process';
import { access, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const existe = (f) => access(f).then(() => true, () => false);

// Hermes change de dossier à chaque mise à jour : on prend l'installation la plus récente qui sait transcrire.
async function trouverPython() {
  if (process.env.GLANDEE_PYTHON) return process.env.GLANDEE_PYTHON;
  const base = path.join(process.env.LOCALAPPDATA ?? '', 'hermes', 'installs'), trouves = [];
  for (const i of await readdir(base).catch(() => [])) for (const e of await readdir(path.join(base, i, 'environments')).catch(() => [])) {
    const venv = path.join(base, i, 'environments', e, 'venv'), py = path.join(venv, 'Scripts', 'python.exe'), moteur = path.join(venv, 'Lib', 'site-packages', 'faster_whisper');
    if (await existe(py) && await existe(moteur)) trouves.push([(await stat(moteur)).mtimeMs, py]);
  }
  if (!trouves.length) throw new Error('Le moteur de transcription de Hermes est introuvable.');
  return trouves.sort((a, b) => b[0] - a[0])[0][1];
}

export function creerOreille({ modeles = path.join(ICI, '..', 'modeles') } = {}) {
  let ouvrier = null, n = 0;
  async function demarrer() {
    const py = await trouverPython();
    return new Promise((ok, non) => {
      const p = spawn(py, [path.join(ICI, 'oreille.py'), modeles], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, HF_HUB_DISABLE_SYMLINKS_WARNING: '1' } });
      const attentes = new Map(); let pret = false;
      const mort = (e) => { ouvrier = null; non(e); for (const a of attentes.values()) a.non(e); attentes.clear(); };
      p.stdin.on('error', () => {});
      p.on('error', mort); p.on('exit', () => mort(new Error("La transcription s'est arrêtée.")));
      readline.createInterface({ input: p.stdout }).on('line', (l) => {
        let d; try { d = JSON.parse(l); } catch { return; }
        if (!pret) { pret = true; return d.pret ? ok({ p, attentes }) : mort(new Error(d.erreur)); }
        const a = attentes.get(d.id); attentes.delete(d.id); if (a) d.erreur ? a.non(new Error(d.erreur)) : a.ok(d);
      });
    });
  }
  const reveiller = () => (ouvrier ??= demarrer().catch((e) => { ouvrier = null; throw e; }));
  async function demander(d) {
    const { p, attentes } = await reveiller(), id = ++n;
    return new Promise((ok, non) => {
      const fin = setTimeout(() => { p.kill(); }, 120000); // bloquée : on la relance au prochain son
      attentes.set(id, { ok: (t) => { clearTimeout(fin); ok(t); }, non: (e) => { clearTimeout(fin); non(e); } });
      p.stdin.write(JSON.stringify({ id, ...d }) + '\n');
    });
  }
  const transcrire = async (fichier, vocabulaire) => (await demander({ mode: 'phrase', fichier, vocabulaire })).texte;
  const charger = (quoi) => demander({ mode: 'charger', quoi });
  // Le son d'avant « Hermès hacking » passe de mémoire à mémoire : il ne touche jamais le disque.
  const cle = (pcm) => demander({ mode: 'cle', pcm: pcm.toString('base64') });
  const alleger = async () => { if (ouvrier) await demander({ mode: 'alleger' }); };
  const dormir = async () => { const o = ouvrier; ouvrier = null; (await o?.catch(() => null))?.p.stdin.end(); };
  return { charger, transcrire, cle, alleger, dormir };
}
