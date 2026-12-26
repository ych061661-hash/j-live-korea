"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { homepageScheduleMarkup } = require("./generate-seo-pages");
const root = path.resolve(__dirname,"..");
const read = file => fs.readFileSync(path.join(root,file),"utf8");

test("calendar's public hash leads to the toolbar while grid and mobile list have unique controls", () => {
  const page=read("calendar/index.html");
  assert.equal((page.match(/id="calendar"/g)||[]).length,1);
  assert.match(page,/<section class="calendar-area" id="calendar"[^>]*>\s*<div class="calendar-toolbar">/);
  assert.match(page,/id="calendarGrid" role="grid"/);
  assert.match(page,/data-calendar-mode="grid" aria-controls="calendarGrid" aria-pressed="false"/);
  assert.match(page,/data-calendar-mode="list" aria-controls="calendarDateList" aria-pressed="true"/);
  assert.match(page,/id="calendarDateList" role="region"[^>]*hidden/);
  const app=read("calendar/app.js");
  assert.match(app,/const calendar = document.querySelector\("#calendarGrid"\)/);
  assert.match(app,/eventsForDate\(key\)\.filter\(\(\{ type \}\) => filters.has\(type\)\)/);
  assert.match(app,/monthDays.push\(\{key,events\}\)/);
  assert.match(app,/renderCalendarDateList\(monthDays, visibleCount\)/);
  assert.match(app,/data-calendar-focus/);
  assert.match(app,/let calendarMode = "list"/);
  assert.match(app,/mobileQuery.matches && calendarMode === "list"/);
  assert.match(app,/state.calendarModeVersion === calendarModeVersion[\s\S]*?calendarMode = state.calendarMode/);
  assert.match(app,/calendarModeVersion,/);
});

test("static upcoming month navigation has exact unique destinations and preserves SEO links", () => {
  const events=JSON.parse(read("calendar/data/events.json"));
  const aliases=JSON.parse(read("calendar/data/artist-aliases.json"));
  const html=homepageScheduleMarkup(events,aliases,"2026-12-26");
  assert.match(html,/<details class="home-schedule-disclosure" id="homeScheduleDisclosure">/);
  const hrefs=[...html.matchAll(/href="#(upcoming-month-\d{4}-\d{2})"/g)].map(m=>m[1]);
  const ids=[...html.matchAll(/id="(upcoming-month-\d{4}-\d{2})"/g)].map(m=>m[1]);
  assert.ok(hrefs.length >= 3);
  assert.deepEqual(hrefs,ids);
  assert.deepEqual(hrefs,[...new Set(hrefs)].sort());
  assert.match(html,/href="\.\/events\/minami-2027-03-27"/);
  assert.match(html,/href="\.\/events\/minami-2027-03-28"/);
  assert.match(html,/href="\.\/events\/kenshi-yonezu-2027-01-14"/);
});

test("keeps the saved-show carousel within the mobile home viewport", () => {
  assert.match(fs.readFileSync(path.join(root, "calendar/styles.css"), "utf8"), /\.home-page \.my-show-events \{ margin-right:0; padding-right:0; min-width:0; max-width:100%; \}/);
});


test("mobile agenda shows all names alongside dates, uses distinct accessible markers and excludes secondary metadata", () => {
  const app=read("calendar/app.js");
  const agenda=app.slice(app.indexOf("function renderCalendarDateList("),app.indexOf("function renderCalendar()"));
  assert.match(agenda,/monthDays.map/);
  assert.match(agenda,/events.map/);
  assert.match(agenda,/const name = homeArtistName\(schedule\)/);
  assert.match(agenda,/calendar-list-type[^>]*aria-hidden="true"/);
  assert.match(agenda,/heading \+ ' · ' \+ name \+ ' · ' \+ label/);
  assert.match(agenda,/data-calendar-event-id/);
  assert.match(agenda,/data-calendar-date/);
  assert.doesNotMatch(agenda,/schedule\.(time|venue|ticketTime|presaleTime)|calendar-list-meta|calendar-list-arrow|calendarArtistName/);
  const css=read("calendar/styles.css");
  assert.match(css,/\.calendar-list-day \{ display:grid; grid-template-columns:50px minmax\(0,1fr\)/);
  assert.match(css,/\.calendar-list-main strong \{[^}]*white-space:normal; overflow-wrap:anywhere/);
  assert.match(css,/\.calendar-list-type\.ticket \{[^}]*rotate\(45deg\)/);
  assert.match(css,/\.calendar-list-type\.presale \{[^}]*clip-path:polygon/);
});
