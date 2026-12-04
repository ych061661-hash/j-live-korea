const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { selectSpotlight } = require('../calendar/upcoming-spotlight');
const now = new Date('2026-12-04T09:30:00Z');
const base = {id:'a', artist:'A', venue:'Hall', status:'confirmed', concertDate:'2026-12-10', time:'오후 7:00'};
test('public pending hosted shows appear but cancelled and postponed do not', () => {
 const events = [{...base,status:'pending',hostingStatus:'confirmed'}, {...base,id:'b',status:'cancelled',hostingStatus:'confirmed'}, {...base,id:'c',status:'pending',hostingStatus:'postponed'}];
 assert.deepEqual(selectSpotlight(events,now).shows.map(e=>e.id), ['a']);
});
test('presale requires its own confirmed verification, not general ticketing confirmation', () => {
 const events = [{...base,presaleDate:'2026-12-05',ticketingStatus:'confirmed'}, {...base,id:'b',presaleDate:'2026-12-05'}, {...base,id:'c',presaleDate:'2026-12-05',ticketingStatus:'confirmed',verification:{presaleDate:{status:'conflict'}}}, {...base,id:'d',presaleDate:'2026-12-05',ticketingStatus:'confirmed',verification:{presaleDate:{status:'confirmed',verifiedAt:'2026-12-01',sources:['https://official.example']}}}];
 assert.deepEqual(selectSpotlight(events,now).tickets.map(t=>t.id), ['d']);
});
test('presale excludes pending and conflict states, past openings and cancelled shows', () => {
 const e = {...base,presaleDate:'2026-12-05',ticketingStatus:'confirmed',verification:{presaleDate:{status:'confirmed'}}};
 const events = [e, {...e,id:'pending',presaleStatus:'pending_announcement'}, {...e,id:'conflict',verification:{presaleDate:{status:'confirmed'},presale:{status:'conflict'}}}, {...e,id:'past',presaleDate:'2026-12-03'}, {...e,id:'cancelled',status:'cancelled'}, {...e,id:'postponed',status:'postponed'}];
 assert.deepEqual(selectSpotlight(events,now).tickets.map(t=>t.id), ['a']);
});
test('same show sessions share an opening while distinct artists and shows do not', () => {
 const e = {...base,seriesId:'series',vendorUrl:'https://example.com/a',ticketDate:'2026-12-05',ticketTime:'오후 8:00',ticketingStatus:'confirmed'};
 const events = [e,{...e,id:'b',concertDate:'2026-12-11'}, {...e,id:'c',concertDate:'2026-12-12'}, {...e,id:'d',artist:'B'}, {...e,id:'e',seriesId:'other'}];
 assert.deepEqual(selectSpotlight(events,now).tickets.map(t=>t.id), ['a','d','e']);
});
test('same series and opening with different presale conditions remain distinct', () => {
 const e = {...base,seriesId:'series',presaleDate:'2026-12-05',presaleTime:'20:00',ticketingStatus:'confirmed',verification:{presaleDate:{status:'confirmed'}},presaleCondition:'회원 A'};
 assert.deepEqual(selectSpotlight([e,{...e,id:'b',presaleCondition:'회원 B'}],now).tickets.map(t=>t.id), ['a','b']);
});
test('date confirmation cannot override a pending parent ticketing announcement for presale', () => {
 const e = {...base,presaleDate:'2026-12-05',verification:{presaleDate:{status:'confirmed'},ticketing:{status:'pending_announcement'}}};
 assert.deepEqual(selectSpotlight([e],now).tickets, []);
});
test('Korean hour-only times are compared to current KST', () => {
 const events = [{...base,id:'past',concertDate:'2026-12-04',time:'오후 5시'}, {...base,id:'future',concertDate:'2026-12-04',time:'오후 7시'}];
 assert.deepEqual(selectSpotlight(events,now).shows.map(e=>e.id), ['future']);
});
test('home and saved cards honor the event ticket label', () => {
 const app = fs.readFileSync(path.join(__dirname,'../calendar/app.js'),'utf8');
 assert.match(app, /<dt>\$\{escapeHtml\(schedule\.ticketLabel \|\| "일반예매"\)\}<\/dt>/);
 assert.match(app, /<i class="ticket"><\/i>\$\{escapeHtml\(schedule\.ticketLabel \|\| "일반예매"\)\}/);
});
test('show card accessible name includes the session time', () => {
 const app = fs.readFileSync(path.join(__dirname,'../calendar/app.js'),'utf8');
 const card = app.match(/<a class="weekend-card spotlight-row"[\s\S]*?<\/a>/)[0];
 assert.match(card, /aria-label="[^\n]*schedule\.time/);
});
