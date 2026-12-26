"use strict";

(function exposeEventData(root) {
  const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const validEvents = data => Array.isArray(data) && data.every(event => isObject(event)
    && typeof event.id === "string" && typeof event.artist === "string"
    && /^\d{4}-\d{2}-\d{2}$/.test(event.concertDate) && typeof event.status === "string");
  const isPublic = event => event.status === "confirmed" || (event.status === "pending" && event.hostingStatus === "confirmed");
  function needsPriceFallback(event, today) {
    if (!isPublic(event)) return false;
    const status = event.verification?.price?.status;
    // Unknown or not-yet-announced price is intentional, not a missing API field.
    if (["pending_announcement", "unverified", "conflict"].includes(status)) return false;
    const hasPrice = event.price != null || event.seatPrices?.length > 0;
    if (!hasPrice && event.concertDate < today) return false; // legacy past records may lack prices
    return !Array.isArray(event.seatPrices) || !hasPrice || !event.priceCurrency || !event.priceVerifiedAt;
  }
  async function fetchArray(fetcher, url) {
    const response = await fetcher(url, { cache: "no-store" });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) throw new Error(`공연 데이터 응답 오류 (${response.status})`);
    const data = await response.json();
    if (!validEvents(data)) throw new Error("공연 데이터 형식이 올바르지 않습니다.");
    return data;
  }
  async function loadEvents(fetcher, today) {
    // The production API is an internal rewrite of events.json. Do not download
    // the same 359 KB body twice. Preserve legacy price supplementation only if
    // the received event shape actually requires it.
    const staticUrl = "./data/events.json";
    let primary;
    try {
      primary = await fetchArray(fetcher, "/api/events");
    } catch {
      return await fetchArray(fetcher, staticUrl);
    }
    if (!primary.length) return await fetchArray(fetcher, staticUrl);
    if (!primary.some(event => needsPriceFallback(event, today))) return primary;
    let supplementary;
    try { supplementary = await fetchArray(fetcher, staticUrl); }
    catch { return primary; }
    const byId = new Map(supplementary.map(event => [event.id, event]));
    return primary.map(event => {
      if (!needsPriceFallback(event, today)) return event;
      const source = byId.get(event.id);
      if (!source || ["pending_announcement", "unverified", "conflict"].includes(source.verification?.price?.status)) return event;
      return { ...event,
        seatPrices: event.seatPrices?.length ? event.seatPrices : source.seatPrices,
        price: event.price ?? source.price,
        priceCurrency: event.priceCurrency || source.priceCurrency,
        priceVerifiedAt: event.priceVerifiedAt || source.priceVerifiedAt
      };
    });
  }
  async function optionalJson(fetcher, url, fallback) {
    try {
      const response = await fetcher(url, { cache: "no-store" });
      if (!response.ok) return fallback;
      const value = await response.json();
      return (Array.isArray(fallback) ? Array.isArray(value) : isObject(value)) ? value : fallback;
    } catch { return fallback; }
  }
  const api = { loadEvents, optionalJson, needsPriceFallback };
  root.JLIVE_EVENT_DATA = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof window === "object" ? window : globalThis);
