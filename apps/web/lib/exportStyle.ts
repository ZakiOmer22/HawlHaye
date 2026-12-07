// apps/web/lib/exportStyle.ts
// Loads the spreadsheet look chosen in Settings → Exports and builds a styled .xlsx with it.
import { useCallback, useState } from "react";
import { api } from "@/lib/api";
import {
  buildXlsx,
  downloadXlsx,
  DEFAULT_XLSX_STYLE,
  type XlsxMeta,
  type XlsxSheet,
  type XlsxStyle,
} from "@/lib/xlsx";

type Loaded = { organization: string; style: XlsxStyle };
let cache: Promise<Loaded> | null = null;

function load(): Promise<Loaded> {
  if (!cache) {
    cache = api<{ data: { organization: string; style: Partial<XlsxStyle> } }>(
      "/reports/export-style",
    )
      .then((r) => ({
        organization: r.data.organization || "HAWLHAYE",
        style: { ...DEFAULT_XLSX_STYLE, ...r.data.style },
      }))
      .catch(() => {
        cache = null; // try again next time
        return { organization: "HAWLHAYE", style: DEFAULT_XLSX_STYLE };
      });
  }
  return cache;
}

/** Call after the export look is saved so the next download uses it. */
export function resetExportStyleCache(): void {
  cache = null;
}

export function useXlsxExport() {
  const [busy, setBusy] = useState(false);
  const exportXlsx = useCallback(
    async (filename: string, meta: Omit<XlsxMeta, "organization">, sheets: XlsxSheet[]) => {
      setBusy(true);
      try {
        const l = await load();
        downloadXlsx(
          filename,
          buildXlsx({ ...meta, organization: l.organization }, sheets, l.style),
        );
      } finally {
        setBusy(false);
      }
    },
    [],
  );
  return { exportXlsx, busy };
}
