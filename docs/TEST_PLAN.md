# Tests de référence et recette V1.0

## Isolement impératif

N'utiliser que des photos synthétiques ou des copies dédiées aux tests. Les tests fournis ouvrent localhost sur un port temporaire dans un profil/contexte navigateur isolé. Ils n'accèdent pas au profil habituel ni à la PWA de production. Les appels OAuth/Drive sont simulés et les requêtes externes des suites Playwright sont bloquées. Aucune annonce Vinted n'est créée ni publiée.

Ne pas tester une migration destructive sur le site GitHub Pages existant. Les bases IndexedDB dépendent de l'origine, pas seulement du chemin : un autre chemin sous le même domaine peut partager le stockage. Ne jamais effacer les données du vrai site pour « résoudre » un test.

## Commandes reproductibles

Depuis la racine `lucie-studio`, Node 22 ou plus récent (24.22.1 utilisé pour l'audit initial) :

```powershell
node scripts/test.mjs
node scripts/browser.cjs
node tests/extension-install.cjs
node scripts/webkit.cjs
```

La première commande construit les paquets, vérifie les miroirs et exécute les tests unitaires/composants des deux applications. Les suivantes nécessitent Playwright. Le [bilan de reprise](REPRISE_MONOREPO.md) distingue les résultats actuels des mesures historiques ci-dessous. Commandes individuelles Studio :

```powershell
node --test studio/tests/core.test.cjs studio/tests/storage.test.cjs studio/tests/drive.test.cjs
node studio/tests/check-syntax.cjs
node studio/tests/performance.cjs
```

Le benchmark écrit `studio/.test-performance.json`. `GIT_PATH` permet d'indiquer le chemin de `git.exe` si Git n'est pas dans PATH. Node et Git sont installés sur le poste audité mais absents du PATH de la session ; leurs chemins absolus ont été utilisés lors de l'exécution.

Le test Chromium historique peut fonctionner sans dépendances :

```powershell
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node studio/tests/browser.cjs
```

En cas d'échec de ce lancement direct, utiliser le transport Playwright. Prérequis : Playwright **1.57.0** accessible à `require('playwright')` (version utilisée pour les résultats archivés). Sur une machine de développement avec npm, installation locale possible :

```powershell
npm install --no-save --package-lock=false playwright@1.57.0
$env:LUCIE_PLAYWRIGHT = '1'
$env:LUCIE_SOFTWARE_RENDERING = '1'
node studio/tests/browser.cjs
node studio/tests/scale-browser.cjs
node --test studio/tests/draft-browser.cjs
$env:LUCIE_BROWSER = 'chromium'
$env:LUCIE_BATCH_ARTICLES = '30'
node studio/tests/webkit.cjs
```

`LUCIE_SOFTWARE_RENDERING` est facultatif ; conserver le même réglage pour comparer les performances. Sur le poste audité, le Playwright fourni avec l'environnement a été utilisé via `NODE_PATH`, sans modifier les dépendances de production. Les suites ne demandent pas de droits Google réels.

Pour WebKit, dans une machine autorisant le téléchargement du moteur :

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path (Get-Location) '.test-browsers'
npx playwright install webkit
$env:LUCIE_BROWSER = 'webkit'
$env:LUCIE_BATCH_ARTICLES = '30'
node studio/tests/webkit.cjs
node studio/tests/scale-browser.cjs
```

Les données temporaires `.test-*` et `node_modules/` sont ignorées par Git. Une erreur de téléchargement ou de lancement doit être consignée comme **non exécuté**, jamais comme un test réussi. Ne pas confondre WebKit sur ordinateur avec Safari sur iPhone.

## Résultats de phase 1

| Suite | Résultat observé | Portée réelle |
| --- | --- | --- |
| `core.test.cjs` | 3 réussis | URLs Drive, modes, conservation des originaux historiques |
| `storage.test.cjs` | 6 réussis | Octets de 180 photos, formats distincts, données illisibles, relecture locale et cache |
| `drive.test.cjs` | 20 réussis, aucun `TODO` | Vrai code de file dans VM ; DOM/persistance simulés, pas IndexedDB ni serveur Google |
| `draft-browser.cjs` | 4 réussis (AUD-01, AUD-07) | Vraie IndexedDB Chromium : photo enregistrée avant l'annonce, échec signalé, brouillon illisible conservé puis récupéré |
| `capture-browser.cjs` | 10 réussis | Vraie IndexedDB Chromium, Drive et Google simulés : photos séparées, deux fenêtres, place faible, glisser au doigt simulé, capture pendant un envoi, reprise après fermeture, états de connexion |
| `browser.cjs` | 13 groupes réussis via Playwright | Import, anciennes données, quotas simulés, sélection, reprise, dossier supprimé, offline, SW en attente, suppression confirmée/annulée |
| `webkit.cjs` avec Chromium, lot 30 | Réussi : 180 photos et 30 marqueurs | Sauvegarde/rechargement réels, destination simulée et comparaison exacte des octets |
| `scale-browser.cjs` avec Chromium | Réussi : 100 articles et 600 miniatures | Sélection sans lire/réécrire les originaux, identité des lignes conservée ; petits PNG |
| `check-syntax.cjs` | Réussi | JS de production et inline compilables, manifeste JSON valide |
| `performance.cjs` | Mesures archivées | Sérialisation Node et CRC synchrone, aucune revendication de performance iPhone |
| WebKit | Non exécuté | Moteur absent et téléchargement refusé par le réseau de l'environnement |

Il ne reste aucun `TODO` depuis Studio v0.5.0. Tout échec est une régression. La référence de la phase d'audit était **14 réussis + 7 TODO documentés**, avant la correction d'AUD-01, AUD-06 et AUD-07, avec les trois suites Chromium réussies et WebKit non validé. Lors d'un correctif, retirer le TODO correspondant ; tout nouvel échec hors de cette liste est une régression.

## Matrice couvrant les scénarios obligatoires

| Scénario | Couverture présente | Recette / assertion à compléter | Phase |
| --- | --- | --- | --- |
| Capture 10, 30, 50 articles | Paliers automatisés d'une série de 100 dans `scale-browser.cjs` + sérialisation 1 Mio/photo | Vraie caméra iPhone, JPEG/PNG/HEIC, séries consécutives, acquittement durable et latence | 2–3 |
| Sélection de 100 articles | Automatisée, dix bascules, identité DOM et aucun accès original | Lots historiques et photos haute résolution, fenêtres concurrentes, p95 sur iPhone | 5 |
| Envoi 30 × 6 photos | Composants + Chromium après rechargement, octets vérifiés | Même lot avec fichiers volumineux et réseau dégradé simulé | 4 |
| Coupure Wi-Fi | Exception réseau, retries et reprise simulés ; shell offline Chromium | Couper réellement le Wi-Fi à mi-fichier sur une destination de test ; reprendre sans doublon | 4/6 |
| Expiration Google | Token déjà expiré, aucun POST ; erreurs Drive simulées | Expiration à mi-lot et callback refusé ; compte/état explicites, reconnexion sur geste | 4 |
| Verrouillage iPhone | Scénario préparé, pas exécuté | À 25 % verrouiller 2 min puis 15 min ; distinguer suspendu/terminé, reprendre sans perte | 6/9 |
| Fermeture/réouverture | Rechargement persistant et offline | Fermer la PWA après un fichier puis après un POST à réponse perdue ; vérifier progression durable | 6 |
| Dossier Drive supprimé | Régression Chromium : corbeille, suppression et dossier actif ambigu | Vérifier aussi un dossier existant dont une photo ou le JSON a disparu (AUD-02) | 4 |
| Transfert partiel | Réponse perdue, erreur au milieu, reprise sans doublon | Session résumable interrompue en cours de fichier, URI expirée et suivi d'offset | 4 |
| Fichiers distants différents | Différence de taille ou de contenu refusée | Contenu modifié à taille égale, parent déplacé, fichier inconnu dans dossier | 4 |
| Agent déconnecté/reconnecté | Aucun agent dans l'application ; protocole de recette préparé | Synchroniser demande, éteindre ordinateur, fermer mobile, reconnecter agent ; une exécution | 7 |
| Double exécution d'une tâche | Reprise d'upload sans nouvelle création ; verrou local existant | Deux agents réservent simultanément, expiration de bail, résultat externe incertain → validation | 7 |
| Erreur au milieu d'un lot | Automatisée : article 2 échoue, articles 1/3 terminent, reprise ciblée | Même assertion avec panne de lecture locale et échec d'écriture du statut | 2/4 |
| Redémarrage de l'application | Rechargement navigateur et données anciennes | Arrêt du processus, redémarrage iPhone, renouvellement OAuth, reprise état fichier | 6/9 |
| Mise à jour existante | Données V0.3 et SW en attente sans effacement testés | Migration additive V0.4.6, plusieurs onglets, brouillon corrompu et retour arrière | 2/10 |
| JSON dans Publication | Génération d'instructions et schéma Studio audités | Lire le vrai parseur de l'extension ; fixtures acceptées/refusées, photos manquantes, vendu | 8 |

## Recette de conservation et de migration

Avant toute migration, créer dans un profil de test des fixtures des deux formats existants : ancienne clé `queue`, nouvelle structure `queueState/jobHeader/jobData`, originaux/retouches distincts, photos identiques partagées, demandes répétées avec et sans ID, brouillon en cours et blob illisible. Relever nombre de demandes, ID, numéro, noms, MIME, tailles et empreintes des octets.

Mettre à jour sans effacer le stockage, vérifier chaque empreinte et exporter un ZIP récupérable. Injecter une erreur de quota avant/après l'écriture d'un original et avant la validation du nouvel état. La source doit rester lisible ou conservée pour réparation ; aucun message de succès ni effacement ne doit précéder le commit. Un record illisible doit être isolé sans masquer les autres. Vérifier la réouverture avec l'ancienne version lorsqu'une migration additive la permet ; sinon prévoir explicitement une restauration de sauvegarde.

Tester la concurrence : capture ajoutée pendant l'enregistrement (AUD-06), deux fenêtres sur le même brouillon, deuxième import pendant une conversion, changement de numéro pendant une sauvegarde et fermeture juste après un clic. Les nouvelles photos ne doivent jamais être absorbées par le nettoyage d'un ancien snapshot.

## Recette Publication et agents

Préparer uniquement un agent factice et un faux tableau de suivi : tâche en attente, vendue, annulée, déjà exécutée, JSON manquant/invalide, photo absente, résultat externe inconnu. Ne pas appeler Vinted. Après redémarrage, l'agent doit récupérer les demandes distantes et réserver une tâche de façon atomique. Un bail expiré ne justifie pas de répéter aveuglément une action externe incertaine.

La publication définitive reste une étape de validation humaine. Tant que les fichiers attendus par le parseur réel ne sont pas validés, l'article doit rester « En attente de préparation ». Le code ou un export de l'extension devra être accessible pour terminer cette recette lors de la phase 8 ; cela n'empêche pas la phase 1.

## Critères de passage et de livraison

La phase 1 est terminée lorsque l'audit, les tests de référence, les mesures et les limites sont enregistrés avec un commit. Elle n'exige pas de corriger les défauts de production des phases suivantes.

À chaque phase suivante, exécuter les suites pertinentes, retirer les TODO corrigés, analyser toute régression, conserver les octets des fixtures, actualiser la roadmap et créer un commit. Rejouer les scénarios iPhone lors des changements de capture, stockage, transfert ou service worker. Aucun déploiement GitHub Pages tant que la recette finale et la validation explicite de l'utilisateur ne sont pas obtenues.

## Mesure de l'envoi, avant et après v0.5.0

`node studio/tests/transfer-benchmark.cjs <ancien queue.js>` compare deux versions sur la même connexion **simulée** (5 articles de 6 photos de 3 Mio), pas sur un iPhone ni sur les serveurs Google. Résultats du 21/12/2026 :

| Connexion simulée | v0.4.7 | v0.5.0 |
|---|---|---|
| Wi-Fi/fibre (40 Mbit/s, 15 par envoi, 150 ms) | 79 s | 34 s |
| 4G (12 Mbit/s, 8 par envoi, 250 ms) | 132 s | 83 s |
| Lente (3 Mbit/s, 400 ms) | 303 s | 277 s |

Demandes à Google : 96 avant, 56 après. Sur une connexion lente, le débit montant reste la limite : les originaux ne sont pas compressés.
