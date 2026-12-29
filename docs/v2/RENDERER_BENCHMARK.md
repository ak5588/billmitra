# BillMitra V2 — PDF Renderer Benchmark (`pdfmake` vs `PDFKit`)

**Date:** 29 December 2026
**Phase:** Phase 6 — Template Management & PDF Rendering Architecture
**Decision:** Selected **`pdfmake@0.3.16`** (non-browser, pure Node.js vector PDF engine). **`PDFKit`** is **not** installed as a direct production dependency.

---

## 1. Benchmark Environment & Methodology

- Isolated harness executed outside the repository (`scratch/pdf-bench/bench.js`) so the rejected engine never entered `server/package.json` or `server/package-lock.json`.
- Both engines rendered identical synthetic A4 portrait Indian GST invoice workloads using the same bundled **Roboto** TrueType fonts (`Roboto-Regular.ttf`, `Roboto-Medium.ttf`, `Roboto-Italic.ttf`, `Roboto-MediumItalic.ttf`, Apache-2.0) to support crisp `₹` (U+20B9) glyphs and Unicode text.
- Workloads covered:
  - `1-line` simple invoice (cold start + warm median/run)
  - `10-line` typical invoice with images
  - `40-line` multi-page invoice with long wrapping item descriptions
  - `200-line` heavy multi-page invoice stress test
  - `10x concurrent` 40-line invoices rendered via `Promise.all`
- Output verified visually for vector text sharpness, Rupee symbol (`₹`), wrapping, repeated headers on page 2, and `Page X of Y` footers.

---

## 2. Installed Versions & Dependency Footprint

| Engine | Version | Direct Dependencies | Browser Runtime Required? |
|---|---|---|---|
| **PDFKit** | `0.21.0` | `@noble/ciphers`, `@noble/hashes`, `fflate`, `fontkit`, `linebreak`, `png-js` | No |
| **pdfmake** | `0.3.16` | `@noble/hashes`, `@pdfmake/svg-to-pdfkit`, `linebreak`, `pdfkit`, `xmldoc` | No |

---

## 3. Measured Performance & Resource Results

| Workload | `PDFKit 0.21.0` | `pdfmake 0.3.16` |
|---|---|---|
| **1-line** (cold / warm / size / pages) | `141.3 ms` / `59.9 ms` / `18.5 kB` | `79.3 ms` / `63.8 ms` / `18.3 kB` / `1 p` |
| **10-line** (cold / warm / size / pages) | `66.3 ms` / `65.8 ms` / `19.0 kB` | `61.2 ms` / `58.3 ms` / `19.4 kB` / `1 p` |
| **40-line** (cold / warm / size / pages) | `85.6 ms` / `84.1 ms` / `22.7 kB` | `105.0 ms` / `119.5 ms` / `25.7 kB` / `2 p` |
| **200-line** (cold / warm / size / pages) | `133.0 ms` / `142.4 ms` / `36.6 kB` | `304.4 ms` / `216.4 ms` / `52.9 kB` / `7 p` |
| **10× concurrent 40-line total** | `722.7 ms` | `866.0 ms` |
| **RSS Delta** | `88.38 MB` | **`32.16 MB`** |

---

## 4. Visual & Functional Verification

Inspected `pdfmake-40.pdf` pages 1–2 as rendered images:
- Crisp A4 vector text (selectable/searchable, zero rasterization).
- Rupee glyph `₹` rendered cleanly (`₹3,318.75`).
- Automatic table header repetition (`headerRows: 1`) on page 2.
- Clean multi-line wrapping without cell clipping or overlap.
- Accurate footer pagination (`Page 1 of 2`, `Page 2 of 2`).

---

## 5. Selection Rationale

`pdfmake@0.3.16` was selected over raw `PDFKit` because:
1. **Declarative layout engine fits JSON templates natively:** Columns, dynamic wrapping, `headerRows: 1` repeating table headers, `unbreakable: true` summary/signature blocks, and native page footers are built in — avoiding hundreds of brittle imperative `y`-coordinate cursor calculations per template.
2. **Lower measured memory overhead:** `32.16 MB` RSS delta vs `88.38 MB` under benchmark stress — important for free-tier/small VPS pilot hosts.
3. **Strong built-in SSRF/LFI lockdown in v0.3:** Native `setUrlAccessPolicy(() => false)` and `setLocalAccessPolicy(path => ...)` enforce zero remote URL fetches and restrict filesystem access strictly to `server/src/assets/fonts/`.
4. **Acceptable latency:** `~58–120 ms` for typical 1–40 line invoices and `~216 ms` for 200-line invoices, well within on-demand download/preview budgets. Bounded concurrency (`max 3 active`, `max 10 queued`, `5 MiB` / `50 pages` ceiling) protects server memory.
5. **Single permanent dependency:** Only `pdfmake` is installed in `server/package.json` (`+17` transitive packages). Zero headless Chromium / Playwright / Puppeteer binary overhead.
6. **Trade-off acknowledged:** For raw 200-line throughput, PDFKit is slightly faster (`142 ms` vs `216 ms`), and complex custom art-directed layouts can still drop down to pdfmake's `canvas` vectors inside developer-created TypeScript renderers (`code_renderer`).
