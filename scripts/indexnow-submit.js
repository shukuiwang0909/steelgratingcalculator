// IndexNow submission — pushes every URL in dist/sitemap-0.xml to Bing/Yandex.
// The key file (public/9f4c2a7e6b1d4f8a93e0c5d7b2a6f1e8.txt) is served at
// https://steelgratingcalculator.com/9f4c2a7e6b1d4f8a93e0c5d7b2a6f1e8.txt.
//
// Usage: npm run build && node scripts/indexnow-submit.js

import { readFileSync } from "node:fs";

const HOST = "steelgratingcalculator.com";
const KEY = "9f4c2a7e6b1d4f8a93e0c5d7b2a6f1e8";
const KEY_LOCATION = "https://steelgratingcalculator.com/9f4c2a7e6b1d4f8a93e0c5d7b2a6f1e8.txt";
const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
const SITEMAP = new URL("../dist/sitemap-0.xml", import.meta.url);

let xml;
try {
  xml = readFileSync(SITEMAP, "utf-8");
} catch (err) {
  console.error(`Unable to read dist/sitemap-0.xml (${err.code ?? err.message}) — run npm run build first.`);
  process.exit(1);
}

const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

if (urls.length === 0) {
  console.error("No URLs found in dist/sitemap-0.xml — run npm run build first.");
  process.exit(1);
}

const res = await fetch(INDEXNOW_ENDPOINT, {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: urls }),
});

console.log(`IndexNow: ${urls.length} URLs submitted — HTTP ${res.status}`);

if (res.status !== 200 && res.status !== 202) {
  console.error(`IndexNow submission failed with HTTP ${res.status}: ${await res.text()}`);
  process.exit(1);
}
