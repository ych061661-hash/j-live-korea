"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const visitor = require("../calendar/visitor-utils");
const app = fs.readFileSync(path.join(__dirname,"..","calendar","app.js"),"utf8");
const html = fs.readFileSync(path.join(__dirname,"..","calendar","index.html"),"utf8");
function appFunction(name,next,context) {
 const start=app.indexOf(`function ${name}(`),end=app.indexOf(`function ${next}(`,start);
 assert.ok(start>=0&&end>start, name);
 return vm.runInNewContext(app.slice(start,end)+`\n${name}`,context);
}
test("a prior artist's pending image decode/error never renders on the new selection", async ()=>{
 const visual={dataset:{}};let current;
 class Photo {
  constructor(){this.isConnected=true;this.hidden=true;this.alt="";this.src="";this.currentSrc="";this.naturalWidth=0;this.decodePromise=new Promise(resolve=>this.finishDecode=resolve);}
  removeAttribute(name){if(name==="src")this.src="";}
  cloneNode(){return new Photo();}
  replaceWith(other){this.isConnected=false;current=other;}
  closest(){return visual;}
  decode(){return this.decodePromise;}
 }
 current=new Photo();
 const document={querySelector:()=>current,baseURI:"https://j-live.kr/calendar/"};
 const render=appFunction("renderDetailPhoto","detailPriceSummary",{document,URL,window:{JLIVE_ARTIST_IMAGES:{localUrl:e=>e.image||""}}});
 render({artist:"Fujii",image:"./assets/artists/fujii.jpg"});const old=current;old.currentSrc=old.src;old.naturalWidth=900;const oldLoad=old.onload();const oldError=old.onerror;
 render({artist:"Chevon",image:"./assets/artists/chevon.jpg"});const next=current;assert.notEqual(old,next);assert.equal(old.hidden,true);assert.equal(old.src,"");assert.equal(next.hidden,true);assert.equal(visual.dataset.photoState,"loading");
 old.finishDecode();await oldLoad;oldError();assert.equal(current,next);assert.equal(next.hidden,true);assert.equal(visual.dataset.photoState,"loading");
 next.currentSrc=next.src;next.naturalWidth=900;const newLoad=next.onload();next.finishDecode();await newLoad;assert.equal(next.hidden,false);assert.match(next.alt,/Chevon/);assert.equal(visual.dataset.photoState,"ready");
 render({artist:"Missing",image:"./assets/artists/missing.jpg"});current.onerror();assert.equal(current.hidden,true);assert.equal(current.src,"");assert.equal(visual.dataset.photoState,"empty");
 render(null);assert.equal(current.hidden,true);assert.equal(current.src,"");assert.equal(visual.dataset.photoState,"empty");
});
test("mobile price summary never borrows stale/unverified figures or implies inventory",()=>{
 const summary=appFunction("detailPriceSummary","syncDetailActionLayout",{URL,window:{JLIVE_VISITOR:visitor}});
 const source="https://ticket.example/official";
 const base={price:99000,priceCurrency:"KRW",seatPrices:[{price:99000,priceCurrency:"KRW"},{price:121000,priceCurrency:"KRW"}],verification:{price:{status:"confirmed",sources:[source]}}};
 assert.equal(summary(base),"99,000~121,000원");
 assert.equal(summary({...base,seatPrices:[{price:99000},{price:99000}]}),"99,000원");
 assert.equal(summary({...base,verification:undefined}),"가격 미확인");
 assert.equal(summary({...base,verification:{price:{status:"unverified"}},priceVerifiedAt:"2026-12-26",sources:[source]}),"가격 미확인");
 assert.equal(summary({...base,verification:{price:{status:"pending_announcement"}}}),"가격 발표 대기");
 assert.equal(summary({...base,verification:{price:{status:"conflict"}}}),"가격 확인 중");
 assert.equal(summary({price:99000,priceCurrency:"KRW",priceVerifiedAt:"2026-12-26",sources:[source]}),"99,000원");
 assert.equal(summary({price:99000,priceCurrency:"KRW",priceVerifiedAt:"2026-12-26"}),"가격 미확인");
});
test("the drawer has one set of interactive actions and an initially hidden unsourced profile image",()=>{
 for(const id of ["artistPhoto","detailPrice","ticketButton","saveEventButton","saveArtistButton","detailPageButton","detailCalendarActions"]) assert.equal((html.match(new RegExp(`id="${id}"`,"g"))||[]).length,1,id);
 const photo=html.match(/<img[^>]+id="artistPhoto"[^>]*>/)[0];assert.doesNotMatch(photo,/\ssrc=/);assert.match(photo,/\shidden>/);
 assert.match(app,/actions\.append\(ticket,save,detail,downloads\)/);
 assert.match(app,/actions\.append\(save,downloads,detail,ticket\)/);
});
