// Tour visuel : vue d'ensemble, souche, intérieur à l'arrêt, voyage, les cinq glands.
export default async ({ ouvrir, js, photo, jusqua, pause }) => {
  await ouvrir('?exemple');
  await photo('01-foret');
  const instant = async (k, nom) => { await jusqua(`!cerveau.etat.voyage || cerveau.etat.voyage.t/cerveau.etat.voyage.duree>${k}`); await photo(nom); };
  // Voyage figé à un point précis, pour juger le dessin sans le flou de vitesse.
  const fige = async (id, k, nom) => { await js(`cerveau.voyager("${id}");cerveau.etat.voyage.t=cerveau.etat.voyage.duree*${k};cerveau.gel=true;1`); await pause(250); await photo(nom); await js('cerveau.gel=false;1'); await jusqua('cerveau.etat.mode==="note"'); };
  await fige('nmap', 0.41, '02-souche'); await pause(700); await photo('04-nmap');
  await fige('port', 0.4, '03-galerie'); await pause(700); await photo('06-port');
  for (const id of ['tcp', 'exploit', 'kerb']) {
    await js(`cerveau.voyager("${id}")`);
    if (id === 'exploit') for (const k of [0.25, 0.5, 0.75]) await instant(k, '05-voyage-' + k);
    await jusqua('cerveau.etat.mode==="note"'); await pause(700); await photo('06-' + id);
  }
};
