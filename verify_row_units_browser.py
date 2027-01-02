"""Native paired browser receipt: selected CSV records are not unique people."""
import csv
import io
from pathlib import Path
import subprocess
from hashlib import sha1
from playwright.sync_api import sync_playwright,expect

ROOT=Path(__file__).resolve().parent
BASE="b6bb136a90ab2616ff3bbe5e6de965bcdf6ef086"
WEB=ROOT/"webapp"
A="Month-to-month,Fiber optic,No,Yes,1,110"
B="Month-to-month,Fiber optic,No,Yes,7,35"
BAD="Month-to-month,Fiber optic,INVALID,Yes,1,110"
HEADER="Contract,InternetService,TechSupport,PaperlessBilling,tenure,MonthlyCharges"
CASES=[
 ("repeated",[A+",SYN-A",A+",SYN-A",B+",SYN-B"],True,[1,2,3],[1,2]),
 ("distinct",[A+",SYN-A",A+",SYN-C",B+",SYN-B"],True,[1,2,3],[1,2]),
 ("no-id",[A,A,B],False,[1,2,3],[1,2]),
 ("two-rows",[A,B],False,[1,2],[1,2]),
 ("mixed",[A,BAD,B,"Month-to-month,Fiber optic"],False,[1,3,2,4],[1,3]),
]
def run(browser,app,new):
    page=browser.new_page(accept_downloads=True)
    errors=[];external=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    mime={"html":"text/html","js":"text/javascript","mjs":"text/javascript","json":"application/json","css":"text/css"}
    def route(r):
        from urllib.parse import urlsplit
        u=urlsplit(r.request.url);name=u.path.lstrip("/") or "index.html"
        if u.hostname!="pinned.local":
            external.append(r.request.url);return r.abort()
        if name=="favicon.ico":return r.fulfill(status=204,body="")
        if name=="app.js":return r.fulfill(body=app,content_type="text/javascript")
        path=WEB/name
        if "/" in name or not path.is_file():return r.abort()
        return r.fulfill(body=path.read_bytes(),content_type=mime.get(path.suffix[1:],"text/plain"))
    page.route("**/*",route)
    def upload(raw):
        page.locator("#file").set_input_files({"name":"synthetic.csv","mimeType":"text/csv","buffer":raw.encode()})
    def download(selector,name):
        with page.expect_download() as d:page.locator(selector).click()
        assert d.value.suggested_filename==name
        return Path(d.value.path()).read_bytes()
    def rows(data):return list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
    receipts={}
    try:
        page.goto("http://pinned.local/",wait_until="networkidle")
        expect(page.locator("#result")).to_contain_text("Xizmatdan ketish ehtimoli")
        profile=page.locator("#result").inner_text()
        if new:
            expect(page.locator("#work")).to_contain_text("noyob mijozlar soni aniqlanmaydi")
            expect(page.locator("#outreach small")).to_contain_text("bir nechta joyni egallashi mumkin")
            expect(page.locator("#outreach label")).to_contain_text("qatorlar limiti")
        for label,values,ids,expected,selected in CASES:
            upload("\n".join([HEADER+(",customerID" if ids else ""),*values]))
            expect(page.locator("#save")).to_be_visible()
            page.locator("#calls").fill("2")
            expect(page.locator("#reach")).to_contain_text(f"Tanlandi {len(selected)} / {3 if label in ('repeated','distinct','no-id') else 2}")
            if new:
                expect(page.locator("#batch")).to_contain_text("Baholangan qatorlar")
                expect(page.locator("#batch")).to_contain_text("Yuqori xavfli qatorlar")
                expect(page.locator("#batch")).to_contain_text("mijoz ID emas")
                expect(page.locator("#reach")).to_contain_text("qator")
            a=download("#save","churn.csv");b=download("#callList","outreach.csv")
            ar,br=rows(a),rows(b)
            assert [int(r["row"]) for r in ar]==expected
            assert [int(r["row"]) for r in br]==selected
            assert [r["priority"] for r in br]==["1","2"]
            assert all("customerID" not in r for r in ar+br)
            assert all(r["threshold"]=="0.6" and r["outreach_capacity"]=="2" for r in br)
            assert all(float(r["p"])==0.7732683857378082 for r in ar[:1])
            if label in ("repeated","distinct","no-id"):
                assert float(ar[1]["p"])==0.7732683857378082 and float(ar[2]["p"])==0.6095357909795033
            if label=="mixed":assert all(r["status"]=="abstained" and r["p"]=="" and r["outreach_capacity"]=="" for r in ar[2:])
            receipts[label]=(a,b)
        assert receipts["repeated"]==receipts["distinct"]==receipts["no-id"]
        page.locator("#calls").fill("1.5")
        expect(page.locator("#callList")).to_be_disabled()
        expect(page.locator("#reach")).to_contain_text("butun son")
        invalid=download("#save","churn.csv")
        assert all(r["outreach_selected"]=="" for r in rows(invalid))
        upload(HEADER+"\n"+BAD)
        expect(page.locator("#outreach")).to_be_hidden()
        expect(page.locator("#save")).to_be_visible()
        abstain=download("#save","churn.csv")
        assert rows(abstain)[0]["status"]=="abstained"
        upload(HEADER+'\n"unclosed')
        expect(page.locator("#save")).to_be_hidden()
        expect(page.locator("#callList")).to_be_disabled()
        assert page.locator("#result").inner_text()==profile
        assert not errors and not external,(errors,external)
        return receipts,invalid,abstain,profile
    finally:page.close()
if __name__=="__main__":
    previous=subprocess.check_output(["git","show",BASE+":webapp/app.js"],cwd=ROOT)
    assert sha1(b"blob %d\0"%len(previous)+previous).hexdigest()=="3ba17a8be89c9d5e4e74d8019104c0a1cd9dee98"
    report=(WEB/"report.json").read_bytes()
    assert sha1(b"blob %d\0"%len(report)+report).hexdigest()=="67ba0782dd3683d21ffeb37be591c4a0abaa1eb5"
    with sync_playwright() as p:
        browser=p.chromium.launch(channel="chrome",headless=True)
        try:
            before=run(browser,previous,False)
            after=run(browser,(WEB/"app.js").read_bytes(),True)
            assert before==after
        finally:browser.close()
    print("PASS_ROW_UNITS five paired native fixtures, 10 byte-identical CSV exports, invalid/abstain parity, stale controls; no identity inference.")
