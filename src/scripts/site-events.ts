const ENDPOINT = "/api/_site/events";
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
const RESERVED_EVENTS = new Set([
  "purchase",
  "refund",
  "checkout_started",
  "checkout_completed",
]);

let initialized = false;
let pageViewSent = false;

function currentPath(): string {
  if (typeof location === "undefined") return "/";
  return location.pathname || "/";
}

function normalizePath(path: unknown): string {
  if (typeof path !== "string" || !path) return currentPath();
  const cleaned = path.split("?")[0].split("#")[0];
  if (!cleaned.startsWith("/")) return currentPath();
  return cleaned.slice(0, 200);
}

function cleanProps(props: unknown): Record<string, string | number | boolean> {
  if (!props || typeof props !== "object" || Array.isArray(props)) return {};
  const out: Record<string, string | number | boolean> = {};
  let count = 0;
  for (const [key, value] of Object.entries(props as Record<string, unknown>)) {
    if (count >= 12) break;
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(key)) continue;
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    if (typeof value === "string") {
      out[key] = value.slice(0, 80);
      count += 1;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
      count += 1;
    } else if (typeof value === "boolean") {
      out[key] = value;
      count += 1;
    }
  }
  return out;
}

/**
 * The single reporter for Shipsite events. In the default aggregate mode the
 * visit id is empty and nothing is kept in the browser.
 */
export function trackEvent(
  name: string,
  path: string = currentPath(),
  props: Record<string, unknown> = {},
): void {
  try {
    if (typeof window === "undefined") return;
    if (typeof name !== "string" || !EVENT_NAME_RE.test(name) || RESERVED_EVENTS.has(name)) return;

    const body = JSON.stringify({
      name,
      path: normalizePath(path),
      props: cleanProps(props),
      sid: "",
    });

    const request = fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    });
    if (request && typeof request.catch === "function") {
      request.catch(() => {});
    }
  } catch {
    // Measurement must never break the page.
  }
}

function pageViewProps(): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  try {
    const navEntries = performance.getEntriesByType(
      "navigation",
    ) as PerformanceNavigationTiming[];
    const isReload = navEntries[0]?.type === "reload";
    const referrer = document.referrer || "";
    let referrerHost = "";
    if (referrer) {
      try {
        const url = new URL(referrer);
        if (url.hostname && url.hostname !== location.hostname) {
          referrerHost = url.hostname;
        }
      } catch {
        referrerHost = "";
      }
    }

    const opensVisit = !isReload && (!referrer || Boolean(referrerHost));
    if (opensVisit) {
      props.entrance = true;
      if (referrerHost) props.referrer = referrerHost;
      try {
        const utmSource = new URLSearchParams(location.search).get("utm_source");
        if (utmSource) props.utm_source = utmSource.slice(0, 80);
      } catch {
        // Ignore malformed query strings.
      }
    }
  } catch {
    // page_view still reports without entrance metadata.
  }
  return props;
}

function parseFormProps(form: HTMLFormElement): Record<string, unknown> {
  const raw = form.getAttribute("data-site-event-props");
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignore invalid static props.
  }
  return {};
}

function handleSubmit(event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLFormElement)) return;
  const name = target.getAttribute("data-site-event");
  if (!name) return;
  trackEvent(name, currentPath(), parseFormProps(target));
}

function handleSiteEvent(event: Event): void {
  const detail = (event as CustomEvent<unknown>).detail;
  if (!detail || typeof detail !== "object") return;
  const data = detail as Record<string, unknown>;
  const name = typeof data.name === "string" ? data.name : "";
  if (!name) return;
  const path = typeof data.path === "string" ? data.path : currentPath();
  const props =
    data.props && typeof data.props === "object" && !Array.isArray(data.props)
      ? (data.props as Record<string, unknown>)
      : {};
  trackEvent(name, path, props);
}

function handleClick(event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (!target.closest('a[download], [data-shipsite-export]')) return;
  trackEvent("export", currentPath(), {});
}

export function initSiteEvents(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (initialized) return;
  initialized = true;

  if (!pageViewSent) {
    pageViewSent = true;
    trackEvent("page_view", currentPath(), pageViewProps());
  }

  document.addEventListener("submit", handleSubmit, true);
  document.addEventListener("click", handleClick, true);
  window.addEventListener("shipsite:event", handleSiteEvent as EventListener);
}
