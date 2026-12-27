// Une vraie session de bout en bout : faux micro (fichier son), vraie transcription, vraie IA.
// node pilote.mjs etape4.mjs --ia --fenetre --micro=D:/glandee/tests/captures/session.wav
import { readdir } from 'node:fs/promises';
import path from 'node:path';
export default async ({ cdp, ouvrir, essai, js, photo, jusqua, pause, clic }) => {
  const ok = (nom, v, plus = '') => { console.log((v ? 'OK   ' : 'RATÉ ') + nom + ' ' + plus); if (!v) process.exitCode = 1; };
  const centre = (sel) => js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  await ouvrir(); await js('window.glandeeVoix=[];1');
  await clic(...await centre('#session')); await jusqua('document.body.classList.contains("en-session")'); const t0 = Date.now();
  let vu = ''; const messages = new Set();
  await pause(9000); await photo('50-session');
  const cachee = process.argv.includes('--cachee'), { windowId } = (await cdp('Browser.getWindowForTarget')).result; if (cachee) { await cdp('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } }); await pause(500); console.log('  fenêtre réduite, visible pour la page :', await js('document.visibilityState')); }
  while (Date.now() - t0 < 240000) {
    const m = await js('document.querySelector("#message").hidden?"":document.querySelector("#message").firstChild.textContent'); if (m && !messages.has(m)) { messages.add(m); console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s, écran : ${m}`); }
    const v = await js('JSON.stringify(window.glandeeVoix??[])'); if (v !== vu) { vu = v; console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s, voix : ${v}`); if (v !== '[]' && !cachee) await photo('51-correction-vocale'); }
    if (await js('document.querySelector("#bilan").open')) break; await pause(300);
  }
  if (cachee) await cdp('Browser.setWindowBounds', { windowId, bounds: { windowState: 'maximized' } });
  ok('« fin de session » dit à voix haute ouvre le bilan', await js('document.querySelector("#bilan").open'), `après ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  console.log(await js('document.querySelector("#bilan").innerText')); await photo('52-bilan');
  const f = JSON.parse(await js('JSON.stringify(cerveau.foret)'));
  for (const n of f.notes) console.log('  NOTE', n.id, '|', n.quoi, '|', n.commande, '| origine :', n.origine.replace(/\n/g, ' // '));
  const voix = JSON.parse(vu || '[]');
  ok('3 notes : Nmap, SSH, Metasploit', f.notes.length === 3 && /nmap/i.test(JSON.stringify(f.notes)) && /metasploit/i.test(JSON.stringify(f.notes)));
  ok('la redite de Nmap a complété la note', f.notes.some((n) => n.origine.includes('\n')));
  ok('la note SSH dit 22', f.notes.some((n) => /22/.test(n.quoi))); ok('pas de fausse alerte micro', ![...messages].some((m) => m.includes("n'entends rien")));
  ok('correction du port 22 dite une seule fois', voix.filter((v) => /22/.test(v)).length === 1); ok('chaque note est confirmée, le bavardage non', voix.filter((v) => /noté/.test(v)).length === 4, String(voix.length));
  ok('le bavardage est écarté', /boire/.test(await js('document.querySelector("#bilan").innerText')));
  ok('sons effacés une fois transcrits', (await readdir(path.join(essai, 'prive', 'session-audio')).catch(() => [])).length === 0);
  ok('retour en veille', await js('document.body.classList.contains("en-veille")'));
  console.log('  bouton hors écran avant défilement :', await js('(()=>{const r=document.querySelector("#bilan .teste button").getBoundingClientRect(),d=document.querySelector("#bilan").getBoundingClientRect();return r.bottom>d.bottom})()'));
  await js('document.querySelector("#bilan .teste button").scrollIntoView({block:"center"});1'); await pause(200); await clic(...await centre('#bilan .teste button')); await jusqua('document.querySelectorAll("#bilan details").length===3', 40000); ok('3 questions à la demande', true); await js('document.querySelector("#bilan").scrollTop=1e5;1'); await photo('53-questions');
};
