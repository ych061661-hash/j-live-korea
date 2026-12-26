"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const records = JSON.parse(read("calendar/data/events.json"));
const cases = {
  "koji-matsuo-2026-12-27": "kojimatsuo.jpg", "hag-2026-10-17": "hagofficial.jpg",
  "takase-toya-2026-10-18": "takasetoya.jpg", "flow-2026-10-28": "flowsmej.jpg",
  "myth-and-roid-2026-12-25": "mythandroid.jpg", "kinoue64-2026-11-14": "kinoue64.jpg",
  "kinoue64-2026-11-15": "kinoue64.jpg"
};
function jpegDimensions(buffer) {
  assert.equal(buffer.readUInt16BE(0), 0xffd8);
  for (let i = 2; i < buffer.length - 8;) {
    assert.equal(buffer[i], 0xff, "JPEG segment marker");
    while (buffer[i] === 0xff) i++;
    const marker = buffer[i++];
    if (marker === 0xd9 || marker === 0xda) break;
    const length = buffer.readUInt16BE(i);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) return [buffer.readUInt16BE(i + 5), buffer.readUInt16BE(i + 3)];
    i += length;
  }
  throw new Error("No JPEG frame dimensions");
}
test("new verified artist avatar mappings use 900px local JPEGs and generated image metadata", () => {
  for (const [id, file] of Object.entries(cases)) {
    const record = records.find(event => event.id === id);
    const relative = `assets/artists/${file}`;
    assert.equal(record?.youtubeProfileImage, relative, id);
    const image = fs.readFileSync(path.join(root, "calendar", relative));
    assert.deepEqual(jpegDimensions(image), [900, 900], id);
    const html = read(`calendar/events/${id}.html`);
    assert.ok(html.includes(`src="../${relative}"`), id);
    assert.ok(html.includes(`property="og:image" content="https://j-live.kr/calendar/${relative}"`), id);
  }
  assert.doesNotMatch(read("calendar/app.js"), /JLIVE_ARTIST_IMAGES\.preload\(/, "do not eagerly preload every artist image");
});
