# Lucie Studio

Version préparée : **Studio 1.13.0 et Publication 1.10.0** (« Republier » depuis l'iPhone : le PC enregistre un brouillon sur Vinted, le relit, puis supprime l'ancienne annonce ; Kevin publie lui-même ; remplissage réparé pour le nouveau formulaire Vinted ; dans la fiche, « Varier un peu le texte » change quelques tournures avant une republication, sans toucher aux faits ; offres aux favoris à 20 personnes par jour au plus, envoyées une par une toutes les 5 minutes ; offres aux favoris à 15 personnes par jour au plus ; corrections du contrôle complet : stockage rouvert seul après une coupure de l'iPhone, annulation reprise, photo qui suit le numéro corrigé, annonce republiée jamais reliée au voisin ; auparavant, panneau de l'extension plus dense : messages en bas, photo et raison sur une ligne, ce qui reste à faire en haut après le remplissage ; Offres, Comptes et Réglages allégés, bénéfice affiché après une vente, texte à la taille choisie sur l'iPhone ; annonces Vinted reliées automatiquement au suivi, avertissement au moindre doute ; une offre aux favoris reste valable 30 jours, retirée si l'article est vendu ou l'annonce republiée ; petite photo repère prise avec l'achat, rangée dans un dossier Drive à part ; vente rapide depuis l'Accueil, recherche en un appui, prochains articles à photographier, passage d'une fiche à la suivante ; nouvel Accueil, liste Articles et fiche, tailles de texte et montants unifiés ; liaison directe entre le PC et l'iPhone, publication faite sur le PC à noter en un appui, case « En ligne » qui date la republication, offre acceptée transformée en vente ; écran Comptes : mois, trimestre, année, montant à déclarer, ce qui rapporte, ce qui dort et fichier pour tableur ; achats en série, dépenses, ventes de plusieurs articles, retours et fiches à compléter ; vente, encaissement, mise en ligne et prix notés dans le tableau de suivi depuis l'iPhone ; stock complet et nouvel Accueil ; avant cela : annonces reliées depuis l'iPhone, favoris lus à la demande de l'iPhone, pseudo de l'acheteur sur les offres). Les fichiers `lucie-ui.js`, `lucie.css`, `relay-client.mjs` et `offer-messages.mjs` existent en double, un par application : les deux copies doivent rester identiques.

Version de production auditée : **v0.4.6**. Le chantier local regroupe désormais Studio et Publication dans un monorepo, sans déploiement. La refonte fonctionnelle V1.0 reste à réaliser après l'audit.

- [Cahier des charges et roadmap](ROADMAP.md)
- [Audit de phase 1 et risques identifiés](docs/AUDIT_PHASE_1.md)
- [Tests, résultats et recette manuelle](docs/TEST_PLAN.md)
- [Mesures de performances de référence](docs/PERFORMANCE_PHASE_1.md)
- [Reprise du monorepo, validation et limites](docs/REPRISE_MONOREPO.md)

## Organisation du dépôt

- `studio/` : sources de la PWA et tests historiques déplacés sans modification.
- `publication/` : extension v0.7 importée à l'identique ; son installation existante reste à son emplacement actuel.
- `shared/` : schémas documentaires et fixture d'annonce ; le contrat de coordination est une proposition non activée.
- `scripts/` et `tests/` : construction, contrôles et compatibilité entre applications.
- `dist/pages/` et `dist/publication/` : paquets locaux générés et ignorés par Git.

Les fichiers PWA à la racine restent des miroirs de `studio/` pour préserver l'URL existante. Après une modification de Studio, `npm run sync:pages` reconstruit les paquets et actualise ces miroirs **localement**. Cette commande ne déploie rien.

Pour les nouveaux articles : **Studio → originaux sur Drive → ChatGPT avec le prompt officiel Lucie existant → dossier préparé avec `annonce.json` → Publication**. `instructions.json` marque un dépôt à préparer, pas une annonce prête. Le test d'export avancé de Studio vérifie une compatibilité héritée ; il ne remplace pas ce parcours. L'import historique sans JSON de Publication reste distinct du parcours des nouveaux articles.

Les sections ci-dessous décrivent le fonctionnement hérité de V0.4 ; les résultats actuels et leurs limites sont détaillés dans le plan de tests.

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

Le navigateur peut purger son stockage : exporter les originaux ou les envoyer régulièrement. Si deux fenêtres modifient la capture, chacune garde son propre brouillon. Les mutations de la file sont protégées entre fenêtres par Web Locks ; un navigateur récent compatible est nécessaire.

## Google Drive

Réutiliser le client OAuth Web existant, le scope `drive.file` et l’origine autorisée `https://kevbel35.github.io`. L’identifiant client public se saisit dans les réglages, jamais un secret client. Les autorisations `drive.file` ne donnent pas accès à tous les dossiers privés simplement parce qu’on colle leur lien : utiliser Mon Drive ou un dossier déjà autorisé à l’application. Connexion et transferts nécessitent Internet ; garder l’application ouverte pendant l’envoi. Après expiration, reconnecter Google puis relancer la sélection. Aucun abonnement ni API payante supplémentaire n’est ajouté.

L'état (connecté, déconnecté, reconnexion nécessaire) et le compte sont affichés. Une connexion dure environ une heure, limite de Google. Un envoi interrompu reprend seul au retour dans l'application si la session est encore valable, sinon juste après la reconnexion. Le sélecteur de dossier demande que **Google Picker API** soit activée dans le même projet Google Cloud ; à défaut, coller le lien du dossier fonctionne toujours. Une clé API n'est à renseigner que si Google la réclame.

Chaque fichier est comparé à l'original (taille et empreinte SHA-256 quand Drive la fournit), puis le dossier entier est relu avant d'afficher « Envoyé ». « Nettoyer les envoyés » ne retire que les articles revérifiés dans Drive.

## Validation de cette version

Depuis la racine, Node 22 ou plus récent : `npm test` construit les deux paquets, vérifie les miroirs et exécute les tests unitaires/composants. `npm run test:browser` exécute les régressions Chromium et la compatibilité des paquets avec Playwright. `npm run test:webkit` et `node tests/extension-install.cjs` nécessitent leurs moteurs Playwright installés. Voir le [plan de tests](docs/TEST_PLAN.md) pour les prérequis.

AUD-01, AUD-06 et AUD-07 sont corrigés dans Studio v0.4.7, AUD-02 à AUD-05, AUD-08 à AUD-13 et AUD-18 dans v0.5.0 ; il ne reste aucun test en `TODO`. Un code de sortie zéro ne signifie pas que la V1.0 est finalisée. Le workflow Pages préparé nécessite un lancement manuel confirmé depuis `main`, après validation. Le dépôt utilise encore la publication Pages historique depuis `main` : une mise à jour de cette branche peut donc aussi déclencher une mise en ligne. L'utilisateur a autorisé la publication du chantier monorepo le 21/12/2026, sans changement du runtime Studio v0.4.6.

Vérifié avec Chromium isolé en affichage 390 × 844 : migration des données V0.3, numéros, conservation des originaux, demandes répétées, validation du remplacement partiel, échec de sauvegarde sans perte de capture, navigation, absence de débordement horizontal, transfert groupé avec OAuth/Drive simulés, perte de réponse après création et reprise sans doublon, fichier d’instructions, rechargement hors ligne, mise à jour en attente sans effacement, absence d’exception JavaScript.

**Limites** : iPhone physique, Safari, ouverture réelle de l’appareil photo, partage natif, décodage HEIC et OAuth/Drive réels non testés. Les tests Drive ne créent aucun fichier dans un compte réel. La vérification mobile est une émulation de taille d’écran dans Chromium, pas un test iOS. Le service worker est testé hors ligne et en attente de mise à jour ; l’activation sur une PWA iPhone reste à valider.

Le prompt officiel Lucie inclut la section 10 pour traiter les modes, archiver les anciennes vues finales, conserver les originaux et éviter la réapplication d’une demande. Le remplacement de fichiers Drive ne met pas à jour une annonce Vinted publiée : l’utilisateur lance Lucie puis utilise l’extension.
