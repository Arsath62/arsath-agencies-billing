/* Read bills back out of the PDF files the app itself prints.
 *
 * WHY THIS EXISTS
 * The app's PDFs are uncompressed: every word and number sits in the file as
 * plain text. That makes a printed bill a real copy of the bill, not just a
 * picture of it — if the phone is ever lost, or a restore goes wrong, the shop
 * can rebuild its recent bills from the PDFs it already keeps.
 *
 * WHAT IT DOES NOT DO
 * It does not invent anything. A field that is not on the page stays empty and
 * is listed in `missing`, so the owner can check it. Money is never guessed:
 * totals are re-added and compared with the printed total, and a bill that does
 * not add up is flagged rather than silently accepted.
 *
 * Run: node tools/pdf-bills.js <file.pdf | folder> [--json out.json]
 */
'use strict';

/* ---------------------------------------------------------------- PDF text */

/* Text strings inside a content stream: (...) Tj, with the PDF escapes. */
function unescapePdfString(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '\\') { out += c; continue; }
    const n = s[++i];
    if (n === undefined) break;
    if (n === 'n') out += '\n';
    else if (n === 'r') out += '\r';
    else if (n === 't') out += '\t';
    else if (n === 'b') out += '\b';
    else if (n === 'f') out += '\f';
    else if (n === '(' || n === ')' || n === '\\') out += n;
    else if (n >= '0' && n <= '7') {
      /* \ddd octal */
      let oct = n;
      for (let k = 0; k < 2 && s[i + 1] >= '0' && s[i + 1] <= '7'; k++) oct += s[++i];
      out += String.fromCharCode(parseInt(oct, 8));
    } else out += n;
  }
  return out;
}

/* One placed piece of text, with where it sits and how big it is. */
function textRuns(content) {
  const runs = [];
  let tm = { x: 0, y: 0 };       /* running text position */
  let lead = 0;
  /* BT resets the text matrix — without this every Td adds to the last one and
     the whole page drifts off into nonsense coordinates. */
  const re = /BT|(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+Tm|([-\d.]+)\s+([-\d.]+)\s+Td|([-\d.]+)\s+([-\d.]+)\s+TD|([-\d.]+)\s+TL|([\d.]+)\s+Tf|(\((?:[^()\\]|\\.)*\))\s*Tj|T\*/g;
  let m;
  while ((m = re.exec(content))) {
    if (m[0] === 'BT') { tm = { x: 0, y: 0 }; continue; }
    if (m[1] !== undefined) {
      tm = { x: parseFloat(m[5]), y: parseFloat(m[6]) };
    } else if (m[7] !== undefined) {
      tm = { x: tm.x + parseFloat(m[7]), y: tm.y + parseFloat(m[8]) };
    } else if (m[9] !== undefined) {
      tm = { x: tm.x + parseFloat(m[9]), y: tm.y + parseFloat(m[10]) };
    } else if (m[11] !== undefined) {
      lead = parseFloat(m[11]);
    } else if (m[13] !== undefined) {
      const size = parseFloat(m[12] || '0');
      runs.push({ x: tm.x, y: tm.y, size: size || 9,
        text: unescapePdfString(m[13].slice(1, -1)) });
    } else if (m[0] === 'T*') {
      tm = { x: 0, y: tm.y - (lead || 12) };
    }
  }
  return runs;
}

/* Group runs into visual lines: same y (within half a line), left to right. */
function toLines(runs) {
  const rows = [];
  runs.forEach((r) => {
    if (!String(r.text).trim()) return;
    const hit = rows.find((row) => Math.abs(row.y - r.y) <= Math.max(2, r.size * 0.45));
    if (hit) hit.runs.push(r);
    else rows.push({ y: r.y, size: r.size, runs: [r] });
  });
  rows.sort((a, b) => b.y - a.y);              /* top of page first */
  return rows.map((row) => {
    row.runs.sort((a, b) => a.x - b.x);
    return {
      y: row.y,
      size: row.size,
      cells: row.runs.map((r) => ({ x: r.x, text: r.text })),
      text: row.runs.map((r) => r.text).join(' ').replace(/\s+/g, ' ').trim()
    };
  }).filter((l) => l.text);
}

/* Everything the page says, in reading order. */
function pdfTextLines(content) {
  return toLines(textRuns(content));
}

/* Pull the content streams of a PDF. The app writes them uncompressed; a PDF
   that is compressed is reported clearly rather than decoded wrongly. */
function pdfStreams(buf) {
  const s = buf.toString('latin1');
  const streams = [];
  const re = /stream\r?\n/g;
  let m;
  while ((m = re.exec(s))) {
    const start = m.index + m[0].length;
    const end = s.indexOf('endstream', start);
    if (end < 0) break;
    streams.push(s.slice(start, end));
    re.lastIndex = end + 9;
  }
  const compressed = /\/FlateDecode/.test(s);
  return { streams, compressed };
}

/* ------------------------------------------------------------- bill fields */

const MONEY = (v) => {
  const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
  return isNaN(n) ? 0 : n;
};

/* "5 sheets x14 packets = 70 packet" -> { packs:5, unit:'sheets', inner:'packets',
   per:14, base:70 }. Also the flat form "3 boxes x24 packets = 72 packets". */
function parsePackText(txt) {
  const t = String(txt || '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  const out = { raw: t, packs: 0, unit: '', inner: '', per: 0, base: 0 };
  const total = t.match(/=\s*([\d.]+)\s*([A-Za-z]+)?/);
  if (total) { out.base = MONEY(total[1]); out.inner = String(total[2] || '').trim(); }
  const chained = t.match(/^([\d.]+)\s+([A-Za-z]+)\s*x\s*([\d.]+)\s+([A-Za-z]+)\s+of\s+([\d.]+)/i);
  if (chained) {
    out.packs = MONEY(chained[1]); out.unit = chained[2];
    out.per = MONEY(chained[5]); out.gst = 0;
    return out;
  }
  const simple = t.match(/^([\d.]+)\s+([A-Za-z]+)\s*x\s*([\d.]+)\s+([A-Za-z]+)/i);
  if (simple) {
    out.packs = MONEY(simple[1]); out.unit = simple[2];
    out.per = MONEY(simple[3]);
    if (!out.inner) out.inner = simple[4];
    return out;
  }
  const loose = t.match(/^([\d.]+)\s+([A-Za-z]+)/);
  if (loose) { out.packs = MONEY(loose[1]); out.unit = loose[2]; }
  return out;
}

/* Take the printed lines of one bill and return a bill record.
   Every value comes off the page; nothing is estimated. */
function parseBill(lines, source) {
  const bill = {
    source: source || '',
    invoiceNo: '', date: '', time: '', mode: '', status: '',
    customer: { name: '', address: '', phone: '', gstin: '' },
    seller: { name: '', gstin: '' },
    items: [], totals: {}, missing: [], warnings: []
  };
  const flat = lines.map((l) => l.text);

  flat.forEach((t) => {
    let m;
    if ((m = t.match(/Invoice No\.?:\s*(\S+)/i))) bill.invoiceNo = m[1];
    if ((m = t.match(/\bDate:\s*([0-9]{1,2}[-\/][0-9]{1,2}[-\/][0-9]{2,4})/i))) bill.date = m[1];
    if ((m = t.match(/\bTime:\s*([0-9]{1,2}:[0-9]{2}\s*[AP]?M?)/i))) bill.time = m[1];
    if ((m = t.match(/\bMode:\s*(Cash|UPI|Credit|Bank|Card|Cheque)\b/i))) bill.mode = m[1];
    if ((m = t.match(/Status:\s*(.+)$/i))) bill.status = m[1].trim();
    if ((m = t.match(/GSTIN:\s*([0-9A-Z]{15})/i)) && !bill.seller.gstin) bill.seller.gstin = m[1];
  });

  /* The seller is whoever is printed at the top right; the customer sits under
     "Bill To". Reading by position is what makes this reliable — a shop name
     can be anything. */
  const billTo = lines.findIndex((l) => /^Bill To$/i.test(l.cells[0] && l.cells[0].text));
  /* The shop's own name is the largest text in the top-right block. "Tax
     Invoice" is also large, so it is skipped by name. */
  const header = lines.slice(0, Math.max(0, billTo));
  let best = null;
  header.forEach((l) => {
    l.cells.forEach((c) => {
      const t = c.text.trim();
      if (!/^[A-Za-z][A-Za-z .,&'()-]{2,}$/.test(t)) return;
      if (/^(Tax Invoice|Invoice|Bill To|Invoice Details)$/i.test(t)) return;
      if (c.x < 250) return;                 /* the top-right block only */
      if (!best || l.size > best.size) best = { t, size: l.size };
    });
  });
  bill.seller.name = best ? best.t : '';
  if (billTo >= 0) {
    /* "Bill To" and "Invoice Details" share a row, and the invoice column is
       RIGHT-ALIGNED — its text starts as far left as x=444 while its heading
       sits at 468. Splitting on the heading's x therefore leaked
       "Invoice No.: ARS-0001" into the customer's name. Split on the table's
       right half instead, and drop the details labels by name. */
    const detailsLabel = /^(Invoice No\.|Date:|Time:|Mode:|Status:)/i;
    const customerCells = (l) => l.cells
      .filter((c) => c.x < 300 && !detailsLabel.test(c.text))
      .map((c) => c.text);
    const block = [];
    for (let i = billTo + 1; i < lines.length && block.length < 7; i++) {
      const cells = customerCells(lines[i]);
      const t = cells.join(' ').replace(/\s+/g, ' ').trim();
      if (!t) break;
      if (/^#$/i.test(t) || /^Item name$/i.test(t)) break;
      if (/^Contact No\.:/i.test(t)) {
        bill.customer.phone = t.replace(/^Contact No\.:\s*/i, '').trim();
        continue;
      }
      block.push(t);
    }
    bill.customer.name = block[0] || '';
    bill.customer.address = block.slice(1).join(', ');
  }

  /* The item table. A row starts with its number in the first column; the
     columns after it are read by their x position, so a two-line item name or
     a wrapped pack description still lands in the right field. */
  const hIdx = lines.findIndex((l) => /^#\s+Item name/i.test(l.text.replace(/\s+/g, ' ')));
  if (hIdx >= 0) {
    const head = lines[hIdx];
    /* the header row also carries nothing else, so its cells ARE the columns */
    const colX = head.cells.map((c) => ({ x: c.x, name: c.text }));
    const xOf = (label) => {
      const c = colX.find((c) => new RegExp('^' + label, 'i').test(c.name));
      return c ? c.x - 6 : null;
    };
    const bounds = [
      { key: 'idx', x: xOf('#') },
      { key: 'name', x: xOf('Item name') },
      { key: 'hsn', x: xOf('HSN') },
      { key: 'qty', x: xOf('Quantity') },
      { key: 'unit', x: xOf('Unit') },
      { key: 'rate', x: xOf('Price') },
      { key: 'taxable', x: xOf('Taxable') },
      { key: 'cgst', x: xOf('CGST') },
      { key: 'sgst', x: xOf('SGST') },
      { key: 'amount', x: xOf('Amount') }
    ].filter((b) => b.x != null).sort((a, b) => a.x - b.x);

    /* Each column owns the space from its own left edge up to the next
       column's. Reading "the nearest cell to the left" put the item code in the
       quantity and the price in the rate — silent, plausible, wrong numbers. */
    const cellAt = (line, x) => {
      const i = bounds.findIndex((b) => b.x === x);
      const next = i >= 0 && bounds[i + 1] ? bounds[i + 1].x : Infinity;
      const inCol = line.cells.filter((c) => c.x >= x - 3 && c.x < next - 3);
      return inCol.map((c) => c.text).join(' ').trim();
    };

    const endIdx = lines.findIndex((l, i) => i > hIdx && /^Total\b/i.test(l.text));
    const body = lines.slice(hIdx + 1, endIdx > hIdx ? endIdx : lines.length);
    let cur = null;
    body.forEach((l) => {
      const first = l.cells[0] ? l.cells[0].text : '';
      const isNewRow = /^\d+$/.test(first) && l.cells[0].x <= (bounds[0].x + 12);
      /* A wrapped pack description ("1 box x20 sheets of 14 packets =" /
         "280 packet") continues the row above. It is joined on, because a pack
         description cut in half is worse than useless on the rebuilt bill. */
      /* A continuation is any line in the name column that is not a new item:
         "280 packet" finishes "1 box x20 sheets of 14 packets =". */
      const inNameCol = l.cells.length === 1 && l.cells[0].x < 60;
      const continues = cur && !isNewRow && (inNameCol || (/packet|sheets?|boxes?|pcs/i.test(l.text) && !/^Total\b/i.test(l.text)));
      if (continues) { cur.raw.push(l.text); return; }
      if (isNewRow) {
        cur = { n: parseInt(first, 10), name: '', pack: '', hsn: '', qty: 0, unit: '',
          rate: 0, taxable: 0, cgst: 0, sgst: 0, amount: 0, raw: [] };
        bill.items.push(cur);
      }
      if (!cur) return;
      cur.raw.push(l.text);
      bounds.forEach((b) => {
        const v = cellAt(l, b.x);
        if (!v) return;
        if (/^\d+$/.test(v) && b.key === 'idx') return;
        if (b.key === 'name' && !/^\d/.test(v)) { if (!cur.name) cur.name = v; }
        else if (b.key === 'hsn' && /^[0-9]{4,8}$/.test(v)) cur.hsn = v;
        else if (b.key === 'qty' && /^[\d.]+$/.test(v) && !cur.qty) cur.qty = MONEY(v);
        else if (b.key === 'unit' && /^[A-Za-z ]+$/.test(v) && !cur.unit && v.length < 14) cur.unit = v.trim();
        else if (b.key === 'rate' && /^[\d.,]+$/.test(v) && !cur.rate) cur.rate = MONEY(v);
        else if (b.key === 'taxable' && /^[\d.,]+$/.test(v) && !cur.taxable) cur.taxable = MONEY(v);
        else if (b.key === 'cgst' && /^[\d.,]+$/.test(v) && !cur.cgst) cur.cgst = MONEY(v);
        else if (b.key === 'sgst' && /^[\d.,]+$/.test(v) && !cur.sgst) cur.sgst = MONEY(v);
        else if (b.key === 'amount' && /^[\d.,]+$/.test(v) && !cur.amount) cur.amount = MONEY(v);
      });
    });

    /* The pack description is the line under the item name that says how it is
       packed — "5 sheets x14 packets = 70 packet". */
    bill.items.forEach((it) => {
      it.raw = it.raw.map((t) => String(t).replace(/\(\s*[\d.]+%\s*\)/g, ' ').replace(/\s+/g, ' ').trim());
      /* the pack description wraps: "1 box x20 sheets of 14 packets =" +
         "280 packet". Join a slice that starts with a number onto the line
         above it, then read the whole sentence. */
      const joined = [];
      it.raw.forEach((t) => {
        const prev = joined[joined.length - 1];
        if (prev && /=\s*$/.test(prev) && /^[\d.]+\s+[A-Za-z]+$/.test(t)) joined[joined.length - 1] = prev + ' ' + t;
        else joined.push(t);
      });
      it.raw = joined;
      const packLine = it.raw.find((t) => /x\s*[\d.]/i.test(t) && /(\bof\b|=\s*[\d.]+)/i.test(t)) ||
        it.raw.find((t) => /=\s*[\d.]+\s*[A-Za-z]+/.test(t));
      if (packLine) {
        const p = parsePackText(packLine);
        if (p) { it.pack = p; if (!it.name) it.name = packLine; }
      }
    });

    const totalLine = endIdx >= 0 ? lines[endIdx] : null;
    if (totalLine) {
      /* put each number under the column it is printed in — on this bill the
         leftmost cell is the TOTAL QUANTITY (350), which is not money */
      const pick = (label) => {
        const b = bounds.find((bb) => bb.key === label);
        return b ? MONEY(cellAt(totalLine, b.x)) : 0;
      };
      bill.totals.qty = pick('qty');
      bill.totals.taxable = pick('taxable');
      bill.totals.cgst = pick('cgst');
      bill.totals.sgst = pick('sgst');
      bill.totals.grand = pick('amount');
      if (!bill.totals.grand) {
        const nums = totalLine.cells.map((c) => MONEY(c.text)).filter((n) => n > 0);
        bill.totals.grand = nums.length ? nums[nums.length - 1] : 0;
      }
    }
  }

  /* What is missing, said plainly. */
  if (!bill.invoiceNo) bill.missing.push('invoice number');
  if (!bill.date) bill.missing.push('date');
  if (!bill.customer.name) bill.missing.push('customer name');
  if (!bill.items.length) bill.missing.push('items');

  /* Never trust the arithmetic: re-add the goods and compare. */
  const added = bill.items.reduce((s, it) => s + MONEY(it.taxable), 0);
  if (bill.totals.grand) {
    const sum = bill.items.reduce((s, it) => s + MONEY(it.amount), 0);
    if (Math.abs(sum - bill.totals.grand) > 1) {
      bill.warnings.push('items add to ' + sum.toFixed(2) + ' but the bill total says ' +
        bill.totals.grand.toFixed(2));
    }
  }
  if (bill.items.some((it) => !(it.qty > 0))) bill.warnings.push('an item has no quantity');
  if (bill.items.some((it) => !(it.rate > 0))) bill.warnings.push('an item has no price');
  if (bill.totals.taxable && Math.abs(added - bill.totals.taxable) > 1.5) {
    bill.warnings.push('taxable amounts add to ' + added.toFixed(2) +
      ' but the total says ' + bill.totals.taxable.toFixed(2));
  }
  return bill;
}

/* --------------------------------------------------------------- the file */

function readBillPdf(buf, source) {
  const { streams, compressed } = pdfStreams(buf);
  if (compressed) {
    const err = new Error('This PDF is compressed, so its text cannot be read. ' +
      'Re-print the bill from the app, which writes plain-text PDFs.');
    err.code = 'COMPRESSED';
    throw err;
  }
  const lines = [];
  streams.forEach((s) => { pdfTextLines(s).forEach((l) => lines.push(l)); });
  if (!lines.length) {
    const err = new Error('No text found in this PDF — it may be a photo or a scan.');
    err.code = 'NO_TEXT';
    throw err;
  }
  return parseBill(lines, source);
}

module.exports = { readBillPdf, parseBill, pdfTextLines, textRuns, toLines, parsePackText };

/* CLI: print what a file says, or write the bills as JSON. */
if (require.main === module) {
  const fs = require('fs');
  const path = require('path');
  const args = process.argv.slice(2);
  const targets = args.filter((a) => !a.startsWith('--'));
  const jsonAt = args.indexOf('--json') >= 0 ? args[args.indexOf('--json') + 1] : null;
  if (!targets.length) {
    console.log('Usage: node tools/pdf-bills.js <file.pdf|folder> [--json out.json]');
    process.exit(1);
  }
  const files = [];
  targets.forEach((t) => {
    const st = fs.statSync(t);
    if (st.isDirectory()) {
      fs.readdirSync(t).filter((f) => /\.pdf$/i.test(f)).sort()
        .forEach((f) => files.push(path.join(t, f)));
    } else files.push(t);
  });
  const bills = [], failed = [];
  files.forEach((f) => {
    try {
      bills.push(readBillPdf(fs.readFileSync(f), path.basename(f)));
    } catch (e) {
      failed.push({ file: path.basename(f), error: e.message });
    }
  });
  if (jsonAt) {
    fs.writeFileSync(jsonAt, JSON.stringify({ readAt: new Date().toISOString(), bills, failed }, null, 2));
    console.log('Wrote ' + bills.length + ' bill(s) to ' + jsonAt);
  }
  bills.forEach((b) => {
    console.log('\n' + (b.invoiceNo || '(no number)') + '  ' + b.date + '  ' + b.customer.name);
    b.items.forEach((it) => console.log('   ' + it.name + '  ' + (it.pack ? it.pack.raw : '') +
      '  qty ' + it.qty + ' @ ' + it.rate + ' = ' + it.amount));
    console.log('   total ' + (b.totals.grand || 0));
    if (b.missing.length) console.log('   missing: ' + b.missing.join(', '));
    b.warnings.forEach((w) => console.log('   ! ' + w));
  });
  failed.forEach((f) => console.log('\n' + f.file + ': ' + f.error));
  process.exit(failed.length ? 1 : 0);
}
