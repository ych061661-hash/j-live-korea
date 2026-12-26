"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { buildSeries, eventPageDecision, renderEventPage, ticketGuideMarkup } = require("./generate-seo-pages");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const events = JSON.parse(read("calendar/data/events.json")).filter(e => e.status === "confirmed");
const { reviews } = JSON.parse(read("calendar/data/page-reviews.json"));
const sandbox = { window: {} }; vm.runInNewContext(read("calendar/content.js"), sandbox);
const editorial = sandbox.window.JLIVE_CONTENT;
const today = "2026-12-26";
const series = buildSeries(events, today);
const template = read("tools/event-page-template.html");
const expected = {
  "kenshi-yonezu-2027-01-14": { count: 3, name: /요네즈 켄시/, facts: [/19시 30분/, /3,700원/, /휠체어석/, /1544-1555/, /일반권 전체/] },
  "choqmay-2027-01-23": { count: 1, name: /초큐메이/, facts: [/100분/, /11,000원/, /사운드체크/, /친필 사인/, /YES24 WANDERLOCH HALL/] },
  "idolish7-2027-02-13-1400": { count: 2, name: /아이돌리쉬 세븐/, facts: [/개장은 13시/, /개장은 18시/, /종이 티켓/, /해외 공연 글로벌 예매 FAQ/, /여권 정보/] },
  "kessoku-band-2027-05-08": { count: 1, name: /결속밴드/, facts: [/90분/, /27,000원/, /KINTEX Hall 1, 2/, /오사카/, /특전/] }
};
const render = event => renderEventPage({ event, events, group: series.groupById.get(event.id), primary: series.primaryById.get(event.id), editorial, review: reviews[event.id], siteUrl: "https://j-live.kr", template, today });

test("four reviewed series earn distinct primary index pages without advertising or inventory assumptions", () => {
  for (const [id, spec] of Object.entries(expected)) {
    const event = events.find(item => item.id === id);
    const review = reviews[id];
    const group = series.groupById.get(id);
    assert.equal(series.primaryById.get(id).id, id);
    assert.equal(group.length, spec.count);
    assert.equal(eventPageDecision(event, editorial, review, today).indexable, true);
    assert.equal(eventPageDecision(event, editorial, review, today).adsAllowed, false);
    assert.equal(review.ads, "not-approved");
    assert.ok(review.evidenceSources.every(source => event.sources.includes(source)));
    const html = render(event);
    assert.match(html, /name="robots" content="index,follow,max-image-preview:large"/);
    assert.match(html.match(/<title>(.*?)<\/title>/)[1], spec.name);
    assert.match(html, new RegExp(`rel="canonical" id="canonicalLink" href="https://j-live.kr/calendar/events/${id}"`));
    for (const fact of spec.facts) assert.match(html, fact, `${id}: ${fact}`);
    assert.doesNotMatch(html, /pagead2\.googlesyndication\.com|fundingchoicesmessages\.google\.com/);
    const data = JSON.parse(html.match(/<script type="application\/ld\+json" id="eventStructuredData">([\s\S]*?)<\/script>/)[1]);
    assert.equal(data.offers.availability, undefined);
    for (const secondary of group.filter(item => item.id !== id)) {
      assert.equal(reviews[secondary.id], undefined);
      const secondaryHtml = render(secondary);
      assert.match(secondaryHtml, /name="robots" content="noindex,follow"/);
      assert.match(secondaryHtml, new RegExp(`rel="canonical" id="canonicalLink" href="https://j-live.kr/calendar/events/${id}"`));
      assert.doesNotMatch(secondaryHtml, /pagead2\.googlesyndication\.com/);
    }
    assert.equal(ticketGuideMarkup({ ...event, id: "future-unrelated-tour" }, editorial, []), "", "future unrelated tours must not inherit old specific ticket conditions");
  }
});
