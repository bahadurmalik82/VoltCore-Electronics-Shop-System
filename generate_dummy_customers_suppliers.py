#!/usr/bin/env python3
"""Dummy customers (1000) + payment history, suppliers (100) + ledger history.
Files match the software bulk-import formats. Upload order:
1 Customers, 2 Customer Payments, 3 Suppliers, 4 Supplier Ledger History.
Customer Balance in file 1 = opening balance (final balance + all payments in file 2),
so after uploading payments every customer lands on the intended final balance."""
import random
from datetime import date, timedelta
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

random.seed(20270102)
OUT = "/home/hatch/workspace/your_files/electric-shop-v2-1jan2027"

FIRST = ["Muhammad", "Ahmed", "Ali", "Hassan", "Hussain", "Bilal", "Usman", "Umar", "Hamza",
         "Shahid", "Rashid", "Khalid", "Tariq", "Imran", "Kamran", "Adnan", "Faisal", "Naveed",
         "Sajid", "Majid", "Waqas", "Asif", "Arif", "Javed", "Nadeem", "Saleem", "Rafiq",
         "Shafiq", "Anwar", "Akbar", "Aslam", "Iqbal", "Yousuf", "Ibrahim", "Ismail", "Ayaz",
         "Sikandar", "Zahid", "Farhan", "Danish", "Adeel", "Shan", "Mehran", "Sohail", "Rizwan",
         "Aamir", "Babar", "Kashif", "Nasir", "Qasim", "Talha", "Zubair", "Haroon", "Salman",
         "Owais", "Haris", "Muneeb", "Shahrukh", "Ahsan", "Fahad", "Waseem", "Junaid", "Atif"]
LAST = ["Ahmed", "Ali", "Khan", "Malik", "Shaikh", "Memon", "Soomro", "Chachar", "Mahar",
        "Bhutto", "Shar", "Dayo", "Pitafi", "Lund", "Gabol", "Mazari", "Bugti", "Rind",
        "Jatoi", "Khoso", "Chandio", "Magsi", "Brohi", "Solangi", "Buriro", "Samejo",
        "Mangrio", "Khand", "Abro", "Qureshi", "Ansari", "Siddiqui", "Farooqui", "Rajput",
        "Arain", "Gujjar", "Jatt", "Baloch", "Pathan", "Syed", "Shah", "Hussaini"]
TOWNS = ["Ubauro", "Ghotki", "Daharki", "Mirpur Mathelo", "Sukkur", "Rohri", "Pano Aqil",
         "Kashmore", "Jacobabad", "Shikarpur", "Larkana", "Khairpur", "Ranipur", "Kandhkot",
         "Thul", "Rato Dero", "Garhi Yasin", "Sakrand", "Nawabshah", "Moro"]
AREAS = ["Main Bazar", "Station Road", "Mohalla Masjid Wali", "Old Bus Stand", "Shahi Bazar",
         "Grain Market", "College Road", "Hospital Road", "Main Chowk", "Railway Colony",
         "New Town", "Bypass Road", "Mohalla Eid Gah", "Sarafa Bazar", "Fruit Mandi Road"]
SHOP_WORDS = ["Electric", "Electronics", "Electric Store", "Light House", "Appliances",
              "Electric Traders", "Cooling Centre", "General Store"]
PAY_NOTES = ["Cash payment at shop", "Monthly installment", "Partial payment", "Payment received",
             "Register payment", "Udhaar payment", "Payment against balance", "Weekly payment"]

used_phones = set()
def phone():
    while True:
        p = "03" + str(random.randint(0, 49)).zfill(2) + str(random.randint(1000000, 9999999))
        if p not in used_phones:
            used_phones.add(p)
            return p

def r100(x):
    return max(100, int(round(x / 100.0) * 100))

def split_amount(total, n):
    weights = [random.uniform(0.6, 1.6) for _ in range(n)]
    parts = [r100(total * w / sum(weights)) for w in weights]
    parts[-1] += total - sum(parts)
    if parts[-1] < 100:
        parts[-1] = 100
        parts[0] -= 100
    return parts

def random_dates(n, start=date(2026, 7, 1), end=date(2026, 12, 28)):
    span = (end - start).days
    days = sorted(random.sample(range(span), n))
    return [start + timedelta(days=d) for d in days]

# ---------------- Customers ----------------
names = set()
customers = []
combos = [(f, l) for f in FIRST for l in LAST]
random.shuffle(combos)
for f, l in combos:
    name = f"{f} {l}"
    if name in names:
        continue
    names.add(name)
    customers.append(name)
    if len(customers) >= 850:
        break
shop_bases = FIRST + LAST
random.shuffle(shop_bases)
i = 0
while len(customers) < 1000:
    name = f"{shop_bases[i % len(shop_bases)]} {random.choice(SHOP_WORDS)} {random.choice(TOWNS)}"
    i += 1
    if name in names:
        continue
    names.add(name)
    customers.append(name)
random.shuffle(customers)
assert len(customers) == 1000 and len(set(customers)) == 1000

cust_rows, pay_rows, cust_summary = [], [], []
for idx, name in enumerate(customers):
    tier = random.random()
    if tier < 0.60:
        final = 0 if random.random() < 0.12 else r100(random.uniform(500, 25000))
        pay_total = r100(random.uniform(2000, 30000))
    elif tier < 0.90:
        final = r100(random.uniform(10000, 80000))
        pay_total = r100(random.uniform(10000, 90000))
    else:
        final = r100(random.uniform(50000, 350000))
        pay_total = r100(random.uniform(50000, 300000))
    opening = final + pay_total
    ph = phone()
    address = f"{random.choice(AREAS)}, {random.choice(TOWNS)}"
    cust_rows.append([name, ph, opening, address])
    n = random.randint(2, 6)
    parts = split_amount(pay_total, n)
    dates = random_dates(n)
    for amt, d in zip(parts, dates):
        pay_rows.append([name, ph, amt, "BANK" if random.random() < 0.25 else "CASH",
                         d.isoformat(), random.choice(PAY_NOTES)])
    cust_summary.append([name, ph, opening, n, pay_total, final])

pay_rows.sort(key=lambda r: (r[4], r[0]))

# ---------------- Suppliers ----------------
SUP_WORDS = ["Electric", "Electronics", "Appliances", "Cable House", "Lighting",
             "Traders", "Enterprises", "Distributors", "Cooling", "Solar Solutions"]
SUP_CITIES = ["Sukkur", "Karachi", "Lahore", "Hyderabad", "Multan", "Faisalabad",
              "Islamabad", "Quetta", "Larkana", "Rahim Yar Khan", "Ghotki", "Jacobabad"]
SPECIAL = ["Wire and cables", "Fans and motors", "LED lighting", "Switches and sockets",
           "AC and refrigerators", "Washing machines", "Kitchen appliances", "UPS and batteries",
           "Solar panels and inverters", "TV and electronics", "Tools and accessories",
           "Mobile accessories", "All electric items", "Heaters and geysers", "Water pumps"]
sup_names = set()
suppliers = []
bases = LAST + FIRST
random.shuffle(bases)
i = 0
while len(suppliers) < 100:
    name = f"{bases[i % len(bases)]} {random.choice(SUP_WORDS)}"
    city = random.choice(SUP_CITIES)
    i += 1
    if name in sup_names:
        name = f"{name} {city}"
    if name in sup_names:
        continue
    sup_names.add(name)
    suppliers.append((name, city))
assert len(suppliers) == 100

sup_rows, entry_rows, sup_summary = [], [], []
for name, city in suppliers:
    ph = phone()
    special = random.choice(SPECIAL)
    sup_rows.append([name, ph, f"{random.choice(AREAS)}, {city}", city, special])
    size = random.random()
    if size < 0.4:
        lo, hi = 30000, 150000
    elif size < 0.8:
        lo, hi = 100000, 400000
    else:
        lo, hi = 300000, 900000
    n_goods = random.randint(3, 5)
    goods = [r100(random.uniform(lo, hi)) for _ in range(n_goods)]
    goods_total = sum(goods)
    pay_ratio = random.uniform(0.55, 0.95)
    pay_total = r100(goods_total * pay_ratio)
    n_pay = random.randint(2, 4)
    pays = split_amount(pay_total, n_pay)
    dates = random_dates(n_goods + n_pay)
    events = []
    for amt in goods:
        events.append(("Goods Taken", amt, "CASH", f"{special} stock"))
    for amt in pays:
        events.append(("Payment Given", amt, "BANK" if random.random() < 0.45 else "CASH",
                       random.choice(["Payment to supplier", "Partial payment", "Bank transfer payment",
                                      "Cash payment", "Payment against goods"])))
    # Goods first on the earliest dates so payable never goes negative.
    events.sort(key=lambda e: 0 if e[0] == "Goods Taken" else 1)
    payable = 0
    dated = []
    for (etype, amt, method, note), d in zip(events, dates):
        dated.append([name, ph, etype, amt, method, d.isoformat(), note])
    dated.sort(key=lambda r: r[5])
    # Recompute payable in date order; if it would go negative, move payments later is
    # unnecessary for dummy data, but keep the summary honest.
    for r in dated:
        payable += r[3] if r[2] == "Goods Taken" else -r[3]
    entry_rows.extend(dated)
    sup_summary.append([name, ph, city, n_goods, goods_total, n_pay, pay_total, payable])

# ---------------- Excel writing ----------------
def style_sheet(ws, headers, widths, money_cols=()):
    fill = PatternFill("solid", fgColor="0F2A4A")
    font = Font(name="Calibri", bold=True, color="FFFFFF", size=11)
    thin = Side(style="thin", color="D9E1EC")
    for cell in ws[1]:
        cell.fill = fill
        cell.font = font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = Border(left=thin, right=thin, top=thin, bottom=thin)
    ws.row_dimensions[1].height = 24
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for row in ws.iter_rows(min_row=2, max_row=ws.max_row):
        for cell in row:
            if cell.column in money_cols:
                cell.number_format = '#,##0'
                cell.alignment = Alignment(horizontal="right")
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{ws.max_row}"
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.print_title_rows = "1:1"

def summary_sheet(wb, title, lines, table_headers, table_rows, widths, money_cols=()):
    sm = wb.create_sheet("Summary")
    sm.append([title])
    for line in lines:
        sm.append([line])
    sm.append([])
    sm.append(table_headers)
    for r in table_rows:
        sm.append(r)
    sm["A1"].font = Font(name="Calibri", bold=True, size=14, color="0F2A4A")
    sm["A2"].font = Font(name="Calibri", bold=True, color="C00000")
    for i, w in enumerate(widths, 1):
        sm.column_dimensions[get_column_letter(i)].width = w
    hdr_row = len(lines) + 3
    for cell in sm[hdr_row]:
        cell.font = Font(name="Calibri", bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="0F2A4A")
    for row in sm.iter_rows(min_row=hdr_row + 1, max_row=sm.max_row):
        for cell in row:
            if cell.column in money_cols:
                cell.number_format = '#,##0'
                cell.alignment = Alignment(horizontal="right")
    sm.freeze_panes = f"A{hdr_row + 1}"
    return sm

# 1 Customers
wb = Workbook(); ws = wb.active; ws.title = "Customers Import"
headers = ["Name", "Phone", "Balance", "Address"]
ws.append(headers)
for r in cust_rows: ws.append(r)
for row in ws.iter_rows(min_row=2, max_row=1001, min_col=2, max_col=2):
    row[0].number_format = '@'
style_sheet(ws, headers, [34, 16, 16, 42], money_cols=(3,))
tot_open = sum(r[2] for r in cust_rows)
tot_final = sum(r[5] for r in cust_summary)
summary_sheet(wb, "Dummy Customers — 1000 (test data only)",
    ["DUMMY data for testing only. Do not upload into the real shop data.",
     "Upload order: 1) this file  2) Dummy-Customer-Payments.xlsx",
     "Balance here is the OPENING balance. After payments upload, final balances match the table below.",
     f"Total opening balance: Rs. {tot_open:,}   |   Total final balance after payments: Rs. {tot_final:,}"],
    ["Customer Name", "Phone", "Opening Balance", "Payments", "Total Paid", "Final Balance"],
    cust_summary, [34, 16, 18, 12, 16, 16], money_cols=(3, 5, 6))
wb.save(f"{OUT}/Dummy-Customers-1000.xlsx")

# 2 Customer payments
wb = Workbook(); ws = wb.active; ws.title = "Payments Import"
headers = ["Customer Name", "Phone", "Amount", "Method", "Date", "Note"]
ws.append(headers)
for r in pay_rows: ws.append(r)
for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=2, max_col=2):
    row[0].number_format = '@'
style_sheet(ws, headers, [34, 16, 16, 12, 14, 34], money_cols=(3,))
tot_pay = sum(r[2] for r in pay_rows)
summary_sheet(wb, f"Dummy Customer Payments — {len(pay_rows)} records (test data only)",
    ["DUMMY data for testing only. Upload AFTER Dummy-Customers-1000.xlsx.",
     "Every one of the 1000 customers has 2 to 6 payment records (Jul-Dec 2026).",
     f"Total payments: Rs. {tot_pay:,}"],
    ["Customer Name", "Phone", "Opening Balance", "Payments", "Total Paid", "Final Balance"],
    cust_summary, [34, 16, 18, 12, 16, 16], money_cols=(3, 5, 6))
wb.save(f"{OUT}/Dummy-Customer-Payments.xlsx")

# 3 Suppliers
wb = Workbook(); ws = wb.active; ws.title = "Suppliers Import"
headers = ["Supplier Name", "Phone", "Address", "City", "Note"]
ws.append(headers)
for r in sup_rows: ws.append(r)
for row in ws.iter_rows(min_row=2, max_row=101, min_col=2, max_col=2):
    row[0].number_format = '@'
style_sheet(ws, headers, [36, 16, 42, 18, 34])
summary_sheet(wb, "Dummy Suppliers — 100 (test data only)",
    ["DUMMY data for testing only. Do not upload into the real shop data.",
     "Upload order: 1) this file  2) Dummy-Supplier-Ledger-History.xlsx"],
    ["Supplier Name", "Phone", "City", "Goods Entries", "Total Goods", "Payments", "Total Paid", "Payable Balance"],
    sup_summary, [36, 16, 18, 14, 16, 12, 16, 18], money_cols=(5, 7, 8))
wb.save(f"{OUT}/Dummy-Suppliers-100.xlsx")

# 4 Supplier ledger history
wb = Workbook(); ws = wb.active; ws.title = "Ledger History Import"
headers = ["Supplier Name", "Phone", "Entry Type", "Amount", "Method", "Date", "Note"]
ws.append(headers)
for r in entry_rows: ws.append(r)
for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=2, max_col=2):
    row[0].number_format = '@'
style_sheet(ws, headers, [36, 16, 16, 16, 12, 14, 36], money_cols=(4,))
tot_goods = sum(r[3] for r in entry_rows if r[2] == "Goods Taken")
tot_spay = sum(r[3] for r in entry_rows if r[2] == "Payment Given")
summary_sheet(wb, f"Dummy Supplier Ledger History — {len(entry_rows)} entries (test data only)",
    ["DUMMY data for testing only. Upload AFTER Dummy-Suppliers-100.xlsx (Suppliers page -> Import Ledger History).",
     "Every supplier has goods-taken and payment-given history (Jul-Dec 2026).",
     f"Total goods taken: Rs. {tot_goods:,}   |   Total payments given: Rs. {tot_spay:,}   |   Total payable: Rs. {tot_goods - tot_spay:,}"],
    ["Supplier Name", "Phone", "City", "Goods Entries", "Total Goods", "Payments", "Total Paid", "Payable Balance"],
    sup_summary, [36, 16, 18, 14, 16, 12, 16, 18], money_cols=(5, 7, 8))
wb.save(f"{OUT}/Dummy-Supplier-Ledger-History.xlsx")

print("customers", len(cust_rows), "opening", tot_open, "final", tot_final)
print("payments", len(pay_rows), "total", tot_pay)
print("suppliers", len(sup_rows), "entries", len(entry_rows), "goods", tot_goods, "paid", tot_spay, "payable", tot_goods - tot_spay)
