# HAWLHAYE Mobile (Expo / React Native)

Native client for the HAWL API. It talks to the existing API unchanged.

## Run
```bash
npm install
cp .env.example .env     # set EXPO_PUBLIC_API_URL and EXPO_PUBLIC_WEB_ORIGIN
npx expo start           # press a / i, or scan with Expo Go
npm run typecheck
```
`EXPO_PUBLIC_WEB_ORIGIN` must equal the API's `WEB_ORIGIN` exactly (the API's CSRF check compares the Origin header). Biometric app lock and SecureStore need a real device or a development build; Expo Go works for most screens.

## What is included
A 1:1 mobile counterpart of every web page, same design tokens, Plus Jakarta Sans, English / Somali / Arabic (RTL), dark and light theme, and the same role/permission gating as the web shell.
- **Auth**: login with 2FA, forgot / reset password, accept invite, forced and voluntary change password, biometric app lock.
- **Work**: Board, My Tasks, Delegations, Review, Task detail, Dashboard, Search, Notifications.
- **Insights**: Analytics (task analytics, system health, uptime and SLA), Daily Report.
- **Support**: tickets, ticket detail, help centre and articles, Profile, Profile Security (2FA, passkey list, sessions).
- **Admin**: Users, Offices, Categories, Reporting Lines, Audit log, System Health, Settings (general, organization, security, permissions, system, exports, security check, backups, plans).
- Live updates over SSE with polling fallback, attachments through signed URLs.

## How auth works
The API uses an httpOnly session cookie, a CSRF double-submit token and an Origin check. The app relies on the OS cookie jar for the session, stores the CSRF token (returned in the login body) in SecureStore and sets `Origin` explicitly. **Not yet tested on a physical device**: verify login, a mutation (for example a transition) and SSE on iOS and Android. If cookies do not stick, use the bearer-token approach.

## Known differences from the web
- No passkey registration or sign-in (WebAuthn is browser-only); passkeys can be listed and removed.
- No print / PDF; exports share CSV or text through the native share sheet. Real .xlsx / file downloads need `expo-file-system` and `expo-sharing`, not yet installed.
- Charts are drawn with plain views (no `react-native-svg`).
- No push notifications (the API has none).
