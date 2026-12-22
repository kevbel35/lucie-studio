> Alternative par dossier local. Pour la connexion directe ajoutée en 0.4, lire CONNEXION-GOOGLE.md.

# Lucie 0.3 — Dossier Drive vers formulaire Vinted

Cette version ajoute « Importer un dossier Drive » dans la barre latérale existante. Elle fonctionne sur ordinateur, dans Firefox ou Chrome, sans appel à ChatGPT, sans clé API et sans service payant pour le transfert. Elle ne s’installe pas dans l’application Vinted iPhone.

## Utilisation
1. Dans Drive, télécharge le dossier d’un seul article puis décompresse le ZIP. Tu peux aussi sélectionner un dossier déjà synchronisé sur ton ordinateur par Google Drive.
2. Ouvre la barre latérale Lucie et ouvre les réglages, puis « Importer un dossier de l’ordinateur ». Sélectionne ce dossier.
3. Vérifie le titre, la description, le prix et l’ordre des photos. Renseigne le prix s’il est absent.
4. Clique « Remplir Vinted » : Lucie ouvre une nouvelle annonce et la remplit.
5. Vérifie les photos chargées, puis sélectionne catégorie, marque, taille, état, couleur, matière et colis dans Vinted. Clique toi-même sur « Sauvegarder le brouillon ».

Le module préremplit titre, description, prix et photos ; il ne crée pas un brouillon enregistré tant que tu ne l’enregistres pas dans Vinted. Il ne publie rien et ne modifie pas le suivi Google Sheets. L’import ne se connecte pas directement au Drive en ligne : la sélection du dossier téléchargé ou synchronisé reste nécessaire.

## Installation / mise à jour
Exporte d’abord une sauvegarde de tes fiches depuis Lucie, surtout avant de supprimer une ancienne installation.
Chrome : décompresse le ZIP ; dans chrome://extensions, active le mode développeur puis charge le dossier non empaqueté (ou recharge l’installation existante après remplacement des fichiers dans le même dossier).
Firefox : décompresse le ZIP ; dans about:debugging#/runtime/this-firefox, charge le manifeste comme module temporaire. Cette installation temporaire devra être rechargée après redémarrage de Firefox. Conserve une sauvegarde exportée de tes fiches.

## Structure attendue dans chaque dossier d’article
- titre.txt : titre prêt à coller.
- description.txt : description et hashtags prêts à coller.
- annonce.json : fiche importée par l’extension.
- les photos listées dans annonce.json, dans le même dossier.

Le module lit annonce.json et ses photos uniquement. Exemple :
```json
{
  "schema_version": 1,
  "article_number": 212,
  "title": "Short Raja Boxing rouge et doré – L",
  "description": "Description finale\n\nEnvoi rapide et soigné ! 📦\n\n#RajaBoxing",
  "price_eur": null,
  "brand": "Raja Boxing",
  "size": "L",
  "gender": null,
  "condition": "Bon état",
  "photos": ["212_01_face.jpg", "212_02_dos.jpg"]
}
```

Les noms de fichiers et l’ordre des photos doivent correspondre exactement. Les photos non listées sont ignorées ; une liste vide, un fichier manquant ou plusieurs annonce.json bloquent l’import. Utiliser uniquement des photos contrôlées et fidèles au produit. Un prix absent reste vide et doit être complété avant préremplissage. Limites : 20 photos, JPG/PNG/WebP, 12 Mo par photo et 24 Mo par fiche.

## Validation
17 tests automatisés réussis, dont import, fichiers manquants, ordre, prix absent, limites et absence de soumission automatique. Préremplissage réel de cette version non testé dans une session Vinted connectée ; le site peut modifier ses champs. Si un champ n’est pas reconnu, le module affiche une erreur et aucun succès de brouillon n’est annoncé.

Documentation de la sélection de dossier : https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/webkitdirectory
