// Repère et masque les secrets AVANT l'écriture sur le disque. Rien de masqué n'est conservé.
const MOT = '(?:mots? de passes?|mdp|password|passwd|passphrase|pwd|pass)';
const COURANTS = 'admin|administrator|root|toor|password|passw0rd|azerty|qwerty|letmein|welcome|secret|changeme|iloveyou|dragon|monkey';

const REGLES = [
  ['flag', /\b(?:thm|htb|flag|ctf|picoctf|root|user)\s?\{[^}\n]{1,200}\}?/gi],
  ['clé privée', /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g],
  ['clé', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|glpat-[A-Za-z0-9_-]{16,})/g],
  ['jeton', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?/g],
  ['empreinte', /\b[a-f0-9]{32,128}\b(?::[a-f0-9]{32}\b)?/gi],
  ['mot de passe', /(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)([^\s@/]+)(?=@)/gi, 2],
  ['mot de passe', new RegExp(`(\\b${MOT}\\b[^\\S\\n]*(?:=|:)[^\\S\\n]*)("[^"\\n]+"|'[^'\\n]+'|[^\\s,;]{3,})`, 'gi'), 2],
  ['mot de passe', new RegExp(`(\\b${MOT}\\b[^.\\n]{0,40}?\\b(?:est|c'est|is|vaut)[^\\S\\n]+)("[^"\\n]+"|'[^'\\n]+'|«[^»\\n]+»|(?=[^\\s]*[0-9!@#$%&*_])[^\\s,;]{4,}|(?:${COURANTS})\\b)`, 'gi'), 2],
  ['mot de passe', /(\b(?:sshpass|mysql|mysqldump|smbclient|evil-winrm|crackmapexec|netexec|nxc|xfreerdp|rdesktop)\b[^\n]*?\s(?:-p\s?|--password[= ]|\/p:))("[^"\n]+"|'[^'\n]+'|[^\s]+)/gi, 2],
];

const GABARIT = /^(?:\[masqué\]|<[^>]+>|\$\w+|\{\w+\}|x{3,}|\*+|\.{3})$/i;

export function masquer(texte) {
  if (typeof texte !== 'string') return { texte: '', trouves: [] };
  const trouves = [];
  let t = texte;
  for (const [nom, regle, groupe] of REGLES) {
    t = t.replace(regle, (tout, avant, secret) => {
      if (groupe) {
        if (GABARIT.test(secret)) return tout; // « <motdepasse> » est un modèle, pas un secret
        trouves.push(nom); return `${avant}[masqué]`;
      }
      trouves.push(nom); return '[masqué]';
    });
  }
  return { texte: t, trouves };
}
export const contientSecret = (texte) => masquer(texte).trouves;
