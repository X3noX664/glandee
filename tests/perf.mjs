// Fluidité avec de vraies notes : node pilote.mjs perf.mjs --n=100 --requete=q=eco [--logiciel] [--taille=1280x720] [--fenetre]
export default async ({ ouvrir, api, js, jusqua, pause, photo }) => {
  const N = Number(process.argv.find((a) => a.startsWith('--n='))?.slice(4) ?? 100);
  const D = ['Réseau', 'Linux', 'Windows', 'Active Directory', 'Pentest et exploitation', 'Web', 'Cryptographie', 'Défense et forensique', 'Scripting'];
  const ids = [];
  for (let i = 0; i < N; i++) ids.push((await api('notes', { titre: `Note d'essai ${i + 1}`, tronc: 'TryHackMe', domaine: D[i % D.length], stade: 1 + (i % 5), quoi: 'Essai.', origine: 'essai' })).note.id);
  const L = Number(process.argv.find((a) => a.startsWith('--l='))?.slice(4) ?? 0), T = ['prerequis', 'enchainement', 'defense', 'analogie'];
  for (let i = 0; i < L; i++) await api('liens', { de: ids[(i * 13) % N], vers: ids[(i * 29 + 5) % N], type: T[i % 4], raison: `Raison d'essai ${i}` });
  await ouvrir(); await pause(1200); console.log(`${await js('cerveau.foret.liens.length')} liens`);
  console.log(`${N} notes | ${await js('JSON.stringify(cerveau.qualite)')} | ${await js('innerWidth+"x"+innerHeight')} | visibles en 3D ${await js('cerveau.scene.arbre.notes.size')}`);
  await photo(`perf-${N}-${await js('cerveau.qualite.eco?"eco":"haute"')}`);
  const t = await js(`new Promise((ok)=>{const t=[];let d=performance.now();const fin=d+3000;const f=(ms)=>{t.push(ms-d);d=ms;cerveau.orbite.cap+=.012;if(ms<fin)requestAnimationFrame(f);else{t.shift();t.sort((a,b)=>a-b);ok({n:t.length,med:t[t.length>>1],p99:t[Math.floor(t.length*.99)],a:cerveau.rendu.info.render.calls,k:cerveau.rendu.info.render.triangles})}};requestAnimationFrame(f)})`);
  console.log(`tour de l'arbre : ${(t.n / 3).toFixed(0)} img/s, médiane ${t.med.toFixed(1)} ms, 99% sous ${t.p99.toFixed(1)} ms, ${t.a} dessins, ${(t.k / 1e6).toFixed(2)} M triangles`);
  const im = []; for (let i = 0; i < 12; i++) { await js(`cerveau.voyager(${JSON.stringify(ids[(i * 7) % N])})`); await jusqua('cerveau.etat.mode==="note"', 40000); im.push(...await js('cerveau.etat.derniere.slice(1).map(x=>x*1000)')); }
  im.sort((a, b) => a - b); const q = (p) => im[Math.floor((im.length - 1) * p)].toFixed(1);
  console.log(`12 voyages : ${(1000 * im.length / im.reduce((a, b) => a + b)).toFixed(0)} img/s, médiane ${q(.5)} ms, 99% sous ${q(.99)} ms, pire ${q(1)} ms, finesse ${await js('cerveau.ratio')}`);
  await js('cerveau.sortir()'); await jusqua('cerveau.etat.mode==="foret"', 40000); await pause(500);
  const a = Date.now(); const r = await api('notes', { titre: 'Ajout chronométré', tronc: 'TryHackMe', domaine: 'Web', stade: 2 }); await jusqua(`cerveau.scene.arbre.notes.has(${JSON.stringify(r.note.id)})`, 60000);
  console.log(`une note de plus visible dans l'arbre en ${Date.now() - a} ms`);
};
