// Étape 2, de bout en bout avec un vrai clavier : planter, chercher, lister, jeter, survivre à une panne.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
export default async ({ ouvrir, api, essai, serveur, cdp, js, photo, jusqua, pause, clic }) => {
  const ok = (nom, v, plus = '') => { console.log((v ? 'OK   ' : 'RATÉ ') + nom + ' ' + plus); if (!v) process.exitCode = 1; };
  const tape = async (texte) => { for (const c of texte) { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key: c, text: c, unmodifiedText: c }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key: c }); } await pause(120); };
  const touche = async (key, code, texte) => { await cdp('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code, ...(texte ? { text: texte } : {}) }); await cdp('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code }); await pause(120); };
  const entree = () => touche('Enter', 13, '\r'), message = () => js('document.querySelector("#message").hidden ? "" : document.querySelector("#message").firstChild.textContent');
  const surLaNote = (id) => jusqua(`cerveau.etat.mode==="note" && cerveau.etat.note===${JSON.stringify(id)}`);
  const centre = (sel) => js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  const disque = async () => { let s = ''; for (const f of await readdir(essai, { recursive: true, withFileTypes: true })) if (f.isFile()) s += await readFile(path.join(f.parentPath, f.name), 'utf8'); return s; };

  await ouvrir();
  ok('arbre vide : invitation à écrire', await js('!document.querySelector("#vide").hidden && cerveau.foret.notes.length===0')); await photo('30-vide');
  // Taper sans cliquer nulle part
  await tape("Un pare-feu filtre les paquets selon des règles, et le flag était THM{pas_sur_le_disque}");
  ok('la frappe arrive seule dans la barre', await js('document.querySelector("#champ").value.startsWith("Un pare-feu")')); await photo('31-planter');
  await entree(); await jusqua('cerveau.foret.notes.length===1');
  ok('plantée, secret signalé', (await message()).includes('1 secret masqué'), await message());
  ok('flag absent du disque', !(await disque()).includes('pas_sur_le_disque'));
  await pause(900); ok('gland visible dans l arbre', await js('cerveau.scene.arbre.notes.size===1')); await photo('32-plantee');

  // Des notes rangées, comme Hermès les enverra
  const N = [['Nmap -sV', 'Réseau', 2, 'nmap -sV 10.10.10.5', ['scan']], ['Port réseau', 'Réseau', 1, '', []], ['Kerberoasting', 'Active Directory', 5, '', ['kerberos']], ['Metasploit', 'Pentest et exploitation', 4, 'msfconsole', []], ['Élévation de privilèges', 'Linux', 3, 'sudo -l', ['privesc']], ['Mimikatz', 'Windows', 4, '', []]];
  for (const [titre, domaine, stade, commande, tags] of N) await api('notes', { titre, tronc: 'TryHackMe', domaine, stade, commande, tags, quoi: `À quoi sert ${titre}.`, description: 'Description.', origine: `phrase brute de ${titre}` });
  await api('liens', { de: 'nmap-sv', vers: 'metasploit', type: 'enchainement', raison: 'La version trouvée dit quel exploit chercher.' });
  await api('notes', { titre: 'Surcharge progressive', tronc: 'Musculation', domaine: 'Principes', stade: 1, quoi: 'Augmenter peu à peu la charge.' });
  await jusqua('cerveau.foret.notes.length===8 && cerveau.foret.liens.length===1'); await pause(900);
  ok('arbre mis à jour sans recharger', await js('cerveau.scene.arbre.notes.size===7')); await photo('33-foret');

  for (const [q, id] of [['n map', 'nmap-sv'], ['kerberosting', 'kerberoasting'], ['elevation privileges', 'elevation-de-privileges'], ['msfconsole', 'metasploit']]) {
    await tape(q); const premier = await js('document.querySelector("#propositions li[aria-selected=true] strong").textContent'); if (q === 'n map') await photo('34-recherche');
    await entree(); await surLaNote(id); ok(`« ${q} » + Entrée`, true, `→ ${premier}`);
    await pause(250); await touche('Escape', 27); await jusqua('cerveau.etat.mode==="foret"');
  }
  await tape('nmap'); await entree(); await surLaNote('nmap-sv'); await pause(500); await photo('35-fiche');
  await tape('surcharge'); await entree(); await surLaNote('surcharge-progressive'); ok('va chercher une note dans un autre sujet', await js('cerveau.etat.tronc==="musculation"')); await pause(400); await photo('36-autre-tronc');

  // Corbeille et annulation
  await clic(...await centre('#f-jeter')); await jusqua('cerveau.foret.notes.length===7'); await pause(1700); ok('corbeille', true, await message());
  await clic(...await centre('#message button')); await jusqua('cerveau.foret.notes.length===8'); ok('annuler remet la note', true);

  // Liste : la 3D s arrête
  await js('document.activeElement.blur()'); await clic(...await centre('#vers-liste')); await pause(200);
  const f0 = await js('cerveau.rendu.info.render.frame'); await pause(400);
  ok('liste ouverte, carte graphique au repos', await js('!document.querySelector("#liste").hidden') && await js('cerveau.rendu.info.render.frame') === f0);
  await clic(...await centre('#liste section:nth-of-type(2) button')); await pause(400); ok('fiche ouverte depuis la liste', await js('document.querySelector("#fiche").classList.contains("ouverte")')); await photo('37-liste');
  await touche('Escape', 27); await touche('Escape', 27); await pause(300);

  // Serveur coupé pendant l'écriture : le texte reste
  serveur.couper(); await pause(400);
  await tape('Une phrase écrite pendant la panne du serveur local'); await entree(); await pause(500);
  ok('panne : texte gardé, message clair', await js('document.querySelector("#champ").value.includes("pendant la panne")'), await message());
  await serveur.relancer(); await pause(300); await js('document.querySelector("#champ").focus();document.querySelector("#champ").dispatchEvent(new Event("input"));1'); await pause(150); await entree();
  await jusqua('cerveau.foret.notes.length===9', 9000); ok('après redémarrage : tout est là, plus la note', true);

  // Sans 3D
  await ouvrir('?sans3d'); await pause(300);
  ok('sans 3D : la liste prend le relais', await js('!document.querySelector("#liste").hidden && document.querySelectorAll("#liste section button").length===9'));
  await tape('mimikatz'); await entree(); await pause(300); ok('recherche sans 3D', await js('document.querySelector("#f-titre").textContent==="Mimikatz"'));
};
