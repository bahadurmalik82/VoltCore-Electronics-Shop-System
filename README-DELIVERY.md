# Electronics Shop System — Complete Project

Offline desktop software for electronics wholesale + retail shop.
Electron + React + Tailwind + SQLite. No internet, no server, no code opening for client.

## Run for testing (your laptop)
```
npm install
npm run dev
```
First open: set Owner PIN and Salesman PIN (different, 4-6 digits).

## Make the final installer (.exe) for client
```
npm run dist
```
Installer appears in `release/` folder: `Electronics Shop System Setup 1.0.0.exe`
Copy only that one file to client computer, double-click, install, desktop shortcut is created.
Client needs no Node.js, no internet, nothing else.

## Features (all phases complete)
- Phase 1: PIN lock (Owner/Salesman, hashed PINs), auto-lock, Dashboard, Items & Stock
  (Category → Company → Size → Quality, item codes, purchase/wholesale/retail rates, low-stock alerts)
- Phase 2: Billing POS, Wholesale/Retail switch, udhaar bill to ledger, 80mm thermal print, reprint, cancel (never delete)
- Phase 3: Customers & Udhaar Khata, ledger with running balance, payment entry,
  bulk register entry, Excel/CSV import with preview, WhatsApp reminder
- Phase 4: Reports (sale, profit, best sellers, pending udhaar, stock, daily sale, Excel/CSV export),
  Backup & Restore (daily auto-backup on app close, keep 30 days, USB copy, safety backup before restore),
  Settings (shop name/address/phone/footer for bills, printer selection, auto-lock, PIN change)
- Phase 5: Windows installer config (NSIS, desktop shortcut), backend tested end-to-end

## Data & backup locations (client computer)
- Database + backups live in the app's user data folder (shown on Backup page).
- Weekly USB backup copy is strongly recommended.

## Notes
- Salesman: billing, payment entry, khata view, WhatsApp. Cannot change rates, see profit/reports, or restore backups.
- Old bills always keep old rates. Rate changes apply to new bills only.
- Keep this source code folder private. Give client only the installer .exe.
