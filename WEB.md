# Customer Churn · web

[Online demo](https://abbosov-customer-churn.static.hf.space/) · [ML Studio](https://abbosov-ml-portfolio.static.hf.space/lab.html#churn) · [GitHub](https://github.com/abbosov1/CustomerChurn)

Bir mijoz profilini yoki CSV ro‘yxatini baholang. Shartnoma ssenariylarini solishtirib, yuqori xavfli guruhni ajrating.

Score a profile or CSV, compare contract scenarios and segment customers by predicted churn risk.

The `churn.csv` export records the selected decision cutoff as its final `threshold` column (a fraction, e.g. `0.6` = 60%), including on abstained rows. `highRisk` uses this same cutoff; abstained rows have no score or risk flag.

The appended `outreach_selected`, `outreach_priority` and `outreach_capacity` columns record the actual proposed outreach shortlist, not contact or outcome. They are blank for abstained rows or invalid capacity (selection unknown); valid nonselected scored rows have `outreach_selected=false` and blank priority. `outreach.csv` also records the requested `outreach_capacity`. Existing score, row, risk, and cutoff columns are unchanged. These are row-based exports: `row` is the original logical CSV record number, not an identity; `outreach_capacity` counts selected row slots, not unique people or calls. Identical features may belong to distinct people or repeated records for one person; the app does not infer identity or deduplicate. The CSV schemas and selection policy are unchanged.

## Run the web app

Python 3.11+ and curl are sufficient. Run from the repository root.

```bash
./start-web.sh
```

Open http://127.0.0.1:8921/ in a recent browser. Ctrl+C stops this server. To change the port use `PORT=9000 ./start-web.sh`. Windows users can run `python serve_web.py`.

Large browser assets live outside Git. The launcher retrieves missing assets on demand from [the manifest](web-assets.json) and checks SHA-256. `./start-web.sh --prepare` downloads and verifies the declared files in advance. Third-party models, maps and voice services loaded directly by browser code can still require an internet connection. The server listens on loopback only. The demo processes inputs in the browser. Optional browser speech recognition can use the platform's voice service.

See [webapp/README.md](webapp/README.md) for deployment notes and credits.
