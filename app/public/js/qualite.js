// Réglage de qualité : haute (dessin complet), éco (tourne sur n'importe quel PC), auto (l'app choisit).
const params = new URLSearchParams(location.search);
const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
export const REGLAGES = ['auto', 'haute', 'eco'];
const demande = params.get('q') || lire('glandee.qualite');
export const choix = REGLAGES.includes(demande) ? demande : 'auto';

// Une carte graphique intégrée, un petit processeur ou peu de mémoire : on choisit l'éco d'office.
function machineFaible() {
  const c = document.createElement('canvas'), gl = c.getContext('webgl2');
  if (!gl) return { faible: true, raison: 'WebGL2 absent', carte: '' };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const carte = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (/swiftshader|llvmpipe|software|basic render|intel.*(hd|uhd|iris)|mali|adreno|powervr|videocore/i.test(carte)) return { faible: true, raison: 'carte graphique intégrée ou logicielle', carte };
  if ((navigator.hardwareConcurrency || 8) <= 4) return { faible: true, raison: '4 coeurs ou moins', carte };
  if ((navigator.deviceMemory || 8) <= 4) return { faible: true, raison: '4 Go de mémoire ou moins', carte };
  return { faible: false, raison: '', carte };
}

// En auto, l'app retient qu'elle a mesuré des saccades en haute qualité (voir arriver() dans scene.js).
const mesure = lire('glandee.auto') === 'eco';
const detection = choix === 'auto' && !mesure ? machineFaible() : null;
export const eco = choix === 'eco' || (choix === 'auto' && (mesure || detection.faible));
export const pourquoi = choix !== 'auto' ? 'choisi par toi' : mesure ? 'saccades mesurées' : detection.faible ? detection.raison : 'machine assez puissante';
export const libelle = choix === 'auto' ? `Auto : ${eco ? 'éco' : 'haute'}` : choix === 'eco' ? 'Éco' : 'Haute';
export const suivant = REGLAGES[(REGLAGES.indexOf(choix) + 1) % REGLAGES.length];

// Tout ce que l'éco retire ou simplifie est ici, à un seul endroit.
export const Q = eco
  ? { eco: true, antialias: false, ratio: 1, ratioMin: 0.5, rampe: 0.8, patience: 6,
      maille: { ext: 0.22, int: 0.22, tour: 40 }, ciel: [16, 10], sol: 24, feuilles: 0.25, feuillesSol: 90, aniso: 1,
      etiquettes: 12, anime: false, sortie: [6, 32], cone: 24, bout: [12, 8], tranche: [72, 6], larve: [14, 10], vers: 0, plaques: 0, liane: [12, 4] }
  : { eco: false, antialias: true, ratio: 1.5, ratioMin: 0.7, rampe: 0.85, patience: 12,
      maille: { ext: 0.06, int: 0.045, tour: Infinity }, ciel: [48, 32], sol: 64, feuilles: 1, feuillesSol: 420, aniso: 8,
      etiquettes: 40, anime: true, sortie: [26, 48], cone: 28, bout: [24, 16], tranche: [260, 44], larve: [28, 20], vers: 5, plaques: 26, liane: [28, 7] };
