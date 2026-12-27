// Le prof de bout en bout, sans un clic : node pilote.mjs prof.mjs --ia --micro=D:/glandee/tests/captures/prof.wav
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
export default async ({ ouvrir, essai, js, photo, pause }) => {
  const ok = (nom, v, plus = '') => { console.log((v ? 'OK   ' : 'RATÉ ') + nom + ' ' + plus); if (!v) process.exitCode = 1; };
  const disque = async () => { let s = ''; for (const f of await readdir(essai, { recursive: true, withFileTypes: true })) if (f.isFile() && !f.name.endsWith('.wav')) s += await readFile(path.join(f.parentPath, f.name), 'utf8'); return s; };
  await ouvrir(); const t0 = Date.now(), s = () => ((Date.now() - t0) / 1000).toFixed(1); let voix = [], texte = '', photos = 0;
  while (Date.now() - t0 < 235000) {
    const e = JSON.parse(await js('JSON.stringify({v:window.glandeeVoix??[],m:document.querySelector("#session-texte").textContent,b:document.querySelector("#bilan").open,p:!document.querySelector("#prof").hidden,x:window.glandeeErreurVoix??null})'));
    for (const v of e.v.slice(voix.length)) console.log(`  ${s()} s, voix : ${v}`); voix = e.v;
    if (e.m !== texte) { texte = e.m; console.log(`  ${s()} s, [${e.m}]`); }
    if (e.p && !photos++) { await pause(2500); await photo('70-prof'); }
    if (e.x) { console.log('  ERREUR VOIX', e.x); await js('window.glandeeErreurVoix=null;1'); }
    if (e.b) break; await pause(150);
  }
  ok('« Début de question » deux fois, « Fin de demande » une fois', voix.filter((v) => v === 'Début de question.').length === 2 && voix.filter((v) => v === 'Fin de demande.').length === 1);
  const f = JSON.parse(await js('JSON.stringify(cerveau.foret.notes)')); for (const n of f) console.log('  NOTE', n.titre, '|', n.quoi, '| origine :', n.origine);
  ok('le bilan garde les questions', await js('/Tes questions/.test(document.querySelector("#bilan").innerText)')); await photo('71-bilan-prof'); console.log(await js('document.querySelector("#bilan").innerText'));
  ok('aucune question rangée comme note', !f.some((n) => /\?$/.test(n.origine))); ok('SSH noté', f.some((n) => /22/.test(n.quoi)));
  ok('dit après stop : introuvable sur le disque', !/mère/.test(await disque()));
};
