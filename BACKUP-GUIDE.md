# 🔁 Backup & Restore — the simple version

## I lost the bookmark / the app — are my bills gone?

**No.** Your bills are not kept in the bookmark. They are kept **inside the
browser, for that one web address**. A bookmark is only a shortcut to it.

Open this again **on the same phone, in the same browser**:

```
https://arsath62.github.io/arsath-agencies-billing/
```

Everything is still there — every bill, party and product, exactly as you left
it. **Bookmark it again** (Chrome menu ⋮ → ⭐; Safari → Share → Add to Home
Screen) so it is one tap next time.

> Use the **same browser**. Chrome and Safari on the same phone keep separate
> data. If it was installed to the home screen, open that icon, not a new tab.

**Then do this straight away:**

1. **More → Backup & Restore → Save backup file (.json)** — keeps your *current*
   data, including everything since the middle of last month.
2. Keep that file somewhere off the phone (WhatsApp to yourself, Drive, email).
3. Only if the app really is empty: **Choose backup file** and pick the file from
   last month — then add the newer bills from your PDFs (see the last section,
   *“The last safety net: your printed bills”*).

**Never** clear the browser's site data / "Clear browsing data → Cookies and
site data" for this site — that *is* what would delete the bills. Removing a
bookmark does nothing to them.

---

**One file saves everything. One tap puts it back.**
Everything (bills, parties, party rates, products, price lists, purchases, suppliers,
expenses, stock, settings) is saved in **one `.json` file**. Nothing else can be restored.

---

## STEP 1 — SAVE (do this once a week)

1. Tap **More** (bottom-right) → **Backup & Restore** (the orange tile marked **3 STEPS**).
2. In step **1**, tap the big blue **Save backup file (.json)**.
3. The file is called **`ARSATH-Backup-2026-11-08-1430.json`** (date + time).
   Keep it in **Files / Downloads / Drive / WhatsApp to yourself / email**.
4. That's it. The green bar on the screen tells you the bills / parties / products it contains.

> **iPhone / download does not work?** Use one of these instead — they save the SAME data:
> * **Share backup** → choose *Save to Files*, WhatsApp to yourself, Drive or Gmail.
> * **Copy backup text** → the whole backup appears in a box; select all → copy → paste into
>   Notes / WhatsApp to yourself. Later, paste it into step 2's box to restore.

> ⚠️ **Bills CSV / Profit CSV / Purchases CSV / Stock CSV are for Excel only.**
> They are reports, **not backups**, and cannot be put back into the app.
> Only the file from **Save backup file (.json)** can be restored.

---

## It now reminds you, and keeps a weekly copy by itself

You asked for a weekly automatic backup. Here is exactly what the app can and
cannot do — and why.

**What it does by itself:** every time you save something, the app quietly
checks whether a week has passed since its last automatic copy. If it has, it
keeps one. It keeps the **last 4 weeks** on this phone, and throws away the
older ones so your storage never fills up. These copies sit in
**Backup & Restore → "Weekly automatic copies"**, and each one has a
**Restore** button next to it. Going back to one is safe: your current data is
copied first, and **Undo** appears in step 3.

**What it cannot do:** write a file silently onto your phone every week. No
website can do that — the phone blocks it, on purpose, so a website cannot
fill your storage without asking. The weekly copies therefore live **inside
the browser, on the same phone as your bills**. They protect you from a wrong
edit, a bad restore, or a messy record. They do **not** protect you from a
lost, broken or wiped phone.

**So the app watches the one date that matters:** the last time a copy
**left the phone** — a saved `.json` file, a shared backup, or copied backup
text. When that is more than a week old, a yellow bar appears on the Home
screen: *"Last backup off this phone: 9 days ago"*, with a one-tap
**Save backup file** button. When it is a month old it turns red.

> **The rule in one line:** the weekly copy is a spare inside the shop; the
> `.json` file is the copy you keep at home. Keep both.

Tap **Make one now** in that card if you have just finished a big change and
do not want to wait for the week to be up.

---

## STEP 2 — RESTORE (when data is lost, or on a new phone)

1. **More → Backup & Restore**.
2. In step **2**, tap the big teal **Choose backup file**.
3. Pick the **`ARSATH-Backup-….json`** file you saved.
   * **On iPhone:** if it is in WhatsApp, first tap Share → **Save to Files**, then come back
     here and choose it. The app accepts **any** file, so a renamed / `.txt` file also works.
4. A box appears showing **exactly what is inside** (bills, parties, products, when it was
   taken) and **what is on the phone now**. Check it.
5. Tap **Restore**.
6. A green bar says **"Restored successfully"** and lists every count so you can verify
   nothing is missing.

> **No file picker on your phone?** Use the **OR — no file needed** box:
> open your backup file in Notes / a text editor, copy all the text, paste it in the box,
> tap **Restore pasted text**. Same result, no file dialog.

---

## STEP 3 — CHANGED YOUR MIND? UNDO

Right after a restore, step **3** shows a big gold **Undo — get my old data back** button.
Tap it and the data that was on the phone *before* the restore comes back. You will see a
confirmation bar with the counts.

Below it there is also **Make a copy now** and **Restore safety copy** — an automatic copy kept
on this phone (last 5 minutes of work). This is useful for a mistake, but:

> ⚠️ **The automatic safety copy is NOT an off-device backup.** It lives in the same browser
> storage as your data. If the browser clears site data, or the phone is lost, both disappear.
> **Only the `.json` file from step 1 can move to another phone or your PC.**

---

## If something goes wrong

| What you see | What it means / what to do |
|---|---|
| *"This is not a JSON backup … CSV / Excel file cannot be restored"* | You picked a CSV report. Go back to step 1 and save the **.json** backup, or pick the right file. |
| *"The file is empty"* | Wrong file. Choose the `ARSATH-Backup-….json` one. |
| *"This file does not contain ARSATH AGENCIES data"* | It is some other JSON. Choose your backup file. |
| *"Could not read that file"* | Use **Paste backup text** in step 2 — it always works. |
| The restore worked but the numbers are wrong | Tap **Undo** in step 3, then pick a different (older) backup file. |
| Screen looks wrong after restoring | **More → Backup & Restore → Repair data now** (safe, deletes nothing). |

---

## Two rules that prevent every data loss

1. **Save a `.json` backup once a week** and once **before** any app update.
2. **Keep it off the phone** — WhatsApp to yourself, Drive, or email.
   A backup that only lives on the phone is lost with the phone.

## Moving to a new phone

* **Old phone:** More → Backup & Restore → **Save backup file (.json)** → send the file to yourself.
* **New phone:** open the app → More → Backup & Restore → **Choose backup file** → pick it → **Restore**.

Old backups from earlier versions of the app are upgraded automatically — nothing is lost.

**v5.4 backups carry the box/sheet setup too.** Files saved by v5.4 and later include each
product's pack rows (`1 box = 20 sheets of 14 packets`), the sheet price you typed on each bill, the
per-packet cost of every bill line and the stock ledger with its "converted from boxes" entries.
Restoring such a file brings all of it back exactly. A v5.3 file still restores: its pack rows and
bill lines are upgraded with the same totals they always had.

**Check after restoring:** Stock shows the same packets as before, and a bill that had
`5 sheet × 14 @ ₹1,139` still prints and totals ₹5,695.00.

---

## For the developer: proof files in the project folder

* `example-backup-DEMO-DATA-do-not-restore.json` — a real backup produced by
  **Save backup file**, used by `tools/verify-backup.js` to prove
  *save → wipe all storage → restore → all 7 collections and the grand total identical*.
  ⚠️ It contains **demo data**. Never restore it into a real shop app.
* `tools/verify-backup.js` — re-runs that whole round-trip from the current source.
* `tests/run-tests.js` §8 — proves a v5.4 backup restores boxes, sheets, typed sheet prices, the
  cost and the stock count, and that a **v5.3** file still restores with its exact totals.

---

## The last safety net: your printed bills

Every bill the app prints is written as **plain text inside the PDF** — not a
picture. That means each printed bill is a real copy of the bill: its number,
date, party, items, packing, quantities, rates, GST and total can be read back
out of the file.

**If the phone is lost, or a restore goes wrong, the recent bills are not gone
as long as you kept the PDFs.**

### On the phone

**More → Backup & Restore → “Bills from printed PDFs” → Choose bill PDFs**

Pick as many PDFs as you like (WhatsApp, Files, Drive). The app reads each one
and shows you exactly what it found **before** anything is changed:

```
ARS-0001 · 28-11-2026 · Murugan Stores
2 items · ₹29,919.75
```

Check them against your papers, then tap **Add these bills**. It **merges** —
nothing already in the app is deleted or changed:

* a party with the same name is reused, not duplicated
* an item with the same name is reused, not duplicated
* a bill number + date already in the app is skipped, so pressing it twice is safe
* **stock is not moved** — set the real count once in Stock → Opening

A bill rebuilt this way carries the note *“Rebuilt from the printed PDF bill”*.
Its cost is left at the selling price, so its profit reads as zero until you
re-price it. That is deliberate: a profit figure that was never recorded would
be worse than an honest zero.

### Purchase bills too

**Purchase bills are printed the same way.** Open a purchase →
**PDF** → the file is written into your Downloads, and it says
*Purchase Bill* at the top instead of *Invoice*.

Reading one back works exactly the same, and the app knows the difference
between the two. But a purchase is **not** a sale, and it is handled
differently in one important way:

| | Sales bill | Purchase bill |
|---|---|---|
| What it does to stock | nothing | **adds the quantity** |
| What it does to cost | nothing | **sets the real cost paid** |

So before adding purchases the app asks you one question, with the **safe
answer already selected**:

> ☐ *Also add these quantities to stock — tick only if this phone has never
> counted them*

Leave it empty when the bills were entered on this phone before they were
printed. That is the normal case, and it matters: **adding the same quantity
twice silently inflates your stock**, and a wrong stock count is the mistake
that costs money. Tick it only when you are bringing bills in from somewhere
else. Cost still follows the latest purchase either way, because a purchase
records what was really paid.

A purchase bill that is already in the app is skipped completely — not its
stock, not its cost — so pressing Add twice is safe.

### What it refuses to guess

| Situation | What happens |
|---|---|
| a scanned / photographed PDF | *“No text found in this PDF — it may be a photo or a scan.”* |
| a PDF from another program | *“This PDF is compressed…”* — re-print from the app |
| a field missing on the page | it is listed (*“needs: party name”*) and that bill is not added |
| the items do not add up to the printed total | the bill is flagged for you to check |
| a purchase bill with no supplier name readable | it is listed (*“needs: supplier name”*) and not added |
| a purchase already in the app | skipped entirely — stock, cost and ledger stay as they are |

### On a computer (optional)

The same reader is in `tools/` if you ever want to do a batch:

```bash
node tools/pdf-bills.js  Bills/                  # show what each PDF says
node tools/pdf-to-backup.js Bills/ --out rebuilt.json
node tools/roundtrip-check.js                    # prove the reader is exact
```

`rebuilt.json` is a normal backup file — put it on the phone and restore it.
