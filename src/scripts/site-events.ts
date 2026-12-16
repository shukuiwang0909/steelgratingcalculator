const ENDPOINT = "/api/_site/events";
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;
const RESERVED_EVENTS = new Set([
  "purchase",
  "refund",
  "checkout_started",
  "checkout_completed",
  "paid_task",
  "checkout_error",
]);

const SID_STORAGE_KEY = "shipsite_events_sid";
const SID_TIME_KEY = "shipsite_events_sid_at";
const SID_MAX_AGE_MS = 30 * 60 * 1000;

let initialized = false;
let pageViewSent = false;

function currentPath(): string {
  if (typeof location === "undefined") return "/";
  return location.pathname || "/";
}

function randomHex16(): string {
  try {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    let out = "";
    for (let i = 0; i < 16; i += 1) out += Math.floor(Math.random() * 16).toString(16);
    return out;
  }
}

function getSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    const now = Date.now();
    const stored = sessionStorage.getItem(SID_STORAGE_KEY) || "";
    const storedAt = Number(sessionStorage.getItem(SID_TIME_KEY) || "0");
    if (/^[0-9a-f]{16}$/.test(stored) && now - storedAt <= SID_MAX_AGE_MS) {
      sessionStorage.setItem(SID_TIME_KEY, String(now));
      return stored;
    }
    const fresh = randomHex16();
    sessionStorage.setItem(SID_STORAGE_KEY, fresh);
    sessionStorage.setItem(SID_TIME_KEY, String(now));
    return fresh;
  } catch {
    return "";
  }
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

    if (name === "page_view") {
      if (pageViewSent) return;
      pageViewSent = true;
    }

    const body = JSON.stringify({
      name,
      path: normalizePath(path),
      props: cleanProps(props),
      sid: getSessionId(),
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
        const params = new URLSearchParams(location.search);
        for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) {
          const value = params.get(key);
          if (value) props[key] = value.slice(0, 80);
        }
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
  let name = target.getAttribute("data-site-event");
  if (
    !name &&
    (target.getAttribute("name") === "inquiry" ||
      (target.getAttribute("action") || "").includes("formspree"))
  ) {
    name = "inquiry_submit";
  }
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

let toolStarted = false;
let toolCompleted = false;
let lastToolResult = "";

function toolResultSignature(): string {
  if (typeof document === "undefined") return "";
  const nodes = document.querySelectorAll(
    'main [id*="result" i], main [id*="output" i], main [id^="out" i]',
  );
  if (!nodes.length) return "";
  return Array.from(nodes)
    .map((node) => (node.textContent || "").trim())
    .join("|")
    .slice(0, 200);
}

function isToolPage(): boolean {
  const path = currentPath();
  return path.startsWith("/tools/") || path.startsWith("/zh/tools/");
}

function setupToolTracking(): void {
  if (!isToolPage()) return;
  lastToolResult = toolResultSignature();

  let resultTimer: number | undefined;
  const checkResult = (): void => {
    resultTimer = undefined;
    if (!toolStarted || toolCompleted) return;
    const signature = toolResultSignature();
    if (!signature || signature === lastToolResult) return;
    if (/^[\s|—-]*$/.test(signature)) return;
    if (signature.indexOf("Fill in the form") === 0) return;
    lastToolResult = signature;
    toolCompleted = true;
    trackEvent("task_complete", currentPath(), {});
  };

  const onInteraction = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.closest("main")) return;
    const control = target.closest("input, select, textarea");
    if (!control) return;
    if (!toolStarted) {
      toolStarted = true;
      trackEvent("task_start", currentPath(), {});
    }
    if (toolCompleted) return;
    if (typeof resultTimer === "number") window.clearTimeout(resultTimer);
    resultTimer = window.setTimeout(checkResult, 0);
  };

  document.addEventListener("input", onInteraction, true);
  document.addEventListener("change", onInteraction, true);
}

export function initSiteEvents(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (initialized) return;
  initialized = true;

  trackEvent("page_view", currentPath(), pageViewProps());

  document.addEventListener("submit", handleSubmit, true);
  document.addEventListener("click", handleClick, true);
  window.addEventListener("shipsite:event", handleSiteEvent as EventListener);
  setupToolTracking();
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initSiteEvents(), { once: true });
  } else {
    initSiteEvents();
  }
}
