# Lucie Studio v0.4.0

PWA statique de capture et d’envoi des originaux : https://kevbel35.github.io/lucie-studio/

## Utilisation

- **Capture** : numéro +/−, appareil photo, galerie, miniatures, ordre et suppression. Ajouter à la file enregistre toutes les photos avant de vider la capture ; le bouton principal avance ensuite au numéro suivant.
- **File** : sélectionner les demandes, envoyer sur Drive, exporter les originaux en ZIP ou copier la demande pour Lucie. Deux prises du même numéro créent deux demandes distinctes.
- **Réglages** : connexion Google, destination Drive (URL de dossier ou ID, vide pour Mon Drive), thème, mise à jour et outils avancés d’annonce/photo/export.

Les quatre modes sont `new`, `replace_all`, `append`, `replace_partial`. Le dernier exige des précisions sur les vues à remplacer. Chaque envoi comporte les originaux, `DEMANDE.txt` et `instructions.json`. Ce dernier est envoyé après toutes les images et sert de marqueur de dépôt complet. Lucie doit toujours vérifier la présence des photos annoncées. Le site ne retouche pas automatiquement, ne déclenche pas ChatGPT et ne publie pas sur Vinted.

## Conservation et reprise

Les bases `LucieStudioLocal` (brouillon) et `LucieStudioQueue` (file), leur version 1 et les clés de réglages V0.3 sont conservées. Les anciennes demandes sans mode sont interprétées comme de nouveaux articles. Les originaux déjà stockés en V0.3 restent tels quels ; les nouveaux imports V0.4 conservent aussi le fichier source HEIC lorsque le navigateur sait le décoder. Aucun jeton OAuth n’est stocké durablement.

Chaque demande reçoit un identifiant unique. Les identifiants Drive de son dossier et de ses fichiers sont réservés et enregistrés localement avant l’envoi. Une reprise réutilise ces identifiants et vérifie les fichiers déjà créés, sans écrasement. Cette méthode suit la [documentation Drive sur les identifiants pré-générés](https://developers.google.com/workspace/drive/api/guides/create-file). Une suppression ou modification externe du dépôt peut nécessiter une vérification manuelle. Les transferts interrompus de V0.3 n’avaient pas ces identifiants : leurs dossiers partiels doivent être vérifiés manuellement.

Le service worker conserve un ensemble cohérent de fichiers versionnés. Une nouvelle version attend la fermeture des fenêtres existantes ; elle ne force aucun rechargement pendant une capture et n’efface ni IndexedDB ni localStorage. Fermer toutes les fenêtres/instances Lucie puis rouvrir pour activer une mise à jour en attente. La page affiche sa version. Ne pas effacer les données du site ni désinstaller l’application pour mettre à jour.

Le navigateur peut purger son stockage : exporter les originaux ou les envoyer régulièrement. Une seule fenêtre est recommandée pour la capture d’un brouillon partagé. Les mutations de la file sont protégées entre fenêtres par Web Locks ; un navigateur récent compatible est nécessaire.

## Google Drive

Réutiliser le client OAuth Web existant, le scope `drive.file` et l’origine autorisée `https://kevbel35.github.io`. L’identifiant client public se saisit dans les réglages, jamais un secret client. Les autorisations `drive.file` ne donnent pas accès à tous les dossiers privés simplement parce qu’on colle leur lien : utiliser Mon Drive ou un dossier déjà autorisé à l’application. Connexion et transferts nécessitent Internet ; garder l’application ouverte pendant l’envoi. Après expiration, reconnecter Google puis relancer la sélection. Aucun abonnement ni API payante supplémentaire n’est ajouté.

## Validation de cette version

Commandes sans dépendance : `node --test tests/core.test.cjs` et `node tests/browser.cjs` (Chrome installé ; variable `CHROME_PATH` facultative).

Vérifié avec Chromium isolé en affichage 390 × 844 : migration des données V0.3, numéros, conservation des originaux, demandes répétées, validation du remplacement partiel, échec de sauvegarde sans perte de capture, navigation, absence de débordement horizontal, transfert groupé avec OAuth/Drive simulés, perte de réponse après création et reprise sans doublon, fichier d’instructions, rechargement hors ligne, mise à jour en attente sans effacement, absence d’exception JavaScript.

**Limites** : iPhone physique, Safari, ouverture réelle de l’appareil photo, partage natif, décodage HEIC et OAuth/Drive réels non testés. Les tests Drive ne créent aucun fichier dans un compte réel. La vérification mobile est une émulation de taille d’écran dans Chromium, pas un test iOS. Le service worker est testé hors ligne et en attente de mise à jour ; l’activation sur une PWA iPhone reste à valider.

Le prompt officiel Lucie inclut la section 10 pour traiter les modes, archiver les anciennes vues finales, conserver les originaux et éviter la réapplication d’une demande. Le remplacement de fichiers Drive ne met pas à jour une annonce Vinted publiée : l’utilisateur lance Lucie puis utilise l’extension.
