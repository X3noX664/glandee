// « Hermès hacking » de bout en bout, sans un seul clic : node pilote.mjs hermes.mjs --ia --micro=D:/glandee/tests/captures/hermes.wav
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
export default async ({ ouvrir, essai, js, photo, jusqua, pause }) => {
  const ok = (nom, v, plus = '') => { console.log((v ? 'OK   ' : 'RATÉ ') + nom + ' ' + plus); if (!v) process.exitCode = 1; };
  const disque = async () => { let s = ''; for (const f of await readdir(essai, { recursive: true, withFileTypes: true })) if (f.isFile()) s += f.name + ' ' + (f.name.endsWith('.wav') ? '' : await readFile(path.join(f.parentPath, f.name), 'utf8')) + '\n'; return s; };
  await ouvrir(); const t0 = Date.now(), s = () => ((Date.now() - t0) / 1000).toFixed(1); let voix = [], actif = null, bilans = 0, avant = null;
  while (Date.now() - t0 < 175000) {
    const e = JSON.parse(await js('JSON.stringify({v:window.glandeeVoix??[],a:document.body.classList.contains("en-session"),w:document.body.classList.contains("en-veille"),b:document.querySelector("#bilan").open,m:document.querySelector("#session-texte").textContent,x:window.glandeeErreurVoix??null})'));
    for (const v of e.v.slice(voix.length)) console.log(`  ${s()} s, voix : ${v}`); voix = e.v;
    if (e.a !== actif) { if (e.a && avant === null) { avant = await disque(); await photo('61-ecoute'); } console.log(`  ${s()} s, ${e.a ? 'SESSION' : 'veille'} (${e.m})`); if (!e.a && actif === null) await photo('60-veille'); actif = e.a; }
    if (e.b) { bilans++; console.log(`  ${s()} s, bilan ${bilans}`); await js('document.querySelector("#bilan").close();1'); }
    if (e.x) { console.log('  ERREUR VOIX', e.x); await js('window.glandeeErreurVoix=null;1'); }
    if (bilans && actif && voix.at(-1) && voix.length > 5) break; await pause(200);
  }
  const f = JSON.parse(await js('JSON.stringify(cerveau.foret.notes)')), d = await disque(); for (const n of f) console.log('  NOTE', n.titre, '|', n.quoi, '| origine :', n.origine);
  ok('micro ouvert sans clic, rien écrit avant « Hermès hacking »', avant !== null && !/\.wav|Durand/.test(avant));
  ok('« Hermès » sans « hacking » ignoré', !/mails/i.test(d)); ok('ni Durand ni ta mère nulle part', !/Durand|mère/i.test(d)); ok('« Hermès hacking » seul : « Début de question »', voix.includes("Début de question."));
  ok('« OK, c est noté » après Nmap', voix.some((v) => v.startsWith("OK, c'est noté"))); ok('le port 21 est corrigé à voix haute', voix.some((v) => /noté, mais corrigé.*22/.test(v)));
  ok('« attends » ne déclenche aucune confirmation', voix.filter((v) => /noté/.test(v)).length === 3, `${voix.filter((v) => /noté/.test(v)).length} confirmations`);
  ok('« Hermès hacking, Gobuster... » en une seule phrase', f.some((n) => /gobuster/i.test(n.titre + n.quoi))); ok('un seul bilan', bilans === 1);
};
