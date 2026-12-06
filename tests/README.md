# Release tests — v5.4

Plain Node, **no dependencies**. Run them from the project folder before publishing.

```bash
node tests/run-tests.js        # 308 checks · exit code 1 on any failure
node tests/smoke-screens.js    # renders every screen; throws if any template breaks
```

## What `run-tests.js` proves

| Section | Covers |
|---|---|
| 1 | packing: 1 box = 20 sheets = 280 packets, chained pack maths |
| 2 | buying **and** selling in boxes / sheets (stock in packets) |
| 3 | the sheet selling price typed on each bill, incl. after a unit switch |
| 4 | new sales cost at the **latest purchase**; old bills' P&L never moves |
| 5 | stock survives purchase edits/deletes and bill edits/deletes |
| 6 | legacy stock recorded in boxes is converted **explicitly**, never guessed |
| 7 | repeat bill · favourites · recent party prices · quick buttons · checks |
| 8 | backup → restore (incl. a **v5.3** file) keeps boxes, prices and totals |
| 9 | re-pricing history is opt-in, never automatic |
| 10 | untouched behaviour: GST, print, PDF, WhatsApp text |
| 11 | a box defined as *N sheets* follows the sheet size |
| 12 | switching packets ↔ sheets ↔ boxes keeps the goods and typed price |
| 13 | a box conversion can be reversed exactly |
| 14 | typing more sheets than a box switches to boxes, money unchanged |
| 15 | a batch with a different sheet size on the line (box = 12 sheets = 168 packets) |
| 16 | "was this stock counted in boxes?" is asked once, answered once, and never doubles stock |
| 17 | the packing form catches a missing name/count, a duplicate, a typo, a loop, a box above its sheet |
| 18 | a purchase and a bill start in the box / bag for 12×10, 14×14 and 24×5 packings |
| 19 | the packing form can be filled in top to bottom; labels follow the row live |
| 20 | a printed bill can be read back out of its own PDF, exactly |
| 21 | Backup & Restore offers "Bills from printed PDFs"; it merges and never moves stock |
| 22 | a purchase bill prints, reads back exactly, and moves stock only when the box is ticked — never twice |
| 23 | a weekly copy keeps itself, rotates to 4, restores with Undo, and nags when no file has left the phone |

## How it works

`tests/harness.js` loads the real `app.js` into a Node `vm` with stubbed
`document` / `localStorage`, seeded with whatever `arsath_agencies_data`
object you pass. Everything the app exposes for testing hangs off the
`ARSATH` object at the bottom of `app.js` (pure functions only — no DOM).

```js
const { loadApp } = require('./tests/harness');
const { ARSATH } = loadApp({ seed: myData });
ARSATH.effectiveCost(ARSATH.db.products[0]);
```

**Limit:** the stub has no real DOM, so `$` / `$$` return null and click
handlers cannot run. Test logic through `ARSATH.*`; use
`smoke-screens.js` for "does every screen render".
