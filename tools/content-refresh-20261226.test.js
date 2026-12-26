"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const events = require("../calendar/data/events.json");
const aliases = require("../calendar/data/artist-aliases.json");
const updates = require("../calendar/data/updates.json");
const visitor = require("../calendar/visitor-utils");
const search = require("../calendar/search-utils");
const ical = require("../calendar/calendar-export");
const get = id => { const e=events.find(x=>x.id===id); assert.ok(e,id); return e; };
const now = new Date("2026-12-26T10:00:00Z");
const read = name => fs.readFileSync(path.join(root,name),"utf8");
const chevonId = "chevon-thornapple-2027-02-20";
const priorMissing = ["cutie-street-2027-01-23","hump-back-2027-01-23","kenshi-yonezu-2027-01-14","kenshi-yonezu-2027-01-16","kenshi-yonezu-2027-01-17","runidre-2027-01-16","kessoku-band-2027-05-08","minami-2027-03-27","minami-2027-03-28"];
test("Chevon co-bill is one event, verified sale dates, exact tiers, official song links/avatar and aliases",()=>{
 const e=get(chevonId); assert.equal(events.filter(x=>x.artist===e.artist&&x.concertDate===e.concertDate&&x.venue===e.venue).length,1);
 assert.equal(e.status,"confirmed");assert.match(e.title,/THORNAPPLE/);assert.equal(e.ticketDate,"2026-12-22");assert.equal(e.ticketTime,"오후 6:00");assert.equal(e.presaleDate,"");assert.equal(e.presaleStatus,"none");assert.equal(e.vendorUrl,"https://ticket.yes24.com/Perf/61610");
 assert.deepEqual(e.seatPrices.map(s=>[s.name,s.price]),[["1층 스탠딩",99000],["2층 지정석",99000]]);
 assert.equal(e.price,99000); assert.equal(e.songs.length,3); assert.equal(new Set(e.songs.map(x=>x[2])).size,3);assert.ok(e.songs.every(x=>new URL(x[2]).hostname==="www.youtube.com"&&new URL(x[2]).pathname==="/watch"));
 assert.equal(e.youtubeChannel,"@chevon_official");assert.ok(fs.existsSync(path.join(root,"calendar",e.youtubeProfileImage)));
 for(const q of ["Chevon","셰본","シェボン","쏜애플","THORNAPPLE"])assert.ok(search.findMatches(events,aliases,q).some(x=>x.id===chevonId),q);
 assert.equal(visitor.ticketAvailability(e,now).key,"unknown");assert.match(ical.build(e,"concert",now).text,/DTSTART:20270220T090000Z/);
});
test("Minami both nights resolve Korean price and official product link without inventing sale status",()=>{
 for(const date of ["27","28"]){const e=get(`minami-2027-03-${date}`);assert.equal(e.concertDate,`2027-03-${date}`);assert.equal(e.status,"confirmed");assert.deepEqual(e.seatPrices.map(s=>[s.name,s.price]),[["1층 스탠딩",110000],["2층 지정석",110000]]);assert.equal(e.vendorUrl,"https://ticket.yes24.com/Perf/61530");assert.ok(e.verification.ticketing.sources.includes("https://m.ticket.yes24.com/Notice/18942"));assert.equal(visitor.ticketAvailability(e,now).key,"unknown");assert.match(ical.build(e,"concert",now).text,new RegExp(`DTSTART:202703${date}T090000Z`));}
 assert.ok(search.findMatches(events,aliases,"미나미").filter(x=>x.id.startsWith("minami-2027-03-")).length===2);
});
test("previously missing concert-date proof is explicit and official for nine records",()=>{
 for(const id of priorMissing){const e=get(id);assert.equal(e.verification.concertDate.status,"confirmed",id);assert.ok(e.verification.concertDate.verifiedAt>="2026-12-26",id);assert.ok(e.verification.concertDate.sources.every(x=>/^https:\/\//.test(x)),id);assert.ok(ical.build(e,"concert",now),id);}
});
test("Toshiki price distinction and official condition don't create an unverified sale date",()=>{
 const e=get("toshiki-soejima-2027-01-23"); assert.equal(e.price,77000);assert.ok(e.seatPrices.some(p=>p.name.includes("시야방해석")&&p.price===77000));assert.ok(e.verification.ticketConditions.note.includes("NOL 단독예매"));
 if(e.ticketingStatus==="unverified"){assert.equal(e.ticketDate,"");assert.equal(e.ticketTime,"");assert.equal(ical.build(e,"ticket",now),null);}
});
test("2026-12-26 changelog backfills real records as recorded dates, not announcement dates",()=>{
 const ids=["hump-back-2027-01-23","runidre-2027-01-16","kurayamisaka-2027-01-09","nanaoakari-2027-01-30","indigo-la-end-2027-02-13","indigo-la-end-2027-02-14","koji-matsuo-2026-12-27","the-oral-cigarettes-2027-04-03","yoasobi-2027-04-17","asian-kung-fu-generation-2027-05-22","toshiki-soejima-2027-01-23","kessoku-band-2027-05-08","minami-2027-03-27","minami-2027-03-28","rubens-2027-05-15"];
 for(const id of ids){const matches=updates.filter(x=>x.eventId===id&&x.date==="2026-12-26"&&x.kind==="announcement");assert.equal(matches.length,1,id);const entry=matches[0];assert.equal(entry.recordedAt,"2026-12-26");assert.equal(entry.dateMeaning,"recorded");assert.ok(/^https:\/\//.test(entry.url));assert.doesNotMatch(entry.summary,/오늘 (발표|예매)/);}
 assert.equal(updates.filter(x=>x.eventId===chevonId&&x.date==="2026-12-26").length,2);
});
