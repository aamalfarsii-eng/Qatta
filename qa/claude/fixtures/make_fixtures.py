"""يولّد فواتير PDF وهمية للاختبار فقط. كل الأسماء والأرقام مختلقة.
التشغيل: python3 qa/claude/fixtures/make_fixtures.py
"""
import os, re
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

HERE=os.path.dirname(os.path.abspath(__file__))
OUT=os.path.join(HERE,"pdf"); os.makedirs(OUT,exist_ok=True)
pdfmetrics.registerFont(TTFont("DV","/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
W=595

_ltr=re.compile(r"([0-9A-Za-z\u0660-\u0669][0-9A-Za-z\u0660-\u0669.,\u066b\u066c%/-]*)")
def visual(s):
    """ترتيب بصري كما تكتبه برامج الفواتير العربية داخل ملف PDF (بلا مكتبة bidi)."""
    if not re.search("[\u0600-\u06ff]",s): return s
    parts=[p for p in _ltr.split(s) if p]
    return "".join(p if _ltr.fullmatch(p) else p[::-1] for p in reversed(parts))

def doc(name,rows):
    c=canvas.Canvas(os.path.join(OUT,name),pagesize=(W,842)); c.setFont("DV",11); y=800
    for row in rows:
        for x,align,s in row:
            if align=="r": c.drawRightString(x,y,visual(s))
            else: c.drawString(x,y,visual(s))
        y-=18
    c.save()

L=lambda s,x=40:(x,"l",s)
R=lambda s,x=555:(x,"r",s)

# 1) إنجليزي بسيط، صف واحد لكل سطر
doc("en_basic.pdf",[[L("Demo Coffee House")],[L("Invoice No: INV-2026-0042")],[L("Date: 2026-11-10")],
 [L("Latte"),R("2 15.00 30.00")],[L("Croissant"),R("1 12.00 12.00")],
 [L("Subtotal"),R("42.00")],[L("VAT 15%"),R("6.30")],[L("Total"),R("48.30 SAR")]])

# 2) عربي بتنسيق يمين لليسار: العنوان يمين والمبلغ يسار (الشائع في فواتير المطاعم)
doc("ar_rtl.pdf",[[R("مطعم التجربة")],[R("رقم الفاتورة: 7781")],[R("التاريخ: 2026-11-10")],
 [R("شاورما"),L("2 18.00 36.00")],[R("المجموع الفرعي"),L("36.00")],[R("ضريبة القيمة المضافة"),L("5.40")],
 [R("الإجمالي"),L("41.40 ر.س")]])

# 3) عربي والنص كله في عنصر واحد لكل سطر
doc("ar_inline.pdf",[[R("مطعم التجربة")],[R("رقم الفاتورة: 7782")],[R("التاريخ: 2026-11-10")],
 [R("الإجمالي: 41.40 ر.س")]])

# 4) أرقام هندية عربية
doc("ar_indic.pdf",[[R("مطعم التجربة")],[R("التاريخ: ٢٠٢٦-١١-١٠")],[R("الإجمالي: ٤١٫٤٠ ر.س")]])

# 5) دينار كويتي بثلاث خانات
doc("kwd.pdf",[[L("Demo Store Kuwait")],[L("Invoice No: K-901")],[L("Date: 2026-11-10")],
 [L("Grand Total"),R("12.345 KWD")]])

# 6) ين ياباني
doc("jpy.pdf",[[L("Demo Shop Tokyo")],[L("Receipt No: 5521")],[L("Date: 2026-11-10")],
 [L("Total"),R("¥1,500")]])

# 7) فاتورة جرير وهمية: باركود 18 رقم = متجر 00123 + كاشير 045 + عملية 6789 + 261110
doc("jarir_mock.pdf",[[L("Jarir Bookstore")],[L("Store ID : 00123"),R("Register No. : 045")],
 [L("Date: 2026-11-10"),R("Receipt No. : 6789")],[L("001230456789261110")],
 [L("APPLE CABLE USB-C TO C 1M WH"),R("1 79.00 79.00")],[L("25-MUVT3ZEA")],[L("Warranty: 12 months")],
 [L("Total Paid"),R("79.00 SAR")]])

# 8) نفس الإيصال مرفوع مرتين (لاختبار التكرار)
import shutil; shutil.copy(os.path.join(OUT,"en_basic.pdf"),os.path.join(OUT,"en_basic_copy.pdf"))
print("ok",sorted(os.listdir(OUT)))
