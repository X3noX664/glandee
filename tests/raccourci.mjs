// --touche=<taper.ps1> : passe par la vraie touche (le raccourci doit viser le port d'essai).
// Ctrl+Alt+G de bout en bout : node pilote.mjs raccourci.mjs --ia --micro=D:/glandee/tests/captures/raccourci.wav
import { spawnSync } from 'node:child_process';
const touche = process.argv.find((a) => a.startsWith('--touche='))?.slice(9);
export default async ({ ouvrir, api, js, photo, pause, jusqua }) => {
  const ok = (nom, v, plus = '') => { console.log((v ? 'OK   ' : 'RATÉ ') + nom + ' ' + plus); if (!v) process.exitCode = 1; };
  await ouvrir(); const t0 = Date.now(), s = () => ((Date.now() - t0) / 1000).toFixed(1); let vues = 0, etat = '';
  const lire = async () => { const e = JSON.parse(await js('JSON.stringify({v:window.glandeeVoix??[],m:document.querySelector("#session-texte").textContent,a:document.body.classList.contains("en-session"),b:document.querySelector("#bilan").open,x:window.glandeeErreurVoix??null})')); for (const x of e.v.slice(vues)) console.log(`  ${s()} s, voix : ${x}`); vues = e.v.length; if (e.m !== etat) console.log(`  ${s()} s, [${etat = e.m}]`); if (e.x) console.log('  ERREUR VOIX', e.x); return e; };
  const appui = async () => { console.log(`  ${s()} s, >>> appui`); if (touche) { spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', touche]); return { fenetre: true }; } return api('session/bascule', {}); };
  const attendre = async (f, max) => { const t = Date.now(); while (Date.now() - t < max) { const e = await lire(); if (f(e)) return e; await pause(120); } return lire(); };
  let e = await lire(); ok('au repos : écoute fermée, aucun micro', !e.a && e.m === 'Ctrl+Alt+G'); await photo('80-repos');
  ok('la fenêtre reçoit le raccourci', (await appui()).fenetre === true); e = await attendre((x) => x.a && x.v.length, 6000); ok('« Début de question »', e.v[0] === 'Début de question.');
  await pause(5200); await appui(); e = await attendre((x) => x.v.length >= 3, 25000); ok('fermé avant la réponse : elle arrive quand même', !e.a && e.v[1] === 'Fin de demande.' && /noyau|système|VM/i.test(e.v[2] ?? '')); ok('pas de bilan pour une seule question', !e.b); await photo('81-reponse');
  await attendre(() => false, 4000); await appui(); await attendre((x) => x.a, 6000); ok('rouvrir fait taire le prof', await js('!speechSynthesis.speaking || window.glandeeVoix.at(-1) === "Début de question."')); await pause(300); await appui(); await appui(); e = await attendre((x) => !x.a, 1500); e = await attendre((x) => x.a, 6000); ok('trois appuis rapides : ouvert à la fin', e.a);
  e = await attendre((x) => x.v.some((v) => /noté/.test(v) && /22/.test(v)), 70000); ok('le port 21 est corrigé', e.v.some((v) => /noté/.test(v) && /22/.test(v)));
  await appui(); e = await attendre((x) => x.b, 45000); ok('bilan après une vraie session', e.b && !e.a); console.log(await js('document.querySelector("#bilan").innerText')); await photo('82-bilan');
  await appui(); e = await attendre((x) => x.a, 5000); ok('rouvrir ferme le bilan', e.a && !e.b); await appui(); await attendre((x) => !x.a, 5000);
  const f = (await api('foret')).notes; for (const n of f) console.log('  NOTE', n.titre, '|', n.quoi, '| origine :', n.origine); ok('aucune question rangée comme note', !f.some((n) => /\?$/.test(n.origine)));
};
