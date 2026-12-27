// L'arbre d'exemple (/?exemple), et le vocabulaire commun à toute l'app.
export const STADES = [
  null,
  { nom: 'Bourgeon', sens: 'une définition' },
  { nom: 'Gland vert', sens: 'une commande' },
  { nom: 'Gland formé', sens: 'un mécanisme' },
  { nom: 'Gland mûr', sens: 'plusieurs notions combinées' },
  { nom: 'Gland germé', sens: 'une attaque complète' },
];

export const TYPES_LIENS = {
  prerequis: 'Prérequis',
  enchainement: "Enchaînement d'attaque",
  defense: 'Attaque et défense',
  analogie: 'Même idée ailleurs',
};

export const EXEMPLES = {
  troncs: [{ id: 'tryhackme', nom: 'TryHackMe', domaines: [
    { id: 'reseau', nom: 'Réseau', couleur: '#8fbf3f' },
    { id: 'pentest', nom: 'Pentest', couleur: '#e2702e' },
    { id: 'ad', nom: 'Active Directory', couleur: '#e8b92f' },
  ] }],
  notes: [
    {
      id: 'port', tronc: 'tryhackme', tags: [], domaine: 'reseau', stade: 1, titre: 'Port réseau',
      quoi: "Un numéro qui désigne un service sur une machine.",
      description: "L'adresse IP mène à la machine, le port mène au bon service : 22 pour SSH, 80 pour HTTP, 445 pour SMB. Un port est ouvert quand un programme écoute derrière.",
      commande: '', origine: "un port c'est genre la porte d'un service sur la machine",
    },
    {
      id: 'tcp', tronc: 'tryhackme', tags: [], domaine: 'reseau', stade: 3, titre: 'Poignée de main TCP',
      quoi: "Les trois messages qui ouvrent une connexion TCP.",
      description: "Le client envoie SYN, le serveur répond SYN-ACK si le port est ouvert, le client conclut par ACK. Un port fermé répond RST. C'est cette différence qui trahit l'état du port.",
      commande: '', origine: "en gros y a trois messages syn synack ack et après c'est connecté",
    },
    {
      id: 'nmap', tronc: 'tryhackme', tags: [], domaine: 'reseau', stade: 2, titre: 'Nmap -sV',
      quoi: "La commande qui trouve les ports ouverts et la version des services.",
      description: "Nmap teste les ports de la cible. Avec -sV, il interroge aussi chaque service trouvé pour deviner son nom et sa version.",
      commande: 'nmap -sV 10.10.10.5', origine: "n map tiret s v ça donne les versions des services",
    },
    {
      id: 'exploit', tronc: 'tryhackme', tags: [], domaine: 'pentest', stade: 4, titre: 'Exploiter un service vulnérable',
      quoi: "Passer d'une version trouvée à un accès sur la machine.",
      description: "On relève la version du service, on cherche une faille connue pour cette version, puis on lance l'exploit adapté, par exemple avec Metasploit. Trois notions à combiner : scan, faille, exploit.",
      commande: '', origine: "avec la version tu trouves la faille et méta sploit lance l'exploit",
    },
    {
      id: 'kerb', tronc: 'tryhackme', tags: [], domaine: 'ad', stade: 5, titre: 'Kerberoasting',
      quoi: "Récupérer le mot de passe d'un compte de service Active Directory.",
      description: "Avec n'importe quel compte du domaine, on demande un ticket pour un service. Une partie du ticket est chiffrée avec une clé tirée du mot de passe du compte de service. On la casse hors ligne, sans bloquer le compte.",
      commande: '', origine: "tu demandes un ticket pour un service et après tu le casses chez toi",
    },
  ],
  liens: [
    { de: 'port', vers: 'nmap', type: 'prerequis', raison: "Nmap cherche des ports ouverts : il faut savoir ce qu'est un port." },
    { de: 'port', vers: 'tcp', type: 'prerequis', raison: "Une connexion TCP s'ouvre toujours vers un port." },
    { de: 'tcp', vers: 'nmap', type: 'prerequis', raison: "Nmap lit la réponse à un SYN pour savoir si le port est ouvert." },
    { de: 'nmap', vers: 'exploit', type: 'enchainement', raison: "La version donnée par Nmap dit quelle faille chercher." },
    { de: 'exploit', vers: 'kerb', type: 'enchainement', raison: "Un premier accès peut donner le compte du domaine qu'il faut pour demander un ticket." },
  ],
};
