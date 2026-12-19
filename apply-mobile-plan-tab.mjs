// Run from the repo root:  node mobile-plan-upgrade/apply-mobile-plan-tab.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const target = "apps/mobile/src/screens/settings/SaasTabs.tsx";
if (!fs.existsSync(target)) throw new Error(`Run from the repo root (missing ${target})`);
let s = fs.readFileSync(target, "utf8");
if (s.includes("usePlanText")) { console.log("Already applied."); process.exit(0); }
const a = s.indexOf("export function PlanTab()");
const b = s.indexOf("/* ───────────── Billing ───────────── */");
if (a < 0 || b < a) throw new Error("Could not find PlanTab / Billing markers; apply by hand.");
const block = fs.readFileSync(path.join(here, "new/PlanTab.block.tsx"), "utf8");
s = s.slice(0, a) + block + s.slice(b);
s = s.replace('import { SectionHeader } from "./shared";', 'import { usePlanText } from "../../i18n/plans";\nimport { SectionHeader } from "./shared";');
fs.writeFileSync(target, s);
fs.copyFileSync(path.join(here, "src/i18n/plans.ts"), "apps/mobile/src/i18n/plans.ts");
console.log("Done: PlanTab replaced, plans.ts added. Run: npm run typecheck --workspace apps/mobile");
