# Lucie Chrome 0.6

1. Décompresser cette archive dans un dossier permanent.
2. Ouvrir chrome://extensions et activer « Mode développeur ».
3. Cliquer « Charger l’extension non empaquetée » et sélectionner le dossier contenant manifest.json. Pour une ancienne installation Chrome, exporter d’abord ses fiches, remplacer les fichiers dans son dossier puis recharger.
4. Cliquer sur l’icône Lucie pour ouvrir la barre latérale.
5. Déplier « Configuration Google » et copier l’adresse de retour complète affichée. Dans ton projet Google « Lucie Vinted », ouvrir Google Auth Platform → Clients → le client Web déjà créé. Ajouter cette nouvelle adresse aux URI de redirection autorisés SANS effacer celle de Firefox, puis enregistrer. L’adresse Chrome commence par https:// et se termine habituellement par .chromiumapp.org/.
6. Coller le même ID client OAuth dans Lucie Chrome, puis « Connecter Google Drive ». Choisir le compte ajouté aux utilisateurs tests.
7. Coller le lien d’un dossier d’article contenant annonce.json et ses photos, puis « Récupérer cet article depuis Drive ».

Test article 69 : https://drive.google.com/drive/folders/1AH475N2XiNEwvKa0s42AjferAQV5EDMq ; résultat attendu 8 photos, prix 18 €.

Conserver le dossier d’installation à son emplacement : l’identifiant d’une extension Chrome non empaquetée peut changer avec un nouvel emplacement, ce qui imposerait de mettre à jour l’adresse de retour OAuth.

Les fiches locales de Firefox ne se transfèrent pas automatiquement dans Chrome. Elles peuvent être exportées dans Firefox puis importées dans Chrome avec « Importer une sauvegarde ».

Aucun appel à une IA. Jeton Google uniquement en mémoire du panneau ; reconnecter si fermeture/expiration. Drive en lecture seule. L’extension préremplit Vinted mais ne publie ni n’enregistre le brouillon elle-même. Choisir les champs restants puis enregistrer le brouillon dans Vinted. Aucun changement dans le suivi Sheets.

36 tests automatisés réussis. Connexion Google et formulaire Vinted en session Chrome réelle non testés.

## Version 0.7 : lecture du suivi
Dans le projet Google Cloud déjà utilisé pour Lucie, activer également Google Sheets API : https://console.cloud.google.com/apis/library/sheets.googleapis.com . L’autorisation OAuth Drive en lecture seule reste inchangée et permet la lecture Sheets si l’API est activée. Reconnecter Google après la mise à jour. Aucun accès en écriture au suivi n’est demandé.
