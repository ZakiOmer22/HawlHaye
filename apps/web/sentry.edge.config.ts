// apps/web/sentry.edge.config.ts
import * as Sentry from "@sentry/nextjs";
import { scrubBreadcrumb, scrubEvent } from "@/lib/sentry-scrub";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
});
