# arsath-agencies-billing

Offline-first billing PWA for **Arsath Agencies** — one `index.html`, one `app.js`,
one `app.css`, installable on Android / iPhone, works with no network.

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
node tests/run-tests.js        # 151 checks
node tests/smoke-screens.js    # every screen renders
```

Both must pass; see `tests/README.md`. Proof of a real invoice with pack lines:
`example-bill-sheets-and-boxes.pdf`.

## Files

| File | Purpose |
|---|---|
| `app.js` | the whole app (data, stock, billing, reports, PDF, backup) |
| `app.css` | all styling, light + dark themes |
| `index.html` | the shell — icons, theme colour, script tags |
| `sw.js` | service worker: offline cache (`arsath-v10`) |
| `manifest.webmanifest`, `icons/` | installable app artwork |
