# VoltCore-Electronics-Shop-System
Offline desktop software for an electronics shop — billing (wholesale + retail), stock management, customer credit ledger (khata), supplier ledger, bulk Excel entry, and 80mm thermal bill printing. Owner &amp; Salesman PIN security. Built with Electron, React and SQLite.

The Problem

A busy electronics shop in Ubauro was running on paper. Customer credit (khata) was written in a register — balances were forgotten, pages were lost, and arguments happened over who paid what. Thousands of item variants (every wire size, company and quality) made stock counting a nightmare; nobody knew what was in stock, what was finished, or what was lying dead for months. When market rates changed, old stock kept selling at old rates and profit quietly leaked. The salesman could see everything, change anything, and the owner had no record of what happened during the day. Bills were written by hand, slow and easy to dispute.

The Solution

We built this system for that shop — completely offline, one computer, no internet, no monthly fees. Every item variant has its own code, stock and wholesale/retail rates. One switch flips billing between wholesale and retail, and bills print on an 80mm thermal printer in seconds. Customer and supplier ledgers keep every rupee of credit and payment with running balances. When rates change, higher rates apply to old stock instantly while lower rates wait until old stock finishes — no profit leakage. Old register customers, huge stock lists, suppliers and payments all enter in bulk from one Excel file. The salesman gets a simple 4-button portal and cannot see profit, balances or purchase rates; sensitive actions need the Owner PIN, and every activity is logged with date and time. At day end, one screen shows exactly how much cash should be in the drawer. Daily automatic backups mean a crashed computer never loses the shop's records.
