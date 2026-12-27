// Pilote Edge pour tester l'app pour de vrai : node pilote.mjs scenario.mjs [--fenetre]
import { spawn } from 'node:child_process';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const ICI = 'D:/glandee/tests', PORT = 9377;
// Données d'essai dans un dossier temporaire : tes vraies notes ne sont jamais touchées.
const SITE = 'http://127.0.0.1:4399/';
const essai = await mkdtemp(path.join(os.tmpdir(), 'glandee-ui-'));
let serveur; const demarrerServeur = async () => { serveur = spawn('node', ['D:/glandee/app/serveur.mjs'], { env: { ...process.env, GLANDEE_PORT: '4399', GLANDEE_RACINE: essai, GLANDEE_RANGEUR: process.argv.includes('--ia') ? 'oui' : 'non' }, stdio: 'inherit' }); for (let i = 0; i < 50; i++) { try { await fetch(SITE + 'sante'); return; } catch { await new Promise((r) => setTimeout(r, 80)); } } };
await demarrerServeur();
const visible = process.argv.includes('--fenetre');
// --requete=q=eco&stress=1000 : paramètres de l'adresse. --logiciel : carte graphique simulée par le processeur (pire cas).
// --lent=4 : processeur ralenti 4 fois. --taille=1280x720.
const arg = (nom, defaut = '') => process.argv.find((a) => a.startsWith(`--${nom}=`))?.slice(nom.length + 3) ?? defaut;
const requete = arg('requete'), logiciel = process.argv.includes('--logiciel'), lent = Number(arg('lent', 1)), taille = arg('taille', '1600x900').replace('x', ',');
const ADRESSE = `${SITE}${requete ? '?' + requete : ''}`;
await mkdir(`${ICI}/captures`, { recursive: true });
const profil = `${ICI}/profil-edge`;
const args = [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profil}`, '--no-first-run', '--no-default-browser-check',
  '--mute-audio', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
  ...(arg('micro') ? ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${arg('micro')}%noloop`] : []),
  ...(visible ? ['--start-maximized', `--app=${ADRESSE}`] : ['--headless=new', ...(logiciel ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-gl=angle'] : ['--use-angle=d3d11', '--enable-gpu']), `--window-size=${taille}`, ADRESSE])];
const edge = spawn(EDGE, args, { stdio: 'ignore' });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let cible;
for (let i = 0; i < 60 && !cible; i++) {
  await pause(250);
  try { cible = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page' && t.url.includes('4399')); } catch {}
}
if (!cible) { edge.kill(); serveur.kill(); throw new Error('Edge ne répond pas'); }
const ws = new WebSocket(cible.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const attente = new Map(); const journal = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { attente.get(d.id)?.(d); attente.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') journal.push('EXCEPTION ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
  if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) journal.push(d.params.type + ' ' + d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 900));
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') journal.push('LOG ' + d.params.entry.text + ' ' + (d.params.entry.url || ''));
};
const cdp = (method, params = {}) => new Promise((r) => { const id = ++n; attente.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (e) => { const r = (await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const photo = async (nom) => { const r = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); const f = path.join(ICI, 'captures', nom + '.jpg'); await writeFile(f, Buffer.from(r.result.data, 'base64')); console.log('capture', f); };
const jusqua = async (e, max = 8000) => { const t = Date.now(); while (Date.now() - t < max) { if (await js(e)) return Date.now() - t; await pause(40); } throw new Error('Délai dépassé : ' + e); };
const souris = (type, x, y, o = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...o });
const clic = async (x, y) => { await souris('mouseMoved', x, y, { button: 'none' }); await souris('mousePressed', x, y); await souris('mouseReleased', x, y); };
try {
  await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable'); await cdp('Page.addScriptToEvaluateOnNewDocument', { source: 'const dire = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = (u) => { u.volume = 0; dire(u); };' }); if (lent > 1) await cdp('Emulation.setCPUThrottlingRate', { rate: lent });
  const debut = Date.now(); await cdp('Page.reload');
  await pause(600); await jusqua('!!window.cerveau || document.querySelector("#attente")?.textContent.startsWith("La") === false', 25000);
  console.log('prêt en', Date.now() - debut - 600, 'ms (rechargement compris)');
  await pause(500);
  const scenario = (await import(pathToFileURL(path.resolve(process.argv[2])).href)).default;
  const api = async (c, d) => (await fetch(SITE + 'api/' + c, d ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Glandee': '1' }, body: JSON.stringify(d) } : {})).json();
  const ouvrir = async (q = '') => { await cdp('Page.navigate', { url: SITE + (requete ? (q ? q + '&' : '?') + requete : q) }); await pause(500); await jusqua('!!window.cerveau || document.querySelector("#attente")?.textContent.includes("pas pu")', 25000); await pause(400); };
  await scenario({ api, ouvrir, essai, serveur: { couper: () => serveur.kill(), relancer: demarrerServeur }, cdp, js, photo, jusqua, pause, clic, souris });
} catch (e) { console.log('ÉCHEC', e.message); process.exitCode = 1; await photo('echec').catch(() => {}); }
console.log(journal.length ? 'JOURNAL\n' + journal.slice(0, 12).join('\n') : 'JOURNAL vide');
await cdp('Browser.close').catch(() => {}); await pause(300); edge.kill(); serveur.kill(); process.exit();
