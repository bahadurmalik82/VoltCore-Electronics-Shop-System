#!/usr/bin/env python3
"""Generate 1000 dummy electric-store items matching the software bulk-stock import format."""
import random
from collections import Counter
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

random.seed(20270101)

# category, [(item, base_purchase_price)], companies, sizes, qualities, qty_range, low_limit
CATALOG = [
    ("Wire & Cable",
     [("Single Core Wire", 4200), ("Twin Core Wire", 6800), ("Flexible Wire", 3600),
      ("Armoured Cable", 18500), ("Coaxial TV Cable", 2400), ("Speaker Wire", 1800),
      ("Earth Wire", 2900), ("Service Cable", 9200)],
     ["Pakistan Cables", "Fast Cables", "Newage Cables", "Pioneer Cables", "Coppergat"],
     ["1.5mm 90m Coil", "2.5mm 90m Coil", "4mm 90m Coil", "6mm 90m Coil", "10mm 90m Coil", "16mm 50m Coil"],
     ["Copper", "Copper PVC", "Fire Retardant"], (10, 80), 5),
    ("Fan",
     [("Ceiling Fan", 8200), ("Pedestal Fan", 9800), ("Bracket Fan", 7400),
      ("Exhaust Fan", 4600), ("Table Fan", 5200), ("DC Inverter Ceiling Fan", 12500)],
     ["GFC", "Pak Fan", "Royal Fan", "Super Asia", "Khurshid Fan", "Millat Fan"],
     ["48 inch", "56 inch", "24 inch", "18 inch", "12 inch", "8 inch"],
     ["Standard", "Copper Motor", "Energy Saver", "Remote Control"], (5, 40), 3),
    ("Lighting",
     [("LED Bulb", 220), ("LED Tube Light", 650), ("LED Panel Light", 1150),
      ("Flood Light", 2400), ("Street Light", 6800), ("Emergency Light", 1450),
      ("Rechargeable Torch", 780), ("Decorative Chandelier", 12500), ("LED Strip Light", 950)],
     ["Philips", "Osram", "Sogo", "Homage", "Brighto", "Pak Light"],
     ["7W", "12W", "18W", "24W", "36W", "50W", "100W", "4 Feet", "5 Meter"],
     ["Day Light", "Warm White", "Cool White", "Waterproof"], (30, 400), 20),
    ("Switch & Socket",
     [("Single Switch", 180), ("Double Switch", 260), ("Power Socket", 320),
      ("Dimmer Switch", 540), ("Bell Push", 150), ("Switch Board Plate", 420),
      ("Extension Board", 890), ("Plug Top 2 Pin", 90), ("Plug Top 3 Pin", 140)],
     ["Clipsal", "Schneider", "Legrand", "Piano", "TJ Electric", "Friends Electric"],
     ["1 Gang", "2 Gang", "3 Gang", "4 Gang", "6 Gang", "13A", "16A", "32A"],
     ["White", "Golden", "Wooden Finish", "Glass Finish"], (50, 500), 25),
    ("Circuit Protection",
     [("MCB Breaker", 650), ("RCCB Breaker", 3200), ("Distribution Board", 2800),
      ("Change Over Switch", 3400), ("Fuse Unit", 450), ("Voltage Protector", 1650)],
     ["Schneider", "Himel", "Chint", "Teraski", "PEL"],
     ["6A", "10A", "16A", "25A", "32A", "40A", "63A", "4 Way", "8 Way", "12 Way"],
     ["Single Pole", "Double Pole", "Three Phase"], (10, 120), 8),
    ("Air Conditioner",
     [("Split AC Inverter", 148000), ("Split AC Non-Inverter", 112000),
      ("Window AC", 98000), ("Portable AC", 86000), ("AC Stabilizer", 14500)],
     ["Haier", "Dawlance", "PEL", "Orient", "Kenwood", "Gree"],
     ["1 Ton", "1.5 Ton", "2 Ton", "5000W"],
     ["Heat & Cool", "Cool Only", "WiFi Model", "Turbo Cooling"], (2, 12), 2),
    ("Refrigerator",
     [("Refrigerator Double Door", 118000), ("Refrigerator Single Door", 72000),
      ("Deep Freezer", 89000), ("Water Dispenser", 34000), ("Mini Fridge", 46000)],
     ["Dawlance", "Haier", "PEL", "Orient", "Homage"],
     ["8 Cubic Feet", "10 Cubic Feet", "12 Cubic Feet", "14 Cubic Feet", "16 Cubic Feet", "18 Cubic Feet"],
     ["Inverter", "Glass Door", "Metallic", "Frost Free"], (2, 10), 2),
    ("Washing Machine",
     [("Washing Machine Twin Tub", 42000), ("Washing Machine Automatic", 78000),
      ("Dryer Machine", 26000), ("Spin Dryer", 18500)],
     ["Dawlance", "Haier", "Super Asia", "PEL", "Homage"],
     ["7 Kg", "8 Kg", "10 Kg", "12 Kg", "15 Kg"],
     ["Plastic Body", "Metal Body", "Inverter Motor"], (3, 15), 2),
    ("Television",
     [("LED TV", 54000), ("Smart LED TV", 72000), ("Android TV", 88000),
      ("TV Wall Bracket", 1400), ("TV Antenna", 850), ("Set Top Box", 3200)],
     ["TCL", "Samsung", "Haier", "Orient", "EcoStar", "Changhong Ruba"],
     ["32 inch", "40 inch", "43 inch", "50 inch", "55 inch", "65 inch"],
     ["HD", "Full HD", "4K UHD", "QLED"], (2, 20), 2),
    ("Kitchen Appliances",
     [("Electric Kettle", 2800), ("Blender Juicer", 6500), ("Food Processor", 12500),
      ("Microwave Oven", 32000), ("Air Fryer", 16500), ("Sandwich Maker", 4200),
      ("Electric Iron", 3400), ("Toaster", 3800), ("Hand Mixer", 3600), ("Induction Cooker", 8900)],
     ["Philips", "Kenwood", "Westpoint", "Anex", "Sencor", "Black+Decker"],
     ["1 Litre", "1.5 Litre", "2 Litre", "20 Litre", "25 Litre", "30 Litre", "Standard"],
     ["Stainless Steel", "Glass Body", "Non-Stick", "Digital"], (5, 60), 5),
    ("Heating",
     [("Room Heater", 6800), ("Electric Geyser", 38000), ("Instant Geyser", 14500),
      ("Heating Rod", 650), ("Blower Heater", 4200), ("Oil Heater", 18500)],
     ["Super Asia", "Nasgas", "Canon", "Sogo", "Westpoint"],
     ["1000W", "1500W", "2000W", "15 Litre", "25 Litre", "35 Litre", "50 Litre"],
     ["Ceramic", "Quartz", "Fan Heater", "Auto Cut"], (4, 50), 4),
    ("UPS & Battery",
     [("UPS Inverter", 34000), ("Dry Battery", 28000), ("Tubular Battery", 52000),
      ("Battery Charger", 6800), ("Voltage Stabilizer", 9200)],
     ["Homage", "AGS", "Phoenix", "Exide", "Osaka", "Inverex"],
     ["800VA", "1000VA", "1500VA", "2000VA", "100Ah", "150Ah", "200Ah", "230Ah"],
     ["12V", "24V", "Sine Wave", "Modified Sine"], (3, 30), 3),
    ("Solar",
     [("Solar Panel", 24500), ("Solar Inverter", 68000), ("Solar Charge Controller", 8500),
      ("Solar DC Fan", 9800), ("Solar Light", 3200), ("MC4 Connector Pair", 350)],
     ["JA Solar", "Longi", "Inverex", "Growatt", "Jinko"],
     ["150W", "330W", "450W", "550W", "585W", "3KW", "5KW", "10KW"],
     ["Monocrystalline", "Polycrystalline", "Hybrid", "On Grid"], (4, 60), 4),
    ("Tools & Accessories",
     [("Screwdriver Set", 950), ("Combination Plier", 780), ("Wire Cutter", 620),
      ("Digital Multimeter", 2400), ("Tester Pen", 120), ("Insulation Tape", 80),
      ("Cable Tie Pack", 260), ("Drill Machine", 7200), ("Angle Grinder", 8400),
      ("Soldering Iron", 550), ("PVC Pipe", 420), ("PVC Junction Box", 160)],
     ["Total Tools", "Ingco", "Stanley", "Deli Tools", "Master Tools"],
     ["Small", "Medium", "Large", "6 inch", "8 inch", "20mm", "25mm", "32mm", "100 Pieces"],
     ["Professional", "Standard", "Heavy Duty"], (15, 300), 10),
    ("Mobile Accessories",
     [("Mobile Charger", 850), ("Data Cable Type C", 320), ("Data Cable Micro USB", 260),
      ("Power Bank", 3400), ("Handsfree", 650), ("Bluetooth Speaker", 2800),
      ("Memory Card", 950), ("USB Flash Drive", 780), ("MP3 Player", 1450), ("Mobile Battery", 720)],
     ["Infinix", "Oraimo", "Audionic", "Ronin", "Baseus", "SanDisk"],
     ["16GB", "32GB", "64GB", "10000mAh", "20000mAh", "1 Meter", "2 Meter", "Standard"],
     ["Fast Charging", "No Claim", "Claim Warranty", "Original"], (30, 400), 20),
    ("Water Motor & Pump",
     [("Water Motor", 18500), ("Monoblock Pump", 24500), ("Submersible Pump", 32000),
      ("Pressure Pump", 16500), ("Float Switch", 950)],
     ["Super Asia", "Dawlance", "Pedrollo", "Master Pumps", "KSB"],
     ["0.5 HP", "1 HP", "1.5 HP", "2 HP", "3 HP"],
     ["Copper Winding", "Aluminium Winding", "Auto Start"], (3, 25), 2),
]

ITEM_SIZES = {
 "Speaker Wire": ["0.5mm 100m Coil", "0.75mm 100m Coil", "1mm 100m Coil"],
 "Coaxial TV Cable": ["50m Coil", "100m Coil", "305m Coil"],
 "Ceiling Fan": ["48 inch", "56 inch"], "DC Inverter Ceiling Fan": ["48 inch", "56 inch"],
 "Pedestal Fan": ["18 inch", "24 inch"], "Bracket Fan": ["16 inch", "18 inch"],
 "Exhaust Fan": ["8 inch", "10 inch", "12 inch", "14 inch"], "Table Fan": ["12 inch", "16 inch"],
 "LED Bulb": ["7W", "9W", "12W", "15W", "18W", "24W"],
 "LED Tube Light": ["2 Feet 10W", "4 Feet 18W", "4 Feet 24W"],
 "LED Panel Light": ["6W", "12W", "18W", "24W", "36W"],
 "Flood Light": ["30W", "50W", "100W", "150W", "200W"],
 "Street Light": ["30W", "50W", "100W", "150W"],
 "Emergency Light": ["20 LED", "30 LED", "60 LED"],
 "Rechargeable Torch": ["Small", "Medium", "Large"],
 "Decorative Chandelier": ["3 Lights", "5 Lights", "8 Lights", "12 Lights"],
 "LED Strip Light": ["5 Meter", "10 Meter"],
 "Extension Board": ["3 Sockets 2m", "4 Sockets 3m", "6 Sockets 5m"],
 "Plug Top 2 Pin": ["6A", "10A"], "Plug Top 3 Pin": ["13A", "16A"],
 "MCB Breaker": ["6A", "10A", "16A", "25A", "32A", "40A", "63A"],
 "RCCB Breaker": ["25A", "40A", "63A"],
 "Distribution Board": ["4 Way", "6 Way", "8 Way", "12 Way", "16 Way"],
 "Change Over Switch": ["32A", "63A", "100A"], "Fuse Unit": ["32A", "63A"],
 "Voltage Protector": ["13A", "16A", "32A"],
 "AC Stabilizer": ["3000W", "5000W", "8000W"],
 "Portable AC": ["0.75 Ton", "1 Ton"], "Window AC": ["1 Ton", "1.5 Ton", "2 Ton"],
 "Water Dispenser": ["2 Taps", "3 Taps"], "Mini Fridge": ["3.5 Cubic Feet", "5 Cubic Feet"],
 "Deep Freezer": ["10 Cubic Feet", "12 Cubic Feet", "14 Cubic Feet", "16 Cubic Feet"],
 "TV Wall Bracket": ["32-43 inch", "43-55 inch", "55-75 inch"],
 "TV Antenna": ["Standard", "Long Range"], "Set Top Box": ["HD", "Full HD"],
 "Electric Kettle": ["1 Litre", "1.5 Litre", "1.8 Litre", "2 Litre"],
 "Blender Juicer": ["1.5 Litre", "2 Litre"], "Food Processor": ["Standard", "Deluxe"],
 "Microwave Oven": ["20 Litre", "25 Litre", "30 Litre", "32 Litre"],
 "Air Fryer": ["3.5 Litre", "5 Litre", "6.5 Litre"],
 "Sandwich Maker": ["2 Slice", "4 Slice"], "Electric Iron": ["1000W", "1200W", "1600W"],
 "Toaster": ["2 Slice", "4 Slice"], "Hand Mixer": ["Standard", "With Bowl"],
 "Induction Cooker": ["1800W", "2000W", "2200W"],
 "Room Heater": ["1000W", "1500W", "2000W"], "Blower Heater": ["1500W", "2000W"],
 "Oil Heater": ["9 Fins", "11 Fins", "13 Fins"],
 "Electric Geyser": ["15 Litre", "25 Litre", "35 Litre", "50 Litre"],
 "Instant Geyser": ["3 Litre", "5 Litre", "7 Litre"],
 "Heating Rod": ["1000W", "1500W", "2000W"],
 "UPS Inverter": ["800VA", "1000VA", "1500VA", "2000VA", "3000VA"],
 "Dry Battery": ["100Ah", "150Ah", "200Ah"], "Tubular Battery": ["150Ah", "185Ah", "200Ah", "230Ah"],
 "Battery Charger": ["10A", "20A", "30A"], "Voltage Stabilizer": ["1000W", "2000W", "3000W", "5000W"],
 "Solar Panel": ["150W", "330W", "450W", "550W", "585W"],
 "Solar Inverter": ["1.2KW", "3KW", "5KW", "6KW", "10KW"],
 "Solar Charge Controller": ["20A", "30A", "40A", "60A"],
 "Solar DC Fan": ["48 inch", "56 inch"], "Solar Light": ["50W", "100W", "200W"],
 "MC4 Connector Pair": ["Standard Pair", "10 Pairs Pack"],
 "Insulation Tape": ["Small Roll", "Large Roll"], "Cable Tie Pack": ["100 Pieces", "200 Pieces"],
 "PVC Pipe": ["20mm 10 Feet", "25mm 10 Feet", "32mm 10 Feet", "40mm 10 Feet"],
 "PVC Junction Box": ["20mm", "25mm", "32mm"],
 "Drill Machine": ["10mm", "13mm", "16mm"], "Angle Grinder": ["4 inch", "5 inch", "7 inch"],
 "Soldering Iron": ["25W", "40W", "60W"],
 "Mobile Charger": ["10W", "18W", "25W", "33W"],
 "Data Cable Type C": ["1 Meter", "1.5 Meter", "2 Meter"],
 "Data Cable Micro USB": ["1 Meter", "1.5 Meter", "2 Meter"],
 "Power Bank": ["10000mAh", "20000mAh", "30000mAh"],
 "Handsfree": ["3.5mm Jack", "Type C"], "Bluetooth Speaker": ["Small", "Medium", "Large"],
 "Memory Card": ["16GB", "32GB", "64GB", "128GB"],
 "USB Flash Drive": ["16GB", "32GB", "64GB", "128GB"],
 "MP3 Player": ["Standard", "With Speaker"], "Mobile Battery": ["3000mAh", "4000mAh", "5000mAh"],
 "Float Switch": ["2 Meter Cable", "3 Meter Cable", "5 Meter Cable"],
}
ITEM_QUALITIES = {
 "TV Wall Bracket": ["Fixed", "Tilt", "Full Motion"],
 "TV Antenna": ["Indoor", "Outdoor"], "Set Top Box": ["Digital", "WiFi"],
 "AC Stabilizer": ["Copper Coil", "Digital Display"],
 "Water Dispenser": ["Hot & Cold", "Hot Cold & Normal"],
 "Electric Iron": ["Dry", "Steam", "Non-Stick Soleplate"],
 "Heating Rod": ["Copper", "Stainless Steel"],
 "Electric Geyser": ["Auto Cut", "Energy Saver"], "Instant Geyser": ["Auto Cut", "Digital Display"],
 "Mobile Charger": ["Fast Charging", "Original"], "Memory Card": ["Class 10", "Original"],
 "USB Flash Drive": ["USB 2.0", "USB 3.0"], "Handsfree": ["No Claim", "Claim Warranty"],
 "Float Switch": ["Standard", "Heavy Duty"],
}


SUPPLIERS = [
    "Ali Traders Sukkur", "Karachi Electric Wholesale", "Lahore Lighting House",
    "Sindh Appliances Distributor", "Multan Fan Traders", "Hyderabad Electric Market",
    "Rahim Yar Khan Electronics", "Sukkur Solar Solutions", "Ghotki General Traders",
    "Faisalabad Cable House", "Islamabad Home Appliances", "Quetta Electric Supply",
]

def nice_round(x):
    if x < 200: step = 5
    elif x < 2000: step = 10
    elif x < 20000: step = 50
    elif x < 100000: step = 100
    else: step = 500
    return max(step, int(round(x / step) * step))

# Build every possible unique variant, then pick a balanced 1000.
pool = []
for cat, items, companies, sizes, qualities, qty_range, low in CATALOG:
    for item, base in items:
        for ci, company in enumerate(companies):
            for si, size in enumerate(ITEM_SIZES.get(item, sizes)):
                for quality in ITEM_QUALITIES.get(item, qualities):
                    pool.append((cat, item, base, company, ci, size, si, quality, qty_range, low))

random.shuffle(pool)
# Round-robin by category so all appliance types are well represented.
by_cat = {}
for row in pool:
    by_cat.setdefault(row[0], []).append(row)
selected, seen = [], set()
while len(selected) < 1000:
    progressed = False
    for cat in by_cat:
        while by_cat[cat]:
            row = by_cat[cat].pop()
            key = (row[1].lower(), row[3].lower(), row[5].lower(), row[7].lower())
            if key in seen:
                continue
            seen.add(key)
            selected.append(row)
            progressed = True
            break
        if len(selected) >= 1000:
            break
    if not progressed:
        break

assert len(selected) == 1000, len(selected)
# Sort by category then item for a clean sheet.
selected.sort(key=lambda r: (r[0], r[1], r[3], r[5]))

rows = []
for i, (cat, item, base, company, ci, size, si, quality, qty_range, low) in enumerate(selected):
    size_factor = 0.72 + si * 0.16
    company_factor = 0.94 + (ci % 4) * 0.045
    jitter = random.uniform(0.96, 1.05)
    purchase = nice_round(base * size_factor * company_factor * jitter)
    wholesale = nice_round(purchase * random.uniform(1.08, 1.16))
    retail = nice_round(wholesale * random.uniform(1.10, 1.24))
    if wholesale <= purchase: wholesale = purchase + nice_round(purchase * 0.08)
    if retail <= wholesale: retail = wholesale + nice_round(wholesale * 0.10)
    qty = random.randint(*qty_range)
    if base >= 50000: qty = 1
    elif base >= 20000: qty = random.randint(1, 2)
    elif base >= 5000: qty = min(qty, random.randint(2, 8))
    rows.append([item, cat, company, size, quality, purchase, wholesale, retail,
                 qty, low, SUPPLIERS[i % len(SUPPLIERS)]])

headers = ["Item Name", "Category", "Company", "Size", "Quality", "Purchase Rate",
           "Wholesale Rate", "Retail Rate", "Stock Quantity", "Low Stock Limit", "Supplier"]

wb = Workbook()
ws = wb.active
ws.title = "Stock Import"
ws.append(headers)
for r in rows:
    ws.append(r)

header_fill = PatternFill("solid", fgColor="0F2A4A")
header_font = Font(name="Calibri", bold=True, color="FFFFFF", size=11)
thin = Side(style="thin", color="D9E1EC")
for cell in ws[1]:
    cell.fill = header_fill
    cell.font = header_font
    cell.alignment = Alignment(horizontal="center", vertical="center")
    cell.border = Border(left=thin, right=thin, top=thin, bottom=thin)
ws.row_dimensions[1].height = 24
widths = [30, 22, 20, 18, 20, 15, 16, 14, 16, 16, 32]
for i, w in enumerate(widths, 1):
    ws.column_dimensions[get_column_letter(i)].width = w
for row in ws.iter_rows(min_row=2, max_row=1001, min_col=6, max_col=10):
    for cell in row:
        cell.number_format = '#,##0'
        cell.alignment = Alignment(horizontal="right")
ws.freeze_panes = "A2"
ws.auto_filter.ref = f"A1:K1001"
ws.sheet_properties.pageSetUpPr.fitToPage = True
ws.page_setup.orientation = "landscape"
ws.page_setup.fitToWidth = 1
ws.page_setup.fitToHeight = 0
ws.print_title_rows = "1:1"

# Summary sheet (second sheet; software reads sheet 1 only)
sm = wb.create_sheet("Summary")
counts = Counter(r[1] for r in rows)
total_qty = sum(r[8] for r in rows)
stock_value = sum(r[5] * r[8] for r in rows)
retail_value = sum(r[7] * r[8] for r in rows)
sm.append(["Dummy Stock — 1000 Items (Malik Yasir Electronics test data)"])
sm.append(["This is DUMMY data for testing only. Do not upload into the real shop data."])
sm.append([])
sm.append(["Total items", 1000])
sm.append(["Total stock quantity", total_qty])
sm.append(["Total stock value at purchase rate (Rs.)", stock_value])
sm.append(["Total stock value at retail rate (Rs.)", retail_value])
sm.append([])
sm.append(["Category", "Items"])
for cat in sorted(counts):
    sm.append([cat, counts[cat]])
sm.append([])
sm.append(["How to upload: Items & Stock page -> Bulk Import Stock tab -> select this file -> preview -> Import."])
sm.append(["As salesman it will go to Pending Approvals; owner approves it once."])
sm["A1"].font = Font(name="Calibri", bold=True, size=14, color="0F2A4A")
sm["A2"].font = Font(name="Calibri", bold=True, color="C00000")
for cell in sm["A4:A7"]:
    cell[0].font = Font(name="Calibri", bold=True)
for row in sm.iter_rows(min_row=4, max_row=7, min_col=2, max_col=2):
    row[0].number_format = '#,##0'
sm.column_dimensions["A"].width = 48
sm.column_dimensions["B"].width = 22

out = "/home/hatch/workspace/your_files/electric-shop-v2-1jan2027/Dummy-Stock-1000-Items.xlsx"
wb.save(out)
print(out)
print("items", len(rows), "qty", total_qty, "purchase_value", stock_value, "retail_value", retail_value)
print(counts)
