# ADR 0004: The built-in security scan skips rate limits with an in-memory token

Status: Accepted (December 2026).

**Context:** The in-app check-up calls the API over loopback and sends about 14 login attempts. Login is limited to 15 attempts per 15 minutes per IP, so an administrator running the scan from the same machine could lock themselves out for 15 minutes.

**Decision:** At startup the API creates a random token (`lib/scan-token.ts`). The scanner sends it in `x-hawl-scan` on its own loopback requests, and `makeLimiter` skips counting a request only when the header matches (timing-safe compare) **and** the socket address is loopback.

**Why not turn limits off or use a bypass list of IPs:** an IP allow-list is spoofable behind proxies and would also exempt every local user. The token never leaves the process and changes on every restart.

**Consequences:** scan traffic is not rate-limited and does not test the limiters (the command-line suite does). A test (`lib/rate-limit.test.ts`) proves normal and wrong-token callers are still limited.
