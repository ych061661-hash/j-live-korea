"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "calendar/index.html"), "utf8");
const css = fs.readFileSync(path.join(root, "calendar/styles.css"), "utf8");
test("spotlight groups remain in reading order and form a responsive side-by-side layout", () => {
  assert.match(html, /class="spotlight-group"[\s\S]*id="weekendTitle"[\s\S]*id="weekendEvents"[\s\S]*class="spotlight-group"[\s\S]*예매 예정[\s\S]*id="spotlightTickets"/);
  assert.match(css, /@media \(min-width:1100px\)[\s\S]*?\.home-page \.weekend-spotlight\s*\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
