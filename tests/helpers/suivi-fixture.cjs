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
  // What the phone really sends: cells by the number of their tab. A text written empty is refused here, because Google would lose the format of the cell.
  const names = ['Ventes', ...Object.keys(tabs)], letters = i => {let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s;};
  sheet.properties = () => ({sheets: names.map((title, i) => ({properties: {title, sheetId: 100 + i}}))});
  sheet.update = requests => sheet.write(requests.map(({updateCells: {start, rows, fields}}) => {
    const v = rows[0].values[0].userEnteredValue || {stringValue: null}, [kind, value] = Object.entries(v)[0]; if (fields !== 'userEnteredValue' || rows.length !== 1 || rows[0].values.length !== 1 || value === '' || value !== null && typeof value + 'Value' !== kind.replace('bool', 'boolean')) throw Error('Unexpected cell: ' + JSON.stringify(rows));
    return {range: `'${names[start.sheetId - 100]}'!${letters(start.columnIndex)}${start.rowIndex + 1}`, values: [[value ?? '']]};
  }));
  sheet.compute(); return sheet;
}
// « Bilan mensuel » and « Déclarations trimestrielles » of an invented sheet, added up here without the code of the app.
function books(sheet, year = new Date().getFullYear()) {
  const at = name => HEADER.indexOf(name), sales = sheet.lines.slice(1).filter(l => l[at('Article / lot')]), past = sheet.tabs['Historique transactions'].lines.slice(1), spent = sheet.tabs['Dépenses'].lines.slice(1);
  const sum = (rows, value, date, from, to, keep = () => true) => Math.round(rows.filter(l => typeof l[date] === 'number' && l[date] >= from && l[date] < to && keep(l)).reduce((s, l) => s + (Number(l[value]) || 0), 0) * 100) / 100;
  const start = m => dayOf(new Date(year, m, 1)), round = v => Math.round(v * 100) / 100, add = lines => lines.reduce((s, l) => s.map((v, i) => round(v + l[i])), Array(10).fill(0));
  const months = Array.from({length: 12}, (_, m) => {
    const a = start(m), b = start(m + 1), income = sum(sales, at('Prix de vente (€)'), at('Date d’encaissement'), a, b) + sum(past, 2, 4, a, b), refunds = sum(sales, at('Montant remboursé (€)'), at('Date de remboursement'), a, b) + sum(past, 5, 6, a, b);
    const cost = sum(sales, at('Coût d’achat (€)'), at('Date d’encaissement'), a, b), bought = sum(sales, at('Coût d’achat (€)'), at('Date d’achat'), a, b), all = sum(spent, 3, 0, a, b), ads = sum(spent, 3, 0, a, b, l => ['Boost', 'Vitrine', 'Publicité'].includes(l[2])), net = income - refunds;
    return [income, refunds, net, cost, net - cost, bought, ads, all - ads, net - cost - all, net - bought - all].map(round);
  });
  const quarters = [0, 3, 6, 9].map(m => add(months.slice(m, m + 3))), head = balance()[4];
  const declared = quarters.map((q, i) => ['T' + (i + 1), start(i * 3), start(i * 3 + 3) - 1, q[0], q[1], round(q[0] - q[1]), '']);
  return {months, quarters, total: add(months),
    balance: [['Année', year], ['Montants'], ['Ventes'], [], head, ...months.map(m => ['mois', ...m]), ['Total annuel', ...add(months)], [], [], ['Récapitulatif trimestriel'], head, ...quarters.map((q, i) => ['T' + (i + 1), ...q]), ['Total annuel', ...add(months)]],
    declared: [['Année', year], ['Articles vendus sans encaissement', '', '', 1], ['Hors des recettes'], ['Trimestre', 'Du', 'Au', 'CA encaissé (€)', 'Remboursements liés (€)', 'Solde après remboursements (€)', 'Vérification'], ...declared, [], ['Total annuel encaissé'], ['Encaissements sans prix de vente', '', '', 0]]};
}
// The empty lines the sheet keeps ready below the last article.
const blank = () => row({});
module.exports = {blank, books, fakeSheet, HEADER, article, answer, balance, dayOf};
