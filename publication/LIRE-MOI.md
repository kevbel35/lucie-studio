# Lucie 1.0 — Chrome

Trois onglets : **À faire**, **Articles** et **Offres**. La roue dentée ouvre les réglages : Google, liaison avec l’iPhone, apparence, stock complet, sauvegardes et imports.

## Du numéro au formulaire
1. Onglet Articles : tape un numéro, une marque ou un titre. La même case cherche dans Lucie et dans ton suivi.
2. « Ouvrir » sur un numéro affiche sa fiche, ou va la chercher dans Drive. Un article vendu ou bloqué n’est pas récupéré.
3. La fiche montre la photo, le titre, le prix, la vente et ce qui manque.
4. « Remplir Vinted » relit ton suivi, ouvre une nouvelle annonce si besoin et remplit tout ce qu’il peut. Sans Google, il refuse : la vérification « déjà vendu ? » est obligatoire.
5. Lucie liste ce qu’il te reste à faire. Un choix introuvable dans Vinted n’arrête plus les champs suivants. **Tu relis et tu publies toi-même.**

Les actions rares (copier, exporter, récupérer à nouveau, effacer) sont dans le menu « … » de la fiche.

## Republier en un appui
- Dans la fiche de l’article, sur l’iPhone ou ici, touche « Republier ». Sur l’iPhone, tu peux aussi changer le prix.
- Le PC doit être allumé, avec Lucie ouverte dans Chrome, connectée à Google et à ton compte Vinted. Sinon, la demande attend 12 heures. Des onglets Vinted s’ouvrent et se ferment seuls.
- Lucie lit l’ancienne annonce, remplit un nouveau formulaire, clique « Sauvegarder le brouillon », puis relit ce brouillon. Texte et photos viennent de ta fiche ; catégorie, marque, taille, couleur et matière viennent de l’ancienne annonce. Sans fiche, tout est copié de l’ancienne.
- L’ancienne annonce est supprimée seulement si le titre, la description, le prix et le nombre de photos du brouillon sont justes. Ses vues, favoris et discussions disparaissent avec elle. Au moindre doute, ou si elle est réservée, elle reste en ligne et Lucie te dit pourquoi.
- Lucie ne touche jamais « Ajouter » : tu relis et tu publies. Touche ensuite « C’est publié » sur l’iPhone pour dater le suivi.
- 20 republications par jour au plus, 2 minutes entre deux. Une republication interrompue n’est jamais reprise seule.
- Les conditions de Vinted interdisent les outils automatiques externes : le risque pour le compte existe, même à petite dose.

## Varier le texte avant de republier
- Sur la fiche, « Varier un peu le texte » change quelques tournures : début de phrase, façon de dire l’état ou la taille, renvoi aux photos, phrase d’envoi. Ce qui a changé est en couleur. « Autre version » en propose une autre, « Remettre le texte d’avant » annule.
- Taille, marque, état, défauts, matière, mesures et mots-dièse sont comparés avant et après : au moindre écart, la description d’origine est gardée. Dans le titre, seul le mot « taille » peut apparaître ou disparaître.
- Aucune IA, aucun envoi : tout se fait dans Chrome. Le texte varié est gardé dans la fiche de Lucie quand tu remplis Vinted ; `annonce.json` dans Drive ne change pas.
- Cela évite de republier un texte identique. Ce n’est pas une garantie contre une baisse de visibilité sur Vinted.

## À faire
- Liste calculée depuis l’onglet Ventes, en lecture seule : retours à suivre, lignes à corriger, à encaisser, prêts à publier et annonces à revoir. Touche un article pour lire le détail et voir les autres actions.
- Le délai des annonces à revoir reprend celui de l’onglet « À republier » (30 jours s’il est absent). Il se change dans les réglages, comme la marge minimum (3 €) et le délai d’encaissement (14 jours).
- Prix conseillé : 10 % de moins, puis 20 % après deux délais, jamais sous prix d’achat + marge minimum. Lucie ne change aucun prix.
- En touchant l’article : « C’est fait » masque la ligne tant que le suivi ne change pas, « Reporter de 7 jours » la remet à plus tard.

## Suivi jusqu’à la vente sur l’iPhone
Quand l’iPhone est relié, l’extension lui envoie pour chaque article un numéro, une date et un mot : prêt (`annonce.json` est dans son dossier Drive), en ligne ou vendu (d’après ton suivi). Pour une offre, l’iPhone reçoit aussi les prix, le titre de l’annonce, la date du favori et le pseudo public de l’acheteur, jamais ses messages ; Lucie retire l’offre après une journée. Il faut republier une fois les règles Firebase (`relay/database.rules.json`) ; sans cela, les offres marchent toujours et le suivi reste vide.

## Mise à jour
1. Réglages → « Sauvegarder toutes les fiches ».
2. Remplacer les fichiers dans le **même** dossier d’installation. Ne pas désinstaller : le chemin garde l’identifiant et le stockage local.
3. Ouvrir `chrome://extensions` et recharger Lucie.

La base des fiches n’a pas changé de forme : revenir aux fichiers précédents reste possible. Les résumés et miniatures sont dans une base à part, recalculable.

## Stock et anciens dossiers
- Lecture du tableau Suivi Achat-revente, onglets Ventes et Archive finalisation (colonne Finalisée), et du dossier Article Vinted. Exclusion des numéros vendus, finalisés, avec un retour non terminé, ou dont la ligne est incohérente (non vendu mais prix, date, encaissement ou remboursement encore rempli). La liste « Articles bloqués » des réglages donne la raison de chacun. Pour remettre un article en stock après un retour : décocher Vendu, vider prix, dates et montants, mettre Retour / annulation sur « Aucun ». Aucun changement dans le tableau ou Drive.
- Les fiches existantes sont conservées. Pour un dossier sans annonce.json, Lucie utilise les textes du dossier en priorité, puis l’archive des republications du 6 décembre, puis les données du suivi. Le résultat est provisoire et exige une vérification manuelle des photos, mesures et défauts avant transfert. L’ordre proposé des photos repose sur leurs noms, pas sur une analyse visuelle.
- Les photos doivent respecter les limites existantes : 20 images JPG/PNG/WebP, 12 Mo par image et 24 Mo au total par fiche. Les erreurs sont signalées ; l’import peut être arrêté et relancé sans écraser les fiches locales.
- Le stock est vérifié de nouveau avant le transfert d’une fiche importée par le stock. Reconnecter Google si nécessaire.
- Le brouillon texte est conservé localement après une courte pause de saisie ; utiliser Enregistrer pour conserver les modifications de photos. Sauvegardes par lots si nécessaire. L’historique est local et enregistre uniquement les publications que tu confirmes dans Lucie.
- Aucune publication, suppression ou sauvegarde de brouillon sur Vinted n’est déclenchée automatiquement. Aucun appel IA. L’extension n’écrit pas de nouveaux JSON dans Drive : elle convertit les anciens dossiers lors de l’import local.

## Offres aux favoris

« Lire mes favoris » lit tes notifications, puis ouvre l’annonce de chaque favori pour y lire son prix, et prépare une offre par favori. Rien ne part sans ta validation, sur le PC ou l’iPhone.

- Depuis l’iPhone, onglet Offres, le même bouton demande la lecture au PC. Lucie doit y être ouverte dans Chrome, connectée à Google et à Vinted. Le PC attend 2 minutes entre deux lectures et refuse une demande de plus de 15 minutes. Il faut avoir republié les règles Firebase.
- Lucie lit aussi la page de tes annonces actives, au plus toutes les 30 minutes. Elle relie seule une annonce quand un article du suivi ressort nettement ; au moindre doute, elle affiche ⚠ et te laisse choisir. « Annonces reliées » permet d’annuler un lien.
- ⚠ signale aussi un article coché en ligne mais absent de Vinted, ou vendu dans le suivi mais encore en ligne. Ton suivi n’est jamais modifié.
- « Favoris sans offre » donne la raison de chacun : trop récent, vendu, même acheteur. Les favoris de plus de 3 jours ne sont pas repris.
- L’offre part du prix affiché sur Vinted, pas de celui du tableau ; ton tableau sert au coût d’achat et à savoir si l’article est encore en vente. Si les deux prix diffèrent, l’offre le signale. Prix illisible : pas d’offre. Prix changé depuis : l’offre est recalculée à la lecture suivante et doit être validée à nouveau.
- « Annonces à relier », sur l’iPhone ou le PC : choisis l’article du suivi qui correspond à l’annonce. Le lien est gardé sur le PC et l’offre est préparée aussitôt. Pour cela, l’iPhone reçoit le numéro, le nom et le prix des articles en vente.

- « Envoyer sur Vinted » ouvre la conversation, vérifie la personne, l’annonce et le prix, puis envoie l’offre une seule fois. Le message choisi dans le menu part juste après.
- Sur l’iPhone, « Envoyer » demande une confirmation, puis l’offre prend sa place dans la file du PC. Lucie doit rester ouverte dans Chrome. Le PC doit recevoir la demande dans les 15 minutes ; si l’envoi est bloqué, la raison s’affiche sur l’offre.
- Les offres partent une par une, 5 minutes au moins après la précédente. Chacune affiche son heure, et « Annuler » la retire de la file. La file survit à une fermeture de Lucie. À 22 h, ce qui reste ne part pas et redevient « à valider ».
- La case « Envoyer sans autre clic » (désactivée au départ) fait partir seules les offres validées ensuite. Lucie doit être ouverte dans Chrome sur le PC.
- Limites : 20 personnes par jour, entre 8 h et 22 h, accord valable 4 heures. Une offre reste proposée 30 jours ; après 4 heures sans envoi, une offre validée redevient « à valider ». Si l’offre a plus d’une heure, Lucie relit l’annonce avant l’envoi : prix changé, l’offre est recalculée et repasse par toi ; annonce republiée ou article vendu, l’offre est retirée. Une offre « à vérifier » n’est jamais renvoyée.
- Les conditions de Vinted interdisent les robots externes : cet envoi comporte un risque pour ton compte.
