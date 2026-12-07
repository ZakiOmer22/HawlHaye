# Excel exports

HAWL builds real `.xlsx` workbooks in the browser (`apps/web/lib/xlsx.ts`, no spreadsheet library and no formulas, so values can never be interpreted as code). Used by the **Analytics dashboard**, the **Audit log** and **System health**. CSV is still offered next to Excel.

## What a workbook contains
- **Summary** cover sheet: organization name, report title, period, generated-by and key figures (switch off with *Cover sheet*).
- One sheet per table with a title banner, KPI strip, frozen header, filters, striped rows, optional totals row and colour-coded status cells (good / warning / bad / info / muted).
- Print setup: landscape, fit to width, repeated header row and a footer (page number plus your footer text).
- Dates follow *Organization & Region → Date format*. Right-to-left sheets are supported.

## Designing the look (Settings → Excel exports)
Presets, primary and accent colours, font (Calibri, Arial, Segoe UI, Cambria, Tahoma, Verdana, Times New Roman), font size 8-14, borders (none / light / grid), striped rows, title banner, cover sheet, freeze header, auto-filter, landscape, right-to-left and footer text. A live preview shows the result and **Download sample** produces a real file. **Save** stores it for the whole organization (`app_config.export`).

## How it is applied
`GET /reports/export-style` returns the organization name and the saved look (any role that can open Analytics). The web caches it; saving settings clears the cache. If the request fails the default look is used, so exports never break.

## Adding export to another page
Use the `useXlsxExport()` hook from `apps/web/lib/exportStyle.ts` and describe sheets with the types exported by `lib/xlsx.ts`.
