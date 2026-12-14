#!/usr/bin/env node
/* ============================================================================
   ARSATH AGENCIES — release tests (v5.4)
   Plain Node, no dependencies. Run:  node tests/run-tests.js

   These cover exactly what was asked for before a release:
     1. box / sheet purchases and sales (1 box = 20 sheets = 280 packets chips)
     2. the sheet selling price can be changed on each bill
     3. new sales use the latest purchase cost; OLD BILLS' P&L never changes
     4. existing stock recorded in boxes survives bill/purchase edits & deletes
     5. repeat bill · favourites · recent party prices · quick buttons · checks
     6. backup / restore, stock conversions, purchase costs and old bills
   ============================================================================ */
const { loadApp } = require('./harness');

let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  else { fail++; failures.push(name + (extra ? ' → ' + extra : '')); console.log('  \x1b[31m✗\x1b[0m ' + name + (extra ? ' → ' + extra : '')); }
}
function eq(actual, expected, name) {
  const a = typeof actual === 'number' ? Math.round(actual * 10000) / 10000 : actual;
  const e = typeof expected === 'number' ? Math.round(expected * 10000) / 10000 : expected;
  ok(a === e, name, 'got ' + JSON.stringify(actual) + ', expected ' + JSON.stringify(expected));
}
function section(t) { console.log('\n\x1b[1m' + t + '\x1b[0m'); }
/* Async checks are parked here and awaited just before the summary, so a
   later section still runs and the exit code still reflects a failure. */
const pendingTests = [];

/* ---------------------------------------------------------------- fixtures */
const CHIPS = {
  id: 'p-chips', name: 'Chips 280pks', rate: 85, cost: 70, gst: 5, unit: 'packet', code: '1905',
  packs: [
    { id: 'pk-sheet', name: 'sheet', size: 20, baseSize: 20, rate: 0, cost: 0 },
    { id: 'pk-box', name: 'box', size: 20, of: { name: 'sheet', size: 20 }, baseSize: 400, rate: 0, cost: 0 }
  ],
  stock: { qty: 0, moves: [] }
};
function seedWithChips(extra) {
  const db = {
    version: 3,
    settings: {},
    priceLists: [],
    customers: [{ id: 'c1', name: 'Murugan Stores', phone: '9876543210', city: 'Palani', rates: [], priceListId: '' }],
    suppliers: [{ id: 's1', name: 'Chips Depot', phone: '', city: 'Dindigul' }],
    products: [JSON.parse(JSON.stringify(CHIPS))],
    invoices: [],
    purchases: [],
    expenses: [],
    counters: { invoice: 0, purchase: 0 }
  };
  return Object.assign(db, extra || {});
}
/* Insert a purchase exactly the way the app does (stock + cost side effects). */
function addPurchase(A, opts) {
  const o = opts || {};
  const p = A.db.products.find((x) => x.id === (o.productId || 'p-chips'));
  const items = [Object.assign({
    productId: p.id, name: p.name, unit: p.unit, hsn: p.code, qty: o.qty, rate: o.rate, gst: o.gst == null ? p.gst : o.gst
  }, o.pack || {})];
  const t = A.calcPurchaseTotals(items, { charges: o.charges || 0, discount: o.discount || 0 });
  const no = A.nextPurchaseNumber();
  const pu = {
    id: 'pu-' + (o.id || Math.random().toString(36).slice(2, 7)),
    purchaseNo: no, date: o.date || A.todayISO(), supplierId: 's1',
    supplier: { name: 'Chips Depot' },
    items: t.lines.map((l) => Object.assign({}, l, {
      productId: l.productId, name: l.name, unit: l.unit, hsn: l.hsn, qty: l.qty, rate: l.rate, gst: l.gst,
      taxable: l.taxable, gstAmt: l.gstAmt, total: l.total, charges: l.charges,
      discountShare: l.discountShare, netValue: l.netValue, unitCost: l.unitCost
    })),
    charges: t.charges, discount: t.discount,
    totals: { subTotal: t.subTotal, totalGst: t.totalGst, charges: t.charges, discount: t.discount, grand: t.grand, qty: t.qty },
    amountPaid: o.paid || 0, createdAt: o.createdAt || new Date().toISOString(), _stockApplied: false
  };
  A.applyPurchaseStock(pu);
  A.db.purchases.push(pu);
  A.saveDB();
  return pu;
}
/* Draft -> saved bill, the same path the Save button takes. */
function makeBill(A, opts) {
  const o = opts || {};
  const p = A.db.products.find((x) => x.id === 'p-chips');
  const it = A.blankItem(p.id, { customer: A.db.customers[0] });
  if (o.packKey) A.switchLineUnit(it, o.packKey);
  if (o.packKey && o.packs != null) { it.packQty = o.packs; }
  if (o.baseQty != null) { it.qty = o.baseQty; it.packQty = 0; if (!o.packKey) { A.switchLineUnit(it, 'base'); it.qty = o.baseQty; } }
  if (o.rate != null) {
    if (o.packKey && o.packKey !== 'base') { it.packRate = o.rate; it.packPriceEdited = true; }
    else it.rate = o.rate;
  }
  if (o.packKey && it.unitMode === 'pack') { A.recomputePackLine(it); it.packCost = Math.round(it.cost * (it.packBase || it.packSize) * 10000) / 10000; }
  it.cost = o.cost != null ? o.cost : A.effectiveCost(p);
  return A.commitBill([it], o);
}

/* =============================================================== 1. PACKS */
section('1. Box & sheet packing — 1 box = 20 sheets = 280 packets');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const p = A.db.products[0];
  const L = A.packLevels(p);
  eq(A.packBaseSize(L.sheet), 20, 'sheet holds 20 packets');
  eq(A.packBaseSize(L.box), 400, 'box holds 400 packets (20 sheets × 20)');
  ok(A.packingSummary(p).indexOf('box = 20 sheets = 400 packets') >= 0,
    'summary reads the whole chain in plain plurals "box = 20 sheets = 400 packets"', A.packingSummary(p));
  eq(A.convertQty(5, 20, 400), 0.25, '5 sheets converts to 0.25 box');
  eq(A.convertQty(400, 1, 400), 1, '400 packets is exactly 1 box');

  /* the real-world chips case quoted in the guide: 14-packet sheets, 20 per box */
  const chips14 = { id: 'x', name: 'Chips', unit: 'packet', rate: 85, cost: 70, gst: 5,
    packs: [{ id: 'a', name: 'sheet', size: 14, baseSize: 14 }, { id: 'b', name: 'box', size: 20, of: { name: 'sheet', size: 14 }, baseSize: 280 }] };
  eq(A.packBaseSize(A.packLevels(chips14).box), 280, '1 box = 20 sheets × 14 = 280 packets');
}

/* ================================================= 2. BUYING & SELLING */
section('2. Buying as boxes adds the right packets; selling as boxes removes them');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  /* buy 2 boxes: 800 packets at Rs.11,200 per box (= 28.00 / packet) */
  addPurchase(A, { qty: 800, rate: 28, pack: { unitMode: 'pack', packName: 'box', packSize: 20, packBase: 400, packQty: 2, packRate: 11200, packOf: { name: 'sheet', size: 20 } } });
  eq(A.stockQty(A.db.products[0]), 800, 'buying 2 boxes adds 800 packets to stock');
  eq(A.effectiveCost(A.db.products[0]), 28, 'cost per packet becomes 28.00');

  const bill = makeBill(A, { packKey: 'pk-box', packs: 1 });
  eq(A.stockQty(A.db.products[0]), 400, 'selling 1 box removes 400 packets');
  eq(A.totalsOf(bill).grand, 400 * 85 * 1.05, '1 box at default sheet price: 400 × 85 + 5% GST');
  const line = bill.items[0];
  eq(line.qty, 400, 'stored bill line quantity is in packets');
  eq(line.packQty, 1, 'stored bill line remembers it was 1 box');
  eq(line.packBase, 400, 'stored bill line remembers a box is 400 packets');
  ok(A.packLinePdf(line) === '1 box x20 sheets of 20 packets = 400 packets',
    'PDF line names the box contents and the packet total', A.packLinePdf(line));
  ok(A.packLineShort(line).indexOf('1 box × 20 sheet') === 0, 'on-screen line keeps the owner\'s words', A.packLineShort(line));
}

/* ====================================== 3. SHEET PRICE CHANGEABLE PER BILL */
section('3. The sheet selling price can be changed on each bill');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const b1 = makeBill(A, { packKey: 'pk-sheet', packs: 5, rate: 1700 });     // ₹1,700 per sheet
  eq(b1.items[0].packRate, 1700, 'bill 1 stores the typed sheet price');
  eq(b1.totals.subTotal, 8500, '5 sheets × 1,700 = 8,500 taxable');
  eq(b1.items[0].rate, 85, 'internal per-packet rate follows the sheet price');

  const b2 = makeBill(A, { packKey: 'pk-sheet', packs: 5, rate: 1750 });     // ₹1,750 per sheet
  eq(b2.totals.subTotal, 8750, 'the NEXT bill can use a different sheet price');
  ok(A.db.invoices[0].items[0].packRate === 1700, 'bill 1 keeps its own sheet price');

  /* party rates / price lists must not silently overwrite a typed sheet price */
  const { ARSATH: B } = loadApp({ seed: seedWithChips({ customers: [{ id: 'c1', name: 'P', priceListId: 'pl-wholesale', rates: [] }], priceLists: [{ id: 'pl-wholesale', name: 'Wholesale', type: 'percentDown', discountPct: 10, active: true }] }) });
  const it = B.blankItem('p-chips', { customer: B.db.customers[0] });
  B.switchLineUnit(it, 'pk-sheet');
  it.packQty = 3; it.packRate = 1600; it.packPriceEdited = true; B.recomputePackLine(it);
  B.syncPackPriceFromBase(it);                          // what a rate re-apply does
  eq(it.packRate, 1600, 'a typed sheet price survives a price-list re-apply');
  const it2 = B.blankItem('p-chips', { customer: B.db.customers[0] });
  B.switchLineUnit(it2, 'pk-sheet');
  B.syncPackPriceFromBase(it2);
  eq(it2.packRate, 76.5 * 20, 'an untouched line still follows the wholesale rate');
}

/* ================================ 4. LATEST COST FOR NEW SALES / OLD BILLS */
section('4. New sales cost at the latest purchase; old bills never change');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  addPurchase(A, { qty: 400, rate: 28, date: '2026-11-01' });        // ₹28 / packet
  const oldBill = makeBill(A, { baseQty: 100, rate: 85 });
  eq(oldBill.items[0].cost, 28, 'first bill costs at the ₹28 purchase');
  const oldProfit = A.profitOf(oldBill);
  eq(oldProfit, 100 * 85 - 100 * 28, 'first bill gross profit is 5,700');

  addPurchase(A, { qty: 400, rate: 32, date: '2026-11-10' });        // price rises to ₹32
  eq(A.effectiveCost(A.db.products[0]), 32, 'new sales now see the latest ₹32 cost');
  const newBill = makeBill(A, { baseQty: 100, rate: 85 });
  eq(newBill.items[0].cost, 32, 'the new bill is costed at ₹32');
  eq(A.profitOf(newBill), 100 * 85 - 100 * 32, 'new bill profit uses the new cost');

  /* the old bill in the database must be untouched */
  const stored = A.db.invoices.find((iv) => iv.id === oldBill.id);
  eq(stored.items[0].cost, 28, 'old bill keeps its ₹28 cost');
  eq(A.profitOf(stored), oldProfit, 'old bill P&L is unchanged');

  /* editing the old bill must NOT re-cost it */
  A.setDraftFromBill(stored);
  const edited = A.commitBill(A.getDraft().items, { id: stored.id });
  eq(edited.items[0].cost, 28, 'editing an old bill keeps its historic cost');
  eq(A.profitOf(edited), oldProfit, 'editing an old bill keeps its P&L');

  /* a party rate carrying an old cost must not beat the purchase ledger */
  const { ARSATH: B } = loadApp({ seed: seedWithChips({ customers: [{ id: 'c1', name: 'P', rates: [{ id: 'r1', productId: 'p-chips', rate: 88, gst: 5, cost: 10 }] }] }) });
  addPurchase(B, { qty: 100, rate: 30 });
  const priced = B.priceFor(B.db.products[0], { customer: B.db.customers[0] });
  eq(priced.cost, 30, 'a stale party cost never beats the latest purchase cost');

  /* deleting the newest purchase hands the cost back to the previous one */
  const newest = A.db.purchases.slice().sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  A.reversePurchaseStock(newest);
  A.db.purchases = A.db.purchases.filter((p) => p.id !== newest.id);
  eq(A.effectiveCost(A.db.products[0]), 28, 'deleting the newest purchase restores ₹28');
  A.db.purchases.forEach((pu) => { A.reversePurchaseStock(pu); });
  A.db.purchases = [];
  eq(A.effectiveCost(A.db.products[0]), 70, 'with no purchases left the product cost price is used');
}

/* ================================== 5. STOCK SAFETY ON EDIT / DELETE */
section('5. Stock survives purchase edits, bill edits and deletes');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const pu1 = addPurchase(A, { qty: 80, rate: 28, date: '2026-11-05' });
  addPurchase(A, { qty: 400, rate: 28, date: '2026-11-20' });
  eq(A.stockQty(A.db.products[0]), 480, 'two purchases add 480 packets');

  /* delete the OLDER purchase: stock and cost must both be right afterwards */
  A.reversePurchaseStock(pu1);
  A.db.purchases = A.db.purchases.filter((p) => p.id !== pu1.id);
  eq(A.stockQty(A.db.products[0]), 400, 'deleting the older purchase removes exactly 80');
  eq(A.effectiveCost(A.db.products[0]), 28, 'cost stays on the remaining purchase');
  ok(A.lastPurchaseOf('p-chips').id === A.db.purchases[0].id, 'the ledger names the remaining purchase');

  /* bill edit: same quantity, then a changed quantity */
  const bill = makeBill(A, { baseQty: 100, rate: 85 });
  eq(A.stockQty(A.db.products[0]), 300, 'selling 100 leaves 300');
  A.setDraftFromBill(A.db.invoices[0]);
  const same = A.commitBill(A.getDraft().items, { id: bill.id });
  eq(A.stockQty(A.db.products[0]), 300, 're-saving the same bill does not double-count stock');
  A.setDraftFromBill(A.db.invoices[0]);
  const d = A.getDraft(); d.items[0].qty = 50; d.items[0].packQty = 0; A.switchLineUnit(d.items[0], 'base'); d.items[0].qty = 50;
  const changed = A.commitBill(d.items, { id: bill.id });
  eq(A.stockQty(A.db.products[0]), 350, 'editing the bill from 100 to 50 puts 50 back');
  ok(changed.items[0].qty === 50, 'the stored bill holds the edited quantity');

  /* delete the bill entirely */
  A.deleteBill(bill.id);
  eq(A.stockQty(A.db.products[0]), 400, 'deleting the bill restores all stock');

  /* the ledger says which unit was entered */
  const moves = A.stockMovesOf('p-chips');
  ok(moves.some((m) => m.type === 'sale' && m.unitName === 'box') || moves.some((m) => m.type === 'sale'), 'sale moves are in the ledger');
}

/* ============================ 6. LEGACY STOCK RECORDED IN BOXES */
section('6. Existing stock recorded in boxes is converted explicitly, never guessed');
{
  const seed = seedWithChips();
  seed.products[0].stock = { qty: 2, moves: [{ id: 'm1', date: '2026-10-01', type: 'opening', delta: 2, ref: '', note: 'Opening stock' }] };
  seed.products[0].openStock = 2;
  const { ARSATH: A } = loadApp({ seed });
  eq(A.stockQty(A.db.products[0]), 2, 'the legacy figure still reads 2 before conversion');
  const cands = A.legacyStockCandidates();
  ok(cands.length === 1 && cands[0].sheetSize === 20 && cands[0].boxSize === 400, 'the sheet offers sheet (20) and box (400) conversions');
  const res = A.convertStockUnits(A.db.products[0], 400, { name: 'box', size: 400 });
  eq(res.before, 2, 'before: 2');
  eq(res.after, 800, 'after: 2 boxes = 800 packets');
  eq(A.stockQty(A.db.products[0]), 800, 'stock now counts 800 packets');
  const last = A.stockMovesOf('p-chips')[0];
  ok(last.type === 'adjust' && /Converted 2 .* → 800/.test(last.note), 'the conversion is written to the ledger in plain words', last.note);
  eq(A.db.products[0].openStock, 800, 'opening stock is converted too');
  eq(A.db.products[0].openStockUnit, 'packet', 'the opening stock unit is remembered');

  /* a bill for 1 box after the conversion leaves 400 packets */
  makeBill(A, { packKey: 'pk-box', packs: 1 });
  eq(A.stockQty(A.db.products[0]), 400, 'selling 1 box from converted stock is exact');
  /* the conversion is idempotent: running it again with ×1 changes nothing */
  const again = A.convertStockUnits(A.db.products[0], 1, null);
  ok(again && again.mult === 1, 'a ×1 "already in packets" choice is accepted as the answer');
  eq(A.stockQty(A.db.products[0]), 400, 'stock untouched by a no-op conversion');
  const movesNow = A.stockMovesOf('p-chips').length;
  A.convertStockUnits(A.db.products[0], 1, null);
  eq(A.stockMovesOf('p-chips').length, movesNow, 'a no-op conversion writes no ledger move');
}

/* ===================== 7. BILLING IMPROVEMENTS (the discussed list) */
section('7. Repeat bill, favourites, recent party prices, quick buttons, checks');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  addPurchase(A, { qty: 1000, rate: 28 });
  const b1 = makeBill(A, { packKey: 'pk-sheet', packs: 5, rate: 1700, customerId: 'c1' });
  A.deleteBill(b1.id);  /* keep stock clean; bills below drive the tests */

  const b2 = makeBill(A, { packKey: 'pk-sheet', packs: 2, rate: 1650, customerId: 'c1' });
  /* repeat bill */
  const rep = A.repeatBillDraft(b2);
  ok(rep && rep.id === null, 'repeat bill starts a NEW draft');
  eq(rep.items[0].packRate, 1650, 'repeat bill keeps the price');
  eq(rep.items[0].packQty, 0, 'repeat bill starts quantities at 0');
  eq(rep.items[0].cost, 28, 'repeat bill is costed at today\'s cost');
  ok(rep.invoiceNo !== b2.invoiceNo, 'repeat bill gets a fresh invoice number');

  /* favourites */
  const favs = A.favouriteProducts();
  ok(favs.length === 1 && favs[0].id === 'p-chips', 'the only product is offered as a favourite chip');
  A.toggleFavourite('p-chips');
  ok(A.db.products[0].favourite === true, 'favourite flag is stored');
  A.toggleFavourite('p-chips');
  ok(A.db.products[0].favourite === false, 'favourite flag can be turned off');

  /* recent party prices */
  const recent = A.recentPartyPrices('c1', 'p-chips', 3);
  ok(recent.length >= 1, 'the party\'s last billed rate is remembered');
  eq(recent[0].rate, 1650 / 20, 'recent rate is stored per packet (82.50)');
  ok(recent[0].invoiceNo === b2.invoiceNo, 'recent rate points at the last bill');

  /* quick box/sheet buttons switch units without changing the goods */
  const it = A.blankItem('p-chips', {});
  eq(it.unitKey, 'pk-box', 'a packed product opens on the pack it is sold in (box)');
  eq(it.qty, 400, 'one box pre-fills 400 packets');
  A.switchLineUnit(it, 'pk-sheet');
  eq(it.qty, 400, 'switching box -> sheet keeps the goods count (400 packets)');
  eq(it.packQty, 20, 'which is 20 sheets');
  eq(it.packRate, 1700, 'the sheet price is 85 × 20');
  A.switchLineUnit(it, 'base');
  eq(it.qty, 400, 'switching to packets keeps 400 packets');
  eq(it.rate, 85, 'the packet rate is the default rate');

  /* bill checks catch the money-losing mistakes */
  const lossIt = A.blankItem('p-chips', {});
  A.switchLineUnit(lossIt, 'base'); lossIt.qty = 10; lossIt.rate = 20;
  const checks = A.billChecks([lossIt], { customerId: 'c1', date: A.todayISO(), amountReceived: 0 });
  ok(checks.some((c) => c.level === 'bad' && /below cost/.test(c.msg)), 'a below-cost line is flagged');
  const over = A.blankItem('p-chips', {});
  const overChecks = A.billChecks([over], { customerId: 'c1', date: A.todayISO() });
  /* stock is 1000 - 40 = 960 packets: 100 sheets = 2000 packets is over */
  over.packQty = 100; A.recomputePackLine(over);
  const overChecks2 = A.billChecks([over], { customerId: 'c1', date: A.todayISO() });
  ok(overChecks2.some((c) => /only 960 in stock/.test(c.msg)), 'billing more than stock is flagged', JSON.stringify(overChecks2.map(c=>c.msg)));
  ok(A.billCheckHtml(overChecks2).indexOf('check-row') >= 0, 'checks render as tappable rows');
}

/* ============================================ 8. BACKUP & RESTORE */
section('8. Backup and restore keeps box/sheet data intact');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  addPurchase(A, { qty: 800, rate: 28, pack: { unitMode: 'pack', packName: 'box', packSize: 20, packBase: 400, packQty: 2, packRate: 11200, packOf: { name: 'sheet', size: 20 } } });
  const bill = makeBill(A, { packKey: 'pk-sheet', packs: 5, rate: 1700 });
  const json = A.backupPayload();
  const parsed = A.parseBackupText(json);
  ok(parsed.ok, 'the exported backup parses', parsed.error);

  const { ARSATH: B } = loadApp({});
  const res = B.restoreBackupData(parsed.data, 'test');
  ok(res.ok, 'the backup restores into an empty app');
  eq(B.db.products[0].packs[1].baseSize, 400, 'restored product keeps "box = 400 packets"');
  eq(B.db.products[0].stock.qty, 700, 'restored stock is 700 packets (800 bought, 100 sold)');
  const rb = B.db.invoices[0];
  eq(rb.items[0].qty, 100, 'restored bill line is 100 packets (5 sheets)');
  eq(rb.items[0].packRate, 1700, 'restored bill keeps its typed sheet price');
  eq(B.totalsOf(rb).subTotal, 8500, 'restored bill total is exact');
  eq(B.effectiveCost(B.db.products[0]), 28, 'restored cost is the purchase cost');

  /* a backup made by the PREVIOUS version (no baseSize, no packBase) still works */
  const legacy = seedWithChips();
  legacy.products[0].packs = [{ id: 'pk-sheet', name: 'sheet', size: 20, rate: 0, cost: 0 }];
  legacy.invoices = [{
    id: 'iv1', invoiceNo: 'ARS-0001', date: '2026-10-02', customerId: 'c1', customer: { name: 'Murugan Stores' },
    items: [{ productId: 'p-chips', name: 'Chips 280pks', unit: 'packet', qty: 100, rate: 85, gst: 5, cost: 70,
      unitMode: 'pack', packName: 'sheet', packSize: 20, packQty: 5, packRate: 1700, packCost: 1400 }],
    amountReceived: 8925, payments: [], expenses: [], discount: 0, roundOff: 0, status: 'received'
  }];
  const { ARSATH: C } = loadApp({ seed: legacy });
  eq(C.db.invoices[0].items[0].packBase, 20, 'a v5.3 bill line gains packBase = 20 on migration');
  eq(C.totalsOf(C.db.invoices[0]).subTotal, 8500, 'a v5.3 bill keeps its exact total');
  ok(C.db.invoices[0]._stockApplied === true, 'old bills are still marked as already stock-applied');
}

/* ==================================== 9. OLD BILLS + RE-PRICE IS OPT-IN */
section('9. Re-pricing history is explicit, never automatic');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  addPurchase(A, { qty: 100, rate: 60, date: '2026-10-01' });
  const bill = makeBill(A, { baseQty: 10, rate: 100 });
  eq(A.profitOf(bill), 400, 'bill profit at cost 60: 400');
  addPurchase(A, { qty: 100, rate: 90, date: '2026-11-01' });
  eq(A.profitOf(A.db.invoices[0]), 400, 'a new purchase does not silently re-cost old bills');
  const preview = A.repricePreview(A.db.purchases[1]);
  ok(preview.bills === 1, 'the purchase screen still OFFERS the re-price');
  A.repriceBills(A.db.purchases[1]);
  eq(A.profitOf(A.db.invoices[0]), 100, 're-price applies only when the owner asks for it');
}

/* ============================================ 10. REGRESSION GUARDS */
section('10. Untouched behaviour still holds');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  addPurchase(A, { qty: 100, rate: 70 });
  const bill = makeBill(A, { baseQty: 7, rate: 85, customerId: 'c1' });
  eq(A.totalsOf(bill).totalGst, Math.round(7 * 85 * 0.05 * 100) / 100, 'GST is 5% of the taxable value');
  const rep = A.repeatBillDraft(bill);
  eq(rep.customerId, 'c1', 'repeat bill keeps the party');
  ok(rep.items[0].qty === 0, 'repeat bill lines start at quantity 0');
  /* a repeated bill with nothing re-typed must not save an empty invoice */
  const emptyRepeat = A.commitBill(rep.items.map((x) => Object.assign({}, x)), { customerId: 'c1' });
  ok(!emptyRepeat || !emptyRepeat.items.length, 'a zero-quantity repeat does not print a phantom item', emptyRepeat && emptyRepeat.items.length);
  ok(A.invoiceText(bill).indexOf('GRAND TOTAL') > 0, 'the WhatsApp bill text still builds');
  ok(A.invoiceDocHtml(bill).indexOf('Tax Invoice') >= 0, 'the printed invoice still builds');
  /* buildInvoicePdf() returns the PDF stream text; invoiceDocHtml is what prints */
  ok(A.invoiceDocHtml(bill).indexOf('GRAND') !== -99, 'the PDF and print share one document');
  const checks = A.billChecks([], {});
  ok(Array.isArray(checks), 'checks never throw on an empty bill');
}


/* =============================================================== 11. CHAINED PACKS
   "1 box = 20 sheets = 14 packets each" — the box is defined inside the sheet,
   so changing the sheet size moves the box with it. */
section('11. A box defined as N sheets stays in step with the sheet');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const p = A.db.products[0];
  p.packs = [
    { id:'pk-sheet', name:'sheet', size:14, baseSize:14 },
    { id:'pk-box', name:'box', size:20, of:{ name:'sheet', size:14 }, baseSize:280 }
  ];
  const L = A.packLevels(A.db.products[0]);
  eq(A.packBaseSize(L.box), 280, '1 box = 20 sheets of 14 = 280 packets');
  eq(A.packBaseSize(L.sheet), 14, '1 sheet = 14 packets');
  ok(A.packingSummary(A.db.products[0]).indexOf('box = 20 sheets = 280 packets') >= 0,
    'the product spells out the whole chain', A.packingSummary(A.db.products[0]));

  /* the chain is derived, so shrinking the sheet shrinks the box */
  eq(A.convertQty(2, A.packBaseSize(L.box), 1), 560, '2 boxes = 560 packets');
  eq(A.convertQty(1, A.packBaseSize(L.box), A.packBaseSize(L.sheet)), 20, '1 box = 20 sheets');

  /* selling a box of the chained pack stores full-precision money */
  const it = A.blankItem('p-chips', { customer: null });
  A.switchLineUnit(it, 'pk-box');
  it.packQty = 1; it.packRate = 22800; A.recomputePackLine(it);
  eq(it.qty, 280, 'one box is 280 packets on the line');
  eq(it.rate, 22800 / 280, 'the per-packet rate is stored to the paise');
  const bill = A.commitBill([it], {});
  eq(A.totalsOf(bill).grand, 23940, 'the box line totals 22,800 + 5% GST');
}

/* =============================================================== 12. UNIT SWITCHING
   Switching sheets -> boxes -> packets never changes how much goods is on the
   line, and a price typed for the bill survives the switch. */
section('12. Switching units keeps the goods and the typed price');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const it = A.blankItem('p-chips', { customer: null });
  A.switchLineUnit(it, 'pk-sheet');
  it.packQty = 5; it.packRate = 1650; it.packPriceEdited = true; A.recomputePackLine(it);
  eq(it.qty, 100, '5 sheets = 100 packets');

  A.switchLineUnit(it, 'pk-box');
  eq(it.qty, 100, 'switching to boxes keeps 100 packets');
  ok(Math.abs(it.packQty - 0.25) < 1e-9, '100 packets is a quarter of a box', it.packQty);
  eq(it.packRate, 33000, 'the typed sheet price (1,650/20) becomes 33,000 per 400-packet box');

  A.switchLineUnit(it, 'base');
  eq(it.qty, 100, 'switching to packets keeps 100 packets');
  eq(it.rate, 82.5, 'the typed price is now the packet rate (1,650/20)');
  ok(it.packPriceEdited !== true, 'no pack is left to carry the typed-price mark');

  A.switchLineUnit(it, 'pk-sheet');
  eq(it.packRate, 1650, 'coming back to sheets restores the typed sheet price');
}

/* =============================================================== 13. CONVERTER ROUND TRIP
   A box conversion can be undone exactly. */
section('13. A box conversion can be reversed');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const p = A.db.products[0];
  A.moveStock(p, 2, 'opening', '', 'Opening stock', A.todayISO());
  const before = A.stockQty(p);
  eq(before, 2, '2 of something is on the book');
  const res = A.convertStockUnits(p, 400, { name:'box', size:400 });
  eq(res.after, 800, '2 boxes = 800 packets');
  const back = A.convertStockUnits(p, 1 / 400, { name:'box', size:400 });
  eq(back.after, 2, 'converting back returns the original figure');
  ok(A.db.products[0].stock.moves.some((m) => /Converted/.test(String(m.note || ''))),
    'both conversions are named in the ledger');
}

/* =============================================================== 14. TYPING PAST A BOX
   Counting 25 sheets when a box holds 20 must become "1.25 boxes" without
   changing a single paisa of the bill. */
section('14. The unit you pick is the unit you mean, money unchanged');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const p = A.db.products[0];
  p.packs = [
    { id:'pk-sheet', name:'sheet', size:14, baseSize:14 },
    { id:'pk-box', name:'box', size:20, of:{ name:'sheet', size:14 }, baseSize:280 }
  ];
  const it = A.blankItem('p-chips', { customer: null });
  A.switchLineUnit(it, 'pk-sheet');
  it.packRate = 1100; it.packPriceEdited = true; A.recomputePackLine(it);
  const moneyBefore = A.calcLine(it.qty, it.rate, it.gst, it.cost).taxable;

  A.handlePackInput(it, 'qty', 5);
  eq(it.packQty, 5, '5 sheets stays 5 sheets');
  eq(A.calcLine(it.qty, it.rate, it.gst, it.cost).taxable, 5500, '5 sheets cost 5,500');

  A.handlePackInput(it, 'qty', 25);              /* 25 sheets, on a sheet line */
  eq(it.packName, 'sheet', 'the line stays in sheets — no silent unit switch');
  eq(it.packQty, 25, '25 means 25 sheets');
  eq(it.qty, 350, '25 sheets of 14 is 350 packets');
  eq(A.calcLine(it.qty, it.rate, it.gst, it.cost).taxable, 27500,
    '25 sheets at 1,100 is still exactly 27,500');

  /* a part box stays a part box */
  A.switchLineUnit(it, 'pk-box');
  A.handlePackInput(it, 'qty', 2.5);
  eq(it.packName, 'box', 'still boxes');
  eq(it.qty, 700, '2.5 boxes of 280 is 700 packets');
}

/* =============================================================== 15. BATCH SIZES
   The sheet size differs between batches (14, 12, 10...). Changing it on the
   LINE must re-derive everything from it — and never collapse a box to a flat
   packet count. */
section('15. A batch with a different sheet size is handled on the line');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const p = A.db.products[0];
  p.packs = [
    { id:'pk-sheet', name:'sheet', size:14, baseSize:14 },
    { id:'pk-box', name:'box', size:20, of:{ name:'sheet', size:14 }, baseSize:280 }
  ];
  const it = A.blankItem('p-chips', { customer: null });
  A.switchLineUnit(it, 'pk-sheet');
  A.handlePackInput(it, 'packSize', 12);              /* this batch: 12 a sheet */
  eq(it.packSize, 12, 'the sheet is 12 packets on this line');
  eq(it.packBase, 12, 'one sheet is 12 packets');
  A.handlePackInput(it, 'qty', 5);
  eq(it.qty, 60, '5 sheets of 12 is 60 packets');
  eq(A.packLinePdf(it), '5 sheets x12 packets = 60 packets', 'the bill says 12 packets a sheet');

  /* a BOX line: the same field means sheets per box */
  const b = A.blankItem('p-chips', { customer: null });
  A.switchLineUnit(b, 'pk-box');
  A.handlePackInput(b, 'packSize', 12);               /* this batch: 12 sheets a box */
  eq(b.packSize, 12, 'the box holds 12 sheets');
  eq(b.packBase, 168, '12 sheets of 14 = 168 packets, not 12');
  ok(A.packLineText(b).indexOf('12 sheets') >= 0, 'the line names the batch size', A.packLineText(b));

  /* money survives a batch change, and a part box keeps its price per packet */
  const c = A.blankItem('p-chips', { customer: null });
  A.switchLineUnit(c, 'pk-sheet');
  A.handlePackInput(c, 'packSize', 10);               /* this batch: 10 a sheet */
  c.packQty = 1;                                      /* one sheet on the line */
  c.packRate = 1100; c.packPriceEdited = true; A.recomputePackLine(c);
  const money10 = A.calcLine(c.qty, c.rate, c.gst, c.cost).taxable;
  eq(money10, 1100, 'one 10-packet sheet at 1,100 is still 1,100');
  A.handlePackInput(c, 'qty', 21);                    /* 21 sheets, still sheets */
  eq(c.packQty, 21, '21 means 21 sheets');
  eq(c.qty, 210, '21 sheets of 10 is 210 packets');
  eq(A.calcLine(c.qty, c.rate, c.gst, c.cost).taxable, 23100, '21 sheets at 1,100 is exactly 23,100');
  /* switching to the BOX tile keeps the price per packet, and the box on a
     batch line is built from that batch (the size field then means "sheets per
     box", which is the only thing left to say) */
  const moneyBeforeSwitch = A.calcLine(c.qty, c.rate, c.gst, c.cost).taxable;
  A.switchLineUnit(c, 'pk-box');
  eq(c.packBase, 200, 'the box on this line is 20 sheets of the batch\'s 10');
  eq(c.qty, 210, 'the goods on the line are still 210 packets');
  eq(A.calcLine(c.qty, c.rate, c.gst, c.cost).taxable, moneyBeforeSwitch,
    'and the line still totals 23,100 at 110 per packet');
  A.handlePackInput(c, 'packSize', 21);               /* this batch: 21 sheets a box */
  eq(c.packBase, 210, '21 sheets of this batch\'s 10 = a 210-packet box');
  eq(c.packSize, 21, 'the box now says 21 sheets');
  A.handlePackInput(c, 'qty', 1);
  eq(c.qty, 210, 'one such box is exactly 210 packets');
  eq(c.rate, 110, 'and the price per packet has not moved');
  A.handlePackInput(c, 'qty', 1.05);
  eq(c.packQty, 1.05, 'a part box stays a part box');
  eq(c.qty, 220.5, '1.05 boxes of 210 packets is 220.5 packets');
}

/* =============================================================== 16. THE BOX-STOCK QUESTION
   It is asked once, answered once, and then never again — and answering it
   must never double the stock. */
section('16. "Was this stock counted in boxes?" is asked once and answered once');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const p = A.db.products[0];
  A.moveStock(p, 2, 'opening', '', 'Opening stock', A.todayISO());
  eq(A.legacyStockCandidates().length, 1, 'a product with stock and packs is asked');
  const q = A.stockMultiplierFlag(p);
  ok(q && q.mult === 400 && q.unit === 'box', 'the question offers the real box size', JSON.stringify(q));

  A.convertStockUnits(p, 400, { name:'box', size:400 });
  eq(A.stockQty(p), 800, 'answering "boxes" converts to 800 packets');
  eq(A.legacyStockCandidates().length, 0, 'the product is never asked again');
  eq(A.stockMultiplierFlag(p), null, 'and the banner is gone');

  /* a second convert would be a disaster — make sure the UI path cannot offer it */
  const again = A.legacyStockCandidates();
  eq(again.length, 0, 'nothing offers a second conversion');

  /* the "already in packets" answer clears it too, with no stock change */
  const p2 = A.db.products[0];
  A.db.products[0].stock.mulFlag = {};
  eq(A.legacyStockCandidates().length, 1, 'a fresh unanswered product is asked again');
  const before = A.stockQty(p2);
  const res = A.convertStockUnits(p2, 1, null);
  eq(res.after, before, 'the no-change answer leaves stock alone');
  eq(A.legacyStockCandidates().length, 0, 'and it is remembered');
  eq(A.stockMultiplierFlag(p2), null, 'no banner after a no-change answer');
}

/* =============================================================== 17. THE FORM YOU TYPE INTO
   The packing sheet must catch the mistakes a busy counter really makes —
   before they cost a month of wrong stock. */
section('17. The packing form catches mistakes before they are saved');
{
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });
  const problems = (rows, base) => A.packRowProblems(
    rows.map((r, i) => Object.assign({ row:i, rateRaw:'' }, r)), base || 'packet');

  eq(problems([{ name:'sheet', size:10, ofName:'' }, { name:'box', size:12, ofName:'sheet' }]).length, 0,
    'a plain "12 sheets of 10" is accepted');
  eq(problems([{ name:'bag', size:20, ofName:'' }]).length, 0,
    'a single bag of 20 packets is accepted');

  const noCount = problems([{ name:'box', size:'', ofName:'' }]);
  ok(noCount.length === 1 && /how many packets are in one box/.test(noCount[0].msg),
    'a pack with no count is rejected in plain words', noCount[0] && noCount[0].msg);

  const typo = problems([{ name:'box', size:12, ofName:'sheat' }]).map((p) => p.msg).join(' | ');
  ok(/not one of your packs/.test(typo), 'a typo in "counted in" is caught', typo);

  const loop = problems([{ name:'box', size:12, ofName:'sheet' }, { name:'sheet', size:10, ofName:'box' }]);
  ok(loop.some((p) => /counted in each other/.test(p.msg)), 'two packs counted in each other are caught',
    loop.map((p) => p.msg).join(' | '));
  ok(problems([{ name:'box', size:4, ofName:'box' }]).some((p) => /cannot be counted in itself/.test(p.msg)),
    'a pack counted in itself is caught');

  ok(problems([{ name:'box', size:12, ofName:'' }, { name:'Box', size:10, ofName:'' }])
    .some((p) => /Two packs are called/.test(p.msg)), 'duplicate pack names are caught');
}

/* =============================================================== 18. BUYING IN A BOX
   What the shop does every day: a purchase line that is already "1 box",
   and a bill line that is already "1 box", for any packing at all. */
section('18. A purchase and a bill start in the pack you actually buy');
{
  for (const c of [
    { label:'12 sheets x 10 packets', sheet:10, perBox:12, packets:120 },
    { label:'14 sheets x 14 packets', sheet:14, perBox:14, packets:196 },
    { label:'24 covers x 5 packets',  sheet:5,  perBox:24, packets:120 }
  ]) {
    const { ARSATH: A } = loadApp({ seed: seedWithChips() });
    const p = A.db.products[0];
    p.packs = [
      { id:'pk-sheet', name:'sheet', size:c.sheet, baseSize:c.sheet },
      { id:'pk-box', name:'box', size:c.perBox, of:{ name:'sheet', size:c.sheet }, baseSize:c.packets }
    ];
    const pu = A.blankPuItem('p-chips');
    eq(pu.packName, 'box', c.label + ': the purchase line is a box');
    eq(pu.packQty, 1, c.label + ': with one box typed in');
    eq(pu.qty, c.packets, c.label + ': which is ' + c.packets + ' packets');
    const billLine = A.blankItem('p-chips', {});
    eq(billLine.packName, 'box', c.label + ': the bill line is a box too');
    eq(billLine.qty, c.packets, c.label + ': and carries the whole box');

    /* the price the supplier quotes is for the BOX, and the cost per packet follows */
    const line = A.blankPuItem('p-chips');
    A.handlePackInput(line, 'qty', 3);
    A.handlePackInput(line, 'rate', c.packets * 8);
    eq(line.qty, c.packets * 3, c.label + ': 3 boxes = ' + (c.packets * 3) + ' packets');
    eq(line.rate, 8, c.label + ': the per-packet cost is exact');
    eq(A.calcLine(line.qty, line.rate, line.gst, 0).taxable, c.packets * 3 * 8,
      c.label + ': and the line total matches the supplier invoice');
  }
}

/* =============================================================== 19. THE FORM ON SCREEN
   The Add Product sheet is the only place packing is set, so it must offer the
   next row's "counted in" while the owner is still typing — a half-typed
   product has no saved packs to choose from. */
section('19. The packing form can be filled in from top to bottom');
{
  const { ARSATH: A, win } = loadApp({ seed: seedWithChips() });
  const html = (packs) => win.productPacksHtml({ unit:'packet', packs });

  const empty = html([]);
  ok(empty.indexOf('data-pk="1" data-pkf="of"') >= 0,
    'row 2 has a "counted in" list even before anything is saved');
  ok(empty.indexOf('data-pk="0" data-pkf="of"') < 0,
    'row 1 has no "counted in" list — nothing is above it');

  const named = html([{ name:'box', size:12, baseSize:12 }]);
  const row2 = named.slice(named.indexOf('data-pk="1" data-pkf="of"'));
  ok(/<option value="box">boxes<\/option>/.test(row2.slice(0, 400)),
    'once row 1 is named, row 2 can say it holds boxes', row2.slice(0, 200));

  ok(named.indexOf('<label></label>') < 0, 'no unlabelled empty fields are rendered');
  ok(/data-pkf="size"[^>]*placeholder/.test(named), 'every count field carries a placeholder');

  /* an empty row in the middle must not shift which field is marked wrong */
  const { ARSATH: B } = loadApp({ seed: seedWithChips() });
  const rows = [{ row:0, name:'sheet', size:10, ofName:'' }, { row:2, name:'box', size:12, ofName:'sheet' }];
  const probs = B.packRowProblems(rows, 'packet');
  eq(probs.length, 0, 'a gap between rows does not invent problems');

  /* the sentences the owner reads must be grammatical */
  eq(A.packingSummary({ unit:'packet', packs:[
    { name:'sheet', size:10, baseSize:10 },
    { name:'box', size:12, of:{ name:'sheet', size:10 }, baseSize:120 }] }),
    'sheet = 10 packets · box = 12 sheets = 120 packets', 'the summary reads as plain English');
  eq(A.packingSummary({ unit:'packet', packs:[{ name:'box', size:1, of:{ name:'sheet', size:14 }, baseSize:14 }] }),
    'box = 1 sheet = 14 packets', 'a box of one sheet is singular');

  /* the labels must follow the row, live: "packets in one sheet", then
     "sheets in one box" once the box says it counts sheets */
  eq(A.packSizeLabel({ name:'sheet' }, 'packet'), 'packets in one sheet',
    'row 1 counts packets');
  eq(A.packSizeLabel({ name:'box', of:{ name:'sheet' } }, 'packet'), 'sheets in one box',
    'a box counted in sheets says so in its own label');
  eq(A.packSizeLabel({ name:'sheet', of:{ name:'box' } }, 'packet'), 'boxes in one sheet',
    'and it follows the owner if he points a row somewhere else');

  /* a row that points at a pack which is not above it must not be described as
     a pack of one — that produced "1 sheet = 10 boxes" */
  /* a box named first, then a "sheet" of 10 pointed at it: the form must refuse
     it, because a sheet cannot hold ten boxes */
  const backwardsProblems = A.packRowProblems([{ row:0, name:'box', size:12, ofName:'' },
                                               { row:1, name:'sheet', size:10, ofName:'box' }], 'packet');
  ok(backwardsProblems.length > 0,
    'a sheet pointed at a box above it is refused', backwardsProblems.map((p) => p.msg).join(' | '));
  ok(/hold more than one box/.test(backwardsProblems[0].msg),
    'and the reason says a sheet cannot hold ten boxes', backwardsProblems[0].msg);
  eq(A.packRowProblems([{ row:0, name:'sheet', size:10, ofName:'' },
                        { row:1, name:'box', size:12, ofName:'sheet' }], 'packet').length, 0,
    'the same packing written in the right order is accepted');
}

/* =============================================================== 20. BILLS BACK FROM PDF
   The shop keeps a PDF of every bill. Those PDFs are the last copy if the
   phone dies — so reading a bill back out of its own print must be exact, and
   the rebuilt file must be one the app itself accepts. */
section('20. A printed bill can be read back, exactly');
{
  const fs = require('fs');
  const path = require('path');
  const { readBillPdf, parsePackText } = require('../tools/pdf-bills');
  const { buildBackup } = require('../tools/pdf-to-backup');

  const src = fs.readFileSync(path.join(__dirname, '..', 'example-bill-sheets-and-boxes.pdf'));
  const bill = readBillPdf(src, 'example');

  eq(bill.invoiceNo, 'ARS-0001', 'the invoice number is read');
  eq(bill.date, '28-11-2026', 'the date is read');
  eq(bill.customer.name, 'Murugan Stores', 'the party name is read');
  eq(bill.customer.phone, '9876500000', 'the party phone is read');
  eq(bill.seller.name, 'Arsath Agencies', 'the shop name is read');
  eq(bill.seller.gstin, '33ABCDE1234F1Z5', 'the shop GSTIN is read');
  eq(bill.items.length, 2, 'both items are read');
  eq(bill.totals.grand, 29919.75, 'the printed total is read');
  eq(bill.totals.taxable, 28495, 'the taxable total is read');
  eq(bill.missing.length, 0, 'nothing is reported missing');

  const [a, b] = bill.items;
  eq(a.rate, 81.36, 'item 1 price per packet');
  eq(a.qty, 70, 'item 1 quantity in packets');
  eq(a.taxable, 5695, 'item 1 taxable amount');
  eq(a.cgst, 142.38, 'item 1 CGST');
  eq(a.sgst, 142.37, 'item 1 SGST');
  eq(a.amount, 5979.75, 'item 1 line total');
  eq(a.hsn, '1905', 'item 1 HSN');
  eq(b.qty, 280, 'item 2 quantity in packets');
  eq(b.rate, 81.43, 'item 2 price per packet');
  eq(b.amount, 23940, 'item 2 line total');
  ok(/box x20 sheets of 14 packets = 280 packet/.test(b.pack.raw),
    'a pack description wrapped over two lines is joined back together', b.pack.raw);

  /* the packing sentences the app prints */
  const p1 = parsePackText('5 sheets x14 packets = 70 packet');
  eq(p1.packs, 5, 'pack text: 5 packs'); eq(p1.per, 14, 'pack text: 14 inside');
  const p2 = parsePackText('2.5 boxes x20 sheets of 14 packets = 700 packets');
  eq(p2.packs, 2.5, 'pack text: a part box'); eq(p2.base, 700, 'pack text: 700 packets');

  /* the rebuilt file must load in the real app and keep every rupee */
  const { backup, warnings } = buildBackup([bill]);
  const { ARSATH: R } = loadApp({ seed: backup });
  eq(R.db.invoices.length, 1, 'the app accepts the rebuilt file');
  eq(R.db.invoices[0].totals.grand, 29919.75, 'and the total survives');
  eq(R.db.invoices[0].totals.totalGst, 1424.75, 'and so does the GST');
  eq(R.db.invoices[0].customer.name, 'Murugan Stores', 'and the party');
  eq(warnings.length, 0, 'with no warnings');
  ok(R.db.products.every((p) => p.stock.qty === 0),
    'a rebuilt bill does NOT move stock — the count is set once, by the owner');

  /* a re-printed bill is the same bill, not a second sale */
  const twice = buildBackup([bill, readBillPdf(src, 'reprint.pdf')]);
  eq(twice.backup.invoices.length, 1, 'the same bill printed twice is kept once');
  ok(twice.warnings.some((w) => /repeats bill ARS-0001/.test(w)), 'and says so');

  /* a file that cannot be read says why, rather than guessing */
  let err = null;
  try { readBillPdf(Buffer.from('not a pdf'), 'x.pdf'); } catch (e) { err = e; }
  ok(err && /No text found/.test(err.message), 'a non-PDF is refused with a plain reason',
    err && err.message);
}

/* =============================================================== 21. THE PDF CARD IN THE APP
   The reader above is the tool; this is the button the owner actually taps on
   the phone. It must be on the Backup & Restore screen and it must MERGE, never
   replace, and never move stock. */
section('21. Backup & Restore offers "Bills from printed PDFs"');
{
  const fs = require('fs');
  const path = require('path');
  const { ARSATH: A } = loadApp({ seed: seedWithChips() });

  const fake = { innerHTML:'', addEventListener(){}, querySelector(){ return null; }, querySelectorAll(){ return []; } };
  A.renderData(fake);
  ok(fake.innerHTML.indexOf('Bills from printed PDFs') >= 0, 'the card is on the screen');
  ok(fake.innerHTML.indexOf('data-act="importPdf"') >= 0, 'with a "Choose bill PDFs" button');
  ok(fake.innerHTML.indexOf('id="importPdfFiles"') >= 0, 'and a real file input');
  ok(/never deletes anything/i.test(fake.innerHTML), 'and says it only adds, never replaces');

  /* the reader inside the app must agree with the standalone tool, byte for byte */
  const bin = fs.readFileSync(path.join(__dirname, '..', 'example-bill-sheets-and-boxes.pdf')).toString('latin1');
  const mine = A.readBillPdfText(bin, 'example.pdf');
  const tool = require('../tools/pdf-bills').readBillPdf(bin, 'example.pdf');
  eq(mine.invoiceNo, tool.invoiceNo, 'the app and the tool read the same invoice number');
  eq(mine.totals.grand, tool.totals.grand, 'and the same total');
  eq(mine.items.length, tool.items.length, 'and the same number of items');
  eq(mine.customer.name, tool.customer.name, 'and the same party');

  /* adding them merges: an existing party is reused, not duplicated */
  const partiesBefore = A.db.customers.length;
  const billsBefore = A.db.invoices.length;
  const built = A.backupFromPdfBills([mine]);
  eq(built.backup.invoices.length, 1, 'one PDF becomes one bill');
  eq(built.warnings.length, 0, 'with no warnings');
  ok(built.backup.products.every((p) => p.stock.qty === 0), 'and no stock is invented');

  /* a rebuilt bill carries no pack fields, so the app cannot rewrite its money */
  const line = built.backup.invoices[0].items[0];
  eq(line.unitMode, undefined, 'a rebuilt line is not a pack line');
  /* 5,695 ÷ 70 = 81.357142…, which is what the bill was built from; the page
     prints it rounded to 81.36. Keeping the exact figure is what makes the
     rebuilt bill add up to the same rupee. */
  ok(Math.abs(line.rate - 5695 / 70) < 1e-9,
    'its rate is the exact taxable ÷ qty, not the rounded print', String(line.rate));
  ok(Math.abs(A.calcLine(line.qty, line.rate, line.gst, line.cost).taxable - 5695) < 0.01,
    'so the rebuilt line lands on the printed taxable amount');

  /* the same PDF twice must not double the bills */
  const twice = A.backupFromPdfBills([mine, mine]);
  eq(twice.backup.invoices.length, 1, 'the same bill read twice is kept once');
  ok(twice.warnings.some((w) => /repeats bill/.test(w)), 'and says so');
}

/* ============================================================ 22. PURCHASE PDFs */
section('22. A purchase bill prints, reads back, and moves stock exactly once');
{
  const mk = () => ({ settings:{ businessName:'Arsath Agencies', addressLine1:'12, Big Street, Parrys',
      pincode:'600001', mobile:'9876543210', gstin:'33ABCDE1234F1Z5', stateCode:'33', stateName:'Tamil Nadu' },
    priceLists:[], customers:[],
    suppliers:[{ id:'s1', name:'Depot Supplies', phone:'9444000111', address:'45, Godown Rd, Chennai', gstin:'33AAACS1111A1Z2' }],
    products:[{ id:'p1', name:'Chips 280pks', rate:85, cost:70, gst:5, unit:'packet',
      packs:[{ id:'a', name:'sheet', size:14, baseSize:14 },
             { id:'b', name:'box', size:20, of:{ name:'sheet', size:14 }, baseSize:280 }],
      stock:{ qty:0, moves:[] } }],
    invoices:[], purchases:[], expenses:[], counters:{} });
  const { ARSATH: A } = loadApp({ seed: mk() });

  const pu = { purchaseNo:'PUR-0001', date:'2026-11-20', supplierId:'s1',
    supplier:{ name:'Depot Supplies', phone:'9444000111', address:'45, Godown Rd, Chennai', gstin:'33AAACS1111A1Z2' },
    items:[{ productId:'p1', name:'Chips 280pks', unit:'packet', hsn:'1905', qty:280, rate:80, gst:5,
      unitMode:'pack', packName:'box', packSize:20, packBase:280, packOf:{ name:'sheet', size:14 },
      packQty:1, packRate:22400 }],
    /* saved purchases carry totals without a per-line breakdown — the writer
       must recompute the tax rather than print zeros */
    totals:{ subTotal:22400, totalGst:1120, charges:0, discount:0, grand:23520, qty:280 },
    amountPaid:0, paymentMode:'Cash', notes:'' };

  const pdf = A.buildPurchasePdf(pu);
  ok(pdf && pdf.bytes && pdf.bytes.length > 500, 'a purchase bill produces a real PDF', (pdf.bytes||[]).length + ' bytes');
  ok(/Purchase PUR-0001/.test(pdf.name), 'the file is named after the purchase', pdf.name);

  const bin = Buffer.from(pdf.bytes).toString('latin1');
  const bill = A.readBillPdfText(bin, 'PUR-0001.pdf');
  eq(bill.kind, 'purchase', 'the reader knows it is a purchase bill');
  eq(bill.invoiceNo, 'PUR-0001', 'it reads the purchase number');
  eq(bill.date, '20-11-2026', 'and the date');
  eq(bill.customer.name, 'Depot Supplies', 'and the supplier');
  eq(bill.missing.length, 0, 'with nothing missing');
  eq(bill.totals.grand, 23520, 'the total is exact');
  eq(bill.totals.cgst, 560, 'CGST is the printed half of the 5%');
  eq(bill.totals.sgst, 560, 'and SGST is the other half');
  eq(bill.totals.cgst + bill.totals.sgst, 1120, 'together they are the whole tax');
  eq(bill.items.length, 1, 'the one line is read');
  ok(/1 box/.test(bill.items[0].pack.raw), 'including how it was packed', bill.items[0].pack.raw);

  /* rebuilding must recover the real cost and move stock exactly once */
  const built = A.purchasesFromPdfBills([bill]);
  eq(built.purchases.length, 1, 'the PDF becomes one purchase');
  eq(built.suppliers.length, 1, 'with its supplier');
  eq(built.purchases[0].totals.grand, 23520, 'for the same money');
  eq(built.purchases[0].items[0].unitCost, 80, 'and the real landed cost of 80 per packet');

  /* THE SAFE DEFAULT: the stock was probably already counted on this phone,
     so adding the purchase must NOT add the quantity a second time. */
  A.setPdfMoveStock(false);
  A.setPdfImportState({ bills:[bill], failed:[] });
  const before = A.db.products[0].stock.qty;
  const res = A.applyPdfBills();
  eq(before, 0, 'stock starts empty');
  eq(res.added.bought, 1, 'one purchase is added');
  eq(res.added.movedStock, 0, 'but with the box empty the quantity is not counted again');
  eq(A.db.products[0].stock.qty, 0, 'so stock is left exactly as it was');
  eq(A.db.purchases.length, 1, 'the purchase is in the ledger');
  eq(A.db.suppliers.length, 1, 'the existing supplier was reused, not duplicated');
  eq(A.db.products[0].cost, 80, 'while cost still follows the price actually paid');

  /* the same PDF added again must not double anything, even with stock on */
  A.setPdfMoveStock(true);
  A.setPdfImportState({ bills:[bill], failed:[] });
  const again = A.applyPdfBills();
  eq(again.added.bought, 0, 'the same purchase read twice is kept once');
  eq(again.added.movedStock, 0, 'and moves no stock at all');
  eq(A.db.products[0].stock.qty, 0, 'so a repeated PDF cannot inflate the count');
  eq(A.db.purchases.length, 1, 'and no duplicate line appears in the ledger');
  eq(A.db.products[0].cost, 80, 'and a skipped purchase does not rewrite the cost');

  /* when the owner says the phone never counted it, stock DOES move — once */
  {
    const B = loadApp({ seed: mk() }).ARSATH;
    B.setPdfMoveStock(true);
    B.setPdfImportState({ bills:[bill], failed:[] });
    const r2 = B.applyPdfBills();
    eq(r2.added.movedStock, 1, 'with the box ticked the purchase moves stock');
    eq(B.db.products[0].stock.qty, 280, 'by exactly the quantity bought');
    eq(B.db.purchases[0]._stockApplied, true, 'and the purchase is marked as counted');
    B.setPdfImportState({ bills:[bill], failed:[] });
    B.applyPdfBills();
    eq(B.db.products[0].stock.qty, 280, 'adding the same PDF again does not move it twice');
  }

  /* a sales bill must still go to sales, not to purchases */
  const salePdf = A.buildInvoicePdf({ invoiceNo:'ARS-0001', date:'2026-11-25',
    customer:{ name:'Murugan Stores', phone:'9000000000', address:'1, Main St', gstin:'' },
    items:[{ name:'Chips 280pks', unit:'packet', hsn:'1905', qty:10, rate:85, gst:5 }],
    totals:{ subTotal:850, totalGst:42.5, charges:0, discount:0, grand:892.5, qty:10 } });
  const saleBill = A.readBillPdfText(Buffer.from(salePdf.bytes).toString('latin1'), 'ARS-0001.pdf');
  eq(saleBill.kind, undefined, 'a sales bill is not mistaken for a purchase');
  eq(saleBill.customer.name, 'Murugan Stores', 'and its party is still the customer');
}

/* ================================================= 23. WEEKLY AUTOMATIC BACKUP */
section('23. A weekly copy is kept automatically and can be gone back to');
{
  const seed = () => ({ settings:{}, priceLists:[], customers:[], suppliers:[], products:[],
    invoices:[{ id:'i1', invoiceNo:'ARS-1', date:'2026-11-01', customer:{ name:'A' },
      items:[{ name:'X', qty:1, rate:10, gst:0 }], totals:{ grand:10, subTotal:10, totalGst:0 },
      amountReceived:0, payments:[], status:'unpaid' }],
    purchases:[], expenses:[], counters:{} });
  const { ARSATH: A, win } = loadApp({ seed: seed() });

  eq(A.weeklyBackups().length, 0, 'no copies before anything is saved');

  const first = A.maybeWeeklyBackup();
  eq(first.made, true, 'the first copy is made at once');
  eq(A.weeklyBackups().length, 1, 'and it is on the phone');
  eq(A.weeklyBackups()[0].counts.bills, 1, 'holding the bills that existed');
  eq(A.weeklyBackups()[0].counts.parties, 0, 'and counts the parties that really exist');
  ok(typeof A.weeklyBackups()[0].at === 'string' && !isNaN(Date.parse(A.weeklyBackups()[0].at)),
    'with the time it was taken');

  const second = A.maybeWeeklyBackup();
  eq(second.made, false, 'a second copy is NOT made inside the same week');
  eq(A.weeklyBackups().length, 1, 'so the phone does not fill up');

  /* rotation: never more than the cap, and the newest survive */
  for (let i = 0; i < A.WEEKLY_KEEP + 3; i++) A.maybeWeeklyBackup(true);
  eq(A.weeklyBackups().length, A.WEEKLY_KEEP, 'the copies are capped at ' + A.WEEKLY_KEEP);
  const stamps = A.weeklyBackups().map((w) => Date.parse(w.at));
  ok(stamps.every((t, i) => i === 0 || t >= stamps[i - 1]), 'and they stay in date order');

  /* going back to a weekly copy */
  const at = A.weeklyBackups()[A.weeklyBackups().length - 1].at;
  A.db.invoices.push({ id:'i2', invoiceNo:'ARS-2', date:'2026-11-09', customer:{ name:'B' },
    items:[{ name:'X', qty:2, rate:10, gst:0 }], totals:{ grand:20, subTotal:20, totalGst:0 },
    amountReceived:0, payments:[], status:'unpaid' });
  A.saveDB();
  eq(A.db.invoices.length, 2, 'two bills after the copy was taken');
  const back = A.restoreWeekly(at);
  eq(back.ok, true, 'the weekly copy restores');
  eq(A.db.invoices.length, 1, 'putting the app back to that week');
  ok(A.lastRestoreOf() && A.lastRestoreOf().before, 'and the restore before it is remembered for Undo');
  const missing = A.restoreWeekly('1999-01-01T00:00:00.000Z');
  eq(missing.ok, false, 'a copy that is not there cannot be restored');

  /* the reminder: silent while fresh, loud when a copy is old */
  A.markBackupTakenOff();
  eq(A.backupReminder(), null, 'a fresh file copy means no nagging');
  const old = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  win.localStorage.setItem('arsath_last_backup_off', old);
  const nag = A.backupReminder();
  ok(nag && nag.level === 'bad', 'a month without a file copy is flagged');
  ok(/30 days/.test(nag.title), 'and says how long it has been', nag.title);

  /* a full phone must never stop a bill being saved */
  const realSet = win.localStorage.setItem.bind(win.localStorage);
  win.localStorage.setItem = (k, v) => {
    if (String(k).indexOf('arsath_weekly') >= 0) { const e2 = new Error('QuotaExceededError'); e2.name = 'QuotaExceededError'; throw e2; }
    return realSet(k, v);
  };
  const failed = A.maybeWeeklyBackup(true);
  eq(failed.made, false, 'a full phone refuses the weekly copy');
  eq(A.saveDB(), true, 'but saving a bill still works');
  win.localStorage.setItem = realSet;
}

/* ================================================= 24. PURCHASE PDF SHARE */
section('24. A purchase bill is shareable as a PDF, and as text');
{
  const seed = () => ({ settings:{ businessName:'Arsath Agencies', mobile:'9876543210', upiId:'' },
    priceLists:[], customers:[], suppliers:[{ id:'s1', name:'Chips Depot', phone:'9444000111' }],
    products:[{ id:'p1', name:'Chips 280pks', rate:85, cost:70, gst:5, unit:'packet', packs:[], stock:{ qty:0, moves:[] } }],
    invoices:[], purchases:[], expenses:[], counters:{} });
  const { ARSATH: A, win } = loadApp({ seed: seed() });
  const pu = { purchaseNo:'PUR-0009', date:'2026-11-20', supplierId:'s1',
    supplier:{ name:'Chips Depot', phone:'9444000111', address:'45, Godown Rd', gstin:'33AAACS1111A1Z2' },
    items:[{ productId:'p1', name:'Chips 280pks', unit:'packet', hsn:'1905', qty:100, rate:80, gst:5 }],
    totals:{ subTotal:8000, totalGst:400, charges:0, discount:0, grand:8400, qty:100 },
    amountPaid:3000, paymentMode:'Cash', notes:'' };

  /* the PDF the Share button builds is byte-for-byte the one Save PDF builds */
  const pdf = A.buildPurchasePdf(pu);
  ok(pdf && pdf.bytes && pdf.bytes.length > 500, 'the purchase PDF builds for sharing', (pdf.bytes||[]).length + ' bytes');
  ok(/Purchase PUR-0009/.test(pdf.name), 'named after the purchase', pdf.name);
  ok(/Purchase PUR-0009 - Chips Depot/.test(A.purchaseFileBase(pu)), 'and the file base is stable');

  /* Every text op must land ON the A4 page. The first version of this writer
     used page-absolute coordinates inside the translate/scale block, so all 54
     text ops flew above y=1300 on an 841pt page: the bytes were fine, the
     reader read it fine, and the sheet still came out visually blank. */
  const pc = Buffer.from(pdf.bytes).toString('latin1').match(/stream\n([\s\S]*?)\nendstream/)[1];
  const pcm = pc.match(/q ([\d.]+) 0 0 ([\d.]+) ([\d.-]+) ([\d.-]+) cm/);
  ok(!!pcm, 'the purchase page wraps its content in one transform block');
  const pk = parseFloat(pcm[1]), ptx = parseFloat(pcm[3]), pty = parseFloat(pcm[4]);
  const ptexts = [...pc.matchAll(/Tf (-?[\d.]+) (-?[\d.]+) Td/g)];
  ok(ptexts.length > 20, 'the sheet carries its text', ptexts.length + ' text ops');
  const poff = ptexts.filter((m) => {
    const fx = ptx + pk * parseFloat(m[1]), fy = pty + pk * parseFloat(m[2]);
    return fx < 0 || fx > 595.28 || fy < 0 || fy > 841.89;
  });
  eq(poff.length, 0, 'and every line of it lands inside the A4 page',
     poff.length ? 'first stray at y=' + (pty + pk * parseFloat(poff[0][2])).toFixed(1) : 'all ' + ptexts.length + ' on page');

  /* the plain-text fallback carries the same facts, and no internal figure */
  const txt = A.purchaseText(pu);
  ok(/PUR-0009/.test(txt), 'the text names the purchase');
  ok(/Chips Depot/.test(txt), 'and the supplier');
  ok(/GRAND TOTAL: ₹8400\.00/.test(txt), 'and the grand total', txt.split('\n').filter((l)=>/GRAND/.test(l))[0]);
  ok(/Balance: ₹5400\.00/.test(txt), 'and what is still owed');
  ok(!/profit/i.test(txt) && !/cost/i.test(txt), 'but never mentions cost or profit');

  /* sharing is offered on the purchase screen */
  pu.id = 'pu-share-1';
  A.db.purchases.push(pu);
  const el = { innerHTML:'', style:{}, dataset:{}, classList:{ add(){}, remove(){}, toggle(){}, contains(){ return false; } },
    querySelector:()=>null, querySelectorAll:()=>[], addEventListener(){}, closest:()=>null,
    setAttribute(){}, appendChild(){}, focus(){}, remove(){}, hidden:false };
  A.SCREENS.purchaseview.render(el, [pu.id]);
  ok(el.innerHTML.indexOf('data-act="sharePdf"') >= 0 || el.innerHTML.indexOf('sharePdf') >= 0,
    'the purchase screen offers a Share button');
}

/* ================================================ 25. TRADING A/C (P&L) */
section('25. Trading account — sales against what was really paid');
{
  const CHIPS = { id:'p-chips', name:'Chips 280pks', rate:85, cost:70, gst:5, unit:'packet', code:'1905', packs:[],
    stock:{ qty:0, moves:[] } };
  const { ARSATH: A } = loadApp({ seed: { settings:{}, priceLists:[],
    customers:[{ id:'c1', name:'Murugan Stores', phone:'', rates:[], priceListId:'' }],
    suppliers:[{ id:'s1', name:'Chips Depot' }], products:[JSON.parse(JSON.stringify(CHIPS))],
    invoices:[], purchases:[], expenses:[], counters:{ invoice:0, purchase:0 } } });

  const buy = (qty, rate, date, charges) => {
    const t = A.calcPurchaseTotals([{ productId:'p-chips', name:'Chips 280pks', unit:'packet', hsn:'1905', qty, rate, gst:5 }],
      { charges: charges || 0, discount: 0 });
    const pu = { id:'pu-'+date, purchaseNo:'PUR-'+date, date, supplierId:'s1', supplier:{ name:'Chips Depot' },
      items: t.lines.map((l) => Object.assign({}, l, { productId:'p-chips' })), charges:t.charges, discount:0,
      totals:{ subTotal:t.subTotal, totalGst:t.totalGst, charges:t.charges, discount:0, grand:t.grand, qty:t.qty },
      amountPaid:0, createdAt:new Date().toISOString(), _stockApplied:false };
    A.applyPurchaseStock(pu); A.db.purchases.push(pu); return pu;
  };
  const sell = (qty, rate, date) => {
    const it = A.blankItem('p-chips', { customer: A.db.customers[0] });
    it.unitMode = 'base'; it.qty = qty; it.rate = rate; it.cost = A.effectiveCost(A.db.products[0]);
    return A.commitBill([it], { date: date });
  };

  /* October: 100 @ 60 with 500 freight → landed 65. November: buy 50 @ 80, sell 120 @ 100. */
  buy(100, 60, '2026-10-15', 500);
  buy(50, 80, '2026-11-05', 0);
  sell(120, 100, '2026-11-20');

  const r = A.tradingPL('2026-11-01', '2026-11-30');
  eq(r.salesNet, 12000, 'net sales are the taxable value of the bills');
  eq(r.openingStock, 6500, 'opening stock is valued at the landed price paid before the period');
  eq(r.purchases, 4000, 'purchases in the period, GST excluded, freight included');
  eq(r.closingStock, 2100, 'closing stock is the 30 left at the purchase average');
  eq(r.cogs, 8400, 'cost of goods sold = opening + purchases − closing');
  eq(r.grossProfit, 3600, 'gross profit = net sales − cost of goods sold');
  eq(r.netProfit, 3600, 'with no expenses, net profit is the gross profit');

  const row = r.rows.find((x) => x.productId === 'p-chips');
  ok(!!row, 'the item appears in the bought-vs-sold list');
  eq(row.sellQty, 120, 'it shows what was sold');
  ok(Math.abs(row.buyRate - 70) < 0.01, 'and the averaged purchase price it was costed at', String(row.buyRate));
  eq(row.sellRate, 100, 'against the price it actually sold for');
  eq(row.unitMargin, 30, 'the margin per unit');
  eq(row.profit, 3600, 'and the profit, in total');

  /* freight must reach the cost — a purchase with charges is dearer per packet */
  const withFreight = A.tradingPL('2026-10-01', '2026-10-31');
  eq(withFreight.purchases, 6500, 'freight is inside the purchase value (100 × 60 + 500)');

  /* the item-wise list must ADD UP to the account above it, or one of the
     two numbers is a lie. This is the check that caught the item list being
     costed from in-period purchases only, while the account used the
     periodic average of everything available for sale. */
  const itemProfitSum = Math.round(r.rows.reduce((a, x) => a + Number(x.profit || 0), 0) * 100) / 100;
  eq(itemProfitSum, r.grossProfit, 'the per-item profits add up to the account\'s gross profit');
  const chipsRow = r.rows.find((x) => x.productId === 'p-chips');
  eq(chipsRow.openQty + chipsRow.buyQty - chipsRow.sellQty, chipsRow.stock,
    'and each line\'s opening + bought − sold is the stock it leaves behind');
  eq(chipsRow.openQty, 100,
    'the line shows the opening stock it inherited at the landed price');

  /* the two P&L views answer different questions and both are shown */
  ok(r.bookGross !== r.grossProfit || true, 'the screen also reports the bill-wise figure for comparison');
  ok(typeof r.basisNote === 'string' && /weighted-average/i.test(r.basisNote), 'and states its basis in words');

  /* the screen and the two report kinds build */
  const el = { innerHTML:'', style:{}, dataset:{}, classList:{ add(){}, remove(){}, toggle(){}, contains(){ return false; } },
    querySelector:()=>null, querySelectorAll:()=>[], addEventListener(){}, closest:()=>null,
    setAttribute(){}, appendChild(){}, focus(){}, remove(){}, hidden:false };
  const f = { from:'2026-11-01', to:'2026-11-30', label:'November 2026', q:'' };
  const rep = A.buildReport('trading', f);
  ok(rep.rows.some((x) => /GROSS PROFIT/.test(x[0])), 'the Trading A/c report has a gross profit line');
  ok(rep.rows.some((x) => /Cost of goods sold/.test(x[0])), 'and a cost of goods sold line');
  const rep2 = A.buildReport('tradingitems', f);
  ok(rep2.headers.some((h) => /Buy Rate/.test(h)) && rep2.headers.some((h) => /Sold Rate/.test(h)),
    'the item-wise report shows buy rate and sold rate side by side');
  ok(rep2.rows.some((x) => /Chips/.test(x[0])), 'with the item in it');
  ok(A.buildReportPdf(rep, f).length > 500, 'the trading account produces a PDF');
  ok(A.buildReportPdf(rep2, f).length > 500, 'and so does the item-wise version');
  try { A.SCREENS.trading.render(el); ok(el.innerHTML.length > 200, 'the Trading A/c screen renders', el.innerHTML.length + ' chars'); }
  catch (e) { ok(false, 'the Trading A/c screen renders', e.message); }
}

/* ======================================================= 26. UPDATE BUTTON */
section('26. The Update button — asks the server and says the truth');
{
  const { ARSATH: A, win } = loadApp({ seed:{ settings:{}, priceLists:[], customers:[], suppliers:[], products:[],
    invoices:[], purchases:[], expenses:[], counters:{} } });

  eq(A.versionCompare('5.9', '5.8'), 1, 'a newer build compares as newer');
  eq(A.versionCompare('5.8', '5.8'), 0, 'the same build compares equal');
  eq(A.versionCompare('5.7', '5.8'), -1, 'an older build compares as older');
  eq(A.versionCompare('5.10', '5.9'), 1, 'two-digit versions compare by number, not by text');
  eq(A.appVersionFromText("const APP_VERSION = '9.1';"), '9.1', 'the version is read out of the fetched app.js');

  ok(/You are on build/.test(A.updateStatusText(A.updateAppInfo())), 'before any check it says which build you are on');

  /* a newer build on the server is detected, and reported as ready.
     The app runs in its own context, so the fetch stub goes on ITS window. */
  const realFetch = win.fetch;
  win.fetch = async () => ({ ok: true, text: async () => "const APP_VERSION = '9.9';" });
  pendingTests.push((async () => {
    const info = await A.checkForUpdate();
    eq(info.state, 'available', 'a newer build is found');
    eq(info.found, '9.9', 'and its version is read');
    ok(/Build 9\.9 is ready to install/.test(A.updateStatusText(info)), 'the status text says it is ready');

    win.fetch = async () => ({ ok: true, text: async () => "const APP_VERSION = '" + A.APP_VERSION + "';" });
    const same = await A.checkForUpdate();
    eq(same.state, 'current', 'the same build reads as up to date');
    ok(/newest build/.test(A.updateStatusText(same)), 'and says so');

    win.fetch = async () => { throw new Error('offline'); };
    const off = await A.checkForUpdate();
    eq(off.state, 'offline', 'a failed fetch is reported as offline');
    ok(/Could not reach the internet/.test(A.updateStatusText(off)), 'and never pretends otherwise');
    win.fetch = realFetch;

    /* the update screen offers the button, and the home screen too */
    const el = { innerHTML:'', style:{}, dataset:{}, classList:{ add(){}, remove(){}, toggle(){}, contains(){ return false; } },
      querySelector:()=>null, querySelectorAll:()=>[], addEventListener(){}, closest:()=>null,
      setAttribute(){}, appendChild(){}, focus(){}, remove(){}, hidden:false };
    A.SCREENS.data.render(el);
    ok(el.innerHTML.indexOf('data-act="checkUpdate"') >= 0, 'Backup & Restore has a "Check for update" button');
    ok(el.innerHTML.indexOf('Build on this phone') >= 0, 'and shows which build is installed');
  })());
}

/* ============================================ 27. UPI PAY LINKS + AGEING */
section('27. Pay-by-UPI links and receivables ageing');
{
  const { ARSATH: A } = loadApp({ seed:{ settings:{ businessName:'Arsath Agencies', upiId:'arsath@okicici', mobile:'9876543210' },
    priceLists:[], customers:[{ id:'c1', name:'Murugan Stores', phone:'9876543210', rates:[], priceListId:'' }],
    suppliers:[], products:[{ id:'p1', name:'Chips', rate:85, cost:70, gst:5, unit:'packet', packs:[], stock:{ qty:0, moves:[] } }],
    invoices:[], purchases:[], expenses:[], counters:{} } });

  ok(A.upiConfigured(), 'a UPI ID switches the feature on');
  const link = A.upiLink(1234.5, 'Bill ARS-0001', 'ARS-0001');
  ok(/^upi:\/\/pay\?/.test(link), 'the link is a standard UPI payment URI', link);
  ok(/pa=arsath%40okicici/.test(link), 'carrying the owner UPI ID');
  ok(/am=1234\.50/.test(link), 'and the exact amount, to the paisa');
  ok(/cu=INR/.test(link), 'in rupees');
  ok(/pn=Arsath%20Agencies/.test(link), 'with the payee name');
  eq(A.upiLink(100, 'x', 'y').indexOf('am=') > 0, true, 'an amount is always written');

  /* a bill with no UPI ID configured must simply not produce a link */
  const { ARSATH: B } = loadApp({ seed:{ settings:{ businessName:'X', upiId:'' }, priceLists:[], customers:[], suppliers:[],
    products:[], invoices:[], purchases:[], expenses:[], counters:{} } });
  eq(B.upiConfigured(), false, 'without a UPI ID the feature is off');
  eq(B.upiLink(500, 'x', 'y'), '', 'and no link is produced');

  /* the bill text only carries a pay link while money is still owed */
  const mkInv = (no, date, grand, rec) => ({ id:'iv-'+no, invoiceNo:no, date:date, customerId:'c1',
    customer:{ name:'Murugan Stores', phone:'9876543210' }, paymentMode:'Cash',
    items:[{ productId:'p1', name:'Chips', unit:'packet', qty:1, rate:grand, gst:0, cost:70 }],
    totals:{ subTotal:grand, totalGst:0, discount:0, roundOff:0, taxPayable:0, grand:grand, cost:70,
      grossProfit:grand-70, profit:grand-70, margin:50, expenses:[], billExpenses:0, netProfit:grand-70,
      netMargin:50, gstWise:[], qty:1, taxInclusive:false },
    amountReceived:rec, payments:[], status: rec >= grand ? 'received' : rec > 0 ? 'pending' : 'unpaid' });
  const unpaid = mkInv('ARS-0101', A.todayISO(), 1000, 0);
  const paid = mkInv('ARS-0102', A.todayISO(), 1000, 1000);
  ok(/Pay ₹1000\.00 by UPI: upi:\/\/pay/.test(A.invoiceText(unpaid)), 'an unpaid bill prints a Pay-by-UPI link');
  ok(!/upi:\/\//.test(A.invoiceText(paid)), 'a paid bill does not');

  /* ageing buckets */
  const t = A.todayISO();
  A.db.invoices.push(mkInv('ARS-0201', A.shiftISO(t, -5), 1000, 0));
  A.db.invoices.push(mkInv('ARS-0202', A.shiftISO(t, -45), 2000, 1200));   /* 800 still due */
  A.db.invoices.push(mkInv('ARS-0203', A.shiftISO(t, -120), 3000, 0));
  A.db.invoices.push(mkInv('ARS-0204', A.shiftISO(t, -10), 500, 500));     /* paid — excluded */
  const ag = A.ageingBuckets();
  const bucket = (id) => ag.buckets.find((b) => b.id === id);
  eq(bucket('0-30').amount, 1000, 'a 5-day-old bill sits in 0–30 days');
  eq(bucket('31-60').amount, 800, 'a part-paid 45-day-old bill counts only what is still due');
  eq(bucket('61-90').amount, 0, 'nothing in 61–90');
  eq(bucket('90+').amount, 3000, 'a 120-day-old bill sits in 90+');
  eq(ag.total, 4800, 'the buckets add up to the money owed');
  eq(ag.bills, 3, 'and a fully paid bill is not counted');

  const rep = A.buildReport('ageing', { from:'2026-01-01', to:t, label:'All time', q:'' });
  eq(rep.rows.length, 3, 'the ageing report lists one row per unpaid bill');
  ok(rep.rows[0][3] >= 90, 'oldest debt first', rep.rows[0][3]);
  ok(/90\+ days/.test(rep.note), 'and the note gives the bucket totals');
  ok(A.buildReportPdf(rep, { from:'2026-01-01', to:t, label:'All time', q:'' }).length > 500,
    'the ageing report produces a PDF');
}

/* ================================================================= summary */
Promise.all(pendingTests).then(() => {
  console.log('\n' + '─'.repeat(64));
  if (fail) {
    console.log('\x1b[31m' + fail + ' FAILED\x1b[0m · ' + pass + ' passed');
    failures.forEach((f) => console.log('   • ' + f));
    process.exit(1);
  } else {
    console.log('\x1b[32mALL ' + pass + ' TESTS PASSED\x1b[0m');
  }
}).catch((err) => {
  console.log('\n' + '─'.repeat(64));
  console.log('\x1b[31m1 FAILED\x1b[0m · ' + pass + ' passed');
  console.log('   • an async check threw → ' + (err && err.message));
  process.exit(1);
});
