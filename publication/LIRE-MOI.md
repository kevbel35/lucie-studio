# Lucie 0.8 — Chrome

## À faire aujourd’hui
- Liste calculée depuis l’onglet Ventes, en lecture seule : retours à suivre, lignes à corriger, ventes à encaisser, brouillons prêts et invendus. Un article vendu, bloqué ou en retour n’est jamais proposé à la remise en ligne.
- Le délai des invendus reprend celui de l’onglet « À republier » (30 jours s’il est absent). Il se change dans « Mes réglages », comme la marge minimum (3 €) et le délai d’encaissement (14 jours).
- Prix conseillé : 10 % de moins, puis 20 % après deux délais, jamais sous prix d’achat + marge minimum. Lucie ne change aucun prix.
- « Fait » masque la ligne tant que le suivi ne change pas ; « +7 jours » la reporte. Les deux se récupèrent dans « Lignes masquées ou reportées ».
- Avant d’ouvrir une nouvelle annonce, Lucie rappelle la dernière mise en ligne et prévient si elle est récente ou si l’ancienne annonce paraît encore en ligne.
- Sans connexion, la dernière liste reste affichée avec sa date. « Fiche » relit toujours le suivi.

## Mise à jour
1. Sauvegarder les fiches de l’ancienne Lucie avec « Tout exporter ».
2. Fermer le panneau. Extraire cette archive **dans le dossier existant de l’extension**, remplacer les fichiers du même nom. Ne pas désinstaller : conserver le chemin, l’identifiant et le stockage local.
3. Ouvrir `chrome://extensions` et recharger Lucie. Accepter la nouvelle permission d’accès à sheets.googleapis.com si demandée.
4. Activer **Google Sheets API** dans le même projet Google Cloud que Google Drive API : https://console.cloud.google.com/apis/library/sheets.googleapis.com . Sélectionner le projet Lucie existant. Ne pas recréer le client OAuth si l’adresse de retour n’a pas changé.
5. Reconnecter Google Drive dans Lucie. Cliquer sur « Synchroniser le stock », puis « Importer tout le stock » ou choisir une seule fiche.

## Stock et anciens dossiers
- Lecture du tableau Suivi Achat-revente, onglets Ventes et Archive finalisation (colonne Finalisée), et du dossier Article Vinted. Exclusion des numéros vendus, finalisés, avec un retour non terminé, ou dont la ligne est incohérente (non vendu mais prix, date, encaissement ou remboursement encore rempli). La liste « Articles bloqués » donne la raison de chacun. Pour remettre un article en stock après un retour : décocher Vendu, vider prix, dates et montants, mettre Retour / annulation sur « Aucun ». Aucun changement dans le tableau ou Drive.
- Les fiches existantes sont conservées. Pour un dossier sans annonce.json, Lucie utilise les textes du dossier en priorité, puis l’archive des republications du 6 décembre, puis les données du suivi. Le résultat est provisoire et exige une vérification manuelle des photos, mesures et défauts avant transfert. L’ordre proposé des photos repose sur leurs noms, pas sur une analyse visuelle.
- Les photos doivent respecter les limites existantes : 20 images JPG/PNG/WebP, 12 Mo par image et 24 Mo au total par fiche. Les erreurs sont signalées ; l’import peut être arrêté et relancé sans écraser les fiches locales.
- Le stock est vérifié de nouveau avant le transfert d’une fiche importée par le stock. Reconnecter Google si nécessaire.
- Le brouillon texte est conservé localement après une courte pause de saisie ; utiliser Enregistrer pour conserver les modifications de photos. Sauvegardes par lots si nécessaire. L’historique est local et enregistre uniquement les publications que tu confirmes dans Lucie.
- Aucune publication, suppression ou sauvegarde de brouillon sur Vinted n’est déclenchée automatiquement. Aucun appel IA. L’extension n’écrit pas de nouveaux JSON dans Drive : elle convertit les anciens dossiers lors de l’import local.

## Vérification
43 tests automatisés locaux réussis. Le test interactif Chromium n’a pas pu être exécuté à cause d’une restriction de l’environnement de test. Connexion Google réelle et transfert Vinted connecté non vérifiés. Vérifier d’abord un seul article avant un import complet.

## Documentation précédente (référence)

# Lucie 0.6 — Chrome

## Interface 0.6
- Parcours visuel Récupérer → Préparer → Transférer.
- Réglages Google et imports secondaires repliés ; numéro d’article mis en avant.
- Bouton corbeille dans chaque champ texte modifiable, y compris recherche, numéro et description. Il vide le champ à l’écran et remet le curseur dedans. Il ne supprime aucune fiche ni fichier ; les règles d’enregistrement existantes restent applicables.
- Copier l’adresse de retour Google en un clic (en cas de refus du presse-papiers, sélection du champ et Ctrl+C).
- Contrastes renforcés, boutons et champs plus lisibles, adaptation aux panneaux étroits, navigation clavier et réduction des animations selon les préférences système.
- Aucune permission supplémentaire.

## Nouveautés 0.5 conservées
- Recherche par numéro dans les sous-dossiers directs de ton dossier photos. Les numéros 69 et 169 restent distincts ; en cas de doublon, tu choisis le dossier. Le dossier principal est modifiable et mémorisé.
- Connexion Drive 0.4 conservée, mêmes permissions de lecture, aucun appel IA. La recherche liste les noms des sous-dossiers du parent choisi ; elle ne parcourt pas tout Drive. Les photos ne sont téléchargées qu’au clic Récupérer.
- Tentative de sélection des détails par libellé exact dans les menus visibles de Vinted. Les choix absents ou ambigus restent à compléter. Le remplissage de catégorie exige un chemin explicite dans annonce.json, par exemple `"category_path": ["Femmes", "Vêtements", "Manteaux"]`. Une simple catégorie Manteaux ne suffit pas à déduire le genre.
- Rapport après transfert : titre, description, prix, détails et nombre d’aperçus photo chargés. Un formulaire incomplet garde le statut À préparer. Des photos déjà présentes sont conservées et signalées comme non vérifiées.

## Mise à jour
1. Dans l’ancienne Lucie, exporte une sauvegarde complète.
2. Décompresse cette archive dans le dossier d’installation de Lucie.
3. Ouvre `chrome://extensions`, active le Mode développeur puis clique Recharger sur Lucie. Pour une première installation, clique Charger l’extension non empaquetée et sélectionne le dossier contenant manifest.json.
4. Ferme puis rouvre le panneau Lucie. Conserve le même dossier d’installation pour préserver l’identifiant Chrome et sa base locale. La configuration OAuth précédente est conservée ; reconnecte Drive à l’ouverture du panneau.
5. Cherche un numéro, récupère sa fiche, ouvre une nouvelle annonce puis clique Préremplir. Lis le contrôle du transfert et termine les champs signalés.

Les aperçus chargés ne prouvent pas que Vinted a terminé l’envoi côté serveur : attends aussi la fin de son indicateur d’envoi. Vérifie personnellement la catégorie, les photos et le colis avant de sauvegarder un brouillon ou publier. Lucie ne clique sur aucun de ces boutons et ne supprime aucune annonce. Elle ne modifie ni Drive ni ton suivi Sheets.

## Validation et limites
36 tests automatiques locaux couvrent notamment les imports, OAuth simulé, pagination, recherche exacte, doublons, conservation des photos existantes, refus d’écraser sans accord et détection d’un prix différent. Le code distribué est utilisé par les tests du formulaire.
La connexion Google réelle et les menus Vinted en session connectée n’ont pas été testés pour cette version. Les sélecteurs peuvent changer : un menu non reconnu reste manuel et le rapport l’indique. Aucun contournement de limitation de Vinted et aucune garantie contre une restriction de compte.

## Offres aux favoris

« Lire mes favoris Vinted » prépare une offre par favori. Rien ne part sans ta validation, sur le PC ou l’iPhone.

- « Envoyer sur Vinted » ouvre la conversation, vérifie la personne, l’annonce et le prix, puis envoie l’offre une seule fois. Le message choisi dans le menu part juste après.
- La case « Envoyer sans autre clic » (désactivée au départ) fait partir seules les offres validées ensuite. Lucie doit être ouverte dans Chrome sur le PC.
- Limites : 4 personnes par jour, entre 8 h et 22 h, accord valable 2 heures. Une offre « à vérifier » n’est jamais renvoyée.
- Les conditions de Vinted interdisent les robots externes : cet envoi comporte un risque pour ton compte.
