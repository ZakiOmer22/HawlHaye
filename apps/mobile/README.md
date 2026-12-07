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
- **Rebuilt to match the web design** (same tokens, Plus Jakarta Sans, English / Somali / Arabic, dark and light theme): login with inline 2FA, forgot / reset password, accept invite, change password, app shell (header, drawer, floating dock, notification bell, account menu), Board (board / list / calendar, filters, create, assign, reason modals), My Tasks, Delegations, Review, Task detail.
- **Earlier design, still working**: Dashboard, Profile, Security (change password, 2FA, sessions), Support, Users, Audit, Search, Inbox, biometric app lock, live updates over SSE with polling fallback, attachments through signed URLs.

## How auth works
The API uses an httpOnly session cookie, a CSRF double-submit token and an Origin check. The app relies on the OS cookie jar for the session, stores the CSRF token (returned in the login body) in SecureStore and sets `Origin` explicitly. **Not yet tested on a physical device**: verify login, a mutation (for example a transition) and SSE on iOS and Android. If cookies do not stick, use the bearer-token approach.

## Not included
Push notifications (the API has none), passkeys, offices / categories / settings admin, the Settings hub (Excel look, plans, backups, security check-up), impersonation, help centre.
