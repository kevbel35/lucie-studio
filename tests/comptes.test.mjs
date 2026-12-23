// The accounts: totals read from the sheet, lines that add up to them, the file, what sells and what sleeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import {RANGES, dayOf, lastDay, monthTotals, parseStock, quarterDue, quarterName} from '../studio/suivi-data.mjs';
import {DETAILS, bounds, compare, csv, earnings, fileName, lineBefore, lineOf, movements, parseDetails, sleeping} from '../studio/comptes-data.mjs';
import fixture from './helpers/suivi-fixture.cjs';
const {article, balance, blank, books, fakeSheet} = fixture, on = (m, d) => dayOf(new Date(2026, m - 1, d));
function shop(rows, change) {
  const sheet = fakeSheet([...rows, blank()]); change?.(sheet); const b = books(sheet, 2026), values = ranges => ranges.map((r, i) => /republier/.test(r) ? {values: [[14, '', '', '', 14]]} : /Bilan/.test(r) ? {values: b.balance} : /Déclarations/.test(r) ? {values: b.declared} : sheet.read(ranges)[i]);
  return {sheet, b, stock: parseStock(values(RANGES)), details: parseDetails(values(DETAILS)), values};
}
const rows = () => [article(1, 'encaisse', {'Date d’encaissement': on(11, 30), 'Prix de vente (€)': 10.1, 'Date d’achat': on(10, 1), 'Coût d’achat (€)': 3.33}), article(2, 'encaisse', {'Date d’encaissement': on(12, 1), 'Prix de vente (€)': 20.2, 'Date d’achat': on(12, 1)}),
  article(3, 'retour', {'Date d’encaissement': on(12, 3), 'Montant remboursé (€)': 5, 'Date de remboursement': on(12, 31), 'Date d’achat': on(11, 5)}), article(4, 'encaisser', {'Date d’achat': on(11, 5)}), article(5, 'ligne', {'Date d’achat': on(12, 31)})];
const spend = sheet => sheet.tabs['Dépenses'].lines.push([on(12, 2), 'Vinted', 'Emballages', 4.5, 'Espèces', '', '', '=Enveloppes; petites']);

test('month, quarter and year are the lines of the sheet, and an older copy still opens the home screen', () => {
  const {stock, b} = shop(rows(), spend), line = p => lineOf(stock.balance, p), order = m => [m[2], m[8], m[0], m[1], m[3], m[4], m[5], m[6], m[7], m[9]];
  assert.deepEqual(line({view: 'mois', month: 11}), order(b.months[11])); assert.deepEqual(line({view: 'trimestre', month: 10}), order(b.quarters[3])); assert.deepEqual(line({view: 'annee', month: 0}), order(b.total));
  assert.deepEqual(lineBefore(stock.balance, {view: 'mois', month: 11}), order(b.months[10])); assert.equal(lineBefore(stock.balance, {view: 'mois', month: 0}), null); assert.equal(lineBefore(stock.balance, {view: 'trimestre', month: 11}), null, 'Nothing happened in summer');
  assert.deepEqual(monthTotals({balance: {year: 2026, months: Array(12).fill([5, 2])}}, new Date(2026, 3, 1)), {net: 5, margin: 2});
  const short = parseStock([{values: [fixture.HEADER]}, {}, {values: balance(new Date(2026, 11, 2))}]); assert.equal(lineOf(short.balance, {view: 'annee'}).every(v => v === null), true, 'A total that is not found is unknown, never zero');
});

test('the lines of every period add up to the sheet, to the cent, first and last day included', () => {
  const {stock, details} = shop(rows(), spend);
  for (const p of [...Array.from({length: 12}, (_, month) => ({view: 'mois', month})), ...[0, 3, 6, 9].map(month => ({view: 'trimestre', month})), {view: 'annee', month: 0}]) {
    const checks = compare(movements(stock.rows, details, bounds({year: 2026, ...p})), lineOf(stock.balance, p)); assert.ok(checks.every(c => c.ok), JSON.stringify([p, checks]));
  }
  const december = movements(stock.rows, details, bounds({year: 2026, view: 'mois', month: 11})); assert.deepEqual(december.map(l => [l.kind, l.n, l.amount]), [['recette', 2, 20.2], ['achat', 2, 3], ['depense', '', 4.5], ['recette', 3, 10], ['remboursement', 3, 5], ['achat', 5, 3]]);
  assert.deepEqual(bounds({year: 2026, view: 'mois', month: 1}), [on(2, 1), on(2, 28)]); assert.deepEqual(bounds({year: 2026, view: 'trimestre', month: 11}), [on(10, 1), on(12, 31)]);
});

test('a line the sheet does not count is reported, not hidden', () => {
  const {stock, details} = shop(rows(), s => {s.number(2)[fixture.HEADER.indexOf('Date d’encaissement')] = '05/12/2026';}), checks = compare(movements(stock.rows, details, bounds({year: 2026, view: 'mois', month: 11})), lineOf(stock.balance, {view: 'mois', month: 11}));
  assert.deepEqual(checks.filter(c => !c.ok).map(c => [c.kind, c.total, c.expected]), [['recette', 30.2, 10]]);
});

test('archived sales count, and only them', () => {
  const {stock, details} = shop(rows(), s => {const h = s.tabs['Historique transactions'].lines; h.push([902, 'archivé', 8, on(12, 1), on(12, 4), 8, on(12, 9), '', 'Archivée', 1, 0, 'Complet']);});
  const p = {view: 'mois', month: 11}, lines = movements(stock.rows, details, bounds({year: 2026, ...p})); assert.equal(lines.filter(l => l.n === '902').length, 2); assert.ok(compare(lines, lineOf(stock.balance, p)).every(c => c.ok));
  const raw = shop(rows()).values(DETAILS); raw[2].values.push([903, 'à part', 8, on(12, 1), on(12, 4), '', '', '', 'Ancienne', 1, 7, '']); assert.equal(parseDetails(raw).past.some(p => p.n === '903'), false);
});

test('the declaration: amounts of the sheet, a renamed column stops everything', () => {
  const {details, values} = shop(rows(), spend); assert.equal(details.declared.year, 2026); assert.deepEqual(details.declared.quarters[3], [40.3, 5, 35.3]); assert.equal(details.declared.priceless, 0);
  const raw = values(DETAILS); raw[0].values[3][3] = 'CA'; assert.throws(() => parseDetails(raw), /CA encaissé \(€\)/); assert.throws(() => parseDetails([]), /incomplète/);
});

test('the reminder: from the first day after the quarter to two weeks after its last day', () => {
  const at = (y, m, d) => {const q = quarterDue(new Date(y, m - 1, d)); return q && [q.year, q.quarter, q.end.getMonth() + 1, q.end.getDate()];};
  assert.deepEqual(at(2027, 1, 1), [2026, 4, 1, 31]); assert.deepEqual(at(2027, 2, 15), [2026, 4, 1, 31]); assert.equal(at(2027, 2, 16), null); assert.equal(at(2026, 12, 31), null);
  assert.deepEqual(at(2027, 4, 1), [2027, 1, 4, 30]); assert.deepEqual(at(2027, 7, 31), [2027, 2, 7, 31]); assert.deepEqual(at(2027, 10, 3), [2027, 3, 10, 31]); assert.equal(lastDay(2026, 4).getFullYear(), 2027); assert.equal(quarterName(1), '1er trimestre');
});

test('the file: French numbers, accents, and no text taken for a formula', () => {
  const {stock, details} = shop(rows(), spend), text = csv(movements(stock.rows, details, bounds({year: 2026, view: 'mois', month: 11}))), lines = text.split('\r\n');
  assert.ok(text.startsWith('\ufeffDate;Type;N° article;')); assert.equal(lines[1], '01/12/2026;Recette;2;Exemple · pull 2;Vinted;;;20,20;'); assert.equal(lines[3], `02/12/2026;Dépense;;"'=Enveloppes; petites";Vinted;Espèces;Emballages;;4,50`); assert.equal(lines.at(-1), '');
  assert.deepEqual([['mois', 1], ['trimestre', 11], ['annee', 5]].map(([view, month]) => fileName({year: 2026, view, month})), ['Lucie-comptes-2026-02.csv', 'Lucie-comptes-2026-T4.csv', 'Lucie-comptes-2026.csv']);
});

test('what earns: nothing is concluded under five sales, returns are left out', () => {
  const sold = (n, brand, price, wait) => article(n, 'encaisse', {'Marque': brand, 'Prix de vente (€)': price, 'Date de vente': on(12, 20), 'Date publication Vinted': on(12, 20) - wait});
  const {stock} = shop([...[1, 2, 3, 4, 5].map(n => sold(n, n % 2 ? 'Zara' : 'ZARA', 10 + n, n)), ...[6, 7, 8, 9].map(n => sold(n, 'Rare', 99, 1)), article(10, 'retour', {'Marque': 'Rare'}), article(11, 'encaisser', {'Marque': ''})]), e = earnings(stock.rows, 'brand');
  assert.deepEqual(e.shown, [{name: 'Zara', count: 5, total: 50, average: 10, days: 3}]); assert.equal(e.few, 2); assert.equal(e.count, 10); assert.equal(e.total, 50 + 4 * 96 + 7);
});

test('what sleeps: oldest first, with the money it cost', () => {
  const t = dayOf(), {stock} = shop([article(1, 'ligne', {'Date publication Vinted': t - 20}), article(2, 'ligne', {'Date publication Vinted': t - 50}), article(3, 'ligne'), article(4, 'pret'), article(5, 'preparer', {'Coût d’achat (€)': 1.5}), article(6, 'encaisser')]), s = sleeping(stock.rows, stock.delay);
  assert.deepEqual([s.stock, s.never, s.old.count, s.old.cost, s.old.rows.map(r => r.n)], [{count: 5, cost: 13.5}, {count: 2, cost: 4.5}, 2, 6, [2, 1]]);
});
