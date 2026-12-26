"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const visibleText = html => html
  .replace(/<script[\s\S]*?<\/script>/gi, " ")
  .replace(/<style[\s\S]*?<\/style>/gi, " ")
  .replace(/<[^>]+>/g, " ")
  .replace(/&[^;]+;/g, " ")
  .replace(/[^가-힣A-Za-z0-9]+/g, " ")
  .toLowerCase()
  .trim();

function indexedFileFor(url) {
  const pathname = new URL(url).pathname.replace(/^\//, "");
  const candidates = pathname.endsWith("/")
    ? [path.join(pathname, "index.html")]
    : [`${pathname}.html`, path.join(pathname, "index.html"), pathname];
  return candidates
    .map(candidate => path.join(root, candidate))
    .find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
}

function shingles(text, size = 5) {
  const words = text.split(/\s+/).filter(Boolean);
  const values = new Set();
  for (let index = 0; index <= words.length - size; index += 1) values.add(words.slice(index, index + size).join(" "));
  return values;
}

function similarity(left, right) {
  let shared = 0;
  for (const value of left) if (right.has(value)) shared += 1;
  return shared / (left.size + right.size - shared);
}

test("keeps indexed event pages distinct and backed by documented editorial review", () => {
  const sitemap = read("sitemap.xml");
  const ids = [...sitemap.matchAll(/<loc>https:\/\/j-live\.kr\/calendar\/events\/([^<]+)<\/loc>/g)].map(match => decodeURIComponent(match[1]));
  assert.ok(ids.length > 0, "expected at least one indexable future event");
  const reviews = JSON.parse(read("calendar/data/page-reviews.json")).reviews;

  const documents = ids.map(id => {
    const text = visibleText(read(`calendar/events/${id}.html`));
    const review = reviews[id];
    assert.ok(review, `${id} is missing an editorial review`);
    assert.equal(review.quality, "approved", id);
    assert.equal(review.index, "approved", id);
    assert.ok(review.readerTasks.length, `${id} has no user task rationale`);
    assert.ok(review.specificValue.length, `${id} has no event-specific value rationale`);
    assert.ok(review.evidenceSources.length, `${id} has no editorial evidence links`);
    assert.match(text, /예매 조건·티켓 안내|이번 공연의 관전 포인트|공연 정보/, id);
    assert.doesNotMatch(text, /의 한국 공연입니다|입문용 추천 순서입니다|공식 YouTube 채널에서 최근 대표곡과 라이브 영상을 확인하세요/, id);
    assert.match(read(`calendar/events/${id}.html`), /\.\.\/guides\/standing-concert/ , `${id} must link to shared show-day guidance`);
    assert.doesNotMatch(text, /위 예매 분석과 공식 예매처 안내가 최종 기준입니다|최신 판매 상태와 관람 조건은 공식 예매처에서 다시 확인하세요/, id);
    return { id, values: shingles(text) };
  });

  for (let left = 0; left < documents.length; left += 1) {
    for (let right = left + 1; right < documents.length; right += 1) {
      const score = similarity(documents[left].values, documents[right].values);
      assert.ok(score < 0.45, `${documents[left].id} and ${documents[right].id} are too similar (${score.toFixed(3)})`);
    }
  }
});

test("keeps pending records out of the confirmed sitemap and generated pages", () => {
  const events = JSON.parse(read("calendar/data/events.json"));
  const sitemap = read("sitemap.xml");
  for (const event of events.filter(item => item.status === "pending")) {
    assert.doesNotMatch(sitemap, new RegExp(`/calendar/events/${event.id}(?:<|\\/)`));
    const pagePath = path.join(root, "calendar", "events", `${event.id}.html`);
    if (event.hostingStatus === "confirmed") {
      assert.equal(fs.existsSync(pagePath), true, `${event.id} needs a noindex pending guide`);
      const html = fs.readFileSync(pagePath, "utf8");
      assert.match(html, /<meta name="robots" content="noindex,follow"/);
      assert.doesNotMatch(html, /adsbygoogle|pagead2\.googlesyndication/);
    } else {
      assert.equal(fs.existsSync(pagePath), false, `${event.id} must not publish before hosting is confirmed`);
    }
  }
});

test("keeps every indexed venue guide actionable with source and freshness context", () => {
  const sitemap = read("sitemap.xml");
  const urls = [...sitemap.matchAll(/<loc>(https:\/\/j-live\.kr\/calendar\/guides\/venues\/[^<]+)<\/loc>/g)]
    .map(match => match[1])
    .filter(url => !url.endsWith("/venues/"));
  assert.equal(urls.length, 8, `expected 8 venue guides, found ${urls.length}`);

  for (const url of urls) {
    const file = indexedFileFor(url);
    const html = fs.readFileSync(file, "utf8");
    assert.match(html, /처음 가기 전에 먼저 정할 것/, url);
    assert.match(html, /공연별로 다시 확인할 것/, url);
    assert.match(html, /마지막 시설 확인/, url);
    assert.match(html, /출처와 확인일/, url);
  }
});

test("makes the standing guide actionable without inventing event rules", () => {
  const guide = read("calendar/guides/standing-concert.html");
  for (const required of [
    "예매 번호", "줄 집합 시각", "입장 시작 시각", "공연 시작 시각",
    "지각자 입장", "모바일 티켓", "실물·배송 티켓", "현장 수령",
    "짐·물·가방·카메라·재입장", "전날", "출발 전", "현장 도착", "입장 전", "공연 후",
    "킨텍스 제2전시장", "인스파이어 아레나", "장충체육관"
  ]) assert.match(guide, new RegExp(required));
  assert.doesNotMatch(guide, /venue 안내/);
});

test("keeps Inspire Arena luggage-storage guidance tied to official confirmation", () => {
  const html = read("calendar/guides/venues/inspire-arena.html");
  assert.doesNotMatch(html, /inquiry\.inspireresorts\.com/);
  assert.match(html, /공연 관객용 보관 서비스가 공지되지 않았다면/);
  assert.match(html, /공연 관객 수하물 보관 여부/);
  assert.match(html, /이용 대상, 크기 제한, 운영 시간·위치·요금/);
  assert.match(html, /답을 받기 전에는 보관할 수 없는 것으로 계획하세요/);
});

test("keeps the indexed artist directory explanatory rather than link-only", () => {
  const html = read("calendar/artists/index.html");
  assert.ok((html.match(/<h2\b/gi) || []).length >= 3, "artist directory needs explanatory sections");
  assert.match(html, /목록을 읽는 방법/);
  assert.match(html, /누구를 목록에 포함하나요/);
  assert.match(html, /데이터 기준일/);
  assert.doesNotMatch(html, /지난 내한 \d+회 기록/);
  assert.doesNotMatch(html, /pagead2\.googlesyndication\.com/);
});

test("keeps complete Event structured data after client rendering", () => {
  const sitemap = read("sitemap.xml");
  const sourceEvents = JSON.parse(read("calendar/data/events.json"));
  const ids = [...sitemap.matchAll(/<loc>https:\/\/j-live\.kr\/calendar\/events\/([^<]+)<\/loc>/g)].map(match => decodeURIComponent(match[1]));
  for (const id of ids) {
    const html = read(`calendar/events/${id}.html`);
    const encoded = (html.match(/id="eventStructuredData">([\s\S]*?)<\/script>/) || [])[1];
    assert.ok(encoded, `${id} is missing Event JSON-LD`);
    const event = JSON.parse(encoded);
    for (const field of ["description", "startDate", "offers"]) {
      assert.ok(event[field], `${id} is missing ${field}`);
    }
    const sourceRecord = sourceEvents.find(item => item.id === id);
    const endTimeVerification = sourceRecord?.verification?.endTime;
    const hasVerifiedEndTime = Boolean(sourceRecord?.endTime && endTimeVerification?.status === "confirmed" && Array.isArray(endTimeVerification.sources) && endTimeVerification.sources.length);
    assert.equal(Object.hasOwn(event, "endDate"), hasVerifiedEndTime, `${id} must not publish an unverified or default endDate`);
    if (event.image) {
      assert.doesNotMatch(event.image.join(" "), /j-live-(?:social-card|app-logo)\.png/, `${id} must use an event/artist image, not a brand mark`);
    } else {
      assert.doesNotMatch(html, /<img id="eventPhoto"|<meta property="og:image"/, `${id} has no supported image source and must omit image markup`);
    }
    if (sourceRecord.organizer?.name && sourceRecord.organizer?.url) {
      assert.equal(event.organizer?.name, sourceRecord.organizer.name, `${id} organizer name must match verified source data`);
      assert.equal(event.organizer?.url, sourceRecord.organizer.url, `${id} organizer URL must match verified source data`);
    } else {
      assert.equal(event.organizer, undefined, `${id} must not mislabel the ticket vendor as organizer`);
    }
    for (const field of ["url", "validFrom", "priceCurrency", "price"]) {
      assert.ok(event.offers[field] || event.offers[field] === 0, `${id} is missing offers.${field}`);
    }
  }
  const client = read("calendar/event.js");
  assert.match(client, /serverEventId === event\.id && existingScript\?\.textContent\.trim\(\)/);
});

test("keeps rendered event facts aligned with Event structured data", () => {
  const events = JSON.parse(read("calendar/data/events.json"));
  const sitemap = read("sitemap.xml");
  const indexedIds = new Set([...sitemap.matchAll(/<loc>https:\/\/j-live\.kr\/calendar\/events\/([^<]+)<\/loc>/g)]
    .map(match => decodeURIComponent(match[1])));
  const statusBySource = {
    cancelled: "https://schema.org/EventCancelled",
    postponed: "https://schema.org/EventPostponed",
    rescheduled: "https://schema.org/EventRescheduled"
  };

  for (const source of events.filter(event => indexedIds.has(event.id))) {
    const html = read(`calendar/events/${source.id}.html`);
    const encoded = (html.match(/id="eventStructuredData">([\s\S]*?)<\/script>/) || [])[1];
    const schema = JSON.parse(encoded);
    const expectedStatus = statusBySource[source.status] || "https://schema.org/EventScheduled";

    assert.match(schema.startDate, new RegExp(`^${source.concertDate}`), `${source.id} has a different structured date`);
    assert.equal(schema.location.name, source.venue, `${source.id} has a different structured venue`);
    assert.equal(schema.eventStatus, expectedStatus, `${source.id} has a different structured status`);
    assert.equal(schema.offers.price, source.price, `${source.id} has a different structured price`);
    assert.match(html, new RegExp(source.venue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `${source.id} does not render its venue`);
    const [year, month, day] = source.concertDate.split("-");
    assert.match(html, new RegExp(`${year}년 ${Number(month)}월 ${Number(day)}일`), `${source.id} does not render its concert date`);
  }
});

test("keeps indexed events free of unfinished-state copy", () => {
  const sitemap = read("sitemap.xml");
  const ids = [...sitemap.matchAll(/<loc>https:\/\/j-live\.kr\/calendar\/events\/([^<]+)<\/loc>/g)].map(match => decodeURIComponent(match[1]));
  for (const id of ids) {
    const html = read(`calendar/events/${id}.html`);
    assert.doesNotMatch(html, /공연 정보를 불러오는 중|승인 후 사이드 광고|광고 영역입니다/, id);
    assert.match(html, /<!-- ADSENSE_SLOT_TOP -->/, id);
    assert.match(html, /<!-- ADSENSE_SLOT_INLINE -->/, id);
    assert.match(html, /<!-- ADSENSE_SLOT_SIDE -->/, id);
  }
});

test("keeps noindex pages free of AdSense code", () => {
  const violations = [];
  const visit = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.name.endsWith(".html")) {
        const html = fs.readFileSync(file, "utf8");
        if (/name="robots"[^>]*noindex/i.test(html) && /pagead2\.googlesyndication\.com/i.test(html)) violations.push(path.relative(root, file));
      }
    }
  };
  visit(path.join(root, "calendar"));
  assert.deepEqual(violations, []);
});

test("keeps advertising limited to indexed content pages", () => {
  const sitemap = read("sitemap.xml");
  const indexedFiles = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(match => indexedFileFor(match[1]))
    .filter(Boolean)
    .map(file => path.resolve(file)));
  const violations = [];
  const visit = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.name.endsWith(".html")) {
        const html = fs.readFileSync(file, "utf8");
        if (/pagead2\.googlesyndication\.com/i.test(html) && !indexedFiles.has(path.resolve(file))) {
          violations.push(path.relative(root, file));
        }
      }
    }
  };
  visit(path.join(root, "calendar"));
  assert.deepEqual(violations, []);
});

test("keeps editorial trust pages free of advertising code", () => {
  for (const page of ["calendar/about.html", "calendar/guides/verification.html"]) {
    assert.doesNotMatch(read(page), /pagead2\.googlesyndication\.com/, page);
  }
  const about = read("calendar/about.html");
  assert.match(about, /<h2>운영자 소개<\/h2>/);
  assert.doesNotMatch(about, /<h2>운영자 여일육을 소개합니다<\/h2>/);
  assert.match(about, /광고와 편집은 분리합니다/);
  assert.match(about, /정보 수정 요청/);
  assert.match(about, /소개 페이지 마지막 수정/);
});

test("publishes the required ads.txt record and Google privacy disclosures", () => {
  assert.equal(read("ads.txt").trim(), "google.com, pub-3081918168688274, DIRECT, f08c47fec0942fa0");
  const privacy = read("calendar/privacy.html");
  assert.match(privacy, /policies\.google\.com\/technologies\/partner-sites/);
  assert.match(privacy, /adssettings\.google\.com/);
  assert.match(privacy, /tools\.google\.com\/dlpage\/gaoptout/);
  assert.match(privacy, /쿠키/);
  assert.match(privacy, /웹 비콘/);
  assert.match(privacy, /IP 주소/);
  assert.match(privacy, /최대 1년 이내 삭제를 목표로 관리/);
  assert.match(privacy, /자동 보관·삭제 기능은 현재 구현되어 있지 않습니다/);
  assert.doesNotMatch(privacy, /FormSubmit은 제출 기록을 최대 30일/);
  const alertsWorker = read("alerts-worker/src/index.mjs");
  assert.match(alertsWorker, /DELETE FROM subscriptions WHERE verified_at IS NULL AND created_at < \?1/);
  assert.match(alertsWorker, /DELETE FROM signup_attempts WHERE created_at < \?1/);
  assert.match(alertsWorker, /https:\/\/api\.resend\.com\/emails/);
  for (const page of ["calendar/contact.html", "calendar/corrections.html"]) {
    assert.match(read(page), /name="privacy_consent" value="동의함" required/, page);
  }
});

test("keeps the AdSense loader separate from display ad units", () => {
  const pages = ["calendar/index.html", ...fs.readdirSync(path.join(root, "calendar", "events")).filter(file => file.endsWith(".html")).map(file => `calendar/events/${file}`)];
  for (const page of pages) {
    const html = read(page);
    assert.doesNotMatch(html, /<ins[^>]+adsbygoogle/i, page);
    assert.doesNotMatch(html, /data-ad-slot=/i, page);
  }
  assert.doesNotMatch(read("calendar/index.html"), /pagead2\.googlesyndication\.com/);
  assert.doesNotMatch(read("calendar/guides/venues/index.html"), /pagead2\.googlesyndication\.com/);
});

test("reserves image space on every indexed page", () => {
  const sitemap = read("sitemap.xml");
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);

  for (const url of urls) {
    const file = indexedFileFor(url);
    assert.ok(file, `missing indexed file for ${url}`);
    const html = fs.readFileSync(file, "utf8");
    for (const match of html.matchAll(/<img\b([^>]*)>/gi)) {
      assert.match(match[1], /\bwidth="\d+"/i, `${url} image is missing width`);
      assert.match(match[1], /\bheight="\d+"/i, `${url} image is missing height`);
      assert.match(match[1], /\balt="[^"]+"/i, `${url} image is missing meaningful alt text`);
    }
  }
});

test("keeps every indexed page complete and canonical", () => {
  const sitemap = read("sitemap.xml");
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  const titles = new Set();
  const descriptions = new Set();

  for (const url of urls) {
    const file = indexedFileFor(url);
    assert.ok(file, `missing indexed file for ${url}`);
    const html = fs.readFileSync(file, "utf8");
    const title = (html.match(/<title>([^<]+)<\/title>/i) || [])[1];
    const description = (html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i) || [])[1];
    const canonical = (html.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i) || [])[1];

    assert.ok(title && !titles.has(title), `${url} has a missing or duplicate title`);
    assert.ok(description && !descriptions.has(description), `${url} has a missing or duplicate description`);
    assert.equal(canonical, url, `${url} has a mismatched canonical`);
    assert.equal((html.match(/<h1\b/gi) || []).length, 1, `${url} must have exactly one h1`);
    assert.doesNotMatch(html, /name="robots"[^>]+content="[^"]*noindex/i, `${url} is noindex but listed in the sitemap`);
    assert.doesNotMatch(html, /공연 정보를 불러오는 중|승인 후 사이드 광고|광고 영역입니다|Lorem ipsum|\bTODO\b/i, `${url} contains unfinished-state copy`);
    for (const match of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
      assert.doesNotThrow(() => JSON.parse(match[1]), `${url} has invalid JSON-LD`);
    }
    titles.add(title);
    descriptions.add(description);
  }
});

test("keeps every public HTML page either curated in the sitemap or explicitly noindex", () => {
  const sitemap = read("sitemap.xml");
  const indexedPaths = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname.replace(/\/$/, "")));
  const violations = [];
  const visit = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (["minimal-preview", "palette-preview"].includes(entry.name)) continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.name.endsWith(".html")) {
        const relative = path.relative(root, file).replace(/\\/g, "/");
        let pathname = `/${relative.replace(/\/index\.html$/, "/").replace(/\.html$/, "").replace(/\/$/, "")}`;
        if (pathname === "/calendar/index") pathname = "/calendar";
        const html = fs.readFileSync(file, "utf8");
        const noindex = /name="robots"[^>]+content="[^"]*noindex/i.test(html);
        const redirect = /<meta[^>]+http-equiv="refresh"/i.test(html);
        if (!indexedPaths.has(pathname) && !noindex && !redirect) violations.push(relative);
      }
    }
  };
  visit(path.join(root, "calendar"));
  assert.deepEqual(violations, []);
});

test("publishes complete social previews and omits unsupported artist images", () => {
  const sitemap = read("sitemap.xml");
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  const meta = (html, key) => (html.match(new RegExp(`<meta[^>]+(?:property|name)="${key}"[^>]+content="([^"]+)"`, "i")) || [])[1];

  for (const url of urls) {
    const file = indexedFileFor(url);
    const html = fs.readFileSync(file, "utf8");
    assert.ok(meta(html, "og:title"), `${url} is missing og:title`);
    assert.ok(meta(html, "og:description"), `${url} is missing og:description`);
    assert.equal(meta(html, "og:url"), url, `${url} has a mismatched og:url`);
    const image = meta(html, "og:image");
    if (image) {
      assert.match(image, /^https:\/\//, `${url} needs an absolute og:image`);
      assert.ok(meta(html, "og:image:alt"), `${url} is missing og:image:alt`);
    } else {
      assert.match(url, /\/calendar\/(?:events|artists)\//, `${url} should have a social image`);
      assert.doesNotMatch(html, /<meta property="og:image"[^>]+j-live-(?:social-card|app-logo)\.png|<img id="eventPhoto"[^>]+j-live-(?:social-card|app-logo)\.png/);
      assert.doesNotMatch(html, /<img id="eventPhoto"/);
    }
    assert.equal(meta(html, "twitter:card"), image ? "summary_large_image" : "summary", `${url} has an inconsistent Twitter card`);
  }

  const socialCard = fs.readFileSync(path.join(root, "calendar", "assets", "brand", "j-live-social-card.png"));
  assert.equal(socialCard.readUInt32BE(16), 1200);
  assert.equal(socialCard.readUInt32BE(20), 630);
});

test("keeps the shared app icon lightweight and correctly declared", () => {
  const icon = fs.readFileSync(path.join(root, "calendar", "assets", "brand", "j-live-app-logo.png"));
  assert.equal(icon.readUInt32BE(16), 512);
  assert.equal(icon.readUInt32BE(20), 512);
  assert.ok(icon.length < 250 * 1024, `app icon is too heavy at ${icon.length} bytes`);
  const manifest = JSON.parse(read("calendar/manifest.webmanifest"));
  assert.equal(manifest.icons[0].sizes, "512x512");
});

test("uses local artist images and omits unavailable profile images without branded substitution", () => {
  const site = read("calendar/site.js");
  const event = read("calendar/event.js");
  const app = read("calendar/app.js");
  assert.doesNotMatch(site, /unavatar\.io/);
  assert.doesNotMatch(site + event + app, /fallbackUrl|remoteUrl|J-LIVE 기본 공연 이미지/);
  assert.match(event, /const staticPhoto = photo\.getAttribute\("src"\)/);
  assert.match(event, /if \(photo\) \{/);
  assert.match(event, /photo\.hidden = !photoUrl/);
  assert.match(app, /myShowsFeatureImage\.hidden = !photoUrl/);
  assert.match(app, /image\.remove\(\)/);
  const events = JSON.parse(read("calendar/data/events.json"));
  for (const event of events.filter(item => item.status === "confirmed")) {
    assert.doesNotMatch(event.youtubeProfileImage || "", /^https?:\/\//i, `${event.id} must cache its profile image locally`);
  }
});

test("keeps confirmed concert evidence direct, secure, and non-aggregated", () => {
  const events = JSON.parse(read("calendar/data/events.json")).filter(event => event.status === "confirmed");
  const discoveryOnlyDomains = new Set([
    "namu.wiki", "www.namu.wiki", "blog.naver.com", "cafe.naver.com",
    "reddit.com", "www.reddit.com", "setlist.fm", "www.setlist.fm",
    "songkick.com", "www.songkick.com", "bandsintown.com", "www.bandsintown.com",
    "ticketjam.jp", "www.ticketjam.jp"
  ]);

  for (const event of events) {
    assert.match(event.verifiedAt || "", /^\d{4}-\d{2}-\d{2}$/, `${event.id} needs a verification date`);
    assert.match(event.vendorUrl || "", /^https:\/\//, `${event.id} needs a secure official ticket URL`);
    assert.ok(Array.isArray(event.sources) && event.sources.length > 0, `${event.id} needs official sources`);
    const sourceUrls = event.sources.map(source => typeof source === "object" ? source.url : source);
    assert.equal(new Set(sourceUrls).size, sourceUrls.length, `${event.id} has duplicate sources`);

    for (const source of event.sources) {
      const sourceUrl = typeof source === "object" ? source.url : source;
      const url = new URL(sourceUrl);
      assert.equal(url.protocol, "https:", `${event.id} has an insecure source: ${sourceUrl}`);
      assert.ok(!discoveryOnlyDomains.has(url.hostname), `${event.id} uses a discovery-only source: ${sourceUrl}`);
      assert.doesNotMatch(url.pathname, /\/search(?:\/|$)/i, `${event.id} links to search results: ${sourceUrl}`);
    }

    assert.equal(event.songs?.length, 3, `${event.id} needs exactly three representative songs`);
    for (const [, , songUrl] of event.songs) {
      const url = new URL(songUrl);
      assert.ok(["youtube.com", "www.youtube.com"].includes(url.hostname), `${event.id} song must use YouTube`);
      assert.equal(url.pathname, "/watch", `${event.id} song must use a direct watch URL`);
      assert.ok(url.searchParams.get("v"), `${event.id} song URL needs a video id`);
    }
  }
});

test("keeps indexable concerts within two weeks freshly reverified", () => {
  const todayKey = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
  const today = new Date(`${todayKey}T00:00:00Z`);
  const indexedIds = new Set([...read("sitemap.xml").matchAll(/<loc>https:\/\/j-live\.kr\/calendar\/events\/([^<]+)<\/loc>/g)].map(match => decodeURIComponent(match[1])));
  const events = JSON.parse(read("calendar/data/events.json")).filter(event => event.status === "confirmed" && indexedIds.has(event.id));

  for (const event of events) {
    const concert = new Date(`${event.concertDate}T00:00:00Z`);
    const daysUntil = Math.floor((concert - today) / 86400000);
    if (daysUntil < 0 || daysUntil > 14) continue;
    const verified = new Date(`${event.verifiedAt}T00:00:00Z`);
    const age = Math.floor((today - verified) / 86400000);
    assert.ok(age <= 7, `${event.id} is ${daysUntil} days away but was last verified ${age} days ago`);
  }
});

test("labels the homepage search and attendance inputs", () => {
  const homepage = read("calendar/index.html");
  assert.match(homepage, /id="artistSearch"[^>]+aria-label="아티스트, 공연장 또는 공연 날짜 검색"/);
  assert.match(homepage, /id="artistSearchReset"[^>]+hidden/);
  assert.match(homepage, /name="unitPrice"[^>]+aria-label="티켓 1매 가격"/);
  assert.match(homepage, /name="quantity"[^>]+aria-label="티켓 매수"/);
});

test("keeps every public upcoming show and its detail link in initial homepage HTML", () => {
  const homepage = read("calendar/index.html");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const events = JSON.parse(read("calendar/data/events.json")).filter(event => (
    (event.status === "confirmed" || (event.status === "pending" && event.hostingStatus === "confirmed"))
    && event.ticketingStatus !== "conflict"
    && event.verification?.ticketing?.status !== "conflict"
    && event.concertDate >= today
  ));
  const years = require("./generate-seo-pages").homepageMeta(today, events).headingYear;
  assert.ok(homepage.includes(`${years} J-POP 내한 공연·티켓팅 일정`));
  assert.match(homepage, /id="homeScheduleList"/);
  assert.match(homepage, /data-home-view="concert"[^>]+aria-pressed="true"/);
  assert.match(homepage, /data-home-view="ticket"[^>]+aria-pressed="false"/);
  assert.match(homepage, /예매 오픈 예정도 보기/);
  for (const event of events) assert.match(homepage, new RegExp(`href="\\.\\/events\\/${event.id}"`), `${event.id} is missing from initial homepage HTML`);
});

test("uses accessible home schedule controls and replaces the static list after JavaScript loads", () => {
  const homepage = read("calendar/index.html");
  const app = read("calendar/app.js");
  const styles = read("calendar/styles.css");
  assert.match(homepage, /role="group" aria-label="목록 기준 선택"/);
  assert.match(homepage, /id="homeScheduleStatus" aria-live="polite"/);
  assert.match(styles, /\.home-schedule-switch button \{ min-height:44px;/);
  assert.match(app, /homeScheduleList\.innerHTML = ticketMonths\.size \?/);
  assert.match(app, /homeMonthNavigation\(\[\.\.\.ticketMonths\.keys\(\)\], "ticket"\)/);
  assert.match(app, /homeTicketFallback\) homeTicketFallback\.hidden = true/);
  assert.match(app, /artistSearchReset\?\.addEventListener\("click"/);
  assert.match(app, /homeScheduleStateKey/);
  assert.match(app, /공연 일정을 불러오는 중입니다/);
  assert.match(app, /schedulesReady = true;\s*restoreHomeScheduleState\(\);\s*openHomeScheduleFromHash\(\);\s*renderArtistSearch\(\);/);
  assert.match(app, /history\.replaceState\(\{ \.\.\.\(history\.state \|\| \{\}\), homeSchedule: state \}, ""\)/);
  assert.match(app, /closeArtistSearch\(false\);\s*saveHomeScheduleState\(\);\s*selectSchedule\(schedule, "concert", schedule\.concertDate, true, button\);/);
  assert.match(app, /location\.assign\(link\.href\)/);
  assert.match(app, /window\.addEventListener\("pagehide", saveHomeScheduleState\)/);
  assert.match(app, /window\.addEventListener\("pageshow", event => \{\s*if \(!event\.persisted\) return;\s*restoreHomeScheduleState\(\);\s*renderArtistSearch\(\);\s*renderHomeSchedule\(\);/);
});

test("presents audience figures as scoped J-LIVE records, not a universal ranking", () => {
  const homepage = read("calendar/index.html");
  const app = read("calendar/app.js");
  assert.match(homepage, /J-LIVE 공식 발표 관객 수 기록/);
  assert.match(homepage, /전체 내한 공연의 순위가 아닙니다/);
  assert.match(homepage, /단일 회차·양일 합산·투어 전체 범위/);
  assert.doesNotMatch(homepage, /관객 수 TOP 1/);
  assert.doesNotMatch(app, /\.slice\(0, 1\)/);
  assert.match(app, /공식 발표 근거/);
  assert.match(app, /attendanceSourceType !== "press" \|\| schedule\.attendancePublisher/);
});

test("event details link to venue guidance instead of repeating generic venue summaries", () => {
  const sitemap = read("sitemap.xml");
  const ids = [...sitemap.matchAll(/<loc>https:\/\/j-live\.kr\/calendar\/events\/([^<]+)<\/loc>/g)]
    .map(match => decodeURIComponent(match[1]));
  assert.ok(ids.length > 0);
  for (const id of ids) {
    const html = read(`calendar/events/${id}.html`);
    assert.match(html, /id="venueGuideSection"/, id);
    assert.match(html, /href="\.\.\/guides\/venues\//, id);
    assert.doesNotMatch(html, /id="venueGuide"/, id);
  }
});

test("keeps generic Takuya Kimura listening copy off the event detail", () => {
  const html = read("calendar/events/takuya-kimura-2026-09-26.html");
  const artistPage = read("calendar/artists/takuya-kimura.html");
  assert.doesNotMatch(html, /J-LIVE ORIGINAL|솔로 무대는 오랜 활동 경력을 현재의 팝 공연 문법/);
  assert.doesNotMatch(html + artistPage, /음악, 드라마, 영화와 무대를 넘나들며 긴 시간 대중적 영향력/);
  assert.match(html, /공연 조건·티켓 안내|예매 조건·티켓 안내/);
  assert.match(html, /관련 곡 영상/);
  assert.doesNotMatch(html, /EDITORIAL NOTE|주관적 편집 해석|음악에서 살펴볼 점/);
  const guidedPage = read("calendar/events/omoinotake-2026-10-17.html");
  assert.match(guidedPage, /주관적 편집 해석이며 공식 발표나 공연 세트리스트를 뜻하지 않습니다/);
  assert.match(html, /Takuya Kimura 아티스트 정보/);
});

test("keeps generated event pages free of filler and links shared show-day guidance", () => {
  const directory = path.join(root, "calendar", "events");
  const pages = fs.readdirSync(directory).filter(file => file.endsWith(".html"));
  assert.ok(pages.length > 0);
  for (const file of pages) {
    const html = fs.readFileSync(path.join(directory, file), "utf8");
    assert.doesNotMatch(html, /의 한국 공연입니다|입문용 추천 순서입니다|최근 대표곡과 라이브 영상을 확인하세요/, file);
    assert.doesNotMatch(html, /공연별 본인 확인·티켓 수령 조건은 위 예매 분석|최신 판매 상태와 관람 조건은 공식 예매처에서 다시 확인/, file);
    assert.match(html, /\.\.\/guides\/standing-concert/, `${file} needs a shared practical guide link`);
    assert.doesNotMatch(html, /공연 당일 공통 준비/, `${file} should link the shared checklist without repeating its own section`);
    assert.doesNotMatch(html, /<em>\s*<\/em>/, `${file} has an empty song recommendation`);
  }
});

test("source-links published artist bios and distinguishes editorial listening notes from official facts", () => {
  const window = {};
  vm.runInNewContext(read("calendar/content.js"), { window });
  const legacyBios = Object.values(window.JLIVE_CONTENT.artists || {});
  const sitemap = read("sitemap.xml");
  const artistUrls = [...sitemap.matchAll(/<loc>(https:\/\/j-live\.kr\/calendar\/artists\/[^<]+)<\/loc>/g)]
    .map(match => match[1])
    .filter(url => !url.endsWith("/artists/"));
  assert.ok(artistUrls.length > 0);

  for (const url of artistUrls) {
    const html = fs.readFileSync(indexedFileFor(url), "utf8");
    const hero = html.match(/<section class="artist-profile-hero">[\s\S]*?<\/section>/)?.[0] || "";
    if (/<p>/.test(hero)) {
      assert.match(hero, /class="artist-profile-source"[\s\S]*?https:\/\//, url);
      assert.match(hero, /공식 프로필 확인 2026-09-25/, url);
    }
    for (const unsupportedBio of legacyBios) assert.doesNotMatch(html, new RegExp(unsupportedBio.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), url);
  }

  const eventDirectory = path.join(root, "calendar", "events");
  for (const file of fs.readdirSync(eventDirectory).filter(name => name.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(eventDirectory, file), "utf8");
    if (/id="artistIntro"/.test(html)) {
      assert.match(html, /아티스트 공식 프로필/, file);
      assert.match(html, /공식 프로필 확인 2026-09-25/, file);
    }
    if (/section class="editorial-section deep-guide">[\s\S]*?EDITORIAL NOTE/.test(html)) assert.match(html, /주관적 편집 해석이며 공식 발표나 공연 세트리스트를 뜻하지 않습니다/, file);
    assert.doesNotMatch(html, /공식 대표곡 영상|대표곡 3개/ , file);
  }
});

test("omits a redundant single-date module while preserving multi-date series navigation", () => {
  const singleDate = read("calendar/events/regallily-2026-11-07.html");
  const multiDate = read("calendar/events/kento-nakajima-2026-10-03.html");
  assert.doesNotMatch(singleDate, /class="editorial-section series-section"/);
  assert.match(multiDate, /class="editorial-section series-section"/);
  assert.match(multiDate, /2026년 10월 4일\(일\) 오후 4:00/);
  assert.match(multiDate, /총 120분/);
  assert.match(multiDate, /공연장·관람 준비/);
  assert.match(multiDate, /예매·입장 준비 체크리스트 보기/);
});

test("keeps the hero search accessible without the removed explanatory copy", () => {
  const homepage = read("calendar/index.html");
  const hero = homepage.slice(homepage.indexOf('<section class="hero"'), homepage.indexOf("</section>", homepage.indexOf('<section class="hero"')));
  assert.match(hero, /<label for="artistSearch">아티스트·공연장·날짜로 검색<\/label>/);
  assert.match(hero, /<input id="artistSearch" type="search" aria-label="아티스트, 공연장 또는 공연 날짜 검색"/);
  assert.doesNotMatch(hero, /artistSearchHelp|한글·영문·일문 아티스트 별칭/);
  assert.match(hero, /2026-10-03/);
  assert.doesNotMatch(homepage.slice(homepage.indexOf('<section class="calendar-area"'), homepage.indexOf("</section>", homepage.indexOf('<section class="calendar-area"'))), /id="artistSearch"/);
});

test("keeps the verification standard available from the homepage footer without promoting the founder story", () => {
  const homepage = read("calendar/index.html");
  assert.doesNotMatch(homepage, /<section class="home-editorial-trust"/);
  assert.doesNotMatch(homepage, /J-LIVE를 만든 이야기 읽기/);
  assert.doesNotMatch(homepage, /J-LIVE를 만든 이유/);
  assert.match(homepage, /<footer class="site-footer">[\s\S]*href="\.\/guides\/verification"[\s\S]*편집·검증 기준/);
});

test("publishes a qualified first-hand story without invented experience claims", () => {
  const story = read("calendar/stories/why-j-live.html");
  assert.match(story, /2024년 4월 19일|2024\.04\.19/);
  assert.match(story, /2026년에는 6월 20일과 21일/);
  assert.match(story, /2024년 12월 14일 고척스카이돔/);
  assert.match(story, /정확한 좌석 번호와 층별 이동 시간을 별도로 기록하지 않았기 때문에/);
  assert.match(story, /기억하지 못하는 것은 그럴듯하게 채우지 않습니다/);
  assert.match(story, /"@type":"Article"/);
  assert.match(story, /"name":"여일육"/);
  assert.doesNotMatch(story, /pagead2\.googlesyndication\.com/);
  assert.match(read("sitemap.xml"), /<loc>https:\/\/j-live\.kr\/calendar\/stories\/why-j-live<\/loc>/);
});

test("keeps the fan-club directory decision-oriented and ad-free", () => {
  const page = read("calendar/fanclubs/index.html");
  assert.match(page, /한국 팬은 회비보다 가입 목적을 먼저 봐야 합니다/);
  assert.match(page, /해외 가입 경로가 확인된 6개 멤버십/);
  assert.match(page, /해외 가입 지원.*한국 공연 선예매 보장이 아니라/s);
  assert.match(page, /월간 440엔을 12개월 유지하면 단순 합계는 5,280엔/);
  assert.match(page, /한국에서 실제 결제를 완료해 모든 멤버십의 가입 과정을 시험한 자료는 아닙니다/);
  assert.match(page, /여일육 조사·편집/);
  assert.match(page, /가격·가입 조건 마지막 확인: 2026년 8월 5일/);
  assert.match(page, /비교 해설 마지막 수정: 2026년 8월 15일/);
  assert.match(page, /"@type":"Article"/);
  assert.doesNotMatch(page, /pagead2\.googlesyndication\.com/);
});

test("keeps the original data report substantial, transparent, and connected", () => {
  const report = read("calendar/reports/2026-jpop-live.html");
  assert.ok(visibleText(report).split(/\s+/).length >= 500, "annual report is too thin");
  assert.match(report, /공연 시리즈/);
  assert.match(report, /같은 아티스트·공연장·예매 페이지/);
  assert.match(report, /중앙값은 각 시리즈에서 확인된 권종 중 가장 낮은 원화 액면가 1개씩/);
  assert.match(report, /전체 44개 시리즈 원자료 표 보기/);
  assert.match(report, /전체 페스티벌 라인업 집계가 아닙니다/);
  assert.match(report, /한계와 수정 원칙/);
  assert.match(report, /rel="author">여일육 작성·분석/);
  assert.match(report, /"@type":"Dataset"/);
  assert.match(report, /href="\.\.\/styles\.css\?v=20260825conversion1"/);
  assert.match(report, /href="\.\.\/events\//);
  assert.doesNotMatch(report, /href="\.\.\/\.\.\//);
  assert.doesNotMatch(report, /pagead2\.googlesyndication\.com/);
  assert.match(read("calendar/index.html"), /href="\.\/reports\/2026-jpop-live"/);
  assert.match(read("sitemap.xml"), /<loc>https:\/\/j-live\.kr\/calendar\/reports\/2026-jpop-live<\/loc>/);
});

test("uses verified venue dates instead of build dates in the sitemap", () => {
  const sitemap = read("sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/j-live\.kr\/calendar\/guides\/venues\/kspo-dome<\/loc><lastmod>2026-09-24<\/lastmod>/);
  assert.match(sitemap, /<loc>https:\/\/j-live\.kr\/calendar\/guides\/venues\/inspire-arena<\/loc><lastmod>2026-09-24<\/lastmod>/);
});

test("keeps empty personal records out of the initial homepage document", () => {
  const homepage = read("calendar/index.html");
  const app = read("calendar/app.js");
  assert.match(homepage, /<template id="personalToolsTemplate">/);
  assert.match(homepage, /id="myShows"/);
  assert.match(app, /personalToolsTemplate\.replaceWith\(personalToolsTemplate\.content\.cloneNode\(true\)\)/);
});
