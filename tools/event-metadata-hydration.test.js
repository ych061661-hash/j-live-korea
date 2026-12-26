"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const events = JSON.parse(read("calendar/data/events.json"));
const script = read("calendar/event.js");
const realVisitor = require("../calendar/visitor-utils");
const origin = "https://j-live.kr";
const metadata = html => ({ title: html.match(/<title>(.*?)<\/title>/)?.[1] || "",
  description: html.match(/<meta name="description" content="([^"]*)"/)?.[1] || "",
  canonical: html.match(/<link rel="canonical" id="canonicalLink" href="([^"]*)"/)?.[1] || "",
  ogTitle: html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] || "",
  ogDescription: html.match(/<meta property="og:description" content="([^"]*)"/)?.[1] || "",
  ogUrl: html.match(/<meta property="og:url" content="([^"]*)"/)?.[1] || "",
  robots: html.match(/<meta name="robots" content="([^"]*)"/)?.[1] || "",
  structured: html.match(/<script type="application\/ld\+json" id="eventStructuredData">([\s\S]*?)<\/script>/)?.[1] || ""
});

// Exercise the complete event.js initialization and render path with actual
// production artifacts/records, using only an in-memory DOM shim. Browser QA
// additionally verifies the same metadata in actual Chromium.
async function hydrate(html, url) {
  const initial = metadata(html), nodes = new Map();
  function element() {
    const attrs = new Map();
    return { dataset: {}, hidden: false, textContent: "", innerHTML: "", content: "", isConnected: true,
      setAttribute(name, value) { attrs.set(name, String(value)); },
      getAttribute(name) { return attrs.get(name) ?? null; },
      removeAttribute(name) { attrs.delete(name); },
      addEventListener() {}, replaceChildren() {}, append() {}, remove() {},
      get href() { return attrs.get("href") || ""; }, set href(value) { attrs.set("href", value); }
    };
  }
  const body = element();
  const serverId = html.match(/<body[^>]*data-event-id="([^"]+)"/)?.[1];
  if (serverId) body.dataset.eventId = serverId;
  const doc = { body, head: element(), title: initial.title, querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, element());
    return nodes.get(selector);
  }, querySelectorAll() { return []; }, createElement: element };
  doc.querySelector('meta[name="description"]').content = initial.description;
  doc.querySelector('#canonicalLink').href = initial.canonical;
  for (const [prop, value] of [["og:title",initial.ogTitle],["og:description",initial.ogDescription],["og:url",initial.ogUrl]]) doc.querySelector(`meta[property="${prop}"]`).content=value;
  doc.querySelector('meta[name="robots"]').content=initial.robots;
  doc.querySelector('#eventStructuredData').textContent=initial.structured;
  const window = { JLIVE_CONFIG: { siteUrl: origin }, JLIVE_CONTENT: { artists: {}, venues: {}, ticketTips: {}, artistProfiles: {} },
    JLIVE_VISITOR: { ...realVisitor, seoulDateParts: () => ({date:"2026-12-26",minutes:1100}) },
    JLIVE_EVENT_DATA: { loadEvents: async () => events },
    JLIVE_FAVORITES: { read: () => ({ events: [], artists: [] }) },
    JLIVE_ICAL: { eligible: () => false }, JLIVE_ARTIST_IMAGES: { localUrl: () => "" },
    JLIVE_ANALYTICS: { track() {} }, addEventListener() {} };
  await vm.runInNewContext(script, { window, document: doc, location: new URL(url), URL, URLSearchParams, Date, fetch() {}, console });
  assert.equal(doc.querySelector('#eventLoading').hidden, true, doc.querySelector('#eventLoading').innerHTML);
  return { initial, id: body.dataset.eventId, artist: doc.querySelector('#eventArtist').textContent, title:doc.title,
    description:doc.querySelector('meta[name="description"]').content, canonical:doc.querySelector('#canonicalLink').href,
    ogTitle:doc.querySelector('meta[property="og:title"]').content, ogDescription:doc.querySelector('meta[property="og:description"]').content,
    ogUrl:doc.querySelector('meta[property="og:url"]').content, robots:doc.querySelector('meta[name="robots"]').content,
    structured:doc.querySelector('#eventStructuredData').textContent };
}
const ids = ["fujii-kaze-2027-01-09", "kenshi-yonezu-2027-01-14", "choqmay-2027-01-23", "kessoku-band-2027-05-08", "idolish7-2027-02-13-1400", "kenshi-yonezu-2027-01-16", "kenshi-yonezu-2027-01-17", "idolish7-2027-02-13-1900"];
for (const id of ids) test(`hydration preserves generated metadata and document identity for ${id}`, async () => {
  const html = read(`calendar/events/${id}.html`);
  // Ordinary tracking queries, same-id links, and mismatched id attempts must
  // not override the static page or mix one event with another event's guide.
  for (const query of ["", "?utm_source=search", `?id=${id}`, "?id=foo-2027-01-01", "?id=fujii-kaze-2027-01-09"]) {
    const {initial, id:actual, artist,...result}=await hydrate(html, `${origin}/calendar/events/${id}${query}`);
    assert.equal(actual,id);assert.equal(artist,events.find(x=>x.id===id).artist);
    assert.deepEqual(result,initial);
  }
});

test("unpopulated legacy query shell computes metadata and canonical without claiming review approval", async () => {
  const html=read("tools/event-page-template.html");
  const result=await hydrate(html,`${origin}/calendar/event?id=kenshi-yonezu-2027-01-16`);
  assert.equal(result.id,"kenshi-yonezu-2027-01-16");
  assert.match(result.title,/Kenshi Yonezu.*2027/);
  assert.match(result.description,/인스파이어 아레나/);
  assert.equal(result.canonical,`${origin}/calendar/events/kenshi-yonezu-2027-01-14`);
  assert.equal(result.robots,"noindex,follow");
  assert.equal(JSON.parse(result.structured).url,result.canonical);
});
