/* Turn bills read out of PDFs into a backup file this app can restore.
 *
 * This is the "my phone only has the printed bills" path: every bill in the
 * app's own PDF carries the number, date, party, item, packing, quantity, rate,
 * GST and total. Those are copied across exactly as printed.
 *
 * WHAT IS DELIBERATELY NOT INVENTED
 *   - new bill ids / payment ids are generated (a restore file needs them)
 *   - a bill's cost is left at the printed selling price, which understates
 *     profit rather than flattering it, and is flagged in `notes`
 *   - stock is NOT rebuilt from these bills (see below)
 *
 * STOCK: rebuilding stock from PDFs would double-count against whatever the
 * owner has already entered since. Every rebuilt bill is marked
 * `_stockApplied: true` — the same flag v1-imported bills carry — so restoring
 * does not move stock. The owner sets the real count once in Stock → Opening.
 *
 * Run: node tools/pdf-to-backup.js <pdfs...> --out rebuilt-backup.json
 *      node tools/pdf-to-backup.js --selftest
 */
'use strict';

const crypto = require('crypto');

const pad = (n, w) => String(n).padStart(w, '0');
let seq = 0;
function uid(prefix) {
  seq += 1;
  return prefix + '_' + crypto.randomBytes(4).toString('hex') + pad(seq, 3);
}
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n; };
const nowStamp = () => new Date().toISOString();

/* "28-11-2026" or "28/11/2026" -> "2026-11-28" (the app stores ISO days) */
function toISODate(txt) {
  const t = String(txt || '').trim();
  let m = t.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{2,4})$/);
  if (m) {
    let [_, d, mo, y] = m;
    if (y.length === 2) y = '20' + y;
    return y + '-' + pad(mo, 2) + '-' + pad(d, 2);
  }
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return t;
  return '';
}

/* The pack description on the bill -> the line's pack fields, so the rebuilt
   bill says "1 box x20 sheets of 14 packets" exactly like the original. */
function packFields(pack, qty) {
  if (!pack || !(pack.base > 0) || !pack.packs) return {};
  const base = r2(pack.base);
  const packs = r2(pack.packs);
  if (!(packs > 0)) return {};
  /* the printed total is the truth; a rounded pack count must not change it */
  const perBase = qty > 0 ? qty / base : 1;
  const packOf = pack.per > 0 && pack.unit && /sheet|cover|box|pack/i.test(pack.unit)
    ? { name: String(pack.inner || 'sheet'), size: r2(pack.per) }
    : null;
  const name = String(pack.unit || 'pack').replace(/s$/i, '');
  const size = pack.per > 0 ? r2(pack.per) : base;
  return {
    unitKey: '__from_pdf', unitMode: 'pack', packName: name,
    packSize: size, packBase: base, packOf,
    packQty: r2(packs * perBase), packRate: r2((packs * perBase) > 0 ? (qty / (packs * perBase)) * base : 0),
    packPriceEdited: false
  };
}

function buildBill(b, products, customers, opts) {
  const o = opts || {};
  const date = toISODate(b.date);
  const invNo = String(b.invoiceNo || '').trim() || ('PDF-' + (date || 'unknown'));

  /* the party: reuse an existing one with the same name, else make it */
  let cust = customers.find((c) => String(c.name || '').trim().toLowerCase() ===
    String(b.customer.name || '').trim().toLowerCase());
  if (!cust) {
    cust = { id: uid('c'), created: nowStamp(), updated: nowStamp(),
      name: b.customer.name || 'Customer', phone: b.customer.phone || '',
      address: b.customer.address || '', gstin: b.customer.gstin || '',
      city: '', email: '', notes: '', priceListId: '', rates: [] };
    customers.push(cust);
  } else {
    if (!cust.phone && b.customer.phone) cust.phone = b.customer.phone;
    if (!cust.address && b.customer.address) cust.address = b.customer.address;
  }

  /* the GST rate is not printed per line, but its amount is: rate = tax/taxable.
     Both halves are printed rounded, so take the same rate on both. */
  const gstOf = (it) => {
    const tax = num(it.cgst) + num(it.sgst);
    const base = num(it.taxable);
    if (!(tax > 0) || !(base > 0)) return 0;
    return r2(Math.round((tax / base) * 1000) / 10);
  };

  const items = b.items.map((it) => {
    /* Products are matched by name only to LINK history; a missing one is not
       created here, because a product's rate and cost must not be guessed from
       a bill. */
    const prod = products.find((p) => String(p.name || '').trim().toLowerCase() ===
      String(it.name || '').trim().toLowerCase());
    const qty = num(it.qty);
    /* The per-unit price is taken from TAXABLE ÷ QTY, not from the printed
       "Price/ unit": the app prints a full-precision rate there and rounds it,
       so a pack line can read 81.43 on the page and still add up to 22,800.00.
       Taxable ÷ qty is the exact number the bill was built from. */
    const rate = qty > 0 && num(it.taxable) > 0 ? num(it.taxable) / qty : num(it.rate);
    return {
      productId: prod ? prod.id : null, name: String(it.name || 'Item'),
      unit: String(it.unit || 'pcs'), hsn: String(it.hsn || ''),
      qty, rate, gst: gstOf(it),
      /* a historical bill's cost is unknown; the selling price is used, so the
         profit reads as zero rather than being invented */
      cost: rate,
      /* NO pack fields: a rebuilt bill keeps the printed qty/rate/taxable as-is.
         Setting unitMode:'pack' makes the app re-derive qty from the pack count
         and rewrite money that is already correct on the page. */
      source: 'manual', sourceLabel: 'From PDF bill ' + invNo, priceListId: null,
      _packText: it.pack ? it.pack.raw : ''
    };
  }).filter((it) => it.name && it.qty > 0);

  const amount = num(b.totals.grand) || items.reduce((s, it) => s + it.total, 0);
  const recd = num(b.totals.received);
  return {
    id: uid('inv'), invoiceNo: invNo, date, customerId: cust.id,
    customer: { name: cust.name, phone: cust.phone, address: cust.address, gstin: cust.gstin },
    priceListId: null, items, discount: 0, roundOff: 0, taxInclusive: false,
    taxPayable: 0, expenses: [],
    totals: { subTotal: num(b.totals.taxable), totalGst: num(b.totals.cgst) + num(b.totals.sgst),
      discount: 0, roundOff: 0, grand: amount },
    amountReceived: recd, payments: recd > 0 ? [{ id: uid('pay'), amount: recd,
      mode: b.mode || 'Cash', date, note: 'From PDF bill', at: nowStamp() }] : [],
    paymentButton: null, status: recd >= amount ? 'received' : 'unpaid',
    paymentMode: b.mode || 'Cash', paymentDate: date, paymentNote: '',
    notes: 'Rebuilt from the printed PDF bill' + (o.file ? ' (' + o.file + ')' : '') +
      '. Cost was left at the selling price, so profit on this bill reads as zero ' +
      'until you re-price it.',
    createdAt: nowStamp(), updatedAt: nowStamp(), _stockApplied: true,
    _fromPdf: true
  };
}

/* Several PDFs may print the same bill (a re-print); keep one. */
function buildBackup(bills, opts) {
  const o = opts || {};
  const products = [], customers = [];
  const invoices = [];
  const warnings = [];
  const seen = new Set();
  bills.forEach((b) => {
    if (b.missing && b.missing.length) {
      warnings.push((b.source || 'a PDF') + ' could not be read: missing ' + b.missing.join(', '));
      return;
    }
    const key = String(b.invoiceNo || '') + '|' + String(b.date || '');
    if (b.invoiceNo && seen.has(key)) {
      warnings.push((b.source || 'a PDF') + ' repeats bill ' + b.invoiceNo + ' — kept once.');
      return;
    }
    seen.add(key);
    const inv = buildBill(b, products, customers, { file: b.source });
    /* when the same product appears twice, the second link must point at it */
    inv.items.forEach((it) => {
      if (it.productId) return;
      const name = String(it.name).trim().toLowerCase();
      let p = products.find((pp) => String(pp.name).trim().toLowerCase() === name);
      if (!p) {
        p = { id: uid('p'), created: nowStamp(), name: String(it.name).trim(),
          rate: r2(it.rate), cost: r2(it.cost), gst: r2(it.gst), unit: it.unit || 'pcs',
          code: it.hsn || '', minQty: '', packs: [], stock: { qty: 0, moves: [] },
          favourite: false, _fromPdf: true };
        products.push(p);
      }
      it.productId = p.id;
      it.sourceLabel = 'From PDF bill ' + inv.invoiceNo;
    });
    invoices.push(inv);
  });
  const dates = invoices.map((i) => i.date).filter(Boolean).sort();
  const backup = {
    version: 4,
    settings: {},
    priceLists: [],
    customers,
    suppliers: [],
    products,
    invoices,
    purchases: [],
    expenses: [],
    counters: {
      invoice: invoices.reduce((mx, iv) => {
        const m = String(iv.invoiceNo).match(/(\d+)\s*$/);
        return m ? Math.max(mx, parseInt(m[1], 10)) : mx;
      }, 0),
      purchase: 0
    },
    _rebuiltFromPdf: { at: nowStamp(), bills: invoices.length, from: dates.length ? dates[0] + ' to ' + dates[dates.length - 1] : '' }
  };
  return { backup, warnings };
}

module.exports = { buildBackup, buildBill, toISODate, packFields };

if (require.main === module) {
  const fs = require('fs');
  const path = require('path');
  const { readBillPdf } = require('./pdf-bills');
  const args = process.argv.slice(2);

  if (args.includes('--selftest')) {
    const { loadApp } = require('../tests/harness');
    const bills = [readBillPdf(fs.readFileSync(path.join(__dirname, '..', 'example-bill-sheets-and-boxes.pdf')), 'example')];
    const { backup, warnings } = buildBackup(bills);
    const { ARSATH: A } = loadApp({ seed: backup });
    console.log('selftest: built a backup from 1 PDF and loaded it into the app');
    console.log('  bills     :', A.db.invoices.length);
    console.log('  customers :', A.db.customers.length);
    console.log('  products  :', A.db.products.length);
    const iv = A.db.invoices[0];
    console.log('  invoice   :', iv.invoiceNo, iv.date, iv.customer.name, '| grand', iv.totals.grand);
    iv.items.forEach((it) => console.log('    ' + it.name + '  qty ' + it.qty + ' @ ' + r2(it.rate) +
      '  gst ' + it.gst + '%  taxable ' + r2(iv.totals.lines[iv.items.indexOf(it)].taxable)));
    const src = bills[0];
    console.log('\n  printed on the page');
    src.items.forEach((it) => console.log('    ' + it.name + '  qty ' + it.qty + '  taxable ' + it.taxable + '  amount ' + it.amount));
    console.log('    total ' + src.totals.grand + '  (cgst ' + src.totals.cgst + ' + sgst ' + src.totals.sgst + ')');
    warnings.forEach((w) => console.log('  ! ' + w));
    /* the rebuilt bill must match the page, to the paisa */
    const got = A.db.invoices[0].totals;
    const checks = [
      ['grand total', Math.abs(got.grand - src.totals.grand) < 0.02],
      ['taxable', Math.abs(got.subTotal - src.totals.taxable) < 0.02],
      ['GST', Math.abs(got.totalGst - (src.totals.cgst + src.totals.sgst)) < 0.02],
      ['every line taxable', src.items.every((it, i) =>
        Math.abs(got.lines[i].taxable - it.taxable) < 0.02)]
    ];
    checks.forEach(([name, pass]) => console.log((pass ? '  ok   ' : '  FAIL ') + name));
    const ok = A.db.invoices.length === 1 && checks.every((c) => c[1]);
    console.log(ok ? '\nSELFTEST PASSED — the app accepts the rebuilt file' : '\nSELFTEST FAILED');
    process.exit(ok ? 0 : 1);
  }

  const outAt = args.indexOf('--out') >= 0 ? args[args.indexOf('--out') + 1] : null;
  const targets = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
  if (!targets.length) {
    console.log('Usage: node tools/pdf-to-backup.js <file.pdf|folder> --out rebuilt-backup.json');
    console.log('       node tools/pdf-to-backup.js --selftest');
    process.exit(1);
  }
  const files = [];
  targets.forEach((t) => {
    const st = fs.statSync(t);
    if (st.isDirectory()) fs.readdirSync(t).filter((f) => /\.pdf$/i.test(f)).sort()
      .forEach((f) => files.push(path.join(t, f)));
    else files.push(t);
  });
  const bills = [], failed = [];
  files.forEach((f) => {
    try { bills.push(readBillPdf(fs.readFileSync(f), path.basename(f))); }
    catch (e) { failed.push(path.basename(f) + ': ' + e.message); }
  });
  const { backup, warnings } = buildBackup(bills);
  const json = JSON.stringify(backup, null, 2);
  const dest = outAt || 'rebuilt-backup.json';
  fs.writeFileSync(dest, json);
  console.log('Read ' + bills.length + ' PDF(s), rebuilt ' + backup.invoices.length + ' bill(s).');
  console.log('  customers ' + backup.customers.length + ' · products ' + backup.products.length +
    ' · bills ' + backup.invoices.length);
  if (backup._rebuiltFromPdf.from) console.log('  dates     ' + backup._rebuiltFromPdf.from);
  warnings.forEach((w) => console.log('  ! ' + w));
  failed.forEach((f) => console.log('  ! ' + f));
  console.log('\nWrote ' + dest + ' — open the app → More → Backup & Restore → Choose backup file.');
}
