const test = require('node:test');
const assert = require('node:assert/strict');
const { selectSpotlight } = require('../calendar/upcoming-spotlight.js');
test('KST spotlight excludes elapsed and cancelled shows, verifies ticket dates and preserves distinct sessions', () => {
  const base = { status:'confirmed', artist:'A', venue:'Hall', ticketingStatus:'confirmed', ticketDate:'2026-12-04', ticketTime:'오후 7:00', vendorUrl:'https://example.com' };
  const events = [
    {...base, id:'past', concertDate:'2026-12-04', time:'오전 11:00'},
    {...base, id:'one', concertDate:'2026-12-05', time:'오후 6:00'},
    {...base, id:'two', concertDate:'2026-12-06', time:'오후 6:00'},
    {...base, id:'cancelled', concertDate:'2026-12-07', status:'cancelled'},
    {...base, id:'conflict', concertDate:'2026-12-08', verification:{ticketDate:{status:'conflict'}}},
  ];
  const result = selectSpotlight(events, new Date('2026-12-04T03:00:00Z'));
  assert.deepEqual(result.shows.map(x=>x.id), ['one','two','conflict']);
  assert.deepEqual(result.tickets.map(x=>x.schedule.id), ['one']);
});
