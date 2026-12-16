/**
 * MeshCalculator /go/ click-tracking redirect — Cloudflare Worker.
 *
 * Why this exists (ISSUE #8):
 *   Every outbound factory link goes through /go/<key> so clicks are
 *   counted centrally before the 302. This is the billing basis for the
 *   factory directory (ISSUE #10): Listed factories get tracked links,
 *   Verified factories keep full contact display.
 *
 * Usage from the site:
 *   <a href="https://meshcalculator.com/go/anping-example/"> ...
 *   or on a custom subdomain: https://go.meshcalculator.com/?to=anping-example
 *
 * Security: only keys present in ALLOWLIST redirect. Anything else 404s.
 *   Never pass raw user-supplied URLs through this worker.
 */

/** key -> factory website. Keys must match factories.json slugs (issue #10). */
const ALLOWLIST = {
  "zhongtai-expanded-metal": "https://www.zxwiremesh.com/",
  "yize-metal": "http://www.yizegongsi.com/",
  "zhonghao-noise-barriers": "http://www.zhshengpingzhang.com/",
  "jialu-traffic-tech": "http://www.jialukeji.com.cn/",
  "ofolan-metal-mesh": "http://www.ofolan.com/",
};

/** UTM appended to every outbound jump so factories see where buyers came from. */
const UTM = {
  utm_source: "meshcalculator.com",
  utm_medium: "factory_click",
  utm_campaign: "directory",
};

/**
 * Optional server-side GA4 event (factory_click, issue #13 companion).
 * GA4 Measurement Protocol requires an API secret:
 *   GA4 → Admin → Data Streams → your stream → Measurement Protocol → create secret.
 * Then set secrets via: wrangler secret put GA4_API_SECRET / GA4_MEASUREMENT_ID
 * Leave unset to run without analytics (redirects still work).
 */
async function trackClick(env, key, request) {
  if (!env.GA4_API_SECRET || !env.GA4_MEASUREMENT_ID) return;
  const payload = {
    client_id: "go-redirect",
    events: [
      {
        name: "factory_click",
        params: {
          factory_key: key,
          page_location: request.headers.get("referer") || "direct",
        },
      },
    ],
  };
  await fetch(
    `https://www.google-analytics.com/mp/collect?measurement_id=${env.GA4_MEASUREMENT_ID}&api_secret=${env.GA4_API_SECRET}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

/**
 * Shipsite event names only the Worker's own code may write.
 * POST /api/_site/events refuses them so a payment a browser claims is never stored.
 */
const RESERVED_EVENT_NAMES = new Set([
  "checkout_started",
  "checkout_completed",
  "purchase",
  "refund",
  "paid_task",
]);

/** Event name shape from the shipsite_events contract. */
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;

/** "evt_" + 16 lowercase hex characters. */
function eventId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return "evt_" + hex;
}

/** Paths never carry query strings or fragments; keep the plain page path. */
function pathToText(path) {
  if (typeof path !== "string") return null;
  const clean = path.split("?")[0].split("#")[0];
  return clean.startsWith("/") ? clean.slice(0, 200) : null;
}

/** Visit ids are 16 lowercase hex characters, empty in aggregate mode. */
function visitIdToText(sid) {
  return typeof sid === "string" && /^[0-9a-f]{16}$/.test(sid) ? sid : "";
}

/** Normalise props to a JSON object text (a few short values, never anything else). */
function propsToText(props) {
  if (props && typeof props === "object" && !Array.isArray(props)) {
    try {
      return JSON.stringify(props);
    } catch {
      return "{}";
    }
  }
  if (typeof props === "string") {
    try {
      const parsed = JSON.parse(props);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return JSON.stringify(parsed);
      }
    } catch {
      /* fall through */
    }
  }
  return "{}";
}

/**
 * Shipsite measurement ingest: POST /api/_site/events -> shipsite_events.
 *
 * Add-only: no deletion, cleanup or 90-day retention runs here. Retention
 * deletion needs explicit owner authorization and is never a side effect of
 * an event insert.
 */
async function handleSiteEvent(request, env) {
  if (request.method !== "POST") {
    return new Response(null, {
      status: 405,
      headers: { Allow: "POST" },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return new Response("Bad request", { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name : "";
  if (!EVENT_NAME_RE.test(name) || RESERVED_EVENT_NAMES.has(name)) {
    return new Response("Bad request", { status: 400 });
  }

  const row = {
    id: eventId(),
    name,
    path: pathToText(body.path),
    props: propsToText(body.props),
    occurred_at: new Date().toISOString(),
    sid: visitIdToText(body.sid),
  };

  // The D1 binding is declared as DB in wrangler.toml; never drop it.
  if (env && env.DB) {
    try {
      await env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)"
      )
        .bind(row.id, row.name, row.path, row.props, row.occurred_at, row.sid)
        .run();
    } catch {
      // Measurement must never break a page: accept the event and move on.
    }
  }

  return new Response(null, { status: 204 });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // Shipsite measurement: answered by the Worker before any static asset
    // handling, so the host no longer answers 405 to the POST.
    if (url.pathname === "/api/_site/events") {
      return handleSiteEvent(request, env);
    }

    // Support both /go/<key> and /go/?to=<key>
    let key = url.searchParams.get("to");
    if (!key) {
      const m = url.pathname.match(/^\/go\/([a-z0-9-]+)\/?$/i);
      if (m) key = m[1];
    }
    if (!key) return new Response("Not found", { status: 404 });

    const target = ALLOWLIST[key];
    if (!target) return new Response("Not found", { status: 404 });

    const dest = new URL(target);
    for (const [k, v] of Object.entries(UTM)) {
      if (!dest.searchParams.has(k)) dest.searchParams.set(k, v);
    }

    ctx.waitUntil(trackClick(env, key, request).catch(() => {}));

    return new Response(null, {
      status: 302,
      headers: {
        Location: dest.toString(),
        // Keep referer for the factory's own analytics, don't index redirect pages
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "X-Robots-Tag": "noindex",
        "Cache-Control": "no-store",
      },
    });
  },
};
