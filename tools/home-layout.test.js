"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("upcoming show and ticket lists stay single column at every breakpoint", () => {
  const css = fs.readFileSync(path.join(__dirname, "../calendar/styles.css"), "utf8");
  const selector = String.raw`\.home-page \.weekend-events, \.home-page \.weekend-events:has\(\.weekend-card:only-child\), \.home-page \.spotlight-tickets`;
  const rules = [...css.matchAll(new RegExp(String.raw`${selector}\s*\{([^}]*)\}`, "g"))];
  assert.ok(rules.length > 0);
  for (const rule of rules) assert.doesNotMatch(rule[1], /grid-template-columns\s*:\s*repeat\(/);
  assert.match(rules[0][1], /grid-template-columns\s*:\s*minmax\(0,\s*1fr\)/);
});
