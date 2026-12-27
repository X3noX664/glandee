// Étape 3 avec la VRAIE IA (consomme l'abonnement) : node pilote.mjs etape3.mjs --ia
export default async ({ ouvrir, api, cdp, js, photo, jusqua, pause, clic, souris }) => {
  const ok = (nom, v, plus = '') => { console.log((v ? 'OK   ' : 'RATÉ ') + nom + ' ' + plus); if (!v) process.exitCode = 1; };
  const tape = async (t) => { await cdp('Input.insertText', { text: t }); await pause(150); };
  const touche = async (key, code, texte) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code, ...(texte ? { text: texte } : {}) }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code }); await pause(120); };
  const message = () => js('document.querySelector("#message").hidden ? "" : document.querySelector("#message").firstChild.textContent');
  const centre = (sel) => js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  const planter = async (t) => { const n = await js('cerveau.foret.notes.length'); await js('document.querySelector("#champ").focus()'); await tape(t); await touche('Enter', 13, '\r'); await jusqua(`cerveau.foret.notes.length===${n + 1}`); const d = Date.now(); await jusqua('cerveau.foret.notes.every(n=>n.tronc!=="a-ranger")', 60000); await pause(250); return Date.now() - d; };
  await ouvrir();
  let ms = await planter("Nmap sert à scanner les ports ouverts d'une machine. L'option -sV détecte les versions des services."); console.log('rangée en', ms, 'ms |', await message());
  await planter("Un port ouvert avec un service pas à jour est une porte d'entrée classique pour un attaquant."); console.log('|', await message());
  await planter('La surcharge progressive : augmenter peu à peu la charge pour continuer à progresser en musculation.'); console.log('|', await message());
  ms = await planter('méta sploit permet de lancer un exploit contre un service vulnérable identifié auparavant.'); console.log('|', await message()); await pause(500); await photo('40-liane-pousse'); await pause(1800); await photo('41-lianes');
  const f = await js('JSON.stringify({n:cerveau.foret.notes.map(n=>[n.id,n.tronc,n.titre]),l:cerveau.foret.liens})').then(JSON.parse);
  const muscu = f.n.find((n) => n[1] !== 'tryhackme'), meta = f.n.find((n) => /metasploit/i.test(n[2]));
  ok('3 liens, raisons différentes', f.l.length === 3 && new Set(f.l.map((l) => l.raison)).size === 3); ok('la muscu est seule dans son tronc', muscu && !f.l.some((l) => l.de === muscu[0] || l.vers === muscu[0])); ok('« méta sploit » corrigé', Boolean(meta));
  await planter("ssh ça écoute sur le port 21 et c'est chiffré"); ok('erreur corrigée à l écran', /22/.test(await message()), await message()); await photo('42-correction');
  await clic(...await centre('#message button')); await jusqua('cerveau.etat.mode==="note"'); await pause(450); ok('« Voir » mène à la note, correction dans la fiche', await js('!document.querySelector("#f-correction").hidden')); await photo('43-fiche-corrigee');
  await touche('Escape', 27); await jusqua('cerveau.etat.mode==="foret"');
  await js(`cerveau.voyager(${JSON.stringify(meta[0])})`); await jusqua('cerveau.etat.mode==="note"'); await pause(500); await photo('44-fiche-liens');
  const vers = await js('document.querySelector("#f-liens [data-vers]").dataset.vers'); await clic(...await centre('#f-liens [data-vers]')); await jusqua(`cerveau.etat.mode==="note"&&cerveau.etat.note===${JSON.stringify(vers)}`); ok('clic sur un lien automatique : voyage, fiche ouverte', true); await pause(500);
  const avant = await js('cerveau.foret.liens.length'); await clic(...await centre('#f-liens .couper')); await jusqua(`cerveau.foret.liens.length===${avant - 1}`); await pause(300); ok('lien coupé, fiche toujours ouverte', await js('document.querySelector("#fiche").classList.contains("ouverte")'), await message()); await photo('45-lien-coupe');
  await clic(...await centre('#message button')); await jusqua(`cerveau.foret.liens.length===${avant}`); ok('annuler remet le lien', true);
};
