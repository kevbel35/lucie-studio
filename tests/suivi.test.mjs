import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStock, counts, pick, tasks, monthTotals, matches, age, profitOf, toReview, dayOf} from '../studio/suivi-data.mjs';
import fixture from './helpers/suivi-fixture.cjs';
const {HEADER, article, answer, balance} = fixture, today = dayOf();
const read = (rows, options) => parseStock(answer(rows, options).valueRanges);
const numbers = rows => rows.map(r => r.n);

test('each status of the sheet becomes one list, and empty rows are ignored', () => {
  const empty = HEADER.map(() => ''), stock = read([article(1, 'preparer'), article(2, 'pret'), article(3, 'ligne'), article(4, 'encaisser'), article(5, 'encaisse'), article(6, 'retour'), empty, article(7, 'ligne', {Statut: 'Autre chose'})]);
  assert.deepEqual(counts(stock), {tous: 7, preparer: 1, pret: 1, ligne: 1, encaisser: 1, encaisse: 1, retour: 1, revoir: 0, completer: 1});
  assert.equal(stock.rows.at(-1).row, 16, 'The real row of the sheet, after an empty one');
});

test('columns are found by title: a moved column is followed, a renamed one stops the reading and is named', () => {
  const move = line => [...line.slice(3), ...line.slice(0, 3)], moved = answer([article(8, 'encaisser')]);
  moved.valueRanges[0].values = moved.valueRanges[0].values.map(move);
  const [r] = parseStock(moved.valueRanges).rows; assert.deepEqual([r.n, r.name, r.sale, r.state], [8, 'pull 8', 10, 'encaisser']);
  const renamed = answer([article(8, 'ligne')]); renamed.valueRanges[0].values[0] = HEADER.map(h => h === 'Statut' ? 'Etat final' : h);
  assert.throws(() => parseStock(renamed.valueRanges), /introuvable dans Ventes : Statut/);
  assert.throws(() => parseStock([{values: []}]), /incomplète/);
});

test('returns never count as money to come', () => {
  const t = tasks(read([article(1, 'encaisser', {'Date de vente': today - 25, 'Net reçu (€)': 17.5}), article(2, 'encaisser'), article(3, 'retour')]));
  assert.deepEqual(t.encaisser, {count: 2, total: 27.5, oldest: 25}); assert.deepEqual(t.retour, {count: 1, numbers: [3]});
});

test('listings to review follow the delay written in the sheet, platform by platform', () => {
  const rows = [article(1, 'ligne', {'Date publication Vinted': today - 14}), article(2, 'ligne', {'Date publication Vinted': today - 13}), article(3, 'ligne', {'En ligne sur Vinted': false, 'En ligne sur eBay': true, 'Date publication eBay': today - 20})];
  const at = delays => {const s = read(rows, {delays}); return s.rows.filter(r => toReview(r, s.delay)).map(r => r.n);};
  assert.deepEqual(at([14, 'jours', '', 'eBay', 30]), [1]); assert.deepEqual(at([10, 'jours', '', 'eBay', 14]), [1, 2, 3]); assert.deepEqual(at(['', '', '', '', '']), [1, 3], '14 days by default');
});

test('search: number, accents, brand and size as a whole word', () => {
  const stock = read([article(42, 'ligne', {Marque: 'Schöffel', Taille: 'L'}), article(7, 'ligne', {'Article / lot': 'Jean côtelé', Taille: '42'}), article(420, 'ligne', {Marque: 'Marque L’été', Taille: 'M'})]);
  const found = query => numbers(pick(stock, {query}));
  assert.deepEqual(found('schoff'), [42]); assert.deepEqual(found('COTELE'), [7]); assert.deepEqual(found('m'), [420], 'M is a size, not every word with an m');
  assert.deepEqual(found('42'), [42, 420, 7], 'The exact number first, then the others, then the size'); assert.deepEqual(found('jean 42'), [7]); assert.deepEqual(found('jean 43'), []);
  assert.equal(matches(stock.rows[0], '  '), true);
});

test('order: waiting money oldest first, otherwise the latest number', () => {
  const stock = read([article(1, 'encaisser', {'Date de vente': today - 2}), article(2, 'encaisser', {'Date de vente': today - 9}), article(3, 'encaisser', {'Date de vente': '', 'Prix de vente (€)': 50})]);
  assert.deepEqual(numbers(pick(stock, {list: 'encaisser'})), [2, 1, 3]); assert.deepEqual(numbers(pick(stock)), [3, 2, 1]); assert.deepEqual(numbers(pick(stock, {sort: 'prix'}))[0], 3);
});

test('text dates and amounts, missing prices and a duplicated number', () => {
  const [a, b] = read([article(9, 'ligne', {'Prix annoncé (€)': '12,50 €', 'Date publication Vinted': '01/12/2026'}), article(9, 'preparer', {'Prix annoncé (€)': ''})]).rows;
  assert.equal(a.price, 12.5); assert.equal(profitOf(a), 9.5); assert.equal(age(a, Date.UTC(2026, 11, 11) / 864e5 + 25569), 10); assert.equal(profitOf(b), null);
  assert.equal(a.twice && b.twice, true);
});

test('month totals come from the sheet, never from another year', () => {
  const december = new Date(2026, 11, 23), stock = read([], {totals: balance(december, 250, 199.5)});
  assert.deepEqual(monthTotals(stock, december), {net: 250, margin: 199.5}); assert.equal(monthTotals(stock, new Date(2027, 0, 2)), null);
  assert.equal(monthTotals(read([], {totals: []}), december), null);
});
