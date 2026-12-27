// Test réel : vrais clics, clavier, molette, 40 voyages, fluidité et fuites mémoire.
export default async ({ ouvrir, cdp, js, photo, jusqua, pause, clic, souris }) => {
  await ouvrir('?exemple');
  const ok = (nom, v, plus = '') => console.log((v ? 'OK   ' : 'RATÉ ') + nom + ' ' + plus);
  const centre = (sel) => js(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  const touche = async (key, code) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code }); };
  console.log('écran', await js('innerWidth+"x"+innerHeight+" dpr "+devicePixelRatio+" finesse "+cerveau.ratio'));
  await photo('10-foret');
  // Clic sur le gland lui-même (pas sur son étiquette)
  const g = await js(`(()=>{const V=cerveau.camera.position.constructor;const b=[...document.querySelectorAll('#noms .note')].find(e=>e.textContent==='Nmap -sV').getBoundingClientRect();return [b.x+b.width/2,b.y-22]})()`);
  await clic(...g); await pause(80);
  ok('clic sur un gland', await js('cerveau.etat.mode==="voyage"'));
  await jusqua('cerveau.etat.mode==="note"'); await pause(500);
  ok('fiche ouverte seule', await js('document.querySelector("#fiche").classList.contains("ouverte") && document.querySelector("#f-titre").textContent==="Nmap -sV"'));
  await clic(...await centre('#f-liens button[data-vers=exploit]')); await pause(150);
  ok('clic sur un lien = voyage', await js('cerveau.etat.mode==="voyage"'), await js('document.querySelector("#trajet").innerText.replace(/\\n/g," | ")'));
  ok('fiche fermée pendant le voyage', await js('!document.querySelector("#fiche").classList.contains("ouverte")'));
  ok('second clic ignoré en vol', await js('cerveau.voyager("kerb")===false'));
  await jusqua('cerveau.etat.mode==="note"'); await pause(450);
  ok('arrivée au bon gland', await js('cerveau.etat.note==="exploit"'));
  ok('origine indiquée', await js('document.querySelector("#f-liens button[data-vers=nmap]").innerText.includes("tu viens de là")'));
  await touche('Escape', 27); await jusqua('cerveau.etat.mode==="foret"');
  ok('Échap revient à l arbre', await js('!document.querySelector("#noms").hidden'));
  const cap = await js('cerveau.orbite.cap');
  await souris('mousePressed', 300, 300); await souris('mouseMoved', 420, 330, { buttons: 1 }); await souris('mouseReleased', 420, 330);
  ok('glisser tourne l arbre', await js('cerveau.orbite.cap') !== cap);
  const d = await js('cerveau.orbite.dist');
  await cdp('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 400, y: 300, deltaX: 0, deltaY: -300 }); await pause(100);
  ok('molette rapproche', await js('cerveau.orbite.dist') < d);
  await js('cerveau.orbite.cap=.16;cerveau.orbite.site=.06;cerveau.orbite.dist=18.5;1');
  // Fluidité : 40 voyages d affilée
  await js('cerveau.voyager("port")'); await jusqua('cerveau.etat.mode==="note"');
  const geo0 = await js('cerveau.rendu.info.memory.geometries');
  const ids = ['kerb', 'nmap', 'exploit', 'tcp', 'port'], im = [], durees = [];
  for (let i = 0; i < 40; i++) {
    await js(`cerveau.voyager("${ids[i % 5]}")`); durees.push(await js('cerveau.etat.voyage.duree'));
    await jusqua('cerveau.etat.mode==="note"'); im.push(...await js('cerveau.etat.derniere.slice(1).map(x=>x*1000)'));
  }
  im.sort((a, b) => a - b); const q = (p) => im[Math.floor((im.length - 1) * p)].toFixed(1);
  console.log(`voyages 40, images ${im.length}, moyenne ${(1000 * im.length / im.reduce((a, b) => a + b)).toFixed(0)} img/s, médiane ${q(.5)} ms, 99% sous ${q(.99)} ms, pire ${q(1)} ms, au-delà de 20 ms : ${im.filter((x) => x > 20).length}`);
  console.log('durée des voyages', Math.min(...durees).toFixed(2), 'à', Math.max(...durees).toFixed(2), 's, finesse finale', await js('cerveau.ratio'));
  ok('pas de fuite mémoire 3D', await js('cerveau.rendu.info.memory.geometries') <= geo0, `${geo0} -> ${await js('cerveau.rendu.info.memory.geometries')}`);
  console.log('dessin', await js('JSON.stringify(cerveau.rendu.info.render)'));
  await photo('11-kerb-ou-port');
};
