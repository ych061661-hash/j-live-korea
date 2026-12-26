"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadEvents, optionalJson } = require("../calendar/event-data");
const events = require("../calendar/data/events.json");
const now = "2026-12-26";
const full = { id: "one", artist: "Band", status: "confirmed", concertDate: "2027-01-09", price: 99000, priceCurrency: "KRW", priceVerifiedAt: "2026-12-26", seatPrices: [{ name: "일반권", price: 99000 }] };
function mock(responses) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push(url);
    assert.equal(options.cache, "no-store");
    const value = responses[url];
    if (value instanceof Error) throw value;
    if (!value) throw new Error("unexpected request");
    return { ok: value.ok ?? true, status: value.status ?? 200, headers: { get: () => value.type || "application/json" }, json: async () => { if (value.data instanceof Error) throw value.data; return value.data; } };
  };
  return { calls, fetcher };
}
test("current canonical event data loads once, preserving all fields", async () => {
  const { calls, fetcher } = mock({ "/api/events": { data: events } });
  assert.deepEqual(await loadEvents(fetcher, now), events);
  assert.deepEqual(calls, ["/api/events"]);
});
test("failed HTML or malformed API and offline API each use static fallback once", async () => {
  for (const failure of [new Error("offline"), { type: "text/html" }, { data: new Error("bad JSON") }, { data: { events: [full] } }]) {
    const { calls, fetcher } = mock({ "/api/events": failure, "./data/events.json": { data: [full] } });
    assert.deepEqual(await loadEvents(fetcher, now), [full]);
    assert.deepEqual(calls, ["/api/events", "./data/events.json"]);
  }
});
test("partial future API supplement retains full seat/price facts without inventing pending values", async () => {
  const partial = { ...full, seatPrices: undefined, priceCurrency: undefined, priceVerifiedAt: undefined };
  const pending = { ...full, id: "pending", status: "pending", hostingStatus: "confirmed", price: undefined, seatPrices: [], verification: { price: { status: "pending_announcement" } } };
  const { calls, fetcher } = mock({ "/api/events": { data: [partial, pending] }, "./data/events.json": { data: [full, { ...full, id: "pending" }] } });
  assert.deepEqual(await loadEvents(fetcher, now), [full, pending]);
  assert.deepEqual(calls, ["/api/events", "./data/events.json"]);
});
test("unavailable optional JSON cannot disable search or calendar", async () => {
  const { fetcher } = mock({ a: { data: new Error("malformed") }, b: { data: {} }, c: new Error("offline") });
  assert.deepEqual(await optionalJson(fetcher, "a", []), []);
  assert.deepEqual(await optionalJson(fetcher, "b", []), []);
  assert.deepEqual(await optionalJson(fetcher, "c", {}), {});
});
