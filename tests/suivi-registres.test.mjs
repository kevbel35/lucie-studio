import test from 'node:test';
import assert from 'node:assert/strict';
import {RANGES, parseStock, dayOf, share, freeNumber, badNumber, missing} from '../studio/suivi-data.mjs';
import {createQueue, gesture, overlay, writable} from '../studio/suivi-ecriture.mjs';
import {TABS, newCredit, newExpense, newParcel, newPurchase, newRestock, notRestockable} from '../studio/suivi-registres.mjs';
import fixture from './helpers/suivi-fixture.cjs';
const {HEADER, article, blank, balance, fakeSheet} = fixture, today = dayOf(), clone = structuredClone;
function phone(rows) {
  const p = {sheet: fakeSheet([...rows, blank(), blank(), blank(), blank()]), saved: '[]', calls: [], fail: () => null};
  const pass = async (name, run) => {p.calls.push(name); const f = p.fail(name, p.calls.length); if (f === 'before') throw Error('réseau'); const out = run(); if (f === 'after') throw Error('réseau'); return out;};
  const read = (ranges = RANGES) => p.sheet.read(ranges).map((r, i) => /republier/.test(ranges[i]) ? {values: [[14, 'jours', '', 'eBay', 14]]} : /Bilan/.test(ranges[i]) ? {values: balance()} : r);
  p.open = () => createQueue({load: () => JSON.parse(p.saved), save: list => {p.saved = JSON.stringify(list); return true;}, readSheet: (id, ranges) => pass('read', () => read(ranges)), writeSheet: (id, data) => pass('write', () => p.sheet.write(clone(data))), received: ranges => {assert.equal(ranges.length, RANGES.length); parseStock(ranges);}});
  p.queue = p.open(); p.stock = () => parseStock(read()); p.row = n => p.stock().rows.find(r => r.n === n); p.seen = n => overlay(p.stock(), p.queue.pending('s')).rows.find(r => r.n === n);
  p.send = async (...ops) => {p.queue.add(ops); await p.queue.flush('s'); return ops.map(o => p.queue.get(o.id));}; p.undo = async op => {const u = p.queue.undo(op.id); await p.queue.flush('s'); return p.queue.get(u.id);};
  p.tab = name => p.sheet.tabs[name].lines; p.all = () => clone([p.sheet.lines, p.sheet.tabs]); return p;
}
const filled = lines => lines.filter(l => l.some(v => v !== '' && v !== undefined));
const boost = (more = {}) => newExpense({amount: 1.5, type: 'Boost', day: today, pay: 'Solde Vinted', article: 1, note: '', ...more}, 's');
const buy = (n, more = {}) => newPurchase({n, cat: 'Haut', name: 'pull ' + n, bought: today, place: 'Brocante', cost: 2.5, pay: 'Espèces', ...more}, 's');
const parcel = (p, numbers, total) => {const rows = numbers.map(n => p.row(n)); return newParcel(rows, share(total, rows.map(r => r.price)), {day: today - 1, site: 'Vinted'}, 's');};

test('shares always add up to the total, to the cent', () => {
  assert.deepEqual(share(10, [1, 1, 1]), [3.34, 3.33, 3.33]); assert.deepEqual(share(26, [1, 1, 1, 1]), [6.5, 6.5, 6.5, 6.5]); assert.deepEqual(share(36, [20, 25]), [16, 20]); assert.deepEqual(share(1, [0, 0]), [.5, .5]);
  for (let i = 1; i < 400; i++) {const total = i * 7 / 100, parts = share(total, [3, 7.5, 12.99, i]); assert.equal(Math.round(parts.reduce((s, x) => s + x, 0) * 100), Math.round(total * 100)); assert.ok(parts.every(x => x >= 0));}
});

test('the next number looks at the sheet and the phone, and never fills a hole', () => {
  const p = phone([article(1, 'ligne'), article(2, 'ligne'), article(5, 'ligne')]), stock = p.stock();
  assert.equal(freeNumber(stock), 6); assert.equal(freeNumber(stock, [6, 7]), 8); assert.equal(freeNumber(stock, [3, 98000]), 6, 'A typing mistake on the phone does not move the numbers');
  assert.match(badNumber(stock, 3), /ne doit pas être réutilisé/); assert.match(badNumber(stock, 5), /déjà pris/); assert.match(badNumber(stock, 6, [6]), /déjà pris/); assert.equal(badNumber(stock, 6), ''); assert.match(badNumber(stock, NaN), /numéro/);
});

test('purchases fill the lines the sheet keeps ready, in one request, and can be undone', async () => {
  const p = phone([article(1, 'ligne')]), start = p.all(), ops = [buy(2), buy(3, {cost: 0, pay: 'Mixte : solde Vinted + carte', wallet: 0, card: 0}), buy(4, {size: 'M'})]; p.queue.add(ops);
  assert.deepEqual([p.seen(3).state, p.seen(3).sync, p.seen(4).size], ['preparer', 'attente', 'M'], 'Shown at once'); await p.queue.flush('s');
  assert.equal(p.sheet.writes.length, 1); assert.deepEqual([2, 3, 4].map(n => [p.row(n).row, p.row(n).name, p.row(n).cost, p.row(n).bought, p.row(n).state]), [[10, 'pull 2', 2.5, today, 'preparer'], [11, 'pull 3', 0, today, 'preparer'], [12, 'pull 4', 2.5, today, 'preparer']]);
  for (const op of ops) assert.equal((await p.undo(op)).state, 'fait'); assert.deepEqual(p.all(), start);
  const [again] = await p.send(buy(2)); p.sheet.write([{range: "'Ventes'!O10", values: [[9]]}]); assert.match((await p.undo(again)).message, /complété depuis/); assert.equal(p.row(2).price, 9);
});

test('a number taken meanwhile is refused, then another one is given', async () => {
  const p = phone([article(1, 'ligne'), article(2, 'ligne')]), [op] = await p.send(buy(2)); assert.deepEqual([op.state, op.taken], ['refus', true]); assert.match(op.message, /déjà pris/); assert.throws(() => p.queue.retry(op.id), /Ce numéro est pris/);
  p.queue.renumber(op.id, 3); await p.queue.flush('s'); assert.equal(p.queue.get(op.id).state, 'fait'); assert.equal(p.row(3).name, 'pull 2');
  p.sheet.lines.splice(4); const [full] = await p.send(buy(9)); assert.match(full.message, /plus de ligne vide/);
});

test('an expense goes at the end, twice the same is allowed, and undo removes one', async () => {
  const p = phone([article(1, 'ligne')]), start = p.all(), [one, two] = await p.send(boost(), boost()); assert.deepEqual([one.state, two.state], ['fait', 'fait']);
  assert.deepEqual(p.tab('Dépenses').slice(2), [[today, 'Vinted', 'Boost', 1.5, 'Solde Vinted', '', 1, 'Boost — article 1'], [today, 'Vinted', 'Boost', 1.5, 'Solde Vinted', '', 1, 'Boost — article 1']]);
  await p.undo(two); assert.equal(filled(p.tab('Dépenses')).length, 3); await p.undo(one); assert.deepEqual(filled(p.tab('Dépenses')), start[1]['Dépenses'].lines);
});

test('a parcel: number reserved, prices split, then paid with its reconciliation line, then undone', async () => {
  const p = phone([article(1, 'ligne', {'Prix annoncé (€)': 20}), article(2, 'pret', {'Prix annoncé (€)': 25}), article(3, 'ligne')]), start = p.all(), [op] = await p.send(parcel(p, [2, 1], 36));
  assert.equal(op.code, 'L002'); assert.deepEqual([1, 2].map(n => [p.row(n).sale, p.row(n).lot, p.row(n).state, p.row(n).soldAt]), [[16, 'L002', 'encaisser', today - 1], [20, 'L002', 'encaisser', today - 1]]); assert.deepEqual(p.tab('Registre lots')[2].slice(0, 5), [2, '1 2', 'Vinted', today - 1, 'Ouvert']);
  const rows = [1, 2].map(p.row), [paid] = await p.send(newCredit(rows, 'L002', today, 's')); assert.equal(paid.state, 'fait'); assert.deepEqual([1, 2].map(n => p.row(n).state), ['encaisse', 'encaisse']);
  const line = p.tab('Rapprochement')[2]; assert.deepEqual([...line.slice(0, 5), ...line.slice(8)], [today, 'Vinted', '', '1 2', 36, today, 'L002 • 2 articles']); assert.equal(p.tab('Registre lots')[2][4], 'Encaissé');
  assert.equal(p.queue.canUndo(op.id), false, 'The payment first'); assert.equal((await p.undo(paid)).state, 'fait'); assert.deepEqual([1, 2].map(n => p.row(n).state), ['encaisser', 'encaisser']); assert.equal(p.tab('Registre lots')[2][4], 'Ouvert');
  assert.equal((await p.undo(p.queue.get(op.id))).state, 'fait'); assert.deepEqual(p.sheet.lines, start[0]); assert.deepEqual(p.tab('Registre lots')[2].slice(0, 5), [2, '', 'Vinted', today - 1, 'Retiré']);
  const [next] = await p.send(parcel(p, [1, 3], 10)); assert.equal(next.code, 'L003', 'A number is never given twice');
});

test('a parcel is refused as soon as one article does not fit, without writing anything', async () => {
  for (const [change, said] of [[{'Vendu': true}, /déjà noté vendu/], [{'N° de lot': 'L001'}, /déjà partie du lot/], [{'Retour / annulation': 'Retour prévu'}, /retour/]]) {
    const p = phone([article(1, 'ligne'), article(2, 'ligne')]), op = parcel(p, [1, 2], 20); for (const [k, v] of Object.entries(change)) p.sheet.number(2)[HEADER.indexOf(k)] = v;
    const [r] = await p.send(op); assert.equal(r.state, 'refus'); assert.match(r.message, said); assert.deepEqual(p.sheet.writes, []);
  }
  for (const [change, said] of [[p => {p.tab('Registre lots')[2][4] = 'Archivé';}, /registre/], [p => {p.sheet.number(2)[HEADER.indexOf('Retour / annulation')] = 'Retour prévu';}, /retour/], [p => {p.tab('Rapprochement').push([today, 'Vinted', '', '1 2', 20, '', '', '', '', 'L002']);}, /déjà dans Rapprochement/], [p => {p.sheet.number(1)[HEADER.indexOf('Date de vente')] = today - 9;}, /même date/]]) {
    const p = phone([article(1, 'ligne'), article(2, 'ligne')]); await p.send(parcel(p, [1, 2], 20)); const op = newCredit([1, 2].map(p.row), 'L002', today, 's'); change(p); p.sheet.writes = []; const [r] = await p.send(op); assert.match(r.message, said); assert.deepEqual(p.sheet.writes, []);
  }
});

test('a return, step by step, then back in stock with the same number', async () => {
  const p = phone([article(1, 'encaisse', {'Notes / lien': 'colis'}), article(2, 'encaisser')]), step = async (n, values) => (await p.send(gesture('retour', p.row(n), values, {sheet: 's'})))[0];
  await step(1, {back: 'Retour prévu'}); assert.equal(p.row(1).state, 'retour'); assert.match(notRestockable(p.row(1)), /remboursement/); await step(1, {back: 'Retour reçu'}); assert.match((await step(1, {back: 'Retour reçu', refund: 11, day: today})).message, /dépasse/);
  p.queue.drop(p.queue.pending('s')[0].id); await step(1, {back: 'Retour reçu', refund: 10, day: today}); assert.equal(notRestockable(p.row(1)), '');
  const sold = p.row(1), [op] = await p.send(newRestock(sold, false, 's')); assert.equal(op.state, 'fait'); assert.deepEqual([p.row(1).state, p.row(1).n, p.row(1).sale, p.row(1).vinted, p.row(1).first, p.row(1).back], ['preparer', 1, undefined, undefined, today - 5, 'Aucun']);
  const line = p.tab('Historique transactions')[2]; assert.deepEqual([...line.slice(0, 8), line[9]], [1, 'pull 1', 10, today - 3, today - 1, 10, today, 'Remboursement intégral • Vinted • Retour reçu • colis', 3]); assert.equal(line[8], '', 'The formula of the sheet is left alone'); assert.equal(p.queue.canUndo(op.id), false);
  // Never paid: nothing to refund, and the sheet is told so.
  assert.match((await step(2, {back: 'Retour reçu', refund: 5, day: today})).message, /pas encaissée/); p.queue.drop(p.queue.pending('s')[0].id); await step(2, {back: 'Vente annulée'}); await p.send(newRestock(p.row(2), true, 's')); assert.deepEqual([p.row(2).state, p.row(2).vinted], ['ligne', true]); assert.equal(p.tab('Historique transactions')[3][8], 'Non encaissée'); assert.match(p.tab('Historique transactions')[3][7], /^Sans encaissement • Vinted • Vente annulée/);
});

test('back in stock: refused when the sale changed, was archived, or its parcel is still to be paid', async () => {
  const p = phone([article(1, 'encaisser', {'Retour / annulation': 'Vente annulée'})]), op = newRestock(p.row(1), false, 's'); p.sheet.number(1)[HEADER.indexOf('Prix de vente (€)')] = 9; assert.match((await p.send(op))[0].message, /a changé/); assert.deepEqual(p.sheet.writes, []);
  const q = phone([article(1, 'encaisser', {'Retour / annulation': 'Vente annulée'})]); q.tab('Historique transactions').push([1, 'pull 1', 10, today - 3, '', '', '', '', '', 3, '', '']); assert.match((await q.send(newRestock(q.row(1), false, 's')))[0].message, /déjà dans Historique/);
  const s = phone([article(1, 'ligne'), article(2, 'ligne')]); await s.send(parcel(s, [1, 2], 20)); await s.send(gesture('retour', s.row(1), {back: 'Vente annulée'}, {sheet: 's'})); assert.match((await s.send(newRestock(s.row(1), false, 's')))[0].message, /autres articles du lot L002/);
});

test('a cut at any moment never creates twice, for every kind', async () => {
  const sold = {'Retour / annulation': 'Vente annulée'}, kinds = {
    achat: () => buy(9), depense: () => boost(), lot: p => parcel(p, [1, 2], 20), stock: p => newRestock(p.row(3), false, 's')
  };
  for (const [kind, make] of Object.entries(kinds)) for (const [call, when] of [['read', 'before'], ['write', 'before'], ['write', 'after'], ['last', 'before']]) {
    const p = phone([article(1, 'ligne'), article(2, 'ligne'), article(3, 'encaisser', sold)]), op = make(p); let cut = true; p.fail = (name, i) => cut && (call === 'last' ? i === 3 : name === call) ? (cut = false, when) : null;
    p.queue.add([op]); await assert.rejects(p.queue.flush('s'), /réseau/); p.queue = p.open(); await p.queue.flush('s'); const id = kind + ' ' + call + ' ' + when;
    assert.equal(p.queue.get(op.id).state, 'fait', id); assert.equal(p.sheet.writes.length, 1, id); assert.equal(filled(p.tab('Dépenses')).length, kind === 'depense' ? 3 : 2, id); assert.equal(p.stock().rows.length, kind === 'achat' ? 4 : 3, id); assert.equal(filled(p.tab('Registre lots')).length, kind === 'lot' ? 3 : 2, id); assert.equal(filled(p.tab('Historique transactions')).length, kind === 'stock' ? 3 : 2, id);
  }
  for (const when of ['before', 'after']) {
    const p = phone([article(1, 'ligne'), article(2, 'ligne')]); await p.send(parcel(p, [1, 2], 20)); const op = newCredit([1, 2].map(p.row), 'L002', today, 's'); let cut = true; p.sheet.writes = []; p.fail = name => name === 'write' && cut ? (cut = false, when) : null; p.queue.add([op]); await assert.rejects(p.queue.flush('s')); p.queue = p.open(); await p.queue.flush('s');
    assert.equal(p.queue.get(op.id).state, 'fait'); assert.equal(p.sheet.writes.length, 1); assert.equal(filled(p.tab('Rapprochement')).length, 3);
  }
});

test('a changed title in any tab stops everything, and only typed columns are ever written', async () => {
  const p = phone([article(1, 'ligne')]); p.tab('Dépenses')[0][3] = 'Montant'; p.queue.add([boost()]); await assert.rejects(p.queue.flush('s'), /Dépenses ont changé/); assert.deepEqual(p.sheet.writes, []);
  for (const kind of ['fiche', 'retour', 'achat', 'vente']) for (const k of ['net', 'profit', 'status', 'check']) assert.ok(!writable(kind).includes(k)); assert.ok(!writable('fiche').includes('n')); assert.deepEqual(Object.keys(TABS), ['registre', 'credits', 'historique', 'depenses']);
});

test('a record to complete: only what is missing, and it leaves the list at once', async () => {
  const p = phone([article(1, 'preparer', {'Taille': '', 'Contrôle': 'À vérifier : Taille · Encaissement incohérent'})]), r = p.row(1); assert.deepEqual(missing(r), {fields: [{label: 'Taille', keys: ['size']}], other: ['Encaissement incohérent']});
  const op = {...gesture('fiche', r, {size: '42'}, {sheet: 's'}), fixed: ['Taille']}; p.queue.add([op]); assert.equal(p.seen(1).check, 'À vérifier : Encaissement incohérent'); await p.queue.flush('s'); assert.equal(p.sheet.cell(1, 'Taille'), '42'); assert.equal(p.sheet.writes[0].length, 1); await p.undo(op); assert.equal(p.sheet.cell(1, 'Taille'), '');
});
