# Reprise du 21 décembre 2026

## État retrouvé avant modification

Le dépôt se trouve dans `app Lucie Studio/lucie-studio`, sous le dossier de travail initial. Branche active : `feature/lucie-monorepo`. Dernier commit : `23fdb63` (audit de phase 1), précédé de `48b67e8` (v0.4.6). L'index était vide ; aucun changement déjà indexé à préserver. Aucun `AGENTS.md` trouvé dans le projet ou les dossiers parents consultés.

Le chantier non commité comprenait les espaces `studio`, `publication`, `shared`, les scripts de construction et de validation, les workflows et les tests de compatibilité. Les dix fichiers de tests marqués supprimés à la racine ont tous été retrouvés dans `studio/tests/`, identiques après normalisation des fins de ligne. Le dossier `backend/` était vide : aucun agent de coordination n'est implémenté.

Le runtime Studio est identique aux fichiers PWA de la racine. Tous les fichiers de l'inventaire d'import Publication sont identiques aux copies locales `Lucie-Republication-Chrome-v0.7/` et `../../extension Lucie/Lucie-Republication-Chrome-v0.7/`. Les fichiers existants, installations et données utilisateur ont été conservés.

## Travail effectué

- Correction du test `tests/compatibility-browser.cjs` : `registration.active` peut désigner un service worker encore en activation. Le test attend désormais l'état `activated` avant le rechargement qui doit être contrôlé. Les assertions sur le contrôle, le scope et le fonctionnement hors ligne restent présentes.
- Ajout dans `tests/compatibility.test.mjs` d'un scénario exécutant le vrai code d'envoi Studio et le vrai importeur Drive Publication, avec une destination simulée et des photos synthétiques. Le dépôt brut est refusé sans lecture des images ; le dossier préparé est ensuite importé avec les octets et les textes attendus, sans écriture de Publication sur Drive.
- README, roadmap et commandes de tests actualisés pour le monorepo. Aucun changement de code de production, de version, de permissions OAuth, d'identifiants de stockage ou de prompt.

## Parcours des nouveaux articles conservé

1. Studio envoie les photos originales, `DEMANDE.txt`, puis `instructions.json` sur Drive.
2. L'utilisateur copie la demande dans ChatGPT. Le lien du prompt officiel Lucie existant dans `studio/queue.js` est conservé. Studio ne déclenche pas automatiquement ChatGPT.
3. ChatGPT applique ce prompt et prépare le dossier final, notamment `annonce.json` et les photos référencées.
4. Publication récupère ce dossier préparé. Pour un nouvel article, le dépôt Studio ne devient pas publiable au seul motif que `instructions.json` contient `ready: true`.

Le test représente la sortie de ChatGPT par `shared/fixtures/annonce-v1.json` ; il ne valide pas une exécution réelle du prompt ni une session Google. L'export avancé historique de Studio et l'import d'anciens dossiers sans JSON de Publication restent des fonctions distinctes, sans changement pendant cette reprise.

## Vérification locale

Environnement observé : Windows, Node **24.22.3**, Playwright **1.62.1** fourni par l'environnement, Chrome **158.0.8127.108** installé. La CI préparée utilise Playwright 1.57.0 ; son exécution distante reste à faire.

| Vérification | Résultat et portée |
| --- | --- |
| `node scripts/test.mjs` | Construction et syntaxe réussies ; **65 tests réussis, 5 TODO connus**, aucun échec hors TODO. Comprend cinq tests de compatibilité et le contrôle de l'extension importée à l'identique. |
| Régressions Chromium | Migration, stockage, reprise simulée, hors ligne et mise à jour différée vérifiés dans des contextes isolés. |
| Lot Drive simulé | 30 articles × 6 photos : octets vérifiés après rechargement, sans réécriture des originaux. |
| Échelle Chromium | 100 articles et 600 miniatures ; sélection sans lecture ni réécriture des originaux, lignes DOM conservées. Petites fixtures PNG, pas des photos haute résolution ni un iPhone. |
| Diagnostic du brouillon | Deux TODO reproduisent toujours AUD-01 et AUD-07. Ils ne constituent pas des réussites. |
| Paquet Pages | `/lucie-studio/`, scope du service worker, contrôle après rechargement, mode hors ligne, brouillon et réglages OAuth conservés ; export avancé lu par le parseur Publication. |
| Interface Publication | Modules chargés, article conservé après rechargement, redirection et configuration OAuth vérifiées avec API Chrome simulées. |
| Installation réelle MV3 | Non exécutée : Chromium Playwright absent. L'interface simulée ne valide pas l'installation réelle ni son identité. |
| WebKit | Non exécuté : moteur absent. Le téléchargement des moteurs dans `.test-browsers` a échoué avec une erreur réseau `EACCES`. |

Les journaux locaux ignorés par Git sont `.test-reprise-unit.log` et `.test-reprise-browser.log`. Les mesures de la suite d'échelle sont dans `studio/.test-scale-chromium.json`. Les références archivées de phase 1 n'ont pas été remplacées.

Node n'étant pas dans le PATH de cette session, les commandes ont utilisé le binaire `C:/Users/kevin/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe` et `NODE_PATH` pointant sur le dossier `dependencies/node/node_modules` du même runtime. Aucune installation globale n'a été effectuée.

## Reste à faire

- Installation réelle de l'extension dans un profil de test, WebKit, iPhone physique (caméra, HEIC, suspension), OAuth/Drive réels sur données dédiées et CI distante.
- Le paquet `dist/publication` est autonome, mais charger une extension décompressée depuis un autre emplacement ne garantit pas de conserver son ID. L'installation existante et son chemin n'ont pas été modifiés ; le retour OAuth dépend de l'ID réellement installé.
- Première correction fonctionnelle prioritaire : **AUD-07**, conserver un brouillon illisible sans l'écraser par une sauvegarde vide. Ensuite AUD-06 (capture ajoutée pendant l'enregistrement), puis AUD-01 (durabilité avant acquittement). Les défauts AUD-02 à AUD-05 des transferts restent également ouverts.
- Les schémas de `shared/` documentent les contrats ; ils ne constituent pas un validateur JSON ajouté au runtime ni une file de coordination opérationnelle.

À la fin de la reprise initiale, le chantier était local, sans nouveau commit, push ni déploiement. Les TODO connus empêchent de présenter cette reprise comme une V1.0 finalisée.

## Autorisation de publication

Le 21/12/2026, l'utilisateur a explicitement autorisé le déploiement et demandé un récapitulatif. La mise en ligne porte sur le monorepo, ses tests et sa documentation ; le runtime Studio et le prompt Lucie restent inchangés. Le dépôt distant était toujours sur `48b67e8`, avec une publication Pages historique depuis `main`. Les tests distants doivent être vérifiés sur la branche de travail avant la mise à jour de `main`. Le workflow manuel ajouté ne désactive pas à lui seul cette configuration Pages existante.

La première validation GitHub a confirmé les tests unitaires/composants sur Windows et Linux. L'installation des moteurs a échoué avant les tests navigateur : `ubuntu-latest` sélectionnait Ubuntu 26.04, non pris en charge par Playwright 1.57.0. Le job navigateur est fixé sur `ubuntu-24.04` pour conserver la version Playwright de référence et relancer cette validation.
