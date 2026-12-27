# Glandée

Un second cerveau sous forme d'arbre en 3D. Chaque note est un gland, et on voyage de l'une à l'autre par l'intérieur du bois.

![L'arbre de Glandée](docs/apercu.jpg)

La *glandée* est la récolte des glands en forêt. Ici, ce sont mes notes de cybersécurité.

## Comment ça marche

- **Un tronc par sujet, une branche par domaine, un gland par note.** Le stade du gland montre la complexité : bourgeon pour une définition, gland germé pour une attaque complète.
- **Une seule barre.** Un mot cherche, une phrase plante une note. La recherche tolère les accents oubliés et les fautes de frappe.
- **Les liens sont des trajets.** Un clic, et la caméra file dans la galerie jusqu'à la note suivante.
- **Tout reste en local.** Les notes sont des fichiers Markdown. Seuls les sujets choisis sont publiés dans `notes/`.
- **Les secrets sont masqués avant l'écriture.** Flags, clés, empreintes et mots de passe reconnus n'atteignent pas le disque.

## Lancer

Il faut Windows, Node.js 24 et Edge.

```
node app/serveur.mjs
```

Puis ouvrir http://127.0.0.1:4310. L'arbre d'exemple est sur http://127.0.0.1:4310/?exemple.

## Technique

Three.js, des shaders écrits à la main pour le bois et l'écorce, et un serveur Node sans dépendance. Le mode éco redessine l'arbre plus simplement pour les petites machines.

Tests : `node --test tests/coffre.test.mjs`

Le code est écrit avec l'aide d'une IA (Hermes Agent). La conception et les choix sont les miens.
