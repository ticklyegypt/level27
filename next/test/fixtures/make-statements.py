# Makes the synthetic statement files used by the import tests (made-up transactions only).
# Run: python3 next/test/fixtures/make-statements.py
import datetime as dt, os
from openpyxl import Workbook
here = os.path.dirname(os.path.abspath(__file__))
rows = [(dt.date(2027,1,1),'Salary January',None,12000),(dt.date(2027,1,2),'Carrefour Maadi',850.5,None),(dt.date(2027,1,3),'Uber trip',120,None),
        (dt.date(2027,1,5),'Transfer to savings account (own account)',2000,None),(dt.date(2027,1,7),'Refund Noon order',None,450),(dt.date(2027,1,9),'Pharmacy & more',180.25,None)]
wb = Workbook(); ws = wb.active; ws.title = 'Statement'
ws.append(['Sample Bank']); ws.append(['Account: made-up']); ws.append([])
ws.append(['Date','Details','Debit','Credit','Balance']); bal = 5000
for d,t,db,cr in rows:
    bal = round(bal - (db or 0) + (cr or 0), 2); ws.append([d,t,db,cr,bal])
for r in ws.iter_rows(min_row=5, min_col=1, max_col=1):
    for c in r: c.number_format = 'dd/mm/yyyy'
ws2 = wb.create_sheet('Other'); ws2.append(['not read'])
wb.save(os.path.join(here, 'statement.xlsx'))
print('ok')
