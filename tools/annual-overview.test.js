"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { annualScheduleHtml } = require("./discovery-pages");
const { ticketGuideMarkup, venueGuideForEvent, renderEventPage } = require("./generate-seo-pages");
const root = path.resolve(__dirname,"..");
const read = file => fs.readFileSync(path.join(root,file),"utf8");
const editorialContext = {window:{}};
vm.runInNewContext(read("calendar/content.js"),editorialContext);
const editorial = editorialContext.window.JLIVE_CONTENT;

const event = {id:"band-2027-01-23",artist:"Band",concertDate:"2027-01-23",time:"18:00",venue:"Hall & <hall>",status:"confirmed",ticketingStatus:"confirmed",ticketDate:"2026-12-01",ticketTime:"18:00",verifiedAt:"2026-12-20",sources:["https://official.example/show"]};
const input = {events:[event], aliases:{Band:["밴드"]}, artistProfileSlugs:new Map([["Band","band"]]),siteUrl:"https://j-live.kr",today:"2026-12-26"};

test("annual overview stays one noindex, ad-free planning page with event and artist links", () => {
  const html = annualScheduleHtml(input);
  assert.match(html,/<meta name="robots" content="noindex,follow">/);
  assert.doesNotMatch(html,/pagead2\.googlesyndication\.com|adsbygoogle/);
  assert.match(html,/href="https:\/\/j-live\.kr\/calendar\/reports\/2027-jpop-calendar"/);
  assert.match(html,/href="\.\.\/events\/band-2027-01-23"/);
  assert.match(html,/href="\.\.\/artists\/band"/);
  assert.match(html,/밴드 \(Band\)/);
  assert.match(html,/Hall &amp; &lt;hall&gt;/);
  assert.match(html,/일반예매 2026년 12월 1일/);
  assert.match(html,/일정 확인 2026-12-20/);
  assert.equal((html.match(/class="annual-month"/g)||[]).length,12);
  assert.match(html,/아직 J-LIVE 공개 기록이 없습니다/);
  assert.match(read("calendar/index.html"),/href="\.\/reports\/2027-jpop-calendar"/);
});

test("counts valid distinct public dates, same-day multiple shows, verified ticket date even if pending", () => {
  const variant = (id,options={}) => ({...event,id,...options});
  const html = annualScheduleHtml({...input, events:[
    event, event,
    variant("band-evening",{time:"20:00"}),
    variant("official-pending",{artist:"Other",status:"pending",hostingStatus:"confirmed"}),
    variant("hidden",{status:"pending",hostingStatus:"unverified"}),
    variant("cancelled",{status:"cancelled"}),
    variant("postponed",{status:"postponed"}),
    variant("conflict",{ticketingStatus:"conflict"}),
    variant("conflict2",{verification:{ticketing:{status:"conflict"}}}),
    variant("bad-date",{concertDate:"2027-02-30"}),
    variant("past-year",{concertDate:"2026-12-30"})
  ]});
  assert.equal((html.match(/class="annual-event"/g)||[]).length,3);
  assert.match(html,/23일 3회: 같은 날 여러 회차/);
  assert.match(html,/3회 · 2팀/);
  assert.match(html,/개최 확인·세부 검증 중 · 일반예매 2026년 12월 1일/);
  for (const id of ["hidden","cancelled","postponed","conflict","conflict2","bad-date","past-year"]) assert.doesNotMatch(html,new RegExp("events/"+id+'"'));
  assert.ok(html.indexOf("/band-2027-01-23") < html.indexOf("/band-evening"));
});

test("past records do not express present-day availability; additional data changes monthly counts", () => {
  const html = annualScheduleHtml({...input,today:"2027-02-01",events:[event,{...event,id:"band-march",concertDate:"2027-03-27",ticketAvailability:"in_stock"}]});
  assert.match(html,/지난 공연 기록/);
  assert.match(html,/id="annual-month-3">3월 <span>1회 · 1팀/);
  assert.doesNotMatch([...html.matchAll(/<li class="annual-event">.*?<\/li>/gs)].map(m=>m[0]).join(""),/판매 중|매진/);
});

test("new official guides link the source and do not leak tour-specific facts to future tours", () => {
  const actual = JSON.parse(read("calendar/data/events.json"));
  const look = id => actual.find(e=>e.id===id);
  const minami1 = look("minami-2027-03-27");
  const minami2 = look("minami-2027-03-28");
  const minami = ticketGuideMarkup(minami2,editorial,[minami1,minami2]);
  assert.match(minami,/입장한 때부터 퇴장할 때까지/);
  assert.match(minami,/Notice\/18942\?order=1&amp;type=1/);
  assert.match(minami,/라이브홀 물품보관 FAQ/);
  const koresawa = look("koresawa-2027-02-27");
  assert.match(ticketGuideMarkup(koresawa,editorial,[koresawa]),/17시 30분/);
  assert.match(ticketGuideMarkup(koresawa,editorial,[koresawa]),/A3 크기의 사인 포스터/);
  assert.match(ticketGuideMarkup(koresawa,editorial,[koresawa]),/koresawa\.jp\/live\.html/);
  assert.equal(venueGuideForEvent(koresawa,editorial)[0],"wanderloch-hall");
  const future = {...koresawa,id:"koresawa-2028-01-01",concertDate:"2028-01-01"};
  assert.doesNotMatch(ticketGuideMarkup(future,editorial,[koresawa,future]),/A3 크기의 사인 포스터/);
  const toshiki = look("toshiki-soejima-2027-01-23");
  assert.match(ticketGuideMarkup(toshiki,editorial,[toshiki]),/현장 음반 구매자가 참여/);
  assert.match(ticketGuideMarkup(toshiki,editorial,[toshiki]),/1544-1555/);
  assert.match(ticketGuideMarkup(toshiki,editorial,[toshiki]),/products\/26016824/);
  const chevon = look("chevon-thornapple-2027-02-20") || {...event,id:"chevon-thornapple-2027-02-20",artist:"Chevon"};
  const chevonMarkup = ticketGuideMarkup(chevon,editorial,[chevon]);
  assert.match(chevonMarkup,/쏜애플/);
  assert.match(chevonMarkup,/120분/);
  assert.match(chevonMarkup,/Notice\/18943/);
  assert.doesNotMatch(chevonMarkup,/판매 중/);
});

test("event detail links the previous and next public performances by the same artist", () => {
  const previous = {...event,id:"band-2026-05-23",concertDate:"2026-05-23"};
  const next = {...event,id:"band-2027-04-23",concertDate:"2027-04-23"};
  const other = {...event,id:"other-2027-03-23",artist:"Other",concertDate:"2027-03-23"};
  const html = renderEventPage({
    event,group:[event],primary:event,events:[],artistEvents:[previous,event,next,other],
    editorial:{},siteUrl:"https://j-live.kr",today:"2026-12-26",artistProfileSlug:"band",
    template:read("tools/event-page-template.html")
  });
  assert.match(html,/같은 아티스트의 다른 내한/);
  assert.match(html,/href="\.\.\/events\/band-2026-05-23"/);
  assert.match(html,/href="\.\.\/events\/band-2027-04-23"/);
  assert.doesNotMatch(html,/href="\.\.\/events\/other-2027-03-23"/);
});
