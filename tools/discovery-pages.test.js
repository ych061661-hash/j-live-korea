"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  artistIndexHtml,
  artistPageHtml,
  buildUpdateHistory,
  mondayFor,
  timeMinutes,
  updatesPageHtml,
  weeklyPageHtml
} = require("./discovery-pages");

const event = {
  id: "band-2026-08-01",
  artist: "Band",
  concertDate: "2026-08-01",
  time: "19:00",
  venue: "Hall",
  vendor: "Vendor",
  vendorUrl: "https://tickets.example/show",
  status: "confirmed",
  verifiedAt: "2026-07-29",
  youtubeProfileImage: "./assets/artists/band.jpg",
  songs: [
    ["One", "", "https://youtube.com/watch?v=1"],
    ["Two", "", "https://youtube.com/watch?v=2"],
    ["Three", "", "https://youtube.com/watch?v=3"],
    ["Four", "", "https://youtube.com/watch?v=4"]
  ],
  sources: ["https://tickets.example/show"]
};

test("renders related song links and correct directory links", () => {
  const html = artistPageHtml({
    artist: "Band",
    events: [event],
    aliases: { Band: ["밴드", "バンド"] },
    editorial: {},
    siteUrl: "https://j-live.kr",
    today: "2026-07-29"
  });
  assert.equal((html.match(/youtube\.com\/watch/g) || []).length, 3);
  assert.match(html, /관련 곡 영상/);
  assert.match(html, /YouTube 영상/);
  assert.doesNotMatch(html, /대표곡 3개|공식 YouTube/);
  assert.match(html, /<meta name="robots" content="index,follow,max-image-preview:large">/);
  assert.doesNotMatch(html, /pagead2\.googlesyndication\.com/);

  const directory = artistIndexHtml({
    groups: new Map([["Band", [event]]]),
    aliases: {},
    siteUrl: "https://j-live.kr",
    today: "2026-07-29"
  });
  assert.match(directory, /href="\.\/band"/);
  assert.doesNotMatch(directory, /href="\.\/artists\/band"/);
  assert.doesNotMatch(directory, /pagead2\.googlesyndication\.com/);
});

test("renders only source-backed artist intros and preserves the dated event history", () => {
  const withoutEditorial = artistPageHtml({
    artist: "Band", events: [event], aliases: {}, editorial: {},
    siteUrl: "https://j-live.kr", today: "2026-07-29"
  });
  assert.doesNotMatch(withoutEditorial, /Band의 한국 내한 공연과 예매 기록/);
  assert.doesNotMatch(withoutEditorial, /KOREA HISTORY/);
  assert.doesNotMatch(withoutEditorial, /<h2>공식 확인 내한 이력<\/h2>/);
  assert.match(withoutEditorial, /J-LIVE에서 공식 확인한 과거 내한 기록은 아직 없습니다/);

  const withEditorial = artistPageHtml({
    artist: "Band", events: [event], aliases: {}, editorial: { artists: { Band: "출처 없는 소개는 렌더링하지 않습니다." }, artistProfiles: { Band: { summary: "공식 출처로 확인한 아티스트 소개입니다.", source: "https://official.example/profile" } } },
    siteUrl: "https://j-live.kr", today: "2026-07-29"
  });
  assert.match(withEditorial, /공식 출처로 확인한 아티스트 소개입니다/);
  assert.match(withEditorial, /href="https:\/\/official\.example\/profile"[^>]*>아티스트 공식 프로필/);
  assert.doesNotMatch(withEditorial, /출처 없는 소개는 렌더링하지 않습니다/);
});

test("keeps the artist directory canonical on a trailing-slash URL", () => {
  const groups = new Map([
    ["Artist", [{ id: "artist-2026-09-01", artist: "Artist", concertDate: "2026-09-01" }]],
    ["Past Band", [{ id: "past-band-2025-05-01", artist: "Past Band", concertDate: "2025-05-01" }, { id: "past-band-2025-05-02", artist: "Past Band", concertDate: "2025-05-02" }]]
  ]);
  const html = artistIndexHtml({ groups, aliases: {}, siteUrl: "https://j-live.kr", today: "2026-08-15" });
  assert.match(html, /<link rel="canonical" href="https:\/\/j-live\.kr\/calendar\/artists\/">/);
  assert.match(html, /href="\.\/artist"/);
  assert.match(html, /확인된 아티스트/);
  assert.match(html, /예정 공연 보유/);
  assert.match(html, /지난 공연일 기록/);
  assert.match(html, /지난 공연일 2일 기록/);
  assert.doesNotMatch(html, /지난 내한 2회 기록/);
  assert.match(html, /목록을 읽는 방법/);
  assert.match(html, /누구를 목록에 포함하나요/);
});

test("omits the profile image and social image when a channel avatar is not cached", () => {
  const html = artistPageHtml({
    artist: "Band",
    events: [{ ...event, youtubeProfileImage: "", youtubeChannel: "@missing-avatar" }],
    aliases: {},
    editorial: {},
    siteUrl: "https://j-live.kr",
    today: "2026-07-29"
  });

  assert.doesNotMatch(html, /<img\b|assets\/brand\/j-live-app-logo\.png|<meta property="og:image"/);
  assert.match(html, /style="grid-column:1 \/ -1"/);
});

test("renders the next concert and verified Korea attendance history", () => {
  const html = artistPageHtml({
    artist: "Band",
    events: [
      { ...event, concertDate: "2026-08-01" },
      { ...event, id: "band-2025-05-03", concertDate: "2025-05-03", attendance: 1200, attendanceScope: "단독 공연", attendanceSource: "https://artist.example/news" }
    ],
    aliases: {}, editorial: {}, siteUrl: "https://j-live.kr", today: "2026-07-29"
  });

  assert.match(html, /예정된 한국 공연/);
  assert.match(html, /KOREA HISTORY/);
  assert.match(html, /1,200명/);
  assert.match(html, /https:\/\/artist\.example\/news/);
});

test("artist pages share ticket-state wording and show only recorded verification dates", () => {
  const html = artistPageHtml({
    artist: "Band",
    events: [{
      ...event,
      id: "band-2026-10-01",
      concertDate: "2026-10-01",
      ticketingStatus: "pending_announcement",
      verifiedAt: "2026-09-20",
      priceVerifiedAt: "2026-09-21"
    }],
    aliases: {}, editorial: {}, siteUrl: "https://j-live.kr", today: "2026-09-24"
  });
  assert.match(html, /<span class="artist-event-ticket-status">예매 일정 발표 대기 · 판매 상태 현재 판매 상태는 공식 예매처에서 확인/);
  assert.match(html, /판매 상태 현재 판매 상태는 공식 예매처에서 확인/);
  assert.match(html, /일정 확인 2026-09-20 · 가격 확인 2026-09-21 · 판매 상태 확인 미확인/);
  assert.doesNotMatch(html, /본문 수정 2026-09-20/);
});

test("provides a useful route when the artist directory has no confirmed entries", () => {
  const html = artistIndexHtml({ groups: new Map(), aliases: {}, siteUrl: "https://j-live.kr", today: "2026-09-23" });
  assert.match(html, /현재 공식 확인된 아티스트 공연 기록이 없습니다/);
  assert.match(html, /\.\.\/#calendar/);
});

test("artist pages show no false next show while retaining confirmed history", () => {
  const html = artistPageHtml({
    artist: "Band", events: [{ ...event, concertDate: "2025-05-03" }], aliases: {}, editorial: {},
    siteUrl: "https://j-live.kr", today: "2026-07-29"
  });
  assert.match(html, /현재 예정된 공연이 없습니다/);
  assert.match(html, /공식 확인 내한 이력/);
  assert.match(html, /\.\.\/events\/band-2026-08-01/);
});

test("renders the current Monday-to-Sunday weekly page", () => {
  const page = weeklyPageHtml({
    events: [event],
    aliases: {},
    editorial: {},
    siteUrl: "https://j-live.kr",
    today: "2026-07-29"
  });
  assert.equal(page.start, "2026-07-27");
  assert.match(page.html, /Band/);
  assert.match(page.html, /https:\/\/tickets\.example\/show/);
});

test("uses Seoul calendar weeks across year boundaries and sorts same-day shows by start time", () => {
  const localDate = value => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  assert.equal(localDate(mondayFor("2026-01-01")), "2025-12-29");
  assert.equal(localDate(mondayFor("2026-12-31")), "2026-12-28");
  assert.equal(timeMinutes("오후 5:00"), 17 * 60);
  assert.equal(timeMinutes("오후 6:00"), 18 * 60);
  const page = weeklyPageHtml({
    events: [
      { ...event, id: "later", artist: "Later", concertDate: "2026-08-01", time: "오후 6:00" },
      { ...event, id: "earlier", artist: "Earlier", concertDate: "2026-08-01", time: "오후 5:00" }
    ], aliases: {}, editorial: {}, siteUrl: "https://j-live.kr", today: "2026-08-01"
  });
  assert.ok(page.html.indexOf("Earlier") < page.html.indexOf("Later"));
});

test("weekly empty states link back to a real calendar path", () => {
  const page = weeklyPageHtml({ events: [], aliases: {}, editorial: {}, siteUrl: "https://j-live.kr", today: "2026-07-29" });
  assert.match(page.html, /이 기간에는 등록된 공연이 없습니다/);
  assert.match(page.html, /href="\.\.\/#calendar"/);
  assert.match(page.html, /이 기간에는 확인된 예매 일정이 없습니다/);
});

test("deduplicates identical series-level ticket updates", () => {
  const events = [
    { ...event, ticketLabel: "시야제한석 추가", ticketDate: "2026-07-30", ticketTime: "20:00" },
    { ...event, id: "band-2026-08-02", concertDate: "2026-08-02", ticketLabel: "시야제한석 추가", ticketDate: "2026-07-30", ticketTime: "20:00" }
  ];
  const updates = buildUpdateHistory(events, {}, [], "2026-07-29");
  assert.equal(updates.filter(item => item.kind === "announcement").length, 1);
  assert.equal(updates.filter(item => item.kind === "ticket-open").length, 1);
  assert.equal(updates.filter(item => item.kind === "extra-seat").length, 1);
});

test("creates ticket opening posts and keeps later schedule changes separate", () => {
  const withoutSale = { ...event, ticketDate: null, ticketTime: null };
  const opened = { ...event, ticketDate: "2026-07-30", ticketTime: "20:00" };
  const previous = { [event.id]: withoutSale };
  const openedUpdates = buildUpdateHistory([opened], previous, [], "2026-07-29");
  assert.equal(openedUpdates[0].kind, "ticket-open");
  assert.doesNotMatch(openedUpdates[0].summary, /선예매 미정/);

  const changed = { ...opened, ticketTime: "21:00" };
  const changedUpdates = buildUpdateHistory([changed], { [event.id]: opened }, [], "2026-07-30");
  assert.equal(changedUpdates[0].kind, "ticket-change");
  assert.match(changedUpdates[0].summary, /변경 전 일반예매 .*20:00 → 변경 후 일반예매 .*21:00/);
});

test("does not publish empty ticket changes from null/blank normalization or removed dates", () => {
  const scheduled = { ...event, ticketDate: "2026-07-30", ticketTime: "20:00", presaleDate: null, presaleTime: null };
  const blankNormalized = { ...scheduled, presaleDate: "", presaleTime: "" };
  assert.deepEqual(buildUpdateHistory([blankNormalized], { [event.id]: scheduled }, [], "2026-07-30"), []);

  const removed = { ...scheduled, ticketDate: null, ticketTime: null };
  const removedUpdates = buildUpdateHistory([removed], { [event.id]: scheduled }, [], "2026-07-30");
  assert.doesNotMatch(removedUpdates.map(update => update.summary).join(" "), /예매 일정이 변경됐습니다\. \./);
  assert.equal(removedUpdates.some(update => update.kind === "ticket-change"), false);
});

test("uses calendar-relative assets on the update page", () => {
  const html = updatesPageHtml({ updates: [], siteUrl: "https://j-live.kr" });
  assert.match(html, /href="\.\/styles\.css/);
  assert.match(html, /src="\.\/site\.js\?v=20260925noavatarfallback1"/);
  assert.match(html, /공식 발표일과 J-LIVE 기록일을 구분/);
});

test("labels inferred historical dates as J-LIVE records", () => {
  const html = updatesPageHtml({ updates: [{ date: "2026-08-13", kind: "ticket-open", label: "티켓 오픈", artist: "Band", summary: "예매 일정이 공개됐습니다. 일반예매 확인", eventId: "band", url: "" }], siteUrl: "https://j-live.kr" });
  assert.match(html, /J-LIVE 기록/);
  assert.match(html, /J-LIVE에 정보를 추가하거나 공식 내용을 다시 확인한 날/);
  assert.match(html, /예매 일정을 J-LIVE에 기록했습니다/);
});

test("does not link update cards to events without a generated detail page", () => {
  const updates = [{ date: "2026-08-15", kind: "announcement", label: "신규 공연", artist: "Pending", summary: "확인 중", eventId: "pending-event", url: "https://tickets.example/pending" }];
  const pending = updatesPageHtml({ updates, siteUrl: "https://j-live.kr", validEventIds: new Set() });
  const confirmed = updatesPageHtml({ updates, siteUrl: "https://j-live.kr", validEventIds: new Set(["pending-event"]) });
  assert.doesNotMatch(pending, /href="\.\/events\/pending-event"/);
  assert.match(pending, /상세 검증 중/);
  assert.match(confirmed, /href="\.\/events\/pending-event"/);
});

test("weekly lists public hosting with pending fields, not rumors or unverified ticket dates", () => {
  const pending = { ...event, id: "pending-2026-08-01", artist: "Pending", status: "pending", hostingStatus: "confirmed", ticketDate: "2026-07-30", ticketingStatus: "unverified", verification: { price: { status: "pending_announcement" } } };
  const verified = { ...pending, id: "approved-2026-08-01", artist: "Official", ticketingStatus: "confirmed", verification: { ticketDate: { status: "confirmed" }, representativeSongs: { status: "unverified" } }, presaleDate: "2026-07-29" };
  const page = weeklyPageHtml({ events: [event, pending, verified,
    { ...pending, id: "rumor", artist: "Rumor", hostingStatus: "unverified" },
    { ...pending, id: "conflict", artist: "Conflict", ticketingStatus: "conflict" },
    { ...pending, id: "cancelled", artist: "Cancelled", status: "cancelled" }
  ], aliases: {}, editorial: {}, siteUrl: "https://j-live.kr", today: "2026-07-29" });
  const tickets = page.html.split("주간 티켓팅</h2>")[1];
  assert.match(page.html, /Pending/);
  assert.match(page.html, /공연 개최 확인 · 일부 세부 정보 확인 중/);
  assert.match(page.html, /href="\.\.\/events\/pending-2026-08-01"/);
  assert.doesNotMatch(page.html, /Rumor|Conflict|Cancelled|\.\.\/artists\/pending/);
  assert.match(tickets, /Official · 일반예매/);
  assert.doesNotMatch(tickets, /Pending|Official · 선예매/);
  assert.match(page.html, /href="\.\/archive">지난 주간 일정/);
  assert.match(page.html, /name="robots" content="noindex,follow"/);
  assert.doesNotMatch(page.html, /pagead2\.googlesyndication\.com/);
});

test("archive links only dated prior snapshots and keeps the current-week route distinct", () => {
  const { weeklyArchiveHtml, repairWeeklySnapshotNavigation } = require("./discovery-pages");
  const html = weeklyArchiveHtml({ weeks: ["2026-12-21", "2026-12-14", "2026-12-28", "nonsense"], currentWeek: "2026-12-21", siteUrl: "https://j-live.kr" });
  assert.match(html, /canonical" href="https:\/\/j-live\.kr\/calendar\/weekly\/archive"/);
  assert.match(html, /href="\.\/2026-12-14"/);
  assert.doesNotMatch(html, /href="\.\/2026-12-21"|href="\.\/2026-12-28"/);
  assert.match(html, /href="\.\/">이번 주 일정/);
  assert.match(html, /noindex,follow/);
  const repaired = repairWeeklySnapshotNavigation('<nav class="weekly-nav" aria-label="주간 일정 이동"><a href="./">주간 일정 목록</a></nav>');
  assert.match(repaired, /href="\.\/archive">지난 주간 일정/);
});
