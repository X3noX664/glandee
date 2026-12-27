# Glandée

Un second cerveau sous forme d'arbre en 3D. Chaque note est un gland, et on voyage de l'une à l'autre par l'intérieur du bois.

![L'arbre de Glandée](docs/apercu.jpg)

La *glandée* est la récolte des glands en forêt. Ici, ce sont mes notes de cybersécurité.

## Comment ça marche

- **Un tronc par sujet, une branche par domaine, un gland par note.** Le stade du gland montre la complexité : bourgeon pour une définition, gland germé pour une attaque complète.
- **Une seule barre.** Un mot cherche, une phrase plante une note. La recherche tolère les accents oubliés et les fautes de frappe.
- **Les liens sont des trajets.** Un clic, et la caméra file dans la galerie jusqu'à la note suivante.
- **Rangement et liens automatiques.** Claude lit la phrase brute, la range, corrige une erreur de fond et la relie aux notes existantes. Le code vérifie chaque proposition : un lien doit avoir un type, une raison concrète et une force suffisante. Un lien coupé ne revient jamais.
- **Session vocale.** Ctrl+Alt+G, depuis n'importe quelle fenêtre, ouvre l'écoute ; le même raccourci la ferme. Ce que j'affirme devient une note, confirmée ou corrigée à voix haute. Ce que je demande reçoit une réponse de prof, qui me relance pour vérifier que j'ai compris. La transcription se fait sur le PC (faster-whisper), et le micro n'est ouvert qu'entre les deux appuis.
- **L'IA n'a aucun outil.** Une note ne peut pas lancer de commande. Si l'IA est indisponible, la phrase est déjà enregistrée et attend.
- **Les fichiers restent en local.** Les notes sont en Markdown sur le PC. Pour ranger une note, sa phrase et la liste des notes sont envoyées à Claude. Seuls les sujets choisis sont publiés dans `notes/`.
- **Les secrets sont masqués avant l'écriture.** Flags, clés, empreintes et mots de passe reconnus n'atteignent pas le disque.

## Lancer

Il faut Windows, Node.js 24, Edge, Claude Code connecté pour le rangement automatique, et Hermes Agent pour le moteur de transcription (le modèle, 460 Mo, se télécharge à la première session).

```
node app/serveur.mjs
```

Puis ouvrir http://127.0.0.1:4310. L'arbre d'exemple est sur http://127.0.0.1:4310/?exemple.

## Technique

Three.js, des shaders écrits à la main pour le bois et l'écorce, et un serveur Node sans dépendance. Le mode éco redessine l'arbre plus simplement pour les petites machines.

Tests : `node --test --test-force-exit tests/*.test.mjs`

Le code est écrit avec l'aide d'une IA (Hermes Agent). La conception et les choix sont les miens.
