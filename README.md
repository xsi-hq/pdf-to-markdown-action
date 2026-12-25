# PDF to Markdown (Apify)

Product page: https://xsi-hq.github.io/paid-apify-catalog/pdf-to-markdown/

GitHub Action that converts public PDF links into clean Markdown and writes one `.md` file per PDF, plus a `results.json` summary and a job summary table.

It runs the public Apify Actor [xsi/pdf-to-markdown](https://apify.com/xsi/pdf-to-markdown): title, headings, lists, tables, two-column reading order, headers and footers removed, OCR for scanned pages. The Actor is paid per event on Apify and is billed to the Apify account whose token you provide. No crypto wallet is needed.

## Usage

```yaml
name: Convert PDFs to Markdown
on:
  workflow_dispatch:
  push:
    paths:
      - 'pdfs.txt'

jobs:
  convert:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - id: pdf
        uses: xsi-hq/pdf-to-markdown-action@v1
        with:
          apify-token: ${{ secrets.APIFY_TOKEN }}
          urls: |
            https://arxiv.org/pdf/1706.03762
          output-dir: pdf-markdown
          max-charge-usd: '0.50'
      - uses: actions/upload-artifact@v4
        with:
          name: pdf-markdown
          path: pdf-markdown
```

Store your Apify API token as a repository secret named `APIFY_TOKEN` (Settings, Secrets and variables, Actions). You can create a free Apify account and copy the token from Apify Console, Settings, API & Integrations.

## Inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `apify-token` | yes | | Apify API token of the account that runs and pays for the Actor. |
| `urls` | yes | | Public PDF links, one per line, up to 100. |
| `output-dir` | no | `pdf-markdown` | Where the Markdown files and `results.json` are written. |
| `pages` | no | all | Only convert these pages, for example `1-5, 8`. |
| `ocr` | no | `auto` | `auto`, `off` or `always`. `auto` reads only scanned pages with OCR. |
| `max-pages-per-pdf` | no | `500` | Longer documents are cut here. |
| `max-charge-usd` | no | `1` | Maximum USD the run may charge to your Apify account (at least 0.01). |
| `timeout-seconds` | no | `600` | Maximum run time on Apify. |

## Outputs

| Output | Description |
|---|---|
| `converted-count` | Number of PDFs converted to Markdown. |
| `failed-count` | Number of links that did not produce Markdown. |
| `results-json` | Path of `results.json`. |
| `output-dir` | Directory with the Markdown files. |

The step fails if no PDF could be converted. Links that fail (not a PDF, download error, password-protected file) are listed with their error in `results.json`.

## Price

Pricing is set by the Actor on Apify and can change: see the [pricing page](https://apify.com/xsi/pdf-to-markdown/pricing). Pay per event: a converted PDF, extra blocks of 100 pages for long documents, and OCR per scanned page. Failed downloads, non-PDF links and password-protected files are not charged. `max-charge-usd` caps what one run can charge.

## Links

- Actor on the Apify Store: https://apify.com/xsi/pdf-to-markdown
- Apify MCP tool for AI agents: `https://mcp.apify.com?tools=xsi/pdf-to-markdown`
- XSI-Ai: https://xsi-ai.com


## n8n workflow

Importable n8n workflow: [n8n/pdf-to-markdown-n8n.json](n8n/pdf-to-markdown-n8n.json). It calls the public paid Apify Actor [xsi/pdf-to-markdown](https://apify.com/xsi/pdf-to-markdown) at `https://api.apify.com/v2/acts/xsi~pdf-to-markdown/run-sync-get-dataset-items` with a `maxTotalChargeUsd` cap. The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required. This file is not an n8n library listing.

## Make blueprint

Importable Make blueprint: [make/pdf-to-markdown-make.json](make/pdf-to-markdown-make.json). In the Make Scenario Builder, open the three dots menu, choose Import blueprint, and select this file. It uses the Make HTTP module to call the public paid Apify Actor [xsi/pdf-to-markdown](https://apify.com/xsi/pdf-to-markdown) at `https://api.apify.com/v2/acts/xsi~pdf-to-markdown/run-sync-get-dataset-items` with `maxTotalChargeUsd=1`. Replace `YOUR_APIFY_TOKEN` in the Authorization header with your own Apify API token. The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required.

## Activepieces flow

Importable Activepieces flow: [activepieces/pdf-to-markdown-activepieces.json](activepieces/pdf-to-markdown-activepieces.json). In Activepieces, open Automations, choose Import Flow, and select this file. It uses the Activepieces HTTP piece to POST to the public paid Apify Actor [xsi/pdf-to-markdown](https://apify.com/xsi/pdf-to-markdown) at `https://api.apify.com/v2/acts/xsi~pdf-to-markdown/run-sync-get-dataset-items` with `maxTotalChargeUsd=1`. Replace `YOUR_APIFY_TOKEN` in the Authorization header with your own Apify API token. The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required.

## License

MIT
