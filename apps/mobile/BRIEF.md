# HAWL mobile rewrite - shared brief (read fully)

Goal: apps/mobile must be a **1:1 mobile counterpart of the web app** (same pages, sections, labels, filters, flows, modals, permissions, empty/loading/error states, dark+light, EN/SO/AR + RTL) with a **sleek, consistent design**. The user is a final-year student shipping this; quality and parity matter more than speed. No placeholders, no "coming soon" screens, no TODOs.

## Locations
- Web source of truth (read it, replicate it): `/tmp/claude-0/-home-claude/e3912ea6-1979-5d05-9613-d1682dabc888/scratchpad/hw/apps/web` (pages in `app/`, components in `components/`, i18n in `lib/i18n/en.ts`).
- API source: `.../scratchpad/hw/apps/api/src/modules/**` (request/response shapes, role gates). Contract summary: `.../scratchpad/hw/docs/api-contract.md`.
- Mobile project you work in: `.../scratchpad/m` (Expo SDK 58, React Native 0.88, React 19, TypeScript strict, react-navigation v7, @expo/vector-icons Ionicons). Old screens for logic reference ONLY: `m/_old/screens` (excluded from tsc; do not import from it; copy ideas, not bugs).
- Scratchpad prefix: `/tmp/claude-0/-home-claude/e3912ea6-1979-5d05-9613-d1682dabc888/scratchpad`

## Foundation you MUST use (do not edit these; if you need a change, make your own file or report it)
- `src/theme.ts` (palette tokens identical to web; `FONT`, `alpha`), `src/prefs.tsx` (`usePrefs()` -> `{ t, palette: c, language, isRtl, theme, setTheme, setLanguage }`; `t(key, vars?)` with typed `TranslationKey`).
- `src/i18n/*` = the web's i18n files copied verbatim. **Use the same `t("...")` keys the web page uses** so text matches 1:1. Never hard-code English where the web uses a key. Never edit i18n files. If the web hard-codes an English label, hard-code the same string.
- `src/components/ui.tsx`: `Txt, Screen, Card, Button, Field, Pill, Chip, Spinner, Loading, Skeleton, ErrorState, Empty, Banner, SectionTitle, Row, Avatar, Modal(=Sheet), IconBtn, InShell`. Read the file first and use these everywhere so the look is uniform. `src/components/TaskUI.tsx` has `StatusBadge, SelectField, DateField, TaskCard, Column, CreateTaskModal, UserCombobox, AssignTaskModal, ReasonModal, ModalButtons` (the tasks group owns/extends it; others may import).
- `src/api/client.ts` (`request`, `data`, `ApiError`; handles cookies, CSRF header and the mandatory `Origin` header already), `src/api/endpoints.ts` + `src/api/types.ts` (existing `Api.*` and types). **Do not edit endpoints.ts/types.ts**: put new calls/types in your own `src/api/<yourgroup>.ts` using `data<T>(path, {method, body})` / `request`. Paths are relative to `/api/v1`.
- `src/auth/AuthContext.tsx` (`useAuth()` -> `{ user, logout, refresh, ... }`), `src/realtime/RealtimeProvider.tsx` (`useRealtime()`), `src/lib/useLoad.ts`, `src/lib/format.ts`, `src/lib/workflow.ts`, `src/lib/storage.ts`.
- `src/navigation/types.ts`: route names (already final). Navigate with `useNavigation<NativeStackNavigationProp<MainStackParams>>()`. Screens are rendered INSIDE the app Shell (header, drawer, bell) that RootNavigator adds: **never wrap a screen in `<Shell>`; never render your own app header bar with a hamburger**. Put the page title/subtitle/actions at the top of the content exactly like the web page header (use `Screen`, `SectionTitle`, `Txt`).

## Design rules (sleek, consistent)
- Tokens only (`c.app, c.panel, c.border, c.primary/secondary/muted/faint, c.accent`, semantic: `c.red/emerald/amber/blue/violet`). No raw hex except via `alpha()`.
- Rounded 16 cards, 12 radius controls, hairline borders, generous spacing (16 page padding, 12 gaps), Plus Jakarta Sans via `Txt`/`FONT`. 44px min touch targets. Icons: Ionicons, 16-20px.
- Web tables -> stacked cards; web dropdown/select -> bottom sheet picker (`SelectField` or `Modal`); web tabs -> horizontal scroll chips; web multi-column grids -> 2-column KPI grid or single column; web modals -> bottom sheets (`Modal`). Keep every column/field/action the web has.
- Every data screen: skeleton/loading, error with retry (`ErrorState`), empty state (`Empty`), pull-to-refresh (RefreshControl), debounced search where the web has search. Respect RTL (`isRtl`): use `flexDirection` row (RN auto-flips under RTL) and `start/end` style props (`marginStart`, `paddingEnd`, `textAlign: "left"` flips - prefer omitting textAlign).
- Permissions: mirror the web page's role gating (use `user.role`, `user.permissions`). The API remains the real gate.
- Lists must be virtualized (`FlatList`) when unbounded. Keyboard: `keyboardShouldPersistTaps="handled"`, `KeyboardAvoidingView` in sheets with inputs.
- No `any`; no unused imports/vars (lint-clean); no console.log. Handle `ApiError` messages via the same `errorMessage`/i18n helpers the web uses (`src/i18n/errors.ts`).

## Process
1. Read the web page(s) in your scope completely (and the components they import), plus the API routes they call. Make a checklist of every section/field/action.
2. Implement in `src/screens/<yourgroup>/` (new files; one file per screen is fine, split big ones; share helpers inside your folder). Export each screen as a named export from `src/screens/<yourgroup>/index.ts`.
3. Verify: `cd .../scratchpad/m && npx tsc --noEmit 2>&1 | grep "src/screens/<yourgroup>\|src/api/<yourgroup>"` must be EMPTY (other groups' files may still have errors while you work; ignore those). Re-run until clean. Be strict.
4. Do not touch files outside your group (except creating `src/api/<yourgroup>.ts`). Other agents work in parallel on other folders.
5. Final reply (<= 25 lines): the exported screen names + params they need, any API assumption you could not verify, anything from the web page you could not mirror (and why), and any foundation change you want. No prose about effort.
