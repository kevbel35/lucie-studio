## Changement

Décrire le problème, le comportement obtenu et les applications concernées.

## Vérification

- [ ] `node scripts/test.mjs`
- [ ] `node scripts/browser.cjs` si capture, import, interface, stockage ou chemins modifiés
- [ ] `node tests/extension-install.cjs` si paquet ou manifeste modifié
- [ ] WebKit / iPhone si pertinent ; consigner les vérifications non exécutées
- [ ] `node scripts/check.mjs` : miroirs Pages à jour et extension autonome
- [ ] Aucun changement involontaire d'URL PWA, d'ID d'extension, de permissions OAuth ou de stockage
- [ ] Roadmap et documentation actualisées

Les défauts TODO hérités de l'audit ne sont pas des validations réussies. Aucun déploiement sans validation distincte.
