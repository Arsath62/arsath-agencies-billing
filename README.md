# arsath-agencies-billing

Offline-first billing PWA for **Arsath Agencies** — one `index.html`, one `app.js`,
one `app.css`, installable on Android / iPhone, works with no network.

**Version 5.9** — fixes the **shared purchase PDF coming out blank** (every
line was drawn off the page; the bytes and the read-back were perfect, the
sheet was not), and carries everything 5.8 brought: profit worked out from
**what you actually paid** against **what you sold it for**, a purchase bill
**shared** as a PDF, an **Update** button, and two new ways to get paid and
stay paid.

*Trading A/c.* The app has always shown a Profit & Loss built from the cost
written on each bill. The **Trading A/c** (More → Trading A/c) answers the
harder question — *what did I give and what did I get* — the way a shopkeeper
would work it out on paper:

```
  Net sales            ₹12,000.00
  Opening stock           ₹6,500.00
  Add purchases           ₹4,000.00
  Less closing stock     −₹2,100.00
  = Cost of goods sold    ₹8,400.00
  GROSS PROFIT            ₹3,600.00   (30%)
```

Stock is valued at the **weighted-average purchase price, landed** — GST out,
freight and other charges in — so a packet that cost ₹60 plus ₹500 on the lorry
is costing at ₹65, not ₹60. Opening and closing stock are each taken at the
average as it stood on that day, not today's average, so a past month is not
quietly restated when a later purchase costs more. The odd part, and it is
worth knowing: this figure and the bill-wise Profit & Loss on the same screen
will not match, and both are right. One costs each bill at the cost recorded on
that bill (what it *was* sold at, for that bill's own P&L); this one costs at
what you really paid across all purchases. The screen prints both numbers, side
by side, with the reason in words.

Underneath it, **Bought vs Sold · item by item** lists every item with its
buy rate, sold rate, the margin per unit and the profit — and the profits of
every line **add up exactly** to the gross profit above. It also shows the
opening stock each item started with and how many are left. Both views are
report kinds too, so they can be filtered, exported to CSV, and printed.

*Share a purchase bill.* A purchase bill can now be **shared** the same way a
sales bill is — the real PDF goes to WhatsApp / any app through the phone's
share sheet, falling back to text, then to a straight download if files cannot
be shared. It is the supplier's copy: **purchase rates and GST, never your
selling price** — profit does not exist on that page.

*Update button.* Backup & Restore now has an **Update the app** card showing
which build is on the phone and the last time it checked, plus a **Check for
update** button. It fetches the published `app.js` fresh from the network,
compares the version inside it with the one running, and says one of three
true things: *you are on the newest build*, *build 5.9 is ready* (with an
**Update now** button — it clears only the app's own caches and reloads; your
bills are untouched), or *could not reach the internet*. The check also runs
itself once a day when the app opens, and if a newer build is out, Home gets a
one-line banner with the same button — so "I uploaded it but the phone still
shows the old screen" stops being a mystery.

*Pay by UPI.* Put your UPI ID in Business Settings and every unpaid bill's
shared text, WhatsApp reminder and invoice screen gains a **Pay by UPI** link
(`upi://pay?...`) with the exact outstanding amount filled in. The customer
taps it and their GPay / PhonePe / Paytm opens with the amount and your UPI ID
ready. Nothing talks to a bank: the app writes the link, their app does the
rest.

*Money owed by age.* Payment Tracker now shows receivables ageing — **0–30,
31–60, 61–90 and 90+ days** — so you can see who is drifting. A part-paid bill
counts only for what is **still due**, not the whole invoice. The 90+ column is
the money most at risk. It is a report kind as well, and lists oldest first.

**Version 5.7** — a **weekly automatic copy** now keeps itself, and **purchase
bills print and read back** like sales bills do.

*Weekly copies.* Every save quietly checks whether a week has passed; if it
has, the app keeps a copy. The last **4 weeks** stay on the phone (older ones
rotate out, so storage never fills), each with its own **Restore** button in
Backup & Restore. A website cannot silently write a file onto your phone, so
these copies live in the browser — they save you from a wrong edit or a bad
restore, not from a lost phone. For that, the app now watches the last time a
copy **left the phone** and shows a yellow bar on Home once that is over a week
old, with a one-tap *Save backup file*.

*Purchase bills.* A purchase can be printed to PDF (*Purchase Bill*, with the
supplier, purchase number, packing and GST), and read back exactly like a sales
bill. The difference is that a purchase **is** what moves stock and sets cost —
so the import asks, with the safe answer already selected, whether to add the
quantities to stock. Say no when the phone already counted them; adding them
twice would silently inflate every count. A purchase already in the app is
skipped completely — stock, cost and ledger untouched.

**Version 5.5** — the packing sheet is rebuilt from the smallest pack
outwards: **row 1 is the sheet** and how many packets are in it, **row 2 is the
box or bag** and how many sheets it holds. The form writes the packing back in
plain words as you type (*1 box = 12 sheets = 120 packets*), turns the exact
wrong field red, and will not save a packing it cannot work out — including a
box written above the sheet it is supposed to hold. A purchase and a bill now
open on the **box or bag**, never on the packet — and the sheet count can still
be changed per batch on the line.

**A printed bill is now a copy of the bill.** Every PDF the app writes is plain
text, so **Backup & Restore → Bills from printed PDFs** can read the number,
date, party, items, packing, rates, GST and total straight back off the page and
add them to the app — even if the phone, or a restore, lost them. It merges and
never moves stock.

Carried over from 5.4: a sheet price you can type on each bill, latest-purchase
cost for new bills, and a safe, reversible conversion for old stock.

## Use it

Open the app → **Install** from the browser menu (or Share → Add to Home Screen
on iPhone). Everything is stored on the phone; **Data → Save backup file** is
the weekly routine. See `BACKUP-GUIDE.md`.

## Guides

| Guide | What it covers |
|---|---|
| `PACKING-GUIDE.md` | sheets / boxes / packets, exact rates, per-bill sheet price, old box stock |
| `BACKUP-GUIDE.md` | save, restore, move to a new phone, undo a restore |
| `MOBILE-GUIDE.md` | installing and using it on a phone |
| `HOSTING-GUIDE.md` | publishing the folder (GitHub Pages) and updating it |

## Before a release

```bash
node tests/run-tests.js        # 382 checks
node tests/smoke-screens.js    # every screen renders
node tools/roundtrip-check.js  # a bill survives Backup → Restore untouched
node tools/pdf-to-backup.js --selftest   # a printed bill reads back
```

Both must pass; see `tests/README.md`. Proof of a real invoice with pack lines:
`example-bill-sheets-and-boxes.pdf`.

## Files

| File | Purpose |
|---|---|
| `app.js` | the whole app (data, stock, billing, reports, PDF, backup) |
| `app.css` | all styling, light + dark themes |
| `index.html` | the shell — icons, theme colour, script tags |
| `sw.js` | service worker: offline cache (`arsath-v15`) |
| `manifest.webmanifest`, `icons/` | installable app artwork |
