const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('home show and ticket grids have responsive two and three column rules', () => {
  const css = fs.readFileSync(path.join(__dirname, '../calendar/styles.css'), 'utf8');
  const selector = String.raw`\.home-page \.weekend-events, \.home-page \.weekend-events:has\(\.weekend-card:only-child\), \.home-page \.spotlight-tickets`;
  for (const [width, columns] of [[701, 2], [1400, 3]]) {
    assert.match(css, new RegExp(String.raw`@media \(min-width:${width}px\)\s*\{\s*${selector}\s*\{\s*grid-template-columns:repeat\(${columns},\s*minmax\(0,\s*1fr\)\)`));
  }
});
