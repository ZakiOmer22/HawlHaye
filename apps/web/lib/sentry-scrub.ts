import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";

const TOKEN_RE = /([?&#]token=)[^&#\s"']*/gi;

export function scrubTokenUrl<T>(value: T): T {
  return typeof value === "string" ? (value.replace(TOKEN_RE, "$1[redacted]") as T) : value;
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const data = breadcrumb.data as Record<string, unknown> | undefined;
  if (data) {
    for (const key of ["url", "to", "from"]) {
      if (typeof data[key] === "string") data[key] = scrubTokenUrl(data[key]);
    }
  }
  return breadcrumb;
}

export function scrubEvent<E extends ErrorEvent>(event: E): E {
  if (event.request?.url) event.request.url = scrubTokenUrl(event.request.url);
  if (event.request?.headers && typeof event.request.headers.Referer === "string") {
    event.request.headers.Referer = scrubTokenUrl(event.request.headers.Referer);
  }
  event.breadcrumbs?.forEach(scrubBreadcrumb);
  return event;
}
