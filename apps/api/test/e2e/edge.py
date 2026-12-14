# End-to-end API check against a running local API (npm run dev:api) in the demo shop. All readings are SIMULATED.
exec(open(__file__.replace('edge.py','flow.py')).read().split('# customers')[0])
import subprocess
s,c=call("/shop/customers",{"name":"Young","phone":"9876509999","address":"x"}); C=c["id"]
subprocess.run(["psql","-h","127.0.0.1","-p","5499","-U","postgres","-qc",f"update customers set dob='2010-01-01', id_doc_type='aadhaar', id_last4='1111' where id='{C}'"])
print("minor deal:", call("/shop/deals",{"customerId":C,"mode":"sell","itemKind":"ring"})[1])
s,c=call("/shop/customers",{"name":"Adult","phone":"9876508888","address":"x"}); C=c["id"]
s,d=call("/shop/deals",{"customerId":C,"mode":"exchange","itemKind":"ring"}); D=d["id"]
s,sc=call("/shop/scales",{}); Q=sc["qr"]
co={"tl":{"x":100,"y":100},"tr":{"x":460,"y":100},"br":{"x":460,"y":460},"bl":{"x":100,"y":460}}
pt={"length":[{"x":600,"y":200},{"x":864,"y":200}],"width":[{"x":600,"y":300},{"x":600,"y":420}]}
sp=lambda q,c=co: call(f"/shop/deals/{D}/evidence",{"kind":"scale","dataUrl":IMG,"qr":q,"corners":c,"points":pt,"measure":"top"})
print("tampered QR:", sp(Q[:-1]+("A" if Q[-1]!="A" else "B"))[1])
print("foreign QR:", sp("hello")[1])
print("tilted:", sp(Q,{"tl":{"x":100,"y":100},"tr":{"x":460,"y":100},"br":{"x":460,"y":250},"bl":{"x":100,"y":250}})[1])
print("tiny:", sp(Q,{"tl":{"x":100,"y":100},"tr":{"x":120,"y":100},"br":{"x":120,"y":120},"bl":{"x":100,"y":120}})[1])
call(f"/shop/scales/{sc['id']}/withdraw",{})
print("withdrawn:", sp(Q)[1])
print("weight typed by hand:", call(f"/shop/deals/{D}/evidence",{"kind":"weight","grams":"9.5"})[1])
print("simulate outside demo blocked? (demo shop so allowed) ->", call("/shop/scales")[0])
