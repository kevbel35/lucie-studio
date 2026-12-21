# Performances de référence — phase 1

Mesures du 11 décembre 2026, code de production `48b67e8`, sans optimisation de l'application. Machine Windows x64, AMD Ryzen 7 2700, Node v24.22.1, Chromium 158.0.8127.108, Playwright 1.57.0. Navigateur sans interface, viewport 390 × 844, lancement avec rendu logiciel (`--disable-gpu --in-process-gpu`). Ce n'est pas une émulation des performances d'un iPhone.

## Sélection et enregistrement dans le navigateur

Fixture : `icon-192.png`, 192 × 192, 801 octets, six photos par article. Les images sont volontairement minuscules ; ces mesures décrivent le nombre de records/éléments DOM et la logique de sauvegarde, pas le décodage haute résolution ni l'appareil photo physique.

| Articles enregistrés consécutivement | Temps cumulé | Dernier article |
| --- | ---: | ---: |
| 10 | 1 206 ms | 116 ms |
| 30 | 3 809 ms | 136 ms |
| 50 | 6 977 ms | 198 ms |
| 100 | 16 698 ms | 216 ms |

Les temps incluent l'orchestration Playwright, l'import de six fichiers, les miniatures, la sauvegarde IndexedDB et l'attente de réactivation du bouton. Les paliers sont mesurés dans une même série de 100 demandes, pas dans trois sessions neuves. Après rechargement, les 100 demandes et 600 éléments miniature sont présents.

| Action sur 100 demandes | Échantillons (ms) | Médiane | Maximum observé |
| --- | --- | ---: | ---: |
| Tout désélectionner | 5,4 ; 1,2 ; 1,3 ; 4,4 ; 1,3 | 1,3 ms | 5,4 ms |
| Tout sélectionner | 2,2 ; 1,2 ; 1,3 ; 1,4 ; 1,2 | 1,3 ms | 2,2 ms |

Mesure interne avec `performance.now`, du clic jusqu'à la mutation du compteur après sauvegarde. Cinq répétitions par action ; pas assez pour établir un p95 fiable. Les interceptions des accès IndexedDB observent **zéro lecture de record original** et **zéro réécriture de record photo**. La première ligne conserve son identité DOM. Le code actuel possède donc déjà une sélection efficace sur cette fixture.

Rapport brut : [chromium-scale-baseline.json](chromium-scale-baseline.json). Reproduction : `node tests/scale-browser.cjs` avec les prérequis du [plan de tests](TEST_PLAN.md).

## Sérialisation des originaux

Fixture Node : six Blobs binaires distincts de 1 Mio par article. Les octets sont synthétiques, sans JPEG valide ; aucun décodage d'image ou IndexedDB réel. Chaque article est traité successivement, puis libéré ; le programme ne conserve pas toute une file de 300 Mio en mémoire.

Mesure : `packData → structuredClone → unpackData`, avec un échauffement préalable. Les vérifications de tous les octets et la création des fixtures sont hors du temps par article, mais incluses dans le temps total.

| Articles × 6 Mio | Médiane par article | p95 par article | Total avec fixtures et contrôles | Pic RSS échantillonné du processus |
| --- | ---: | ---: | ---: | ---: |
| 10 | 9,53 ms | 15,27 ms | 743,83 ms | 177,17 Mio |
| 30 | 9,80 ms | 16,47 ms | 2 267,79 ms | 173,49 Mio |
| 50 | 9,91 ms | 16,42 ms | 3 893,64 ms | 183,71 Mio |

Le RSS englobe le moteur Node et le ramasse-miettes ; il est échantillonné entre articles et n'est ni un pic absolu ni la mémoire native des images d'un navigateur. Le p95 utilise le rang supérieur et reste exploratoire, surtout pour dix échantillons. Ne pas extrapoler ces chiffres à Safari.

## Travail synchrone ZIP

Le CRC32 existant, exécuté dans un contexte VM Node sur 24 Mio, prend **428,68 ms de médiane** (cinq mesures : 436,97 ; 428,02 ; 428,68 ; 427,92 ; 429,28 ms). Cela démontre du travail CPU synchrone substantiel, mais la VM n'est pas un profilage du moteur JavaScript de l'iPhone. La fabrication du ZIP entier et la mémoire des gros lots restent à mesurer dans le navigateur. Cette boucle est un candidat à un Worker, après sécurisation du stockage.

Rapport brut : [node-performance-baseline.json](node-performance-baseline.json). Reproduction : `node tests/performance.cjs` ; sortie locale `.test-performance.json`.

## Protocole avant/après pour les prochaines phases

Conserver la même machine, navigateur, mode de lancement et fixture pour une comparaison de ces rapports. Faire une exécution d'échauffement puis cinq séries indépendantes, archiver les données brutes et identifier le commit. Changer de moteur ou utiliser l'accélération matérielle impose une nouvelle référence.

Sur iPhone physique, relever modèle, version iOS, mode Safari/PWA, espace libre, température, état de batterie et réseau. Utiliser uniquement des photos de test : JPEG/PNG/HEIC, 12 et 48 Mpx selon l'appareil, 1–12 Mio, originales et retouchées, puis répéter les séries 10/30/50, la sélection de 100 demandes et l'envoi simulé 30×6. Mesurer délai jusqu'à l'enregistrement durable, retour à la capture, latence de sélection, tâches longues, volume disque, erreurs de lecture, progression après verrouillage et mémoire si l'outillage le permet.

Objectifs à vérifier, pas résultats actuels : sélection p95 sous 100 ms avec zéro lecture d'original ; aucun succès avant commit ; aucun cliché perdu lors du passage suivant ; mémoire qui ne croît pas avec tous les originaux de la file ; reprise sans doublon. Le budget capture haute résolution sera fixé à partir de la mesure de l'appareil cible.

Il n'y a pas de mesure « après optimisation » dans cette phase : le code de production est inchangé.
