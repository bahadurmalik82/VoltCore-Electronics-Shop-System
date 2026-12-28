# ⚡ VoltCore — Electronics Shop System

**Offline desktop software built for a real electronics shop, solving real shop problems.**

## The Problem

A busy electronics shop in Ubauro was running on paper. Customer credit (khata) was written in a register — balances were forgotten, pages were lost, and arguments happened over who paid what. Thousands of item variants (every wire size, company and quality) made stock counting a nightmare; nobody knew what was in stock, what was finished, or what was lying dead for months. When market rates changed, old stock kept selling at old rates and profit quietly leaked. The salesman could see everything, change anything, and the owner had no record of what happened during the day. Bills were written by hand, slow and easy to dispute.

## The Solution

We built this system for that shop — completely offline, one computer, no internet, no monthly fees. Every item variant has its own code, stock and wholesale/retail rates. One switch flips billing between wholesale and retail, and bills print on an 80mm thermal printer in seconds. Customer and supplier ledgers keep every rupee of credit and payment with running balances. When rates change, higher rates apply to old stock instantly while lower rates wait until old stock finishes — no profit leakage. Old register customers, huge stock lists, suppliers and payments all enter in bulk from one Excel file. The salesman gets a simple 4-button portal and cannot see profit, balances or purchase rates; sensitive actions need the Owner PIN, and every activity is logged with date and time. At day end, one screen shows exactly how much cash should be in the drawer. Daily automatic backups mean a crashed computer never loses the shop's records.

## Features

- **100% Offline** — no server, no internet, no subscriptions. Double-click and work.
- **Dual-Mode Billing** — one switch flips the entire POS between Wholesale and Retail rates.
- **Variant-First Inventory** — Category → Company → Size → Quality. Every wire, fan and bulb type gets its own code, stock and three price tiers (purchase / wholesale / retail).
- **Credit Ledger Engine** — per-customer ledger with running balance, payment entry, bulk register import, Excel/CSV import, bulk payments import and one-tap WhatsApp reminders + WhatsApp bills.
- **Supplier Ledger** — goods taken vs payments given, opening balance, running payable balance (Owner-only visibility).
- **FIFO Rate Rule** — higher new rates apply to remaining old stock instantly; lower rates queue behind old stock and apply when it finishes. A bill crossing batches splits into honest lines at each rate.
- **Bulk Enrolment Everything** — customers, stock (empty cells auto-filled N/A), suppliers, rate-update files and customer payments, all from one Excel/CSV upload with preview.
- **Returns & Daily Closing** — item returns with cash refund or ledger adjustment and automatic stock-back; end-of-day cash closing with expected drawer cash.
- **Stock Health** — stock value (cost + retail), dead-stock detection with stuck money, old-model "sell first" flags, low-stock list with Excel export and print.
- **80mm Thermal Printing** — mall-style slim bills, long wholesale invoices print fully, reprint anytime.
- **Role-Based Security** — Owner vs Salesman PINs (salted scrypt hashes), auto-lock, a locked-down 4-card Salesman portal (New Bill, Add Stock, Customer Payment, Low Stock) where stock entry, payments and returns need the Owner PIN, and shop totals, balances, purchase rates and profit are never shown. Recent Activities log with PIN-protected delete. Bills are never deleted — only cancelled with a reason.
- **Crash-Proof Backups** — daily automatic backup on app close (30-day retention), one-click USB copy, validated restore with a safety backup taken first.
- **Owner Reports** — sales, profit, best sellers, pending credit, stock value, dead stock, daily closing and daily sales, with Excel/CSV export.

## Tech Stack

Electron · React · Tailwind CSS · SQLite (`node:sqlite`, WAL + FULL synchronous) · Vite · electron-builder (NSIS)

## Run (development)

```bash
npm install
npm run dev
```

First launch asks to set Owner and Salesman PINs (different, 4–6 digits).

## Build the Windows installer

```bash
npm run dist
```

Produces the Windows installer in `release/` — install on the shop PC, desktop shortcut included. The client machine needs nothing else: no Node.js, no internet.

## Architecture

```
electron/
  main.js            # window, IPC, session, auto-backup on quit
  preload.js         # context-isolated API bridge
  db/
    database.js      # SQLite schema + transactions
    auth.js          # PIN hashing & verification
    items.js         # catalog, variants, stock entries
    bills.js         # POS billing, rate snapshots, cancellation
    customers.js     # khata ledger, payments, bulk/Excel import, WhatsApp
    reports.js       # sales/profit/stock analytics + CSV export
    settings.js      # shop profile, printer, PIN management
    backup.js        # VACUUM INTO backups, validation, restore
    batches.js       # FIFO stock batches + rate rule
    bulkStock.js     # bulk stock enrolment from Excel/CSV
    suppliers.js     # supplier enrolment (single + bulk)
    extras.js        # supplier ledger, returns, daily closing, stock health, rate files
    activity.js      # recent activities log
  print/
    thermalPrint.js  # 80mm receipt rendering & printing
src/
  pages/             # Dashboard, Salesman portal, Items, Billing, Customers, Suppliers, Low Stock, Reports, Backup, Settings
  components/        # Sidebar, Modal, PinPad, Receipt, Toast
```

Old bills always keep their original rates (rate snapshots), so market price updates never corrupt past records.

---

Built by **Bahadur Ali Meer Mohammad** — Machine Learning Engineer & Agent Builder, Sukkur IBA University.
