import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStock, dayOf, locate} from '../studio/suivi-data.mjs';
import {cellRequests, WRITABLE, SALES, gesture, examine, cells, letters, overlay, createQueue} from '../studio/suivi-ecriture.mjs';
import fixture from './helpers/suivi-fixture.cjs';
const {HEADER, article, answer, fakeSheet} = fixture, today = dayOf();
const all = sheet => structuredClone(answer(sheet.lines.slice(1)).valueRanges).map((r, i) => i ? r : {values: structuredClone(sheet.lines)});
// A phone in front of a fake sheet. « fail » simulates the network, call by call.
function phone(rows) {
  const p = {sheet: fakeSheet(rows), saved: '[]', calls: [], fail: () => null, received: 0};
  const pass = async (name, run) => {p.calls.push(name); const f = p.fail(name, p.calls.length); if (f === 'before') throw Object.assign(Error('réseau'), {network: true}); const out = run(); if (f === 'after') throw Object.assign(Error('réseau'), {network: true}); if (f instanceof Error) throw f; return out;};
  p.open = () => createQueue({load: () => JSON.parse(p.saved), save: list => {if (p.full) return false; p.saved = JSON.stringify(list); return true;},
    readSheet: (id, ranges) => pass('read', () => ranges ? p.sheet.read(ranges) : all(p.sheet)), writeSheet: (id, data) => pass('write', () => p.sheet.write(data)), received: () => {p.received++;}});
  p.queue = p.open(); p.row = n => parseStock(all(p.sheet)).rows.find(r => r.n === n);
  p.note = (kind, n, values) => {const op = gesture(kind, p.row(n), values, {sheet: 's'}); p.queue.add([op]); return op;};
  return p;
}
const sale = {price: 17.5, day: today, site: 'Vinted'};

test('a sale fills only its cells, with real dates and numbers, and is confirmed by reading again', async () => {
  const p = phone([article(1, 'ligne'), article(2, 'ligne')]), op = p.note('vente', 2, sale); await p.queue.flush('s');
  assert.deepEqual(p.sheet.writes, [[{range: "'Ventes'!T10", values: [[true]]}, {range: "'Ventes'!U10", values: [['Vinted']]}, {range: "'Ventes'!V10", values: [[today]]}, {range: "'Ventes'!W10", values: [[17.5]]}]]);
  assert.deepEqual(p.calls, ['read', 'write', 'read']); assert.equal(p.queue.get(op.id).state, 'fait'); assert.equal(p.received, 1);
  assert.deepEqual([p.row(2).state, p.row(2).profit, p.row(1).state], ['encaisser', 14.5, 'ligne']);
});

test('every gesture gives the state the sheet calculates, and the phone shows the same one at once', async () => {
  const p = phone([article(1, 'pret', {'Prix annoncé (€)': ''}), article(2, 'encaisser'), article(3, 'ligne'), article(4, 'ligne')]);
  p.note('ligne', 1, {where: 'vinted', day: today - 1, price: 9.9}); p.note('encaissement', 2, {day: today}); p.note('retrait', 3, {where: ['vinted']}); p.note('prix', 4, {price: 8});
  const before = overlay(parseStock(all(p.sheet)), p.queue.pending('s')).rows.map(r => [r.n, r.state, r.price, r.online, r.sync]); await p.queue.flush('s');
  const after = parseStock(all(p.sheet)).rows; assert.deepEqual(after.map(r => [r.n, r.state, r.price, r.online, 'attente']), before);
  assert.deepEqual(after.map(r => r.state), ['ligne', 'encaisse', 'preparer', 'ligne']); assert.deepEqual([after[0].first, after[0].onVinted, after[3].price], [today - 1, today - 1, 8]);
  assert.equal(p.sheet.writes.length, 1, 'Four articles, one request');
});

test('formulas can never be written, whatever the gesture asks', () => {
  const at = locate([HEADER]), titles = WRITABLE.map(k => HEADER[at[k]]);
  for (const name of ['En ligne', 'Net reçu (€)', 'Bénéfice (€)', 'Statut', 'Contrôle', 'Numéro', 'Retour / annulation']) assert.ok(!titles.includes(name), name);
  for (const k of ['net', 'profit', 'status', 'check', 'n', 'inconnu']) assert.throws(() => cells({set: {[k]: 1}}, 9, at), /interdite/);
  assert.deepEqual([0, 25, 26, 34, 35].map(letters), ['A', 'Z', 'AA', 'AI', 'AJ']); assert.match(SALES, /AI2000$/);
});

test('a row moved while typing and a moved column are followed by their number and title', async () => {
  const p = phone([article(1, 'ligne'), article(2, 'ligne')]); p.note('vente', 2, sale);
  p.sheet.lines.splice(1, 0, article(9, 'preparer')); p.sheet.lines.reverse(); p.sheet.lines.unshift(p.sheet.lines.pop()); await p.queue.flush('s');
  assert.equal(p.sheet.cell(2, 'Prix de vente (€)'), 17.5); assert.equal(p.sheet.cell(1, 'Vendu'), false);
  const lines = [HEADER, article(5, 'ligne')].map(l => [...l.slice(4), ...l.slice(0, 4)]), at = locate(lines);
  assert.equal(cells({set: {sale: 3}}, 9, at)[0].range, "'Ventes'!" + letters(HEADER.indexOf('Prix de vente (€)') - 4) + '9');
});

test('a renamed column, a missing or double number stops everything, without writing', async () => {
  const p = phone([article(1, 'ligne'), article(2, 'ligne')]), op = p.note('vente', 2, sale);
  p.sheet.lines[0] = HEADER.map(h => h === 'Vendu' ? 'Parti' : h); await assert.rejects(p.queue.flush('s'), /introuvable dans Ventes : Vendu/); assert.equal(p.queue.get(op.id).state, 'attente');
  p.sheet.lines[0] = HEADER.slice(); p.sheet.lines.push(article(2, 'preparer')); await p.queue.flush('s'); assert.match(p.queue.get(op.id).message, /deux lignes/);
  p.sheet.lines.splice(2, 2); p.queue.retry(op.id); await p.queue.flush('s'); assert.match(p.queue.get(op.id).message, /plus dans le tableau/); assert.deepEqual(p.sheet.writes, []);
});

test('a sheet changed meanwhile is never overwritten without a choice', async () => {
  const p = phone([article(1, 'ligne')]), op = p.note('prix', 1, {price: 9}); p.sheet.write([{range: "'Ventes'!O9", values: [[15]]}]); p.sheet.writes = []; await p.queue.flush('s');
  assert.equal(p.queue.get(op.id).state, 'conflit'); assert.deepEqual(p.queue.get(op.id).diff, [{k: 'price', sheet: 15, seen: 12, mine: 9}]); assert.deepEqual(p.sheet.writes, []);
  p.queue.retry(op.id, true); await p.queue.flush('s'); assert.equal(p.sheet.cell(1, 'Prix annoncé (€)'), 9);
  const q = phone([article(1, 'ligne')]), other = q.note('prix', 1, {price: 9}); q.sheet.number(1)[HEADER.indexOf('Prix annoncé (€)')] = '12 à 15'; await q.queue.flush('s');
  assert.equal(q.queue.get(other.id).diff[0].sheet, '12 à 15', 'Unreadable text is shown, not replaced'); q.queue.drop(other.id); assert.equal(q.queue.pending('s').length, 0);
});

test('returns, lots, paid sales and wrong dates stay the business of the sheet', async () => {
  const cases = [['encaissement', article(1, 'encaisser'), {'N° de lot': 'L003'}, /lot L003/], ['encaissement', article(1, 'encaisser'), {'Retour / annulation': 'Retour prévu'}, /retour/i], ['vente', article(1, 'ligne'), {'Vendu': true, 'Date d’encaissement': today}, /déjà encaissée/], ['prix', article(1, 'ligne'), {'Vendu': true}, /vendu/], ['encaissement', article(1, 'encaisser'), {'Vendu': false}, /pas notée/], ['encaissement', article(1, 'encaisser'), {'Date de vente': today + 1}, /avant la date/]];
  for (const [kind, line, change, said] of cases) {
    const p = phone([line]), op = p.note(kind, 1, {vente: sale, encaissement: {day: today}, prix: {price: 5}}[kind]);
    for (const [name, v] of Object.entries(change)) p.sheet.number(1)[HEADER.indexOf(name)] = v;
    await p.queue.flush('s'); assert.equal(p.queue.get(op.id).state, 'refus'); assert.match(p.queue.get(op.id).message, said); assert.deepEqual(p.sheet.writes, []);
  }
});

test('a cut at any moment never writes twice and never loses the gesture', async () => {
  for (const [name, when, writes] of [['read', 'before', 0], ['write', 'before', 0], ['write', 'after', 1]]) {
    const p = phone([article(1, 'ligne')]), op = p.note('vente', 1, sale); let cut = true; p.fail = call => call === name && cut ? (cut = false, when) : null;
    await assert.rejects(p.queue.flush('s'), /réseau/); assert.equal(p.sheet.writes.length, writes); assert.equal(p.queue.get(op.id).state, 'attente');
    // The app is closed, then opened again.
    p.queue = p.open(); await p.queue.flush('s'); assert.equal(p.sheet.writes.length, 1, name + ' ' + when); assert.equal(p.queue.get(op.id).state, 'fait');
    p.queue.undo(op.id); await p.queue.flush('s'); assert.deepEqual([p.sheet.cell(1, 'Vendu'), p.sheet.cell(1, 'Prix de vente (€)'), p.row(1).state], [false, '', 'ligne']);
  }
  const p = phone([article(1, 'ligne')]), op = p.note('vente', 1, sale); p.fail = (name, i) => i === 3 ? 'before' : null; await assert.rejects(p.queue.flush('s')); assert.equal(p.queue.canUndo(op.id), false, 'Its fate is unknown');
  await p.queue.flush('s'); assert.equal(p.sheet.writes.length, 1); assert.equal(p.queue.canUndo(op.id), true);
});

test('a double tap sends one request, and a gesture noted during a sending follows it', async () => {
  const p = phone([article(1, 'ligne')]); p.note('vente', 1, sale); const first = p.queue.flush('s'), second = p.queue.flush('s'); assert.equal(first, second);
  const sold = {...p.row(1), sold: true, sale: 17.5, soldAt: today, site: 'Vinted'}; p.queue.add([gesture('encaissement', sold, {day: today}, {sheet: 's'})]);
  await first; assert.equal(p.sheet.writes.length, 2); assert.equal(p.row(1).state, 'encaisse');
});

test('undo puts back the exact former cells, only for the last gesture, and never over a later change', async () => {
  const p = phone([article(1, 'pret', {'Prix annoncé (€)': '12,00 €'})]), first = p.note('ligne', 1, {where: 'vinted', day: today}), line = structuredClone(p.sheet.number(1)); await p.queue.flush('s');
  const price = p.note('prix', 1, {price: 10}); await p.queue.flush('s'); assert.equal(p.queue.canUndo(first.id), false); assert.throws(() => p.queue.undo(first.id), /ne peut plus/);
  p.queue.undo(price.id); await p.queue.flush('s'); assert.equal(p.sheet.cell(1, 'Prix annoncé (€)'), '12,00 €'); assert.equal(p.queue.canUndo(price.id), false, 'Undone once');
  const q = phone([structuredClone(line)]), op = q.note('ligne', 1, {where: 'vinted', day: today}); await q.queue.flush('s'); q.queue.undo(op.id); await q.queue.flush('s'); assert.deepEqual(q.sheet.number(1), line);
  const s = phone([article(1, 'ligne')]), sold = s.note('vente', 1, sale); await s.queue.flush('s'); s.sheet.number(1)[HEADER.indexOf('Date d’encaissement')] = today; const undo = s.queue.undo(sold.id); await s.queue.flush('s');
  assert.equal(s.queue.get(undo.id).state, 'conflit'); assert.equal(s.sheet.cell(1, 'Vendu'), true);
});

test('noted offline: cancelled without touching the sheet, or sent in order', async () => {
  const p = phone([article(1, 'ligne')]), op = p.note('vente', 1, sale); assert.equal(p.queue.undo(op.id), null); await p.queue.flush('s'); assert.deepEqual(p.calls, []);
  p.full = true; assert.throws(() => p.note('vente', 1, sale), /Plus de place/); p.full = false; assert.equal(p.queue.pending('s').length, 0);
  p.note('vente', 1, sale); await p.queue.flush('autre'); assert.deepEqual(p.calls, [], 'Another sheet never receives it');
});

test('a value missing after writing is reported, never announced as saved', async () => {
  const p = phone([article(1, 'ligne')]), op = p.note('vente', 1, sale); p.sheet.write = () => {}; await p.queue.flush('s'); assert.equal(p.queue.get(op.id).state, 'refus'); assert.match(p.queue.get(op.id).message, /ligne 9/);
  const q = phone([article(1, 'ligne')]), no = q.note('vente', 1, sale); q.fail = name => name === 'write' ? Object.assign(Error('Google a refusé'), {refused: true}) : null; q.sheet.write = () => {}; await assert.rejects(q.queue.flush('s')); assert.equal(q.queue.get(no.id).state, 'refus');
  assert.equal(examine(no, all(q.sheet)[0].values).result, 'ecrire');
});

test('unticked then ticked again: a new publication today, the first date kept, and undo restores the former one', async () => {
  const p = phone([article(1, 'ligne', {'Date publication Vinted': today - 40, 'Date de mise en ligne': today - 90})]);
  p.note('retrait', 1, {where: ['vinted']}); await p.queue.flush('s'); assert.deepEqual([p.row(1).state, p.row(1).onVinted], ['preparer', today - 40]);
  const op = p.note('republication', 1, {where: 'vinted', day: today}); await p.queue.flush('s');
  assert.deepEqual([p.row(1).state, p.row(1).onVinted, p.row(1).first], ['ligne', today, today - 90]);
  p.queue.undo(op.id); await p.queue.flush('s'); assert.deepEqual([!!p.row(1).vinted, p.row(1).onVinted], [false, today - 40]);
  // Republished without unticking first, and both boxes in a row without network: only the last state counts.
  p.note('retrait', 1, {where: ['vinted']});
  p.note('republication', 1, {where: 'vinted', day: today}); await p.queue.flush('s'); assert.deepEqual([p.row(1).state, p.row(1).onVinted], ['ligne', today]);
});

test('an emptied cell is sent without a value, never as an empty text', () => {
  const sent = cellRequests([{range: "'Ventes'!T9", values: [[false]]}, {range: "'Ventes'!AA9", values: [['']]}, {range: "'Dépenses'!A8:D8", values: [[46000, '', null, '32x32']]}], {Ventes: 7, 'Dépenses': 0}).map(r => r.updateCells);
  assert.deepEqual(sent.map(c => [c.start.sheetId, c.start.rowIndex, c.start.columnIndex, c.rows[0].values[0]]), [[7, 8, 19, {userEnteredValue: {boolValue: false}}], [7, 8, 26, {}], [0, 7, 0, {userEnteredValue: {numberValue: 46000}}], [0, 7, 1, {}], [0, 7, 3, {userEnteredValue: {stringValue: '32x32'}}]]);
  assert.ok(sent.every(c => c.fields === 'userEnteredValue')); assert.throws(() => cellRequests([{range: "'Absent'!A1", values: [[1]]}], {Ventes: 7}), /Onglet introuvable/);
});

test('a cancellation given up, then asked again, is sent once and never turns in circles', async () => {
  const again = async heal => {
    const p = phone([article(1, 'ligne')]), op = p.note('prix', 1, {price: 9}); await p.queue.flush('s');
    p.queue.undo(op.id); p.sheet.write([{range: "'Ventes'!O9", values: [[15]]}]); await p.queue.flush('s'); assert.equal(p.queue.get(op.id + '-a').state, 'conflit'); p.queue.drop(op.id + '-a');
    p.sheet.write([{range: "'Ventes'!O9", values: [[9]]}]); const given = JSON.parse(p.saved).find(o => o.id === op.id + '-a'); p.queue.undo(op.id);
    assert.equal(JSON.parse(p.saved).filter(o => o.id === op.id + '-a').length, 1);
    // A phone already caught in the loop by the former version recovers.
    if (heal) p.saved = JSON.stringify([given, ...JSON.parse(p.saved)]);
    p.calls = []; p.fail = (name, i) => i > 12 ? Error('Loop') : null; await p.queue.flush('s');
    assert.equal(p.sheet.cell(1, 'Prix annoncé (€)'), 12); assert.equal(p.queue.pending('s').length, 0);
  };
  await again(false); await again(true);
});
