# LUCIE STUDIO — REFONTE MAJEURE ET OPTIMISATION V1.0

## Suivi du développement

- Cahier des charges enregistré le 11 décembre 2026 ; les 21 sections ci-dessous constituent la référence fonctionnelle.
- Branche d'audit : `feature/lucie-studio-v1` ; référence initiale : `48b67e8` (v0.4.6). Branche active lors de la reprise du 21/12/2026 : `feature/lucie-monorepo`, dernier commit `23fdb63`.
- Le périmètre initial était limité à la phase 1. La reprise demandée le 21/12/2026 porte d'abord sur le chantier monorepo retrouvé sans commit, avec conservation du parcours Studio → Drive → ChatGPT/prompt Lucie → `annonce.json` → Publication.
- Préserver impérativement les photos et les données existantes. Utiliser uniquement des données de test et des destinations simulées pendant les vérifications.
- À la fin de chaque phase : exécuter les tests, corriger les régressions introduites, actualiser cette roadmap et créer un commit Git clair.
- **Aucun déploiement sur GitHub Pages avant validation.**

| Phase | État | Livrable / critère de sortie |
| --- | --- | --- |
| 1. Audit et tests de référence | Terminée le 11/12/2026, limites de validation consignées | Audit, sept défauts reproduits, tests et mesures archivés ; WebKit/iPhone et contrat Publication restent à valider |
| 2. Stabilisation du stockage des photos | À faire | Sauvegarde durable par photo, migration sans perte, quota et récupération |
| 3. Optimisation de la capture | À faire | Mode libre, capture en série, brouillons et passage immédiat au suivant |
| 4. Refonte des transferts Drive | À faire | OAuth, intégrité, reprise, conflits, transferts résumables |
| 5. Optimisation de l'interface | À faire | Sélection de 100 articles fluide, navigation mobile et accessibilité |
| 6. File d'attente persistante | À faire | États durables, pause/reprise, reprise au retour au premier plan |
| 7. Architecture de pilotage à distance | À faire | Coordination distante, association sécurisée, réservations et idempotence |
| 8. Intégration de Lucie Publication | À faire | Contrat réel vérifié, validation JSON et protection des articles vendus |
| 9. Étude et prototype des transferts natifs iOS | À faire | Prototype URLSession, limites de suspension et reprise documentées |
| 10. Tests finaux et déploiement | À faire, validation requise | Validation iPhone, migration et lots ; accord explicite avant GitHub Pages |

### Reprise du monorepo — 21/12/2026

- [État détaillé, commandes et limites](docs/REPRISE_MONOREPO.md). L'index était vide ; réorganisation et import de l'extension retrouvés dans les fichiers non suivis, tests historiques déplacés à l'identique dans `studio/tests/`. Aucun `AGENTS.md` trouvé dans le projet ou ses dossiers parents consultés.
- Construction locale de `dist/pages` et `dist/publication`, contrôle des miroirs PWA et du runtime Publication importé à l'identique. Aucun changement de code de production pendant cette reprise.
- Correction du test de compatibilité navigateur : attendre la fin d'activation du service worker avant le rechargement. Ajout d'un test du vrai code d'envoi Studio et du vrai importeur Drive Publication, avec préparation ChatGPT représentée uniquement par une fixture.
- Documentation et commandes adaptées à la nouvelle structure. Installation réelle MV3, WebKit/iPhone et CI distante restent à valider. Les sept défauts connus de l'audit ne sont pas corrigés par cette réorganisation.
- Corrigés sur la branche `fix/deja-vendu-et-photos` (Studio v0.4.7, Publication v0.7.1, non déployés) : AUD-07, AUD-06, AUD-01, et la vérification du stock, qui lit désormais Ventes!A:W et l'onglet Archive finalisation. Prochaine priorité fonctionnelle : AUD-02 à AUD-05. Les phases 2–9 ne sont pas déclarées terminées.
- Branche `feature/lucie-studio-0.5` (Studio v0.5.0, Publication v0.7.2, en ligne et installée le 21/12/2026) : envois Drive par trois avec ralentissement automatique et vérification par empreinte (AUD-02 à AUD-05, une partie d'AUD-14), brouillon photo par photo et protection entre fenêtres (AUD-08 à AUD-12), états de connexion Google et sélecteur de dossier (AUD-13), numérotation libre, glisser-déposer et proposition de numéro (AUD-18), blocage motivé des retours et lignes incohérentes. Reste à valider : iPhone réel, compte Google réel, Picker.
- Branche `feature/publication-a-faire` (Publication v0.8.0, non installée) : liste « À faire aujourd’hui » calculée depuis le suivi, prix conseillé avec marge minimum, rappel avant une remise en ligne. Lecture seule, aucune action automatique sur Vinted.
- Studio 1.0.0 et Publication 1.0.0 (déployés le 22/12/2026) : identité commune et mode sombre, Accueil, capture à la chaîne, cartes d'articles, envoi avec pause et reprise, suivi prêt/en ligne/vendu par le relais, extension en trois onglets, recherche unique, remplissage en un bouton, menus Vinted non trouvés ignorés, résumés sans photos. Bases locales inchangées, retour à la 0.9.0 vérifié. Reste à essayer sur le vrai iPhone et le vrai formulaire Vinted.
- Studio 1.1.0 et Publication 1.1.0 (déployés le 22/12/2026) : lecture des favoris demandée depuis l'iPhone, pseudo, titre et date du favori sur chaque offre, raison des favoris sans offre, message clair hors des heures d'envoi. Règles Firebase à republier ; avec les anciennes, les offres marchent sans ces détails.
- Studio 1.2.0 et Publication 1.2.0 (non déployés) : relier une annonce Vinted à un article depuis l'iPhone, l'offre suit aussitôt ; bouton « Envoyer » sur l'iPhone, avec confirmation, exécuté par le PC. Règles Firebase à republier ; avec les précédentes, tout le reste marche.
- Studio 1.3.0 (en ligne le 23/12/2026) : tableau de suivi choisi dans la fenêtre Google puis lu en une requête, copie gardée sur l'iPhone, états, recherche, tri, fiche, Accueil avec l'argent du mois et les tâches, état des connexions. Aucune écriture dans le tableau. À activer dans le projet Google : Picker API et Sheets API.
- Studio 1.4.0 (en ligne le 23/12/2026) : noter une vente, un ou plusieurs encaissements, une mise en ligne, un retrait ou un prix. Saisie gardée sur l'iPhone, ligne retrouvée par numéro, écriture des seules colonnes autorisées, relecture, choix si le tableau a changé, annulation et historique. L'extension reste en lecture seule. Lots et retours : à faire dans le tableau jusqu'à la 1.5.0.
- Studio 1.5.0 (en ligne le 23/12/2026) : achats en série avec le prochain numéro libre, dépenses, vente et encaissement d'un colis de plusieurs articles, retour étape par étape puis remise en stock, fiches complétées une par une. Les onglets Registre lots, Rapprochement, Historique transactions et Dépenses sont remplis comme le fait le script du tableau, en une seule écriture ; après une coupure, Lucie relit avant de réessayer. Le script et les formules ne changent pas.
- Studio 1.5.1 (en ligne) : la liste des articles ne reste plus bloquée après un défilement rapide juste après son ouverture.
- Studio 1.6.0 (en ligne le 26/12/2026) : écran Comptes ouvert depuis l'Accueil. Totaux du mois, du trimestre et de l'année lus dans le tableau, montant à déclarer à copier, rappel facultatif, ce qui rapporte, ce qui dort, fichier CSV dont les totaux sont comparés à ceux du tableau. Lecture seule.
- Publication 1.3.0 (installée le 26/12/2026) : prix lu sur la page de l'annonce, offre recalculée si le prix diffère du tableau.
- Studio 1.13.0 et Publication 1.10.0 (pas encore en service, pas encore essayées sur le vrai Vinted) : « Republier sur Vinted » dans la fiche de l'iPhone. Le PC lit l'ancienne annonce, enregistre un brouillon, le relit, puis supprime l'ancienne ; au moindre écart elle reste. Lucie ne publie jamais. 20 republications par jour au plus, 2 minutes entre deux, demande valable 12 heures. Remplissage réparé : Vinted a remplacé les listes de son formulaire. Règles Firebase inchangées.
- Studio 1.12.1 (en ligne le 02/01/2027) : Comptes montre aussi l'année d'avant, lue dans ses deux onglets gardés (« Bilan 2026 », « Déclarations 2026 »). Le rappel du 4e trimestre ouvre la bonne année après le passage du tableau à 2027. Sans ces onglets, rien ne change. Lecture seule.
- Studio 1.11.1 (en ligne le 31/12/2026), contrôle complet : les photos et la file rouvrent leur stockage quand l'iPhone l'a coupé en arrière-plan ; une annulation abandonnée puis redemandée part une seule fois, sans relire le tableau en boucle ; la vignette suit un numéro corrigé ou une nouvelle photo ; plus de bouton d'appareil photo dans les vignettes de l'accueil.
- Publication 1.9.0 (pas encore installée) : « Varier un peu le texte » dans la fiche, pour ne pas republier un texte identique. Tournures connues seulement, sans IA ; taille, marque, état, défauts, matière et mots-dièse comparés avant et après. Ancien texte remis d'un clic, Drive inchangé.
- Studio 1.12.0 et Publication 1.8.0 (pas encore installées) : jusqu’à 20 personnes par jour au lieu de 15, à la demande de Kevin. Les offres validées attendent dans une file et partent une par une, 5 minutes au moins après la précédente ; l’heure prévue s’affiche sur le PC et l’iPhone, où « Annuler » la retire. Accord valable 4 heures au lieu de 2. Règles Firebase inchangées.
- Publication 1.7.2 (installée le 31/12/2026) : jusqu’à 15 personnes par jour au lieu de 7 pour les offres aux favoris, à la demande de Kevin. Heures, accord et envoi un par un inchangés.
- Publication 1.7.1 (installée le 31/12/2026), contrôle complet : une annonce republiée avant le retrait de l'ancienne est signalée au lieu d'être reliée à un article voisin ; deux annonces reliées au même numéro sont signalées.
- Publication 1.7.0 (installée le 30/12/2026), lot 5 du chantier « graphisme et facilité » : mêmes mots, états et montants que l'appli ; messages en bas du panneau, sans déplacer la page, avec le bouton qui règle l'erreur ; « À faire » sur deux lignes par article (7 visibles au lieu de 3 à 400 × 760), détail et autres actions en touchant l'article ; photo dans l'historique et les annonces reliées ; après « Remplir Vinted », ce qui reste à faire en haut et le déjà rempli replié. Logique d'envoi, de remplissage et de lecture du suivi inchangée.
- Studio 1.11.0 (en ligne le 30/12/2026), lot 4 du chantier « graphisme et facilité » : une offre montre d'abord l'article, le prix et ce qu'il reste, sans être redessinée à chaque lecture ; Comptes montre le mois puis des sujets repliés, avec « À vérifier » sur une ligne fermée en cas d'écart ; une seule carte « Connexions » dans Réglages ; étape remplie et bénéfice affiché après une vente ; tailles de texte liées au réglage de l'iPhone par `-apple-system-body`, avec une limite. Écriture dans le tableau, envoi des offres et extension inchangés.
- Studio 1.10.5 et Publication 1.6.0 (en ligne le 30/12/2026) : « Lire mes favoris » lit aussi la page des annonces actives. Une annonce est reliée seule si un article ressort nettement (marque, mots, taille, prix) ou si son titre est déjà connu ; sinon elle est à relier, avec la raison. Articles cochés en ligne mais absents de Vinted, vendus mais encore en ligne : signalés. Le tableau n'est jamais modifié.
- Studio 1.10.4 (en ligne le 30/12/2026) : une case vidée garde son format de date ou de montant. L'écriture passe par `spreadsheets:batchUpdate` (`updateCells`, case sans valeur), en une seule requête ; écrire un texte vide avec `values:batchUpdate` effaçait le format, et la date suivante s'affichait « 46386 ». Remplace `values:batchClear`.
- Studio 1.10.3 (en ligne le 30/12/2026) : après une remise en stock, les cases vidées par Lucie le sont vraiment (`values:batchClear` après l'écriture). Google y gardait un texte invisible quand la case n'avait pas de format, et le tableau réclamait une date de remboursement. La frise ne coche plus « En ligne » pour un article qui ne l'est plus, et le bouton « Photo repère » ne cache plus le dessin.
- Studio 1.10.1 et Publication 1.5.0 (déployés le 30/12/2026) : jusqu'à 7 personnes par jour au lieu de 4, à la demande de Kevin. Une offre préparée reste valable 30 jours au lieu de 12 heures. Un accord de plus de 2 heures remet l'offre à valider. Une offre de plus d'une heure est revérifiée sur l'annonce Vinted avant l'envoi ; vendue ou republiée, elle est retirée avec sa raison.
- Studio 1.10.0 (en ligne le 30/12/2026) : photo repère facultative dans « Achats du jour » et dans la fiche. 900 px au plus, base locale `LucieReperes`, dossier Drive « Lucie Studio - Photos repères » créé par Lucie, distinct du dépôt traité par ChatGPT (`studio/reperes.mjs`). Montrée tant que l'article n'a pas de photo d'annonce sur l'iPhone. Rien ne change dans le tableau ni dans le dépôt des originaux.
- Studio 1.9.0, lot 3 du chantier « graphisme et facilité » : « Une vente » en premier dans « Noter » (numéro, article montré, prix annoncé rempli), loupe sur l'Accueil, prochains articles à préparer sur l'écran de capture vide, type d'article en boutons, « 3 sur 12 » et article suivant dans une fiche ouverte depuis la liste. Rien ne change dans les cellules écrites ni dans le dépôt Drive.
- Studio 1.8.0 (en ligne le 27/12/2026), lot 2 du chantier « graphisme et facilité » : Accueil avec la première tâche en grand et les autres en tuiles, liste Articles sans cadres avec le nom sur deux lignes, filtres rares derrière un bouton et dernier filtre gardé pour la journée, fiche avec la photo entière, vignette de couleur par catégorie sans photo, sept tailles de texte (`--t1` à `--t7`), une seule écriture des montants (`LucieUI.euros`), vrais interrupteurs, débordement de « Ce qui dort » corrigé. Aucun changement d'écriture dans le tableau, de stockage des photos ni de contrat Drive. L'extension ne reçoit que la copie des deux fichiers communs.
- Studio 1.7.0 et Publication 1.4.0 (en ligne le 27/12/2026) : écoute en direct du relais Firebase, avec les lectures régulières en secours ; « Marquer comme publiée » sur le PC propose de noter l'article en ligne sur l'iPhone (numéro et heure seulement dans le relais) ; case « En ligne » dans la fiche, recocher date une republication ; offre acceptée vers la fiche et la vente au prix de l'offre. Règles Firebase inchangées. La lecture des ventes Vinted a été étudiée et n'est pas codée.
- Branche `claude/project-thread-1o3uv4` (Studio v0.6.0, en ligne) : photo en plein écran avec zoom, annulation d'une suppression de photo, correction du numéro d'un article dont l'envoi n'a pas commencé, filtre et recherche dans la file, compteur du jour et pastille. Les boutons de la file n'agissent que sur les articles affichés. Format de stockage et dépôts Drive inchangés. Reste à valider sur iPhone réel.
- Branche `claude/project-thread-1o3uv4` (Studio v0.7.0, non déployée) : défauts en un geste écrits dans les précisions existantes, rappel facultatif des photos selon le type d'article (vêtement, chaussures, sac, jouet, autre objet), écran de capture réduit au numéro, aux photos et au bouton suivant, le reste sous « Options ». Contrat Drive inchangé.
- À la fin de la reprise initiale, les changements étaient laissés localement pour revue, sans nouveau commit, push ni déploiement. L'utilisateur a ensuite autorisé explicitement leur publication le 21/12/2026. La validation distante doit précéder la mise à jour de `main`, source de la publication Pages historique.

### Bilan historique de la phase 1 (11/12/2026)

- [Audit complet](docs/AUDIT_PHASE_1.md), [plan de tests](docs/TEST_PLAN.md), [performances de référence](docs/PERFORMANCE_PHASE_1.md).
- 14 tests unitaires/composants réussis ; sept défauts existants reproduits par des assertions `TODO` exécutées (cinq en composants, deux dans Chromium/IndexedDB). Ils restent à corriger aux phases 2–4 et ne constituent pas une validation V1.0.
- Régressions Chromium, migration, interruption/reprise, mise à jour différée : réussies. Lot simulé de 30 articles × 6 photos après rechargement : octets vérifiés. Échelle 100 articles / 600 miniatures : sélection mesurée entre 1,2 et 5,4 ms avec de petites fixtures, sans lecture des originaux.
- WebKit non exécuté : moteur absent et téléchargement refusé par le réseau. Caméra/HEIC, suspension sur iPhone, OAuth réel et parseur Lucie Publication restent des validations explicites à réaliser, sans données de production.
- Priorité phase 2 : empêcher l'écrasement d'un brouillon illisible (AUD-07), préserver une photo ajoutée pendant l'enregistrement (AUD-06), sauvegarder chaque capture avant acquittement (AUD-01), puis sécuriser la migration et l'espace disponible.
- Code de production et formats de stockage inchangés. Aucun push ni déploiement. Arrêt après le commit de phase 1 ; les phases suivantes ne sont pas commencées.

## 1. Contexte et objectif général

Tu es un développeur senior spécialisé en applications mobiles, PWA, iOS, Google Drive, extensions de navigateur, gestion de files d'attente et optimisation des performances.

Tu travailles sur mon application existante Lucie Studio, hébergée sur GitHub Pages, et destinée principalement à une utilisation sur iPhone pour mon activité professionnelle d'achat-revente sur Vinted.

Je possède également une extension appelée Lucie Publication, destinée à exploiter les dossiers d'articles sur Google Drive et à faciliter leur publication sur Vinted.

L'objectif est de transformer progressivement Lucie Studio en une véritable application professionnelle de pilotage de mon activité, inspirée de l'architecture fonctionnelle de Bleam, mais avec une interface et une architecture propres à Lucie.

Ne repars pas de zéro. Analyse le code existant, conserve les fonctionnalités opérationnelles et améliore progressivement l'application.

## 2. Audit technique préalable

Avant toute modification :

- Analyse l'intégralité du dépôt Git.
- Identifie les problèmes de performances.
- Analyse la gestion des photos, de la mémoire et du stockage local.
- Analyse le système de connexion Google Drive.
- Analyse les causes possibles des erreurs lors des envois groupés.
- Identifie les opérations synchrones qui bloquent l'interface.
- Recherche les risques de perte de données.
- Analyse la compatibilité avec Lucie Publication.
- Vérifie les limitations réelles des PWA sur iOS.
- Établis un plan d'implémentation par étapes.

Ne réalise pas uniquement des améliorations esthétiques. La priorité est la rapidité, la stabilité et la fiabilité.

## 3. Refonte de la prise de photos

La capture doit devenir extrêmement rapide et fluide.

Je dois pouvoir photographier plusieurs dizaines d'articles consécutivement sans interruption.

Implémente :

- Un mode de capture rapide.
- La possibilité de prendre plusieurs photos successivement.
- La réduction du délai entre deux prises de photos.
- Une sauvegarde automatique de chaque photo.
- La possibilité d'importer plusieurs photos depuis la galerie.
- La suppression et le remplacement individuel des photos.
- La réorganisation des photos par glisser-déposer.
- Une prévisualisation rapide.
- Un compteur de photos par article.
- Une gestion efficace des photos haute résolution.
- Une compression configurable préservant la qualité nécessaire à Vinted.
- Une gestion correcte des formats JPEG, PNG et HEIC lorsque possible.

La prise de photos ne doit jamais être bloquée par un envoi Google Drive en cours.

## 4. Repenser l'attribution des photos

Le système actuel attribue les photos à des catégories comme face, dos, étiquette, largeur et longueur. Cependant, cette attribution n'est pas toujours correcte.

Évalue si cette classification est réellement nécessaire.

Je souhaite privilégier un système flexible comprenant :

### Mode libre — par défaut

- L'utilisateur prend les photos dans l'ordre qu'il souhaite.
- Chaque photo reçoit automatiquement un numéro.
- La première photo devient la couverture par défaut.
- L'utilisateur peut changer la couverture.
- Aucune catégorie n'est obligatoire.
- Les photos sont nommées selon leur numéro d'article et leur position.

Exemple :

- 225-01.jpg
- 225-02.jpg
- 225-03.jpg
- 225-04.jpg

### Mode guidé — facultatif

Proposer des catégories :

- Face.
- Dos.
- Profil.
- Étiquette.
- Composition.
- Largeur.
- Longueur.
- Défaut.
- Détail.
- Autre.

L'utilisateur doit pouvoir modifier une attribution après la capture.

Une catégorie incertaine ne doit jamais empêcher l'enregistrement d'un article.

Si une classification automatique est proposée, elle doit être facultative, non bloquante et ne jamais écraser une attribution manuelle.

## 5. Enregistrement rapide des articles

Simplifier au maximum le parcours de création.

Flux souhaité :

1. Saisir ou scanner le numéro d'article.
2. Prendre les photos.
3. Enregistrer automatiquement l'article.
4. Passer immédiatement à l'article suivant.

Ajouter :

- Incrémentation automatique facultative du numéro.
- Détection des numéros déjà utilisés.
- Suggestion du prochain numéro disponible.
- Possibilité de scanner un QR code ou code-barres.
- Sauvegarde automatique des brouillons.
- Reprise d'un brouillon interrompu.
- Modification rapide du numéro.
- Duplication des paramètres de capture sans duplication accidentelle des photos.
- Bouton « Enregistrer et passer au suivant ».
- Retour immédiat à la caméra.

Aucun chargement réseau ne doit empêcher le passage à l'article suivant.

## 6. Gestion du stockage local

Refondre le stockage local afin d'éviter toute perte de photos originales.

Utiliser une architecture adaptée aux gros volumes de fichiers, notamment IndexedDB ou OPFS selon leur compatibilité réelle avec iOS.

Exigences :

- Les photos doivent être enregistrées durablement dès leur capture.
- Ne pas conserver uniquement des références temporaires vers les fichiers.
- Ne pas utiliser localStorage pour les images.
- Séparer les miniatures des fichiers originaux.
- Charger les miniatures uniquement lorsqu'elles sont nécessaires.
- Éviter les conversions Base64 inutiles.
- Libérer correctement la mémoire.
- Vérifier la lisibilité des fichiers avant envoi.
- Surveiller l'espace de stockage disponible.
- Demander le stockage persistant lorsque le navigateur le permet.
- Informer clairement des risques d'éviction des données par iOS.
- Ne jamais supprimer automatiquement des photos qui n'ont pas été sauvegardées avec succès sur Drive.
- Préserver les articles existants lors des mises à jour de l'application.

Prévoir une fonction de sauvegarde ZIP des articles locaux.

## 7. Simplification de la connexion Google Drive

La connexion actuelle doit devenir plus simple, plus rapide et plus fiable.

Améliorer :

- Le processus d'authentification Google.
- La reconnexion lorsqu'un jeton expire.
- La conservation sécurisée de la session selon les possibilités réelles de Google OAuth.
- La détection automatique d'une connexion expirée.
- Le choix du dossier Drive principal.
- La mémorisation du dossier sélectionné.
- La vérification des permissions.
- L'affichage du compte Google connecté.
- La possibilité de changer de compte.
- Un bouton de diagnostic de la connexion.

Afficher des états compréhensibles :

- Connecté.
- Déconnecté.
- Reconnexion nécessaire.
- Connexion en cours.
- Synchronisation en cours.

Ne jamais intégrer de secret OAuth confidentiel dans le code public de GitHub Pages.

Privilégier les permissions Google Drive strictement nécessaires.

## 8. Refonte complète des envois Google Drive

Le système d'envoi groupé doit devenir prioritaire.

Actuellement, l'envoi individuel fonctionne mieux que l'envoi de plusieurs articles, qui peut provoquer des erreurs de lecture des photos originales.

Corriger définitivement ce comportement.

Mettre en place :

- Une véritable file d'attente persistante.
- Un transfert indépendant pour chaque article.
- Des envois parallèles limités et configurables.
- Une concurrence adaptative selon la connexion et les performances du téléphone.
- Des transferts reprenables lorsque l'API Drive le permet.
- Des tentatives automatiques après erreur temporaire.
- Un délai progressif entre les nouvelles tentatives.
- La reprise après perte de connexion.
- La validation de chaque fichier transféré.
- La progression enregistrée fichier par fichier.
- La possibilité de mettre un transfert en pause.
- La possibilité de reprendre ou d'annuler une demande.

Un article en erreur ne doit jamais bloquer l'ensemble de la file.

Un fichier déjà transféré et vérifié ne doit pas être transféré inutilement une deuxième fois.

Ne jamais écraser un fichier différent sans autorisation.

## 9. Détection intelligente des dossiers Drive

Avant chaque transfert, vérifier l'état réel du dossier distant.

Cas à gérer :

- Dossier inexistant : le créer.
- Dossier supprimé ou placé dans la corbeille : rechercher un dossier actif correspondant avant de recréer.
- Dossier vide : reprendre le transfert.
- Dossier partiellement rempli : envoyer uniquement les fichiers manquants.
- Dossier complet et identique : marquer la demande comme terminée.
- Dossier contenant des fichiers différents : afficher un conflit clair.

Ne jamais se fier uniquement à un ancien identifiant Drive enregistré localement.

Le numéro d'article doit rester la référence de rapprochement, mais les différentes demandes doivent également posséder un identifiant unique.

## 10. Fonctionnement en arrière-plan sur iPhone

Je veux pouvoir lancer l'envoi de plusieurs articles, quitter l'application ou verrouiller mon téléphone sans perdre la progression.

Étudier et implémenter la meilleure solution techniquement possible.

Pour la PWA actuelle :

- Utiliser les Service Workers pour les fonctionnalités compatibles.
- Détecter les capacités réelles du navigateur.
- Sauvegarder constamment l'avancement.
- Reprendre automatiquement les transferts interrompus lorsque l'application redevient active.
- Utiliser le maintien de l'écran actif lorsque disponible et pertinent.
- Afficher clairement si iOS a suspendu les transferts.

Ne pas prétendre qu'une PWA peut fonctionner indéfiniment après sa fermeture ou garantir des transferts en arrière-plan si iOS ne le permet pas.

Étudier une évolution vers une véritable application iOS native ou une application hybride avec Capacitor et un module natif de transfert en arrière-plan.

Dans cette architecture, utiliser les mécanismes natifs iOS appropriés, notamment les sessions URLSession en arrière-plan.

Prévoir une reprise durable après interruption, y compris dans les situations où iOS ne garantit pas la continuité des opérations.

Documenter les limitations et proposer une trajectoire réaliste pour obtenir le meilleur niveau d'autonomie possible.

## 11. Architecture de pilotage à distance

Faire évoluer Lucie Studio vers une architecture composée de trois éléments distincts :

### Lucie Studio

Application mobile de capture, de gestion, de création et de pilotage des demandes.

### Lucie Publication Agent

Extension ou programme sur ordinateur chargé d'exécuter les demandes compatibles avec les fonctionnalités et règles des plateformes concernées.

### Google Drive ou backend de coordination

Stockage centralisé des fichiers et synchronisation des demandes.

À terme, l'utilisateur doit pouvoir créer une demande depuis son téléphone même si son ordinateur est éteint.

Lorsque l'ordinateur et l'extension se reconnectent, les demandes en attente doivent être récupérées.

Une fois les données et la demande effectivement synchronisées avec un service distant, leur traitement ne doit plus dépendre de la présence de l'application iPhone au premier plan.

## 12. File d'attente centralisée

Créer un système de tâches persistantes pouvant représenter :

- Envoi de photos.
- Préparation d'un article.
- Génération ou vérification d'un JSON.
- Création d'un brouillon.
- Modification d'un article.
- Demande de publication.
- Demande de republication.

Chaque tâche doit posséder :

- Identifiant unique.
- Numéro d'article.
- Type d'action.
- Date de création.
- Statut.
- Nombre de tentatives.
- Progression.
- Dernière erreur.
- Résultat.
- Identifiant de l'agent chargé du traitement.

Statuts recommandés :

- Brouillon.
- En attente de synchronisation.
- En attente d'un agent.
- En cours.
- Validation nécessaire.
- Terminé.
- Erreur.
- Annulé.

Mettre en place un verrouillage des tâches et un système de réservation temporaire pour éviter que deux agents exécutent simultanément la même action.

Les opérations doivent être idempotentes lorsque possible.

En cas de résultat incertain sur une action externe, demander une vérification plutôt que répéter aveuglément l'opération.

Les actions sensibles, notamment la publication définitive, doivent conserver une validation humaine.

## 13. Gestion des agents connectés

Créer une section permettant de visualiser l'ordinateur associé à Lucie Studio.

Afficher :

- Agent connecté ou hors ligne.
- Nom de l'ordinateur.
- Navigateur utilisé.
- Version de l'extension.
- Dernière activité.
- Tâche en cours.
- Nombre de tâches en attente.

Prévoir un mécanisme sécurisé d'association entre le téléphone et l'ordinateur.

Prévoir une évolution vers plusieurs agents, mais empêcher les doublons d'exécution.

Ne pas dépendre de l'ouverture permanente de l'interface mobile.

## 14. Compatibilité avec Lucie Publication

Maintenir la compatibilité avec l'extension existante.

Chaque dossier d'article doit contenir les fichiers attendus :

- Photos.
- titre.txt lorsque nécessaire.
- description.txt lorsque nécessaire.
- annonce.json.

Vérifier le format réel accepté par l'extension avant toute évolution du schéma JSON.

Les fichiers doivent contenir les bonnes références de photos et le bon numéro d'article.

Ajouter :

- Validation automatique du JSON.
- Versionnement du schéma.
- Détection des fichiers JSON manquants.
- Détection des références de photos invalides.
- Vérification des dossiers incomplets.
- Détection des doublons avant publication.
- Respect des statuts du tableau de suivi.
- Protection contre la republication accidentelle d'un article vendu.

Si le JSON est généré par un autre composant, afficher « En attente de préparation » plutôt que considérer le dossier comme prêt à publier.

Ne pas inventer des informations sur un vêtement, notamment sa taille, sa composition ou son état.

## 15. Optimisation de la file d'attente mobile

Les boutons « Tout sélectionner » et « Tout désélectionner » sont actuellement trop lents.

Corriger ce problème.

- Ne pas recharger les photos à chaque modification de sélection.
- Ne pas reconstruire toute l'interface inutilement.
- Séparer l'état de sélection des données des articles.
- Utiliser un affichage virtualisé si nécessaire.
- Utiliser des miniatures légères.
- Éviter de relire les fichiers originaux lors d'un simple changement de sélection.

La sélection d'un article doit être quasi instantanée.

L'interface doit rester fluide même avec 100 articles en attente.

## 16. Nouvelle interface utilisateur

Conserver l'identité visuelle de Lucie Studio, notamment son vert et son style épuré.

Créer une interface optimisée pour une utilisation à une main sur iPhone.

Proposer les sections suivantes :

- Accueil.
- Capture.
- Articles.
- Activité.
- Réglages.

Sur l'accueil, afficher :

- Articles photographiés aujourd'hui.
- Articles en attente.
- Articles synchronisés.
- Articles prêts à publier.
- Erreurs à résoudre.
- État de connexion Google Drive.
- État de connexion de Lucie Publication.

Ajouter des raccourcis :

- Nouvel article.
- Capture en série.
- Synchroniser les demandes.
- Reprendre les erreurs.

Respecter les zones de sécurité de l'iPhone, la lisibilité et l'accessibilité.

Prévoir des retours haptiques lorsque compatibles.

## 17. Notifications et suivi de progression

Ajouter des notifications compatibles avec l'environnement réel :

- Transfert terminé.
- Article prêt.
- Erreur de synchronisation.
- Reconnexion nécessaire.
- Agent connecté.
- Tâche nécessitant une validation.

Ne pas demander les permissions de notification sans expliquer leur utilité.

Afficher une progression détaillée :

- Article actuel.
- Nombre de photos envoyées.
- Nombre total de photos.
- Volume transféré.
- Nombre d'articles restants.
- Liste des erreurs restantes.

Ne jamais afficher un succès avant la confirmation effective de la destination.

## 18. Sécurité et fiabilité

- Ne jamais exposer les jetons Google.
- Ne jamais enregistrer de mot de passe Vinted.
- Ne jamais placer des secrets dans un dépôt Git public.
- Protéger les communications entre les agents.
- Prévoir des permissions minimales.
- Conserver les données existantes lors des migrations.
- Prévenir les conflits et doublons.
- Respecter les limites des API et les conditions d'utilisation des services.
- Ne pas contourner les protections des plateformes.
- Prévoir un journal technique sans données sensibles.

## 19. Tests obligatoires

Créer des tests automatisés et des scénarios de validation manuelle couvrant :

- Capture de 10, 30 et 50 articles.
- Sélection de 100 articles.
- Envoi de 30 articles contenant chacun 6 photos.
- Coupure Wi-Fi pendant un transfert.
- Expiration de la connexion Google.
- Verrouillage de l'iPhone pendant un transfert.
- Fermeture puis réouverture de l'application.
- Suppression manuelle d'un dossier Drive.
- Reprise d'un transfert partiel.
- Présence de fichiers distants différents.
- Déconnexion et reconnexion de l'agent ordinateur.
- Double exécution d'une tâche.
- Erreur concernant un article au milieu d'un lot.
- Redémarrage de l'application.
- Mise à jour depuis la version existante.
- Lecture des JSON avec Lucie Publication.

Utiliser des données de test et des destinations simulées pour éviter toute publication ou modification accidentelle des vrais articles Vinted.

Mesurer les performances avant et après les modifications.

## 20. Organisation du développement

Travaille sur une branche dédiée, par exemple :

`feature/lucie-studio-v1`

Découpe le développement en plusieurs phases :

1. Audit et tests de référence.
2. Stabilisation du stockage des photos.
3. Optimisation de la capture.
4. Refonte des transferts Drive.
5. Optimisation de l'interface.
6. File d'attente persistante.
7. Architecture de pilotage à distance.
8. Intégration de Lucie Publication.
9. Étude et prototype des transferts natifs iOS.
10. Tests finaux et déploiement.

Après chaque phase :

- Exécute les tests.
- Corrige les régressions.
- Crée un commit clair.
- Documente les changements.

Ne déploie une nouvelle version stable qu'après validation des tests.

## 21. Résultat attendu

Je veux une application extrêmement fluide, fiable et professionnelle, capable de gérer plusieurs centaines d'articles sans ralentissement important.

La priorité absolue est :

- Photographier rapidement.
- Ne perdre aucune photo.
- Enregistrer les articles sans attendre.
- Envoyer plusieurs articles sans erreur.
- Reprendre automatiquement les interruptions.
- Piloter Lucie Publication depuis mon iPhone.
- Réduire au maximum les manipulations manuelles.

Analyse, implémente, teste et documente les améliorations réellement réalisables avec l'environnement existant.

Ne te contente pas de me proposer un plan : commence les modifications et avance progressivement jusqu'à obtenir une version fonctionnelle. Signale uniquement les décisions techniques qui nécessitent réellement une intervention de ma part.
