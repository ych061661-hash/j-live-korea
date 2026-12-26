"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const ical = require("../calendar/calendar-export");
const date = new Date("2026-12-26T09:00:00Z");
const proof = {status:"confirmed",sources:["https://www.example.com/official"]};
const event = {id:"test-show-2027-01-09",artist:"후지이 카제, 공연; 테스트".repeat(10),venue:"고척스카이돔",status:"confirmed",concertDate:"2027-01-09",time:"오후 6:00",vendor:"공식 예매처",vendorUrl:"https://www.example.com/official",verification:{concertDate:proof,concertTime:proof}};
test("exports only source-backed date and time, converting Seoul 18:00 to UTC 09:00",()=>{
  const file=ical.build(event,"concert",date);
  assert.ok(file.text.includes("DTSTART:20270109T090000Z\r\n"));
  assert.ok(file.text.includes("UID:test-show-2027-01-09-concert@j-live.kr\r\n"));
  assert.ok(file.text.includes("DTSTAMP:20261226T090000Z\r\n"));
  assert.doesNotMatch(file.text,/DTEND:|DURATION:/);
  assert.match(file.text,/\\,|\\;/);
  assert.ok(file.text.endsWith("END:VCALENDAR\r\n"));
  for(const line of file.text.split("\r\n")) assert.ok(Buffer.byteLength(line,"utf8")<=75);
  assert.equal(ical.kstUtc("2027-02-30","오후 6:00"),null);
  assert.equal(ical.kstUtc("2027-02-28","오후 6:99"),null);
  assert.equal(ical.kstUtc("2027-02-28","밤 12:00"),null);
});
test("does not export unverified, elapsed, postponed or cancelled times",()=>{
  for(const changed of [{status:"cancelled"},{status:"postponed"},{time:""},{verification:{concertDate:proof}},{verification:{concertDate:proof,concertTime:{status:"conflict",sources:["https://example.com"]}}},{verification:{concertDate:proof,concertTime:{status:"confirmed",sources:[]}}},{concertDate:"2026-12-01"}]) assert.equal(ical.build({...event,...changed},"concert",date),null);
});
test("ticket and presale start files are distinct, require confirmed official proofs and never invent end times",()=>{
  const e={...event,ticketingStatus:"confirmed",ticketDate:"2027-01-03",ticketTime:"오후 8:00",presaleDate:"2027-01-02",presaleTime:"오후 6:00",verification:{...event.verification,ticketDate:proof,presaleDate:proof}};
  assert.match(ical.build(e,"ticket",date).text,/DTSTART:20270103T110000Z/);
  assert.match(ical.build(e,"presale",date).text,/DTSTART:20270102T090000Z/);
  assert.notEqual(ical.build(e,"ticket",date).fileName,ical.build(e,"presale",date).fileName);
  assert.equal(ical.build({...e,ticketTime:""},"ticket",date),null);
  assert.equal(ical.build({...e,ticketingStatus:"pending_announcement"},"ticket",date),null);
  assert.equal(ical.build({...e,verification:{...e.verification,ticketTime:{status:"unverified"}}},"ticket",date),null);
  assert.equal(ical.build({...e,ticketDate:"2027-01-10"},"ticket",date),null);
});
