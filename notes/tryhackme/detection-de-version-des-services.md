---
titre: "Détection de version des services"
domaine: "pentest-et-exploitation"
domaine2: "reseau"
stade: 3
tags: ["détection de version","reconnaissance","services","Metasploit","nmap","-sV"]
cree: "2026-12-27T22:06:41.918Z"
modifie: "2026-12-27T22:11:13.862Z"
---

# Détection de version des services

> La détection de version de Nmap (-sV) envoie de petites requêtes de test aux services et regarde leurs réponses pour les identifier.

```bash
nmap -sV
```

Il se demande si cette détection est utile avant de lancer Metasploit.
Nmap compare la réponse reçue à sa base de signatures pour identifier le service.
