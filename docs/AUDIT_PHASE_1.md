# Audit Lucie Studio — phase 1

Date : 11 décembre 2026. Référence : `48b67e836a3852a0e160d8b3d1fab9ec50f89bd5`, application v0.4.6. Branche : `feature/lucie-studio-v1`.

## Conclusion et périmètre

L'application possède une base exploitable : IndexedDB, copies binaires des originaux, miniatures séparées pour les nouvelles demandes, identifiants Drive réservés avant envoi, sauvegarde transactionnelle avant de vider une capture et mises à jour du service worker différées. Une réécriture complète n'est pas nécessaire.

**La priorité suivante est la conservation des données.** Sept défauts existants sont reproduits par des tests de diagnostic : sauvegarde différée, confiance excessive dans les dossiers/fichiers Drive, blocage du passage au suivant, perte d'une capture concurrente et écrasement d'un brouillon illisible. Ces tests sont explicitement marqués `TODO` ; ils ne sont pas des validations réussies. Leur correction appartient aux phases 2 à 4, hors du périmètre demandé pour cette phase.

Cette phase ajoute documentation, tests, mesures et adaptation du lancement des tests. Aucun fichier de production, schéma de stockage, photo, donnée utilisateur ou fichier Drive n'a été modifié. Aucun push ni déploiement. Tous les navigateurs de test utilisent une session isolée et une origine localhost à port temporaire ; les destinations externes sont bloquées ou simulées.

## Inventaire de l'intégralité du dépôt courant

Les 15 fichiers suivis au départ ont été examinés ; l'historique et toutes les branches locales/distantes déjà présentes ont été inventoriés. Les branches historiques de tests contiennent des workflows qui ne sont pas présents sur `main`. Aucun `AGENTS.md` applicable ni sous-module, serveur, dépendance de production ou extension Publication dans ce dépôt.

| Fichier | Responsabilité | Observation |
| --- | --- | --- |
| `index.html` | Interface, capture, retouche, JSON, ZIP, brouillon IndexedDB | 58 710 octets ; JS et CSS très denses, état global partagé |
| `core.js` | Octets, sérialisation, fichiers originaux, instructions | Copies binaires + cache WeakMap ; version déclarée 0.4.0 |
| `queue.js` | File, miniatures, verrouillage, OAuth, Drive, ZIP groupé | 26 449 octets ; plusieurs responsabilités dans une fermeture |
| `studio.js` | Navigation, réglages, déplacement des contrôles | Trois sections et sauvegarde sur passage à l'arrière-plan |
| `studio.css` | Habillage mobile | Zones sûres, tailles tactiles, masquage du panneau de sauvegarde |
| `sw.js` | Cache applicatif v0.4.6 | Installation complète puis activation différée ; aucun transfert |
| `manifest.webmanifest` | Installation PWA | Mode standalone, scope relatif, icônes référencées |
| `icon-192.png`, `icon-512.png` | Icônes | Ressources conservées ; la première sert de fixture synthétique |
| `README.md`, `INSTALLATION.txt` | Documentation utilisateur | Descriptions et limites utiles, version affichée 0.4.0 obsolète |
| `.gitignore` | Fichiers temporaires | Ignore `.test-*`, `node_modules/`, journaux |
| `tests/core.test.cjs` | Trois tests unitaires | Référence initiale : 3/3 passent |
| `tests/browser.cjs` | Régressions Chromium, migration, Drive simulé et SW | 13 groupes de vérification passent avec le transport Playwright |
| `tests/webkit.cjs` | Quatre articles / 24 originaux | Étendu pour sélectionner Chromium et un lot de 30 articles |

Historique pertinent : v0.4.2 corps d'envoi en octets ; v0.4.3 dossiers Drive supprimés ; v0.4.4 lectures de secours ; v0.4.5 métadonnées séparées ; v0.4.6 stockage binaire immuable. Ces correctifs sont déjà intégrés à la référence auditée. Il ne faut pas réintroduire l'ancienne écriture de toute la file avec les photos lors d'une sélection.

## Architecture et données existantes

| Support | Contenu | Garanties actuelles / limites |
| --- | --- | --- |
| IndexedDB `LucieStudioLocal`, version 1, store `draft`, clé `current` | Champs et toutes les photos du brouillon | Un seul brouillon partagé entre fenêtres ; réécriture complète différée |
| IndexedDB `LucieStudioQueue`, version 1, store `jobs`, clé `queue` | Ancien tableau de demandes | Conservé tant que des demandes non migrées le nécessitent ; peut charger tous les originaux historiques |
| Même store, `queueState` | `layout:2`, révision, stamp, sélection, liens, erreurs, IDs Drive | Métadonnées légères, mises à jour indépendantes des originaux |
| Même store, `jobHeader:<id>` | Champs, propriétés et miniatures JPEG | Aperçus jusqu'à 180 px ; chargement de tous les headers au démarrage |
| Même store, `jobData:<id>` | Photos originales et modifiées sous forme `{bytes:ArrayBuffer,type}` | Enregistrement séparé par demande, chargement à la demande ; récupération peut réécrire le record |
| localStorage | Configuration OAuth publique, dossier, thème, secours texte sans photos | Pas d'images ni de jetons OAuth persistants observés |
| Cache Storage | HTML, JS, CSS, manifeste et icônes | Indépendant des photos ; nettoyage limité aux anciens caches Lucie |

La copie `File → ArrayBuffer → Blob` détache les nouveaux imports des fichiers temporaires du sélecteur. `packData` et `unpackData` préservent les octets et distinguent original/retouche. Les lectures de secours (`arrayBuffer`, FileReader, URL Blob) sont utiles mais ne peuvent recréer des octets déjà perdus. Les anciennes demandes peuvent encore contenir des Blobs adossés à un fichier devenu illisible ; une erreur sur ces fichiers ne prouve pas une défaillance réseau.

## Défauts reproduits et priorité

P0 : perte de données possible. P1 : fiabilité ou fonctionnalité essentielle. Tous existaient avant cette phase.

| ID | Priorité | Preuve et déclencheur | Effet | Phase |
| --- | --- | --- | --- | --- |
| AUD-01 | P1 | `index.html:addFiles`, `refresh`, `queueSave`, `persist` ; test Chromium `draft-browser.cjs` | Le retour de l'import peut précéder la sauvegarde : 0 photo en base alors qu'une photo est acceptée. Délai de 450 ms réarmé par les changements ; une suspension peut arriver avant le commit | 2 |
| AUD-02 | P1 | `queue.js:upload`, branche `if(j.link)` ; test `drive.test.cjs` | Supprimer une photo d'un dossier déjà envoyé laisse l'article marqué envoyé. Seul le dossier est recontrôlé ; les anciennes demandes avec lien sans `remote` sont même exclues | 4 |
| AUD-03 | P1 | `queue.js:verify/createOnce` ; test fichier remplacé par un contenu de même taille | Nom, parent, request ID et taille identiques sont acceptés sans contrôle de contenu | 4 |
| AUD-04 | P1 | `queue.js:syncSelection/run` ; test `queueNext.disabled` | `working` et le verrou de file sont gardés sur tout l'envoi/ZIP. La caméra reste accessible, mais enregistrer et passer au suivant est bloqué | 3–4 |
| AUD-05 | P1 | `queue.js:createOnce/upload` ; réponse POST simulée avec un ID inattendu | Le résultat de création n'est pas validé et il n'y a pas de relecture d'intégrité avant le lien de succès. Le test représente un résultat distant incohérent, pas une panne Google constatée | 4 |
| AUD-06 | P0 | `queue.js:enqueue` ; ajout d'une photo pendant l'attente de `prepareRecord` | Un snapshot est enregistré puis **tout** le tableau global `photos` est vidé. Une photo ajoutée entre les deux n'appartient pas au snapshot enregistré et disparaît. Test de composant avec attente contrôlée, interaction physique à valider | 2–3 |
| AUD-07 | P0 | `index.html:restore → refresh → queueSave → persist` ; vraie IndexedDB Chromium | Un enregistrement corrompu échoue au décodage ; `db` reste utilisable. La restauration repart vide puis l'autosauvegarde remplace le record illisible par un brouillon vide. Reproduit après rechargement | 2 |

Mise à jour du 21/12/2026 : AUD-01, AUD-06 et AUD-07 sont corrigés dans Studio v0.4.7 ; AUD-02 à AUD-05, AUD-08 à AUD-13 et AUD-18 dans v0.5.0. Leurs tests passent sans `TODO`. AUD-14 est traité en partie : pas d'envoi par morceaux ni de bouton pause. Le texte ci-dessous décrit l'état initial.

Ces sept tests expriment le comportement **souhaité** et échouent actuellement sous `TODO`. Retirer chaque annotation lors de la correction et exiger alors un succès normal. Le code de sortie zéro du runner avec des TODO n'autorise pas une livraison stable.

## Autres risques et écarts identifiés par lecture du code

| ID | Priorité | Constat et conséquence | Suite prévue |
| --- | --- | --- | --- |
| AUD-08 | P1 | Chaque `refresh()` programme la sérialisation et l'écriture du brouillon entier, même pour du texte. `draftWrite` sérialise les écritures sans fusionner les snapshots déjà en attente. Coût en copies et amplification des écritures avec de grandes photos | Phase 2 : records par photo, métadonnées séparées, regroupement des seules écritures texte |
| AUD-09 | P1 | Pas de verrou inter-fenêtres sur le brouillon. Une fenêtre peut enregistrer un snapshot périmé par-dessus celui d'une autre ; `beforeunload` ne fait que libérer les URL | Phase 2 : propriété/révision du brouillon et sauvegarde avant acquittement |
| AUD-10 | P1 | `saveStatus` est dans `.side`, masqué par `studio.css`. L'échec de sauvegarde photo peut donc rester invisible pendant que le toast annonce « Photos ajoutées » | Phase 2 : état durable visible près de la capture et blocage explicite en cas d'échec |
| AUD-11 | P1 | `removeLocal(true)` repose sur le lien enregistré ; il ne revalide pas Drive avant suppression locale. `recoverPhotos` peut remplacer le record original illisible par un JPEG avec confirmation | Phase 2/4 : archives de récupération non destructives, état de sauvegarde vérifié, confirmation renseignée |
| AUD-12 | P1 | `normalize` utilise `legacy-<numéro>` si l'ID manque. Plusieurs anciennes demandes portant le même numéro peuvent entrer en collision dans les Maps et états | Phase 2 : fixture de migration avec doublons historiques et attribution d'IDs distincts sans écrasement |
| AUD-13 | P1 | OAuth conservé en mémoire seulement, `prompt:'consent'` à chaque connexion ; le libellé reste connecté après expiration. Aucun compte affiché, révocation, changement de compte, diagnostic ni sélecteur Drive | Phase 4 : machine d'états OAuth et Picker avec permission minimale |
| AUD-14 | P1 | Envoi entièrement séquentiel ; multipart construit en mémoire ; ni session résumable, ni pause/annulation, ni progression persistante par fichier, ni reprise automatique au retour `online/visible` | Phase 4 puis 6 : journal de transferts durable, exécution séparée, reprise vérifiée |
| AUD-15 | P1 | Recherche de dossier actif par request ID/nom réservé seulement après échec de l'ancien dossier ; pas de rapprochement général par numéro. Un dossier actif retrouvé bloque pour contrôle au lieu d'être réconcilié | Phase 4 : inventaire distant, rapprochement explicite et gestion des conflits |
| AUD-16 | P2 | `render()` recrée toutes les lignes et URL après les opérations `run`; `thumbCache` reste alimenté jusqu'au retrait groupé/rechargement, le retrait individuel ne le purge pas. Tous les headers/préviews sont chargés | Phase 5 : rendu incrémental, durée de vie du cache, pagination/virtualisation si mesures le justifient |
| AUD-17 | P1 | `makeZip` calcule le CRC en JavaScript synchrone et conserve toutes les données du ZIP en mémoire. Le corps multipart duplique les octets ; la retouche conserve jusqu'à trois images RGBA de 2400 px | Phase 2/4/5 : budget mémoire, Worker, export par flux ou lots bornés |
| AUD-18 | P2 | Capture par sélecteur système une photo à la fois, décodage avant ajout ; reconstitution de toute la grille. Roles face/dos attribués par position, pas par reconnaissance. Pas de mode libre, scanner, glisser-déposer de réordonnancement ou suggestion de numéro libre | Phase 3 : mode libre et pipeline de capture durable ; conserver l'import galerie actuel |
| AUD-19 | P1 | La file envoie des originaux + `DEMANDE.txt` + `instructions.json`, pas l'annonce finale. `ready:true` signifie dépôt prêt à traiter. Le schéma accepté par Publication et le statut vendu ne sont pas vérifiés | Phase 8 : contrat réel, état « En attente de préparation », contrôle du suivi |
| AUD-20 | P2 | Documentation/version 0.4.0 vs UI 0.4.6 ; `instructions.studio_version` 0.4.0 ; notice de l'export affirme encore l'absence de connexion Drive ; aucun panneau d'agents, accueil statistique ou notification | Phases 5–8 : provenance cohérente, états et navigation ; ne pas annoncer des fonctions absentes |

## Analyse des performances et des erreurs groupées

La sélection normale **ne relit déjà plus les originaux** : `selectJobs` écrit `queueState` et appelle `syncSelection`. Si une autre fenêtre a changé la structure, un rechargement et un rendu complet restent possibles. Le test de 100 demandes confirme la voie rapide dans un seul navigateur, sans conclure sur un iPhone chargé ou un ancien lot V0.3.

Les ralentissements probables sont ailleurs : décodage haute résolution pour les miniatures historiques, réécriture intégrale du brouillon, rendu complet après chaque ajout, concaténation multipart, ZIP synchrone et rétention mémoire. `async` ne rend pas asynchrones les boucles CRC, les copies `Uint8Array.set`, les manipulations DOM ou les opérations canvas sur le thread principal. Un `getImageData` de 2400 × 2400 occupe environ 22 Mio ; trois historiques plus les canvas représentent déjà plusieurs dizaines de Mio.

Causes possibles d'erreurs de lecture en lot : anciens fichiers temporaires non détachés, défaillance de stockage/éviction, pic mémoire au chargement d'un article, conversion ou preview HEIC indisponible. Le lot actuel charge les originaux d'une demande à la fois ; ce bon comportement doit être conservé. La cause exacte des incidents observés sur l'iPhone ne peut pas être affirmée à partir de fixtures PNG de 801 octets. Les simulations démontrent l'intégrité logique des transferts et la reprise, pas l'absence de pression mémoire réelle.

Mesures détaillées : [PERFORMANCE_PHASE_1.md](PERFORMANCE_PHASE_1.md), avec rapports JSON bruts archivés. Aucune optimisation de production n'ayant été faite, il n'y a pas encore de mesure « après » comparable.

## OAuth, Drive et sécurité

Le scope `drive.file` et l'absence de secret client sont appropriés pour cette PWA publique. Un lien de dossier collé ne confère pas à lui seul un accès : conserver `drive.file` et prévoir Google Picker. Ne pas demander un accès complet au Drive uniquement pour simplifier la sélection. [Scopes officiels Google](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

Le modèle GIS actuel fournit un access token de courte durée ; son renouvellement demande un nouvel appel déclenché par l'utilisateur. Il ne faut pas promettre une session permanente obtenue en stockant le jeton dans localStorage. Une évolution avec refresh token doit être conçue côté serveur sécurisé ou application native, sans secret dans GitHub Pages. [Modèle de jeton Google](https://developers.google.com/identity/oauth2/web/guides/use-token-model).

Google recommande les uploads résumables pour les fichiers volumineux et les réseaux mobiles sujets aux interruptions. Conserver l'URI de session et la progression, interroger l'état réel après interruption et prévoir une session expirée. L'upload multipart actuel retransmet le fichier entier lorsque sa création n'est pas confirmée. [Guide des uploads Drive](https://developers.google.com/workspace/drive/api/guides/manage-uploads).

Les IDs réservés, vérifications de parent et request ID, absence d'écrasement et retries limités sont de bonnes protections. Les reprises 429/5xx/transitoires existent (700 puis 1400 ms), sans jitter ni traitement de `Retry-After`, et sans distinction fine des erreurs 403. La réservation/création du dossier n'est pas entourée du même retry que les fichiers.

Inspection du code courant : aucun mot de passe Vinted ni secret OAuth confidentiel trouvé. Le jeton est enfermé dans `queue.js`, absent des données persistantes. Des identifiants/liens Drive et Docs sont publics dans le HTML ; ce ne sont pas des secrets d'authentification, mais leur présence doit être volontaire. Les textes importés passent principalement par `textContent`/`value`, les `innerHTML` repérés contiennent des chaînes fixes. Il n'existe pas encore de journal structuré expurgé, de CSP ou de canal d'association d'agent. Cette revue n'est pas un audit de sécurité exhaustif de l'historique ou des paramètres du compte Google.

## Limites iOS vérifiées dans les documentations

| Sujet | Conclusion et conséquence |
| --- | --- |
| Stockage | IndexedDB et OPFS sont soumis au quota et à l'éviction. Safari 17 a ajouté le support complet de Storage API : utiliser `estimate`, `persisted`, `persist`, traiter `QuotaExceededError` et afficher le résultat. Une demande de persistance n'est pas une sauvegarde externe. [Politique WebKit](https://webkit.org/blog/14403/updates-to-storage-policy/) |
| OPFS | Disponible dans WebKit depuis iOS 15.2, `getFile` depuis 15.4 selon l'annonce officielle. Les handles synchrones appartiennent aux Workers. Tester les fonctions nécessaires à l'exécution ; ne pas migrer simplement parce qu'OPFS existe. IndexedDB reste utilisable pour la phase 2. [OPFS WebKit](https://webkit.org/blog/12257/the-file-system-access-api-with-origin-private-file-system/) |
| Service worker et fond | Le SW actuel ne fait que le cache applicatif. Background Sync n'est pas pris en charge dans Safari/iOS selon la table consultée ; aucune garantie d'envoi continu après fermeture/verrouillage. [Compatibilité Background Sync](https://caniuse.com/background-sync) |
| Notifications | Web Push sur iOS/iPadOS 16.4 concerne les applications ajoutées à l'écran d'accueil ; permission sur action explicite après explication. Une notification ne fournit pas un temps d'exécution permanent. [Web Push WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| Maintien de l'écran | Détection `navigator.wakeLock` à l'exécution, gestion du refus et réacquisition au retour visible. Ce mécanisme ne remplace ni la persistance ni un transfert natif ; validation sur les appareils ciblés requise |
| Natif | Une session URLSession de fond confie les transferts au système dans un processus distinct. La fermeture forcée par l'utilisateur annule les transferts et empêche le redémarrage automatique ; une reprise persistante reste nécessaire. [Apple URLSession background](https://developer.apple.com/documentation/foundation/urlsessionconfiguration/background(withidentifier:)) |

Trajectoire : phase 2 durable localement ; phases 4/6 journal et reprise au retour visible/en ligne ; phase 9 évaluation Swift ou Capacitor + véritable module natif, stockage de fichiers accessibles au module, journal liant tâches URLSession/demandes, renouvellement sécurisé de l'autorisation et tests de fermeture forcée. Ajouter Capacitor seul ne rendrait pas les `fetch` actuels autonomes.

## Compatibilité Publication et pilotage distant

Le code source de Lucie Publication n'est pas dans ce dépôt. La recherche dans les dépôts accessibles du compte connecté n'a retourné que `lucie-studio`. Le contrat réel n'est donc **pas validé** ; la mention « extension v0.7 » dans l'interface ne constitue pas un test de compatibilité.

Deux contrats distincts existent :

1. Dépôt de préparation : originaux `numéro-position-role.ext`, `DEMANDE.txt`, `instructions.json` (schema 1, request ID, numéro, mode, notes, liste des photos, aucun droit de publication).
2. Export final manuel : `titre.txt`, `description.txt`, `annonce.json` (schema 1, numéro, texte, prix, caractéristiques, noms de photos, `preparation.requires_review` et avertissements) et versions éditées des photos.

Conserver ces contrats jusqu'à lecture du véritable parseur de Publication. Préparer des fixtures connues/inconnues, JSON absent ou invalide, références manquantes, article vendu et demande déjà exécutée. Ne jamais inventer taille, matière ou état pour satisfaire la validation.

Aucun agent, protocole d'association, heartbeat, suivi des ventes ou orchestrateur distant n'existe aujourd'hui. Pour la phase 7, définir un format de tâche versionné et un backend permettant une réservation atomique et une expiration du bail. Des JSON simplement partagés dans Drive ne garantissent pas à eux seuls l'exclusion entre deux agents. Drive peut rester le stockage des photos ; le choix de coordination doit être fait au moment de cette phase. Les demandes réellement synchronisées seront indépendantes du premier plan mobile ; les demandes seulement locales ne le seront pas.

## Plan d'exécution des phases suivantes

| Phase | Travail concret en tête de phase | Condition de sortie |
| --- | --- | --- |
| 2 | Neutraliser AUD-07, conserver les records illisibles, sauvegarder chaque original avant acquittement, protéger le snapshot contre AUD-06, découpler texte/photos, migration additive vérifiable, surveillance quota et backup ZIP | Tests de conservation, quota, multi-fenêtres et migration ; aucun effacement sur erreur |
| 3 | Capture en série et mode libre, couverture et réordonnancement, scanner après détection des capacités, brouillons par article et passage au suivant hors réseau | Séries 10/30/50 sur appareil ; aucun cliché perdu et numéro contrôlé |
| 4 | OAuth explicite/Picker, vérification exhaustive des fichiers, conflits et intégrité, sessions résumables, séparation du transfert de la capture | AUD-02/03/04/05 corrigés ; lot 30×6, interruption/expiration/dossier supprimé |
| 5 | Navigation Accueil/Capture/Articles/Activité/Réglages, rendu incrémental, mesures haute résolution, stockage visible et accessibilité | Sélection 100 articles sans lecture originale ; latence et mémoire comparées |
| 6 | États persistants fichier/tâche, retry planifié, pause/reprise/annulation, visibilité/online, progression et notifications pertinentes | Redémarrage/reprise sans doublon et sans succès prématuré |
| 7 | Association sécurisée, heartbeat, agent hors ligne, réservation atomique et idempotence | Deux agents simulés ne peuvent exécuter la même action |
| 8 | Import du contrat réel Publication, tests croisés du JSON et suivi vendu | Préparation et validation humaine respectées ; aucune publication réelle de test |
| 9 | Prototype iOS avec fichiers durables et URLSession en fond | Mesures sur iPhone, suspension système et fermeture forcée documentées |
| 10 | Recette croisée, migration depuis les formats existants, mesures avant/après, sauvegarde et retour arrière | Validation explicite avant tout déploiement GitHub Pages |

À chaque phase : tests, correction des régressions introduites, documentation, roadmap actualisée et commit. Les anomalies héritées sont conservées comme preuves dans la phase 1, sans commencer silencieusement les modifications des phases suivantes.

## Validation de la phase 1

- 14 tests unitaires/composants réussis ; 5 défauts reproduits en TODO dans la suite de composants.
- Deux autres défauts reproduits en TODO dans Chromium avec une vraie IndexedDB (AUD-01/07).
- Suite de régression Chromium : 13 groupes réussis (dont migration, quota simulé, reprise, suppression distante, offline et mise à jour en attente).
- Lot Chromium après rechargement : 30 demandes, 180 originaux vérifiés octet par octet ; aucune réécriture des records photo pendant le transfert.
- Échelle Chromium : 100 demandes / 600 miniatures, sélection sans lecture/réécriture des originaux et avec identité DOM conservée.
- Syntaxe des scripts de production et manifeste JSON : valides. Rapports de performances archivés.
- WebKit tenté : exécutable absent ; installation locale tentée puis refus réseau `EACCES` vers les serveurs de téléchargement. Non validé ici. iPhone, HEIC réel, verrouillage et OAuth réel : non testés.
- Le lancement CDP direct initial se bloquait ; délais explicites et transport Playwright optionnel ajoutés aux **tests**. Les mêmes assertions de régression passent ensuite, sans modifier l'application.

Voir [TEST_PLAN.md](TEST_PLAN.md) pour les commandes, les scénarios obligatoires et les validations encore nécessaires. La phase d'audit est livrée ; l'application n'est pas déclarée prête pour la V1.0 ni pour un déploiement.
