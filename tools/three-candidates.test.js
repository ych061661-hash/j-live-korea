const test = require('node:test');
const assert = require('node:assert/strict');
const events = require('../calendar/data/events.json');
const aliases = require('../calendar/data/artist-aliases.json');
const search = require('../calendar/search-utils.js');
for (const [id, time, price, terms] of [
  ['kessoku-band-2027-05-08', '오후 7:00', 138000, ['결속밴드','結束バンド']],
  ['shinsei-kamattechan-2027-02-21', '오후 7:00', 110000, ['신세이 카맛테쨩','神聖かまってちゃん']],
  ['myth-and-roid-2026-12-25', '오후 5:30', 77000, []],
]) test(`${id} is unique, supported and searchable`, () => {
  const found = events.filter(e => e.id === id);
  assert.equal(found.length, 1);
  const e = found[0];
  assert.ok(['pending', 'confirmed'].includes(e.status)); assert.equal(e.hostingStatus, 'confirmed');
  assert.equal(e.time,time); assert.equal(e.price,price);
  assert.ok(e.verification.price.verifiedAt >= '2026-12-04');
  assert.ok(e.verification.price.sources.length);
  for (const term of terms) assert.equal(search.findMatches([e],aliases,term)[0]?.id,id);
});
