"""Actual native browser regression for shortlist provenance using fictional rows."""
import csv
import io
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import threading
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parent
BASE="a7d788cf555a26e331f4135d218148bc0d364aa4"
FIXTURE='Contract,InternetService,TechSupport,PaperlessBilling,tenure,MonthlyCharges,Note\r\nMonth-to-month,DSL,No,Yes,1,100.27,fictional\r\n,,,,,,\r\nMonth-to-month,DSL,No,Yes,1,100.28,fictional\r\nTwo year,DSL,Yes,No,72,25,"fictional\nmultiline"\r\nMonth-to-month,DSL,INVALID,Yes,12,65,fictional\r\nMonth-to-month,DSL,No,Yes,12\r\n'
NEW={"outreach_selected","outreach_priority","outreach_capacity"}

def legacy(rows):
    return [{k:v for k,v in r.items() if k not in NEW} for r in rows]

def arm(browser, url, prior):
    page=browser.new_page(accept_downloads=True)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    def route(r):
        if prior is not None and r.request.url==url+"app.js":
            r.fulfill(body=prior,content_type="text/javascript")
        elif r.request.url.startswith(url):r.continue_()
        else:r.abort()
    page.route("**/*",route)
    try:
        page.goto(url)
        expect(page.locator("#result .big")).to_be_visible()
        def upload(s):
            page.locator("#file").set_input_files({"name":"fictional.csv","mimeType":"text/csv","buffer":s.encode()})
        def exported(sel):
            with page.expect_download() as pending:page.locator(sel).click()
            return list(csv.DictReader(io.StringIO(Path(pending.value.path()).read_text(encoding="utf-8-sig"))))
        upload(FIXTURE)
        expect(page.locator("#notice")).to_contain_text("Baholandi: 3; baholanmagan: 2")
        states=[]
        for cut,cap,selected in [(59,1,[3]),(59,2,[3,1]),(60,2,[3]),(61,2,[]),(60,1,[3]),(59,1,[3])]:
            page.locator("#limit").fill(str(cut))
            page.locator("#calls").fill(str(cap))
            risk=exported("#save")
            assert [int(r["row"]) for r in risk]==[3,1,4,5,6]
            assert [r["status"] for r in risk]==["scored"]*3+["abstained"]*2
            assert all(float(r["threshold"])==cut/100 for r in risk)
            assert all(r["highRisk"]==str(float(r["p"])>=cut/100).lower() for r in risk[:3])
            assert all(not r["p"] and not r["highRisk"] for r in risk[3:])
            queue=exported("#callList") if selected else []
            assert [int(r["row"]) for r in queue]==selected
            if not selected:expect(page.locator("#callList")).to_be_disabled()
            if prior is None:
                ranks={str(row):str(i+1) for i,row in enumerate(selected)}
                assert all((r["outreach_selected"],r["outreach_priority"],r["outreach_capacity"])==(str(r["row"] in ranks).lower(),ranks.get(r["row"],""),str(cap)) for r in risk[:3])
                assert all(all(r[k]=="" for k in NEW) for r in risk[3:])
                assert all(r["outreach_capacity"]==str(cap) for r in queue)
                if cut==59 and cap==1:expect(page.locator("#batch")).to_contain_text("Limitga sig‘madi")
            states.append((legacy(risk),legacy(queue)))
        for invalid in ("","0","1.5","10001"):
            page.locator("#calls").fill(invalid)
            expect(page.locator("#callList")).to_be_disabled()
            risk=exported("#save")
            assert [r["highRisk"] for r in risk[:3]]==["true","true","false"]
            if prior is None:assert all(all(r[k]=="" for k in NEW) for r in risk)
            assert legacy(risk)==states[-1][0]
        page.locator("#calls").fill("1")
        expect(page.locator("#callList")).to_be_enabled()
        # All abstained and structurally broken upload cannot leave old selection.
        upload("Contract,InternetService,TechSupport,PaperlessBilling,tenure,MonthlyCharges\nMonth-to-month,DSL,INVALID,Yes,12,65")
        expect(page.locator("#notice")).to_contain_text("Baholandi: 0; baholanmagan: 1")
        expect(page.locator("#outreach")).to_be_hidden()
        risk=exported("#save")
        assert risk[0]["status"]=="abstained" and not risk[0]["p"]
        if prior is None:assert all(risk[0][k]=="" for k in NEW)
        upload('Contract,InternetService,TechSupport,PaperlessBilling,tenure,MonthlyCharges\n"unclosed')
        expect(page.locator("#save")).to_be_hidden()
        expect(page.locator("#outreach")).to_be_hidden()
        assert not errors,errors
        return states
    finally:page.close()

if __name__=="__main__":
    prior=subprocess.check_output(["git","show",BASE+":webapp/app.js"],cwd=ROOT)
    server=ThreadingHTTPServer(("127.0.0.1",0),lambda *a,**kw:SimpleHTTPRequestHandler(*a,directory=str(ROOT/"webapp"),**kw))
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,args=["--no-sandbox"])
            try:
                url=f"http://127.0.0.1:{server.server_port}/"
                before=arm(browser,url,prior);after=arm(browser,url,None)
                assert before==after
                assert before[0][0]==before[1][0] and before[0][1]!=before[1][1]
                print("Native baseline/candidate six states, four invalid capacities, original logical row IDs, two abstentions, same legacy exports, actual shortlist provenance; no outreach performed.")
            finally:browser.close()
    finally:server.shutdown();server.server_close();thread.join(timeout=2)
