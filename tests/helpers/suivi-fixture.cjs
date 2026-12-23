'use strict';
// Invented articles, laid out like the tracking sheet. No real figure of the shop belongs in this public repository.
const HEADER = ['Numéro','Catégorie','Marque','Article / lot','Taille','État','Date d’achat','Lieu d’achat','Coût d’achat (€)','Paiement de l’achat','Part solde Vinted (€)','Part carte bancaire (€)','Lavé','Brouillon prêt','Prix annoncé (€)','Date de mise en ligne','En ligne sur Vinted','En ligne sur eBay','En ligne','Vendu','Plateforme de vente','Date de vente','Prix de vente (€)','N° de lot','Date d’encaissement','Retour / annulation','Montant remboursé (€)','Date de remboursement','Net reçu (€)','Bénéfice (€)','Statut','Contrôle','Date publication Vinted','Date publication eBay','Notes / lien'];
const dayOf = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5 + 25569;
function row(values) {
  const line = HEADER.map(name => /^(Lavé|Brouillon prêt|En ligne|En ligne sur .+|Vendu)$/.test(name) ? false : '');
  for (const [name, value] of Object.entries(values)) {const at = HEADER.indexOf(name); if (at < 0) throw Error(name); line[at] = value;}
  return line;
}
function article(n, state, values = {}, today = dayOf(new Date())) {
  const base = {'Numéro': n, 'Catégorie': 'Haut', 'Marque': 'Exemple', 'Article / lot': 'pull ' + n, 'Taille': 'M', 'État': 'Bon état', 'Date d’achat': today - 40, 'Lieu d’achat': 'Brocante', 'Coût d’achat (€)': 3, 'Prix annoncé (€)': 12, 'Contrôle': 'Complet'};
  const online = {'En ligne sur Vinted': true, 'En ligne': true, 'Date de mise en ligne': today - 5, 'Date publication Vinted': today - 5};
  const sold = {...online, 'Vendu': true, 'Plateforme de vente': 'Vinted', 'Date de vente': today - 3, 'Prix de vente (€)': 10, 'Net reçu (€)': 10, 'Bénéfice (€)': 7};
  const parts = {preparer: {'Statut': 'À préparer'}, pret: {'Statut': 'À publier', 'Brouillon prêt': true}, ligne: {...online, 'Statut': 'En ligne'}, encaisser: {...sold, 'Statut': 'À encaisser'},
    encaisse: {...sold, 'Statut': 'Encaissée', 'Date d’encaissement': today - 1}, retour: {...sold, 'Statut': 'Retour / annulation', 'Retour / annulation': 'Retour prévu', 'Bénéfice (€)': 'En attente'}};
  return row({...base, ...parts[state], ...values});
}
function balance(date = new Date(), net = 100, margin = 80.4) {
  const months = Array.from({length: 12}, (_, i) => ['mois', 0, 0, i === date.getMonth() ? net : 0, 0, 0, 0, 0, 0, i === date.getMonth() ? margin : 0, 0]);
  return [['Année', date.getFullYear()], ['Montants'], ['Ventes'], [], ['Période','Ventes encaissées (€)','Remboursements (€)','Encaissements nets (€)','Coût vendu net des retours (€)','Marge des ventes (€)','Achats de stock (€)','Vitrine / publicité (€)','Autres frais (€)','Marge après frais (€)','Solde de trésorerie (€)'], ...months];
}
const answer = (rows, {delays = [14, 'jours', '', 'eBay', 14], totals = balance()} = {}) => ({valueRanges: [{values: [HEADER, ...rows]}, {values: [delays]}, {values: totals}]});
// A sheet that can be written: it applies the cells, then recalculates the columns of formulas the way the real one does.
function fakeSheet(rows) {
  const lines = [HEADER.slice(), ...rows], at = name => HEADER.indexOf(name), sheet = {lines, writes: [], number(n) {return lines.find((l, i) => i && l[at('Numéro')] === n);}, cell: (n, name) => sheet.number(n)[at(name)]};
  sheet.compute = () => {for (const l of lines.slice(1)) {
    if (!l[at('Article / lot')]) {l[at('En ligne')] = false; for (const k of ['Net reçu (€)', 'Bénéfice (€)', 'Statut', 'Contrôle']) l[at(k)] = ''; continue;}
    if (/^À vérifier : /.test(l[at('Contrôle')])) {const left = l[at('Contrôle')].slice(13).split(' · ').filter(k => !(l[at({Marque: 'Marque', Taille: 'Taille', État: 'État'}[k])])); l[at('Contrôle')] = left.length ? 'À vérifier : ' + left.join(' · ') : 'Complet';}
    const v = name => l[at(name)], back = v('Retour / annulation') && v('Retour / annulation') !== 'Aucun', price = v('Prix de vente (€)');
    l[at('En ligne')] = v('En ligne sur Vinted') === true || v('En ligne sur eBay') === true;
    l[at('Statut')] = back ? 'Retour / annulation' : v('Vendu') === true && typeof v('Date d’encaissement') === 'number' ? 'Encaissée' : v('Vendu') === true ? 'À encaisser' : l[at('En ligne')] ? 'En ligne' : v('Brouillon prêt') === true ? 'À publier' : 'À préparer';
    l[at('Net reçu (€)')] = price; l[at('Bénéfice (€)')] = price === '' ? '' : back ? 'En attente' : price - v('Coût d’achat (€)');
  }};
  // Invented registers, with the titles and the first line of the real tabs.
  const tabs = sheet.tabs = {
    'Registre lots': {top: 1, last: 5, lines: [['Numéro réservé','Articles','Plateforme','Jour de vente','État', 1], [1, '901 902', 'Vinted', 46000, 'Encaissé', 1]]},
    'Rapprochement': {top: 6, last: 10, lines: [['Date du crédit','Plateforme','Réf. paiement','N° des articles','Crédit (€)','Total ventes','Dates OK','Contrôle','Vérifié le','Notes'], [46003, 'Vinted', '', '901 902', 10, 10, '2 / 2', 'Validé', 46003, 'L001 • 2 articles']]},
    'Historique transactions': {top: 5, last: 12, lines: [['Numéro article','Article','Prix de vente (€)','Date de vente','Date d’encaissement','Montant remboursé (€)','Date de remboursement','Notes / justificatif','Comptabilisation','Coût d’achat (€)','Marge conservée (€)','Contrôle'], [901, 'ancien', 5, 46000, 46003, 5, 46010, 'Remboursement intégral', 'Archivée', 1, 0, 'Complet']]},
    'Dépenses': {top: 6, last: 8, lines: [['Date','Plateforme','Type','Montant payé (€)','Mode de paiement','Justificatif / notes','N° article','Description'], [46000, 'Vinted', 'Boost', 3, 'Solde Vinted', '', 1, 'Boost — article 1']]}
  };
  sheet.read = ranges => structuredClone(ranges.map(r => {const name = /^'(.+)'!/.exec(r)[1]; return {values: name === 'Ventes' ? lines : tabs[name]?.lines || []};}));
  const place = letters => {let c = 0; for (const x of letters) c = c * 26 + x.charCodeAt(0) - 64; return c;};
  sheet.write = data => {sheet.writes.push(data); for (const {range, values} of data) {
    const other = /^'(.+)'!([A-Z]+)(\d+)(?::([A-Z]+)\3)?$/.exec(range); if (!other) throw Error(range);
    if (other[1] !== 'Ventes') {
      const tab = tabs[other[1]], i = other[3] - tab.top, from = place(other[2]); if (!tab || i < 1 || values.length !== 1) throw Error('Write refused: ' + range); if (other[4] && place(other[4]) - from + 1 !== values[0].length) throw Error('Wrong width: ' + range);
      while (tab.lines.length <= i) tab.lines.push(Array(tab.last).fill('')); values[0].forEach((v, j) => {if (from + j > tab.last) throw Error('Outside: ' + range); tab.lines[i][from - 1 + j] = v;}); continue;
    }
    const [, letters, row] = /^'Ventes'!([A-Z]+)(\d+)$/.exec(range); let c = 0; for (const x of letters) c = c * 26 + x.charCodeAt(0) - 64;
    if (['En ligne', 'Net reçu (€)', 'Bénéfice (€)', 'Statut', 'Contrôle'].includes(HEADER[c - 1])) throw Error('Formula overwritten: ' + range);
    lines[row - 8][c - 1] = values[0][0];
  } sheet.compute();};
  sheet.compute(); return sheet;
}
// The empty lines the sheet keeps ready below the last article.
const blank = () => row({});
module.exports = {blank, fakeSheet, HEADER, article, answer, balance, dayOf};
