"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const css = fs.readFileSync(path.join(root, "calendar", "styles.css"), "utf8");
const eventTemplate = fs.readFileSync(path.join(root, "tools", "event-page-template.html"), "utf8");
const calendarHome = fs.readFileSync(path.join(root, "calendar", "index.html"), "utf8");

test("mobile primary ticket CTA is an accessible in-flow control scoped to the calendar detail panel", () => {
  const primaryRule = css.match(/\.detail-panel \.detail-actions\[data-layout="mobile"\] \.ticket-button\s*\{([^}]*)\}/);
  assert.ok(primaryRule, "calendar detail panel has its own primary ticket action");
  assert.match(primaryRule[1], /position\s*:\s*static/);
  assert.match(primaryRule[1], /min-height\s*:\s*46px/);

  const baseRule = css.match(/^\s*\.ticket-button\s*\{([^}]*)\}/m);
  assert.ok(baseRule, "base ticket button rule exists");
  assert.doesNotMatch(baseRule[1], /position\s*:\s*sticky/);
  assert.match(eventTemplate, /<main class="event-page"[\s\S]*?id="eventTicket"/);
  assert.match(calendarHome, /class="detail-content"[\s\S]*?class="ticket-button"/);
});
