"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const page = fs.readFileSync(path.join(root, "calendar/index.html"), "utf8");
const styles = fs.readFileSync(path.join(root, "calendar/styles.css"), "utf8");
const serviceWorker = fs.readFileSync(path.join(root, "calendar/service-worker.js"), "utf8");

test("keeps attendance and spending behind an explicit accessible disclosure", () => {
  assert.match(page, /<details class="attendance-ledger-disclosure" id="attendanceLedgerDisclosure">/);
  assert.match(page, /관람 기록·지출 보기/);
  assert.match(page, /id="myShowsRecordLink" href="#attendanceLedgerDisclosure"/);
  assert.match(page, /<section class="attendance-ledger" aria-labelledby="attendanceLedgerTitle">/);
  assert.match(page, /<summary>[\s\S]*관람 기록·지출 보기[\s\S]*열기/);
  assert.match(styles, /\.attendance-ledger-disclosure > summary:focus-visible/);
  assert.match(page, /<section class="my-shows" id="myShows" aria-labelledby="myShowsTitle" hidden>/);
  assert.match(page, /id="attendanceBoard" aria-labelledby="attendanceTitle" hidden/);
  assert.match(serviceWorker, /j-live-pwa-v120-20261226-collapse/);
  assert.doesNotMatch(serviceWorker, /original-calendar-frame/);
  assert.match(serviceWorker, /styles\.css\?v=20261226p1/);
  assert.match(serviceWorker, /event-data\.js\?v=20261226p1/);
  assert.match(serviceWorker, /app\.js\?v=20261226collapse1/);
  assert.match(serviceWorker, /event\.js\?v=20261226p1meta1/);
});

test("uses fresh event data when online and cached event data only as an offline fallback", () => {
  const eventDataBranch = serviceWorker.match(/if \(url\.pathname === "\/calendar\/data\/events\.json" \|\| url\.pathname === "\/api\/events"\)[\s\S]*?return;\s*\}/)?.[0] || "";
  assert.match(eventDataBranch, /fetch\(request\)/);
  assert.match(eventDataBranch, /\.catch\(\(\) => caches\.match\(request\)\)/);
  assert.ok(eventDataBranch.indexOf("fetch(request)") < eventDataBranch.indexOf("caches.match(request)"));
  assert.match(serviceWorker, /if \(url\.pathname === "\/calendar\/data\/events\.json" \|\| url\.pathname === "\/api\/events"\)[\s\S]*?return;\s*\}[\s\S]*?caches\.match\(request\)\.then\(cached/);
});

test("keeps the complete upcoming list inside a default-closed native disclosure", () => {
  const app = fs.readFileSync(path.join(root, "calendar/app.js"), "utf8");
  assert.match(page, /<details class="home-schedule-disclosure" id="homeScheduleDisclosure">/);
  assert.match(page, /<summary class="home-schedule-heading">[\s\S]*?전체 예정 공연[\s\S]*?펼치기[\s\S]*?접기[\s\S]*?<\/summary>/);
  assert.match(page, /id="homeScheduleDisclosure"[\s\S]*?id="homeScheduleList"[\s\S]*?id="homeScheduleCollapseBottom"[\s\S]*?<\/details>\s*<\/section>/);
  assert.match(page, /id="homeScheduleCount">\d+회차/);
  assert.match(app, /location.hash === "#homeSchedule" && homeScheduleDisclosure/);
  assert.match(app, /\[data-home-view-link\][\s\S]*?homeScheduleDisclosure.open = true/);
  assert.match(app, /homeScheduleCollapseBottom.addEventListener\("click"[\s\S]*?homeScheduleDisclosure.open = false/);
  assert.match(styles, /\.home-schedule-disclosure > summary:focus-visible/);
  assert.match(serviceWorker, /styles\.css\?v=20261226collapse1/);
});
