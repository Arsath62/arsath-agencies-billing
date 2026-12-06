/* Round-trip proof: make real bills in the app, print them exactly as the shop
   does, read the PDFs back, rebuild a backup, load it into the app, and compare
   every figure against the originals.
 *
 * Run: node tools/roundtrip-check.js
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadApp } = require('../tests/harness');
const { readBillPdf } = require('./pdf-bills');
const { buildBackup } = require('./pdf-to-backup');

const seed = () => ({
  settings: {}, priceLists: [],
  customers: [{ id:'c1', name:'Murugan Stores', phone:'9876500000', address:'5, Market Road, Chennai' },
              { id:'c2', name:'Sri Balaji Traders', phone:'9444000111', address:'12, Bazaar St, Madurai' }],
  suppliers: [],
  products: [
    { id:'p1', name:'Chips 280pks', rate:85, cost:70, gst:5, unit:'packet',
      packs:[{ id:'a', name:'sheet', size:14, baseSize:14 },
             { id:'b', name:'box', size:20, of:{ name:'sheet', size:14 }, baseSize:280 }],
      stock:{ qty:0, moves:[] } },
    { id:'p2', name:'Chips 120pks', rate:12, cost:8, gst:5, unit:'packet',
      packs:[{ id:'c', name:'sheet', size:10, baseSize:10 },
             { id:'d', name:'box', size:12, of:{ name:'sheet', size:10 }, baseSize:120 }],
      stock:{ qty:0, moves:[] } },
    { id:'p3', name:'Banana Chips bag', rate:20, cost:14, gst:12, unit:'packet',
      packs:[{ id:'e', name:'bag', size:24, baseSize:24 }],
      stock:{ qty:0, moves:[] } }
  ],
  invoices: [], purchases: [], expenses: [], counters: { invoice:0, purchase:0 }
});

/* Build one bill with the real draft machinery, so the PDF is genuinely the
   app's own output. */
function makeInvoice(A, spec) {
  const draft = {
    id: null, invoiceNo: spec.no, date: spec.date, customerId: spec.custId,
    customer: JSON.parse(JSON.stringify(A.db.customers.find((c) => c.id === spec.custId))),
    items: [], discount: 0, roundOff: 0, amountReceived: spec.received || 0,
    paymentMode: spec.mode || 'Cash', paymentDate: spec.date,
    paymentNote: '', notes: '', taxInclusive: false, taxPayable: 0, expenses: [],
    priceListId: null, paymentButton: null
  };
  spec.lines.forEach((l) => {
    const prod = A.db.products.find((p) => p.id === l.pid);
    const it = A.blankItem(l.pid, {});
    if (l.unit) A.switchLineUnit(it, l.unit);
    A.handlePackInput(it, 'qty', l.qty);
    if (l.packSize) A.handlePackInput(it, 'packSize', l.packSize);
    if (l.rate != null) { it.rate = l.rate; A.recomputePackLine(it); }
    draft.items.push(it);
  });
  /* commit through the app's own builder, with the draft in place */
  A.setDraft(draft);
  const inv = A.buildInvoiceFromDraft();
  inv.id = 'inv_' + spec.no;
  return inv;
}

const specs = [
  { no:'ARS-0101', date:'2026-11-12', custId:'c1', mode:'Cash', received:5000,
    lines:[ { pid:'p1', unit:'sheet', qty:5 }, { pid:'p1', unit:'box', qty:1 } ] },
  { no:'ARS-0102', date:'2026-11-18', custId:'c2', mode:'UPI', received:0,
    lines:[ { pid:'p2', unit:'box', qty:3 }, { pid:'p3', unit:'bag', qty:2 } ] },
  { no:'ARS-0103', date:'2026-11-24', custId:'c1', mode:'Cash', received:1000,
    lines:[ { pid:'p1', unit:'box', qty:2.5 } ] }
];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-rt-'));
const { ARSATH: A } = loadApp({ seed: seed() });
const originals = [];
const files = [];

specs.forEach((spec) => {
  const inv = makeInvoice(A, spec);
  A.db.invoices.push(inv);
  originals.push(inv);
  const pdf = A.buildInvoicePdf(inv);
  const bytes = Buffer.from(pdf.bytes);
  const file = path.join(tmp, spec.no + '.pdf');
  fs.writeFileSync(file, bytes);
  files.push(file);
});

console.log('Made ' + files.length + ' real bills and printed them with the app:\n');
originals.forEach((iv) => {
  console.log('  ' + iv.invoiceNo + '  ' + iv.date + '  ' + iv.customer.name +
    '  grand ' + iv.totals.grand.toFixed(2) + '  gst ' + iv.totals.totalGst.toFixed(2));
  iv.items.forEach((it) => console.log('      ' + it.name + '  qty ' + it.qty + ' @ ' + it.rate.toFixed(4) +
    '  taxable ' + it.taxable.toFixed(2) + (it.packName ? '  [' + A.packLinePdf(it) + ']' : '')));
});

/* read them back */
const bills = files.map((f) => readBillPdf(fs.readFileSync(f), path.basename(f)));
const { backup, warnings } = buildBackup(bills);
const { ARSATH: B } = loadApp({ seed: backup });
const rebuilt = B.db.invoices;

console.log('\nRead the PDFs back and rebuilt ' + rebuilt.length + ' bills into the app:\n');
let fail = 0;
const check = (name, ok, detail) => {
  if (!ok) fail++;
  console.log('  ' + (ok ? 'ok  ' : 'FAIL') + '  ' + name + (detail ? '   ' + detail : ''));
};

check('bill count', rebuilt.length === originals.length, rebuilt.length + ' vs ' + originals.length);
specs.forEach((spec, i) => {
  const o = originals[i];
  const r = rebuilt.find((x) => x.invoiceNo === spec.no);
  if (!r) { check(spec.no + ' present', false); return; }
  console.log('  -- ' + spec.no);
  check('date', r.date === o.date, r.date + ' vs ' + o.date);
  check('customer', r.customer.name === o.customer.name, r.customer.name + ' vs ' + o.customer.name);
  check('item count', r.items.length === o.items.length, r.items.length + ' vs ' + o.items.length);
  check('grand total', Math.abs(r.totals.grand - o.totals.grand) < 0.02,
    r.totals.grand.toFixed(2) + ' vs ' + o.totals.grand.toFixed(2));
  check('taxable', Math.abs(r.totals.subTotal - o.totals.subTotal) < 0.02,
    r.totals.subTotal.toFixed(2) + ' vs ' + o.totals.subTotal.toFixed(2));
  check('GST', Math.abs(r.totals.totalGst - o.totals.totalGst) < 0.02,
    r.totals.totalGst.toFixed(2) + ' vs ' + o.totals.totalGst.toFixed(2));
  o.items.forEach((oi, k) => {
    const ri = r.items[k];
    if (!ri) { check('line ' + (k + 1), false); return; }
    check('line ' + (k + 1) + ' qty', Math.abs(ri.qty - oi.qty) < 0.001, ri.qty + ' vs ' + oi.qty);
    check('line ' + (k + 1) + ' taxable', Math.abs(B.calcLine(ri.qty, ri.rate, ri.gst, ri.cost).taxable - oi.taxable) < 0.05,
      B.calcLine(ri.qty, ri.rate, ri.gst, ri.cost).taxable.toFixed(2) + ' vs ' + oi.taxable.toFixed(2));
  });
});
if (warnings.length) warnings.forEach((w) => console.log('  ! ' + w));
console.log('\n' + (fail ? fail + ' CHECK(S) FAILED' : 'ROUND TRIP CLEAN — every bill, line and rupee matched'));
process.exit(fail ? 1 : 0);
