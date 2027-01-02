# A synthetic text PDF bank statement (made-up transactions), like a bank's: header lines, then a table with
# Debit and Credit in separate columns, some cells empty. Run: python3 next/test/fixtures/make-pdf.py
import os
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
here = os.path.dirname(os.path.abspath(__file__))
rows = [('01/01/2027','Salary January','','12,000.00'),('02/01/2027','Carrefour Maadi','850.50',''),('03/01/2027','Uber trip','120.00',''),
        ('05/01/2027','Transfer to savings account (own account)','2,000.00',''),('07/01/2027','Refund Noon order','','450.00'),('09/01/2027','Pharmacy','180.25','')]
c = canvas.Canvas(os.path.join(here, 'statement.pdf'), pagesize=A4); c.setFont('Helvetica-Bold', 14); c.drawString(50, 800, 'Sample Bank - Account statement')
c.setFont('Helvetica', 9); c.drawString(50, 785, 'Account: made-up  Period: January 2027')
X = [50, 120, 360, 430, 500]; y = 750; c.setFont('Helvetica-Bold', 9)
for x, h in zip(X, ['Date', 'Details', 'Debit', 'Credit', 'Balance']): c.drawString(x, y, h)
c.setFont('Helvetica', 9); bal = 5000.0
for i, (d, t, db, cr) in enumerate(rows):
    y -= 16; bal = round(bal - float(db.replace(',', '') or 0) + float(cr.replace(',', '') or 0), 2)
    c.drawString(X[0], y, d); c.drawString(X[1], y, t)
    if db: c.drawRightString(X[2] + 50, y, db)
    if cr: c.drawRightString(X[3] + 50, y, cr)
    c.drawRightString(X[4] + 50, y, f'{bal:,.2f}')
    if i == 2: c.showPage(); c.setFont('Helvetica', 9); y = 800  # the table carries on, with no header, on page 2
c.save(); print('ok')
