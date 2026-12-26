"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const {
  annualScheduleHtml, artistIndexHtml, artistPageHtml, artistSlug, buildUpdateHistory,
  repairWeeklySnapshotNavigation, snapshotEvents, updatesPageHtml, weeklyArchiveHtml, weeklyPageHtml
} = require("./discovery-pages");
const visitor = require("../calendar/visitor-utils");

const root = path.resolve(__dirname, "..");
const calendar = path.join(root, "calendar");
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });
const mojibakePattern = /\uFFFD|[\u0080-\u009F]|(?:Ã.|Â.|ì.|ë.|ê.){2,}/u;

function assertCleanText(text, filename) {
  if (mojibakePattern.test(text)) throw new Error(`Refusing to publish suspected mojibake from ${filename}`);
  return text.normalize("NFC");
}

function readUtf8(filename) {
  const text = assertCleanText(utf8Decoder.decode(fs.readFileSync(filename)), filename);
  return text.replace(/\r\n/g, "\n");
}

function writeUtf8(filename, text) {
  fs.writeFileSync(filename, Buffer.from(assertCleanText(text, filename), "utf8"));
}

function seoulDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
})[character]);

const fundingChoicesSnippet = `  <script async src="https://fundingchoicesmessages.google.com/i/pub-3081918168688274?ers=1"></script>
  <script>(function() {function signalGooglefcPresent() {if (!window.frames['googlefcPresent']) {if (document.body) {const iframe = document.createElement('iframe'); iframe.style = 'width:0;height:0;border:none;display:none;'; iframe.name = 'googlefcPresent'; document.body.appendChild(iframe);} else {setTimeout(signalGooglefcPresent, 0);}}}signalGooglefcPresent();})();</script>`;

function loadEditorial(filename) {
  const sandbox = { window: {} };
  vm.runInNewContext(readUtf8(filename), sandbox, { filename });
  return sandbox.window.JLIVE_CONTENT || { artists: {}, venues: {}, ticketTips: {}, eventGuides: {}, songGuides: {}, ticketGuides: {}, venueGuides: {} };
}

function seriesKey(event) {
  return [event.artist, event.venue, event.vendorUrl || event.vendor || ""].join("\u0000");
}

function buildSeries(events, today) {
  const groups = new Map();
  for (const event of events) {
    const key = seriesKey(event);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }
  const primaryById = new Map();
  const groupById = new Map();
  for (const group of groups.values()) {
    group.sort((a, b) => a.concertDate.localeCompare(b.concertDate) || (a.time || "").localeCompare(b.time || ""));
    const primary = group.find(event => event.concertDate >= today) || group[group.length - 1];
    for (const event of group) {
      primaryById.set(event.id, primary);
      groupById.set(event.id, group);
    }
  }
  return { groups, primaryById, groupById };
}

function humanDate(value, time = "") {
  if (!value) return "미정";
  const [year, month, day] = value.split("-").map(Number);
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][new Date(year, month - 1, day).getDay()];
  return `${year}년 ${month}월 ${day}일(${weekday})${time ? ` ${time}` : ""}`;
}

function isHostingConfirmedPending(event) {
  return event.status === "pending" && event.hostingStatus === "confirmed";
}

function isPublicEvent(event) {
  return ["confirmed", "cancelled", "postponed"].includes(event.status)
    || isHostingConfirmedPending(event);
}

const EVENT_FACT_FRESHNESS_DAYS = 30;

function isFreshDate(value, today, maxDays = EVENT_FACT_FRESHNESS_DAYS) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ""))) return false;
  const toUtc = value => Date.UTC(...value.split("-").map((part, index) => index === 1 ? Number(part) - 1 : Number(part)));
  const age = Math.floor((toUtc(today) - toUtc(value)) / 86400000);
  return age >= 0 && age <= maxDays;
}

function isFreshlyVerified(event, today, maxDays = EVENT_FACT_FRESHNESS_DAYS) {
  return isFreshDate(event.verifiedAt, today, maxDays);
}

function areReviewedEventFactsFresh(event, today) {
  const scheduleDate = event.scheduleVerifiedAt || event.verification?.concertDate?.verifiedAt || event.verifiedAt;
  if (!isFreshDate(scheduleDate, today)) return false;

  const hasPrice = (Array.isArray(event.seatPrices) && event.seatPrices.length > 0) || event.price != null;
  if (hasPrice) {
    const price = event.verification?.price;
    const priceDate = event.priceVerifiedAt || price?.verifiedAt;
    if (price?.status !== "confirmed" || !isFreshDate(priceDate, today)) return false;
  }

  for (const key of ["ticketDate", "presaleDate"]) {
    if (!event[key]) continue;
    const fact = event.verification?.[key];
    if (fact?.status !== "confirmed" || !isFreshDate(fact.verifiedAt, today)) return false;
  }

  if (["in_stock", "sold_out"].includes(event.ticketAvailability)) {
    const availabilityDate = visitor.verificationDates(event).availability;
    if (!isFreshDate(availabilityDate, today)) return false;
  }

  return true;
}

function ticketDateDisplay(event) {
  if (!event.ticketDate) return visitor.ticketStatus(event).label;
  if (!visitor.isVerifiedDate(event, "ticketDate")) return "예매 일정 미확인";
  return humanDate(event.ticketDate, event.ticketTime);
}

function buildInstant(today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(today || ""))) return new Date();
  const current = visitor.seoulDateParts();
  return today === current.date ? new Date() : new Date(`${today}T12:00:00+09:00`);
}

function isoDateTime(date, time) {
  if (!date) return "";
  const matched = String(time || "").match(/(오전|오후|낮)\s*(\d{1,2}):(\d{2})/);
  const twentyFourHour = String(time || "").match(/^(?:[01]?\d|2[0-3]):[0-5]\d$/);
  if (!matched && !twentyFourHour) return date;
  if (twentyFourHour) return `${date}T${twentyFourHour[0].padStart(5, "0")}:00+09:00`;
  let hour = Number(matched[2]);
  if (matched[1] === "오후" && hour < 12) hour += 12;
  if (matched[1] === "오전" && hour === 12) hour = 0;
  return `${date}T${String(hour).padStart(2, "0")}:${matched[3]}:00+09:00`;
}

function fileNameForChannel(channel) {
  return String(channel || "")
    .replace(/^@/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function artistImageInfo(event, siteUrl) {
  if (event.youtubeProfileImage && !/^https?:\/\//i.test(event.youtubeProfileImage)) {
    const relativePath = String(event.youtubeProfileImage).replace(/^\.\//, "");
    const assetPath = path.resolve(calendar, relativePath);
    const artistAssetRoot = path.join(calendar, "assets", "artists");
    if (assetPath.startsWith(`${artistAssetRoot}${path.sep}`) && fs.existsSync(assetPath)) {
      return { url: `${siteUrl}/calendar/${relativePath}` };
    }
  }
  const fileName = fileNameForChannel(event.youtubeChannel);
  return fileName && fs.existsSync(path.join(calendar, "assets", "artists", `${fileName}.jpg`))
    ? { url: `${siteUrl}/calendar/assets/artists/${fileName}.jpg` }
    : { url: "" };
}

function artistImageUrl(event, siteUrl) {
  return artistImageInfo(event, siteUrl).url;
}

function eventEndDate(event) {
  const verification = event.verification?.endTime;
  if (!event.endTime || verification?.status !== "confirmed" || !Array.isArray(verification.sources) || !verification.sources.length) return undefined;
  const endDate = isoDateTime(event.concertDate, event.endTime);
  return endDate.includes("T") ? endDate : undefined;
}

function seriesDatesMarkup(group, activeId) {
  return group.map(item => `<li${item.id === activeId ? ' class="active"' : ""}><a href="${encodeURIComponent(item.id)}">${escapeHtml(humanDate(item.concertDate, item.time))}</a></li>`).join("\n");
}

function presaleDisplay(event) {
  if (event.presaleDate) return visitor.isVerifiedDate(event, "presaleDate") ? humanDate(event.presaleDate, event.presaleTime) : "예매 일정 미확인";
  if (event.presaleStatus === "none") return "없음";
  if (event.presaleStatus === "checking" || event.ticketingStatus === "conflict" || event.verification?.ticketing?.status === "conflict") return "예매 일정 확인 중";
  if (event.ticketingStatus === "pending_announcement" || event.verification?.ticketing?.status === "pending_announcement") return "예매 일정 발표 대기";
  return "예매 일정 미확인";
}

function ticketAvailabilityDisplay(event, now) {
  const status = visitor.ticketAvailability(event, now);
  return `${status.label}${status.note ? ` · ${status.note}` : ""}`;
}

function youtubeVideoId(url) {
  try { return new URL(url).searchParams.get("v") || ""; } catch { return ""; }
}

function songsMarkup(event) {
  return (event.songs || []).slice(0, 3).map(song => {
    return `<a class="song" href="${escapeHtml(song[2])}" target="_blank" rel="noopener noreferrer"><span class="play">▶</span><span>${escapeHtml(song[0])}</span><em>YouTube 영상</em></a>`;
  }).join("\n");
}

function sourceLabel(source) {
  if (source && typeof source === "object") return source.label || source.url || "출처 URL";
  try {
    const host = new URL(source).hostname.replace(/^(www|m)\./i, "");
    return ({ "ticket.yes24.com": "YES24 예매 페이지", "ticket.melon.com": "멜론티켓 예매 페이지", "tickets.interpark.com": "NOL 티켓 공지", "ticketlink.co.kr": "티켓링크 예매 페이지", "youtube.com": "YouTube" })[host] || host;
  } catch {
    return String(source);
  }
}

function sourcesMarkup(event) {
  return (event.sources || []).map(source => {
    const url = typeof source === "object" ? source.url : source;
    return `<a class="source-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(sourceLabel(source))} ↗</a>`;
  }).join("\n");
}

function relatedEvents(event, events, today) {
  const seenArtists = new Set();
  return events
    .filter(item => item.status === "confirmed" && item.id !== event.id && item.artist !== event.artist && item.concertDate >= today)
    .map(item => ({
      item,
      score: (item.genre === event.genre ? 4 : 0)
        + (item.venue === event.venue ? 3 : 0)
        + (item.vendor === event.vendor ? 2 : 0)
        + (Math.abs(new Date(`${item.concertDate}T00:00:00`) - new Date(`${event.concertDate}T00:00:00`)) <= 30 * 86400000 ? 2 : 0)
    }))
    .sort((left, right) => right.score - left.score || left.item.concertDate.localeCompare(right.item.concertDate))
    .filter(({ item }) => !seenArtists.has(item.artist) && seenArtists.add(item.artist))
    .slice(0, 3)
    .map(({ item }) => item);
}

function relatedEventsMarkup(event, events, today) {
  return relatedEvents(event, events, today).map(item => `<a href="./events/${encodeURIComponent(item.id)}" data-related-event="${escapeHtml(item.id)}"><span>${escapeHtml(item.genre || "J-POP")}</span><strong>${escapeHtml(item.artist)}</strong><p>${escapeHtml(humanDate(item.concertDate, item.time))}</p><em>${escapeHtml(item.venue)}</em></a>`).join("\n");
}

function seriesComparisonMarkup(event, group = []) {
  if (group.length < 2) return "";
  const dates = group.map(item => `<tr><th scope="row">${escapeHtml(humanDate(item.concertDate))}</th><td>${escapeHtml(item.time || "시간 미확인")}</td></tr>`).join("");
  return `<div class="series-comparison"><h3>회차별 시작 시각</h3><div class="venue-table-wrap"><table class="venue-compare-table"><thead><tr><th scope="col">공연일</th><th scope="col">시작 시각</th></tr></thead><tbody>${dates}</tbody></table></div></div>`;
}

function eventTicketGuide(event, editorial, group = []) {
  return [event, ...group].map(item => editorial.eventTicketGuides?.[item.id])
    .find(guide => guide && (!guide.eventIds || guide.eventIds.includes(event.id)))
    || editorial.ticketGuides?.[event.artist];
}

function ticketGuideMarkup(event, editorial, group = []) {
  const guide = eventTicketGuide(event, editorial, group);
  const rows = [
    ["관람 등급", guide?.age],
    ["공연 형식·시간", guide?.performance],
    ["로비·입장 시각", guide?.entry],
    ["VIP·현장 행사", guide?.benefits],
    ["촬영·녹음", guide?.recording],
    ["시야·휠체어석", guide?.accessibility],
    ["공연장 이동", guide?.travel],
    ["짐·보관 안내", guide?.baggage],
    ["선예매·일반예매 조건", guide?.presale],
    ["할인·증빙 조건", guide?.discount],
    ["본인 확인·증빙 조건", guide?.identity],
    ["티켓 수령·모바일 티켓", guide?.ticket],
    ["매수·입장 제한", guide?.limits],
    ["반입·기타 유의사항", guide?.rules],
    ["취소표가 풀리는 방식", guide?.cancellation]
  ].filter(([, value]) => value);
  if (!rows.length && group.length < 2) return "";
  const evidence = (guide?.sources || []).filter(source => source.label && /^https:\/\//i.test(source.url || ""));
  return `<section class="editorial-section ticket-analysis">
              <div class="section-kicker">TICKETING DETAILS</div>
              <h2>예매 조건·티켓 안내</h2>
              <p class="content-note">확인된 공연별 조건입니다. 가격은 공연 정보 요약에서 확인할 수 있습니다. · 마지막 확인 ${escapeHtml(guide?.verifiedAt || event.priceVerifiedAt || event.verifiedAt || "기록 없음")}</p>
              ${seriesComparisonMarkup(event, group)}
              ${rows.length ? `<dl class="analysis-list">${rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>` : ""}
              ${evidence.length ? `<p class="content-note" style="margin-top:14px">위 조건을 확인한 공식 원문</p><div class="source-links">${evidence.map(source => `<a class="source-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.label)} ↗</a>`).join("")}</div>` : ""}
            </section>`;
}

function venueGuideForEvent(event, editorial) {
  return Object.entries(editorial.venueGuides || {}).find(([, guide]) => guide.venues?.includes(event.venue));
}

function venueGuideLink(event, editorial) {
  const entry = venueGuideForEvent(event, editorial);
  const venueLink = entry
    ? `<a class="inline-guide-link" href="../guides/venues/${encodeURIComponent(entry[0])}">${escapeHtml(entry[1].name)} 방문 가이드 보기 →</a>`
    : `<a class="inline-guide-link" href="../guides/venues/">공연장별 방문 가이드에서 ${escapeHtml(event.venue || "공연장")} 정보 찾기 →</a>`;
  return `<div class="event-related-guides"><p>${venueLink}</p><p><a class="inline-guide-link" href="../guides/standing-concert">예매·입장 준비 체크리스트 보기 →</a></p></div>`;
}

function sameArtistTimelineMarkup(event, allArtistEvents, group, today) {
  const seriesIds = new Set([event.id, ...group.map(item => item.id)]);
  const candidates = allArtistEvents.filter(item => item.artist === event.artist && !seriesIds.has(item.id)
    && (item.status === "confirmed" || isHostingConfirmedPending(item)));
  const recent = candidates.filter(item => item.status === "confirmed" && item.concertDate < today)
    .sort((a,b) => b.concertDate.localeCompare(a.concertDate))[0];
  const next = candidates.filter(item => item.concertDate >= today && item.ticketingStatus !== "conflict" && item.verification?.ticketing?.status !== "conflict")
    .sort((a,b) => a.concertDate.localeCompare(b.concertDate) || a.id.localeCompare(b.id))[0];
  const rows = [["지난 공식 확인 공연",recent],["다음 확인된 공연",next]].filter(([,item]) => item);
  return rows.length ? `<div class="event-related-guides"><h3>같은 아티스트의 다른 내한</h3>${rows.map(([label,item]) => `<p><a class="inline-guide-link" href="../events/${encodeURIComponent(item.id)}">${label} · ${escapeHtml(humanDate(item.concertDate,item.time))} · ${escapeHtml(item.venue)}${isHostingConfirmedPending(item) ? " · 세부 정보 확인 중" : ""} →</a></p>`).join("")}</div>` : "";
}

function richEventGuideMarkup(event, editorial, primary = event) {
  const guide = editorial.eventGuides?.[event.artist];
  if (!guide) return "";
  if (event.id && primary?.id && event.id !== primary.id) {
    return `<section class="editorial-section deep-guide"><p class="content-note">공연 시리즈 공통 음악 감상 노트는 <a href="./events/${encodeURIComponent(primary.id)}">대표 회차 상세</a>에서 확인할 수 있습니다. 이 페이지에서는 선택한 회차의 일정과 예매 정보를 확인하세요.</p></section>`;
  }
  return `<section class="editorial-section deep-guide">
              <div class="section-kicker">EDITORIAL NOTE</div>
              <h2>${escapeHtml(event.artist)} 음악 감상 노트</h2>
              <p class="content-note"><a href="../about" rel="author">여일육 작성</a> · 주관적 편집 해석이며 공식 발표나 공연 세트리스트를 뜻하지 않습니다. · <a href="../guides/verification">편집·검증 기준</a></p>
              <h3>음악에서 살펴볼 점</h3>
              <p>${escapeHtml(guide.focus)}</p>
            </section>`;
}

const hasEditorialGuide = (event, editorial) => Boolean(editorial.eventGuides?.[event.artist]);

function hasReviewedEventQuality(event, editorial, review) {
  return Boolean(review
    && review.quality === "approved"
    && String(review.reviewedAt || "").match(/^\d{4}-\d{2}-\d{2}$/)
    && Array.isArray(review.readerTasks) && review.readerTasks.length > 0
    && Array.isArray(review.specificValue) && review.specificValue.length > 0
    && Array.isArray(review.evidenceSources) && review.evidenceSources.length > 0
    && review.duplicateCheck === "clear"
    && event.status === "confirmed"
    && event.ticketingStatus !== "conflict"
    && event.verification?.ticketing?.status !== "conflict"
    && Array.isArray(event.sources)
    && event.sources.length > 0
    && review.evidenceSources.some(source => event.sources.includes(source))
    && ((Array.isArray(event.seatPrices) && event.seatPrices.length > 0 && visitor.isVerifiedDate(event, "price"))
      || (event.ticketDate && visitor.isVerifiedDate(event, "ticketDate"))
      || (event.presaleDate && visitor.isVerifiedDate(event, "presaleDate"))));
}

function hasIndexableEventContent(event, editorial, review) {
  return hasReviewedEventQuality(event, editorial, review) && review.index === "approved";
}

function eventPageDecision(event, editorial, review, today) {
  const fresh = isFreshlyVerified(event, today);
  const isFuture = event.concertDate >= today;
  const indexable = hasIndexableEventContent(event, editorial, review)
    && (isFuture || review?.archive === "approved");
  const adsAllowed = hasReviewedEventQuality(event, editorial, review)
    && review?.ads === "approved"
    && fresh
    && areReviewedEventFactsFresh(event, today)
    && (isFuture || review?.archive === "approved");
  return { indexable, adsAllowed, needsRecheck: !fresh, archive: !isFuture && review?.archive === "approved" };
}

function isHomepageEvent(event, today = "") {
  return isPublicEvent(event)
    && event.ticketingStatus !== "conflict"
    && event.verification?.ticketing?.status !== "conflict"
    && event.concertDate >= today;
}

function homeArtistName(event, aliases = {}) {
  const names = [event.artist, ...(aliases[event.artist] || [])]
    .map(value => String(value || "").trim())
    .filter((value, index, all) => value && all.indexOf(value) === index);
  const korean = names.find(value => /[가-힣]/.test(value));
  return korean && korean !== event.artist ? `${korean} (${event.artist})` : event.artist;
}

function seatPriceMarkup(event) {
  const prices = (event.seatPrices || []).filter(item => Number.isFinite(Number(item.price)) && item.price > 0);
  if (!prices.length) return visitor.priceStatus(event).label;
  const currencies = [...new Set(prices.map(item => item.priceCurrency || event.priceCurrency || "KRW"))];
  if (currencies.length !== 1 || currencies[0] !== "KRW") return prices.map(item => `${item.name} ${Number(item.price).toLocaleString("ko-KR")} ${item.priceCurrency || event.priceCurrency || ""}`.trim()).join(" · ");
  const minimum = Math.min(...prices.map(item => Number(item.price)));
  const detail = prices.map(item => `${item.name} ${Number(item.price).toLocaleString("ko-KR")}원`).join(" · ");
  return prices.length === 1 ? detail : `<span>최저 ${minimum.toLocaleString("ko-KR")}원</span><details><summary>좌석별 가격 ${prices.length}개</summary><span>${escapeHtml(detail)}</span></details>`;
}

function eventCardMarkup(event, aliases, now) {
  const status = event.status === "cancelled" ? "공식 취소" : event.status === "postponed" ? "공식 연기" : "";
  return `<article class="home-schedule-card" data-home-event-id="${escapeHtml(event.id)}">
    <div><span class="section-kicker">${escapeHtml(event.genre || "J-POP")}</span><h3><a href="./events/${encodeURIComponent(event.id)}">${escapeHtml(homeArtistName(event, aliases))}</a></h3>${status ? `<p class="home-schedule-status">${status}</p>` : ""}</div>
    <dl>
      <div><dt>공연</dt><dd>${escapeHtml(humanDate(event.concertDate, event.time || "시간 미확인"))}</dd></div>
      <div><dt>공연장</dt><dd>${escapeHtml(event.venue || "미확인")}</dd></div>
      <div><dt>가격</dt><dd>${seatPriceMarkup(event)}</dd></div>
    </dl>
    <p class="home-schedule-verified">일정 확인 ${escapeHtml(visitor.verificationDates(event).schedule || "미기록")} · 가격 확인 ${escapeHtml(visitor.verificationDates(event).price || "미기록")}</p>
    <div class="home-schedule-links"><a href="./events/${encodeURIComponent(event.id)}">공연 상세 보기 <span aria-hidden="true">→</span></a>${event.vendorUrl ? `<a href="${escapeHtml(event.vendorUrl)}" target="_blank" rel="noopener noreferrer">공식 예매처 <span aria-hidden="true">↗</span></a>` : ""}</div>
  </article>`;
}

function monthGroupsMarkup(events, aliases, now) {
  const groups = new Map();
  for (const event of events) {
    const key = event.concertDate.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }
  const monthEntries = [...groups.entries()].sort(([left], [right]) => left.localeCompare(right));
  const monthNavigation = monthEntries.length ? `<nav class="home-month-jumps" aria-label="예정 일정 월별 바로가기"><span>월별 바로가기</span><div>${monthEntries.map(([key]) => {
    const [year, month] = key.split("-").map(Number);
    return `<a href="#upcoming-month-${escapeHtml(key)}"><time datetime="${escapeHtml(key)}">${year}년 ${month}월</time></a>`;
  }).join("")}</div></nav>` : "";
  return monthNavigation + monthEntries.map(([key, entries]) => {
    const [year, month] = key.split("-").map(Number);
    const ordered = entries.sort((a, b) => a.concertDate.localeCompare(b.concertDate) || (a.time || "").localeCompare(b.time || "") || a.id.localeCompare(b.id));
    const series = new Map();
    for (const event of ordered) {
      const seriesId = seriesKey(event);
      if (!series.has(seriesId)) series.set(seriesId, []);
      series.get(seriesId).push(event);
    }
    const cards = [...series.values()].map(group => {
      if (group.length === 1) return eventCardMarkup(group[0], aliases, now);
      const event = group[0];
      const dates = group.map(item => `<li><a href="./events/${encodeURIComponent(item.id)}"><time>${escapeHtml(humanDate(item.concertDate, item.time || "시간 미확인"))}</time><span>회차 상세</span></a><small>가격 ${seatPriceMarkup(item)}</small></li>`).join("");
      const samePrices = new Set(group.map(item => JSON.stringify(item.seatPrices || []))).size === 1;
      return `<article class="home-schedule-card" data-home-event-id="${escapeHtml(event.id)}"><div><span class="section-kicker">${escapeHtml(event.genre || "J-POP")}</span><h3><a href="./events/${encodeURIComponent(event.id)}">${escapeHtml(homeArtistName(event, aliases))}</a> <small>${group.length}회</small></h3></div><dl><div><dt>회차</dt><dd><ul class="home-series-dates">${dates}</ul></dd></div><div><dt>공연장</dt><dd>${escapeHtml(event.venue || "미확인")}</dd></div>${samePrices ? `<div><dt>가격</dt><dd>${seatPriceMarkup(event)}</dd></div>` : ""}</dl><p class="home-schedule-verified">일정 확인 ${escapeHtml(visitor.verificationDates(event).schedule || "미기록")} · 가격 확인 ${escapeHtml(visitor.verificationDates(event).price || "미기록")}</p><div class="home-schedule-links">${event.vendorUrl ? `<a href="${escapeHtml(event.vendorUrl)}" target="_blank" rel="noopener noreferrer">공식 예매처 <span aria-hidden="true">↗</span></a>` : ""}</div></article>`;
    }).join("\n");
    return `<section class="home-schedule-month" id="upcoming-month-${escapeHtml(key)}"><h3>${year}년 ${month}월</h3><div class="home-schedule-grid">${cards}</div></section>`;
  }).join("\n");
}

function ticketGroups(events, today, now = buildInstant(today)) {
  const entries = [];
  for (const event of events) {
    if (["cancelled", "postponed"].includes(event.status)) continue;
    for (const [type, date, time, field] of [["presale", event.presaleDate, event.presaleTime, "presaleDate"], ["ticket", event.ticketDate, event.ticketTime, "ticketDate"]]) {
      if (!date || !visitor.isVerifiedDate(event, field)) continue;
      const current = visitor.seoulDateParts(now);
      if (date < current.date || (date === current.date && time && visitor.timeMinutes(time) <= current.minutes)) continue;
      entries.push({ event, type, date, time: time || "", label: type === "presale" ? "선예매" : (event.ticketLabel || "일반예매") });
    }
  }
  const groups = new Map();
  for (const entry of entries) {
    const key = [seriesKey(entry.event), entry.type, entry.date, entry.time, entry.label, entry.event.presaleStatus || "", entry.event.presaleCondition || entry.event.presaleEligibility || entry.event.presaleAudience || ""].join("\u0000");
    if (!groups.has(key)) groups.set(key, { ...entry, events: [] });
    groups.get(key).events.push(entry.event);
  }
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.event.artist.localeCompare(b.event.artist));
}

function ticketGroupsMarkup(events, aliases, today, now = buildInstant(today)) {
  const cards = ticketGroups(events, today, now).map(group => {
    const targets = group.events.map(event => humanDate(event.concertDate, event.time || "시간 미확인")).join(" · ");
    return `<article class="home-ticket-card"><span class="section-kicker">${escapeHtml(group.label)}</span><h3>${escapeHtml(homeArtistName(group.event, aliases))}</h3><p><strong>${escapeHtml(humanDate(group.date, group.time || "시간 미확인"))}</strong></p><p>대상 공연: ${escapeHtml(targets)}</p><a href="./events/${encodeURIComponent(group.event.id)}">공연·예매 조건 보기 <span aria-hidden="true">→</span></a></article>`;
  }).join("\n");
  return cards || "<p class=\"home-schedule-empty\">현재 발표된 예매 오픈 일정이 없습니다. 예매일이 발표 대기인 공연은 공연 목록에서 확인할 수 있습니다.</p>";
}

function homepageScheduleMarkup(events, aliases, today = "") {
  const now = buildInstant(today);
  const publicEvents = events.filter(event => isHomepageEvent(event, today));
  const upcoming = monthGroupsMarkup(publicEvents, aliases, now) || "<p class=\"home-schedule-empty\">현재 공개 가능한 예정 공연이 없습니다.</p>";
  const tickets = ticketGroupsMarkup(publicEvents, aliases, today, now);
  return `<section class="home-schedule" id="homeSchedule" aria-labelledby="homeScheduleTitle">
    <details class="home-schedule-disclosure" id="homeScheduleDisclosure">
    <summary class="home-schedule-heading"><h2 id="homeScheduleTitle"><span class="section-kicker">ALL UPCOMING SHOWS</span><span>전체 예정 공연 <small id="homeScheduleCount">${publicEvents.length}회차</small></span></h2><span class="home-schedule-toggle"><span class="home-schedule-expand">펼치기 <span aria-hidden="true">↓</span></span><span class="home-schedule-collapse">접기 <span aria-hidden="true">↑</span></span></span></summary>
    <div class="home-schedule-toolbar"><div class="home-schedule-switch" role="group" aria-label="목록 기준 선택"><button type="button" data-home-view="concert" aria-pressed="true">다가오는 공연</button><button type="button" data-home-view="ticket" aria-pressed="false">예매 오픈 예정</button></div><a href="#calendar">달력에서 날짜 찾기 <span aria-hidden="true">↑</span></a></div>
    <p class="sr-only" id="homeScheduleStatus" aria-live="polite"></p>
    <div class="home-schedule-list" id="homeScheduleList" data-home-schedule-static="concert">${upcoming}</div>
    <details class="home-ticket-fallback" id="homeTicketFallback"><summary>예매 오픈 예정도 보기</summary><div class="home-ticket-grid">${tickets}</div></details>
    <button type="button" class="home-schedule-collapse-bottom" id="homeScheduleCollapseBottom" hidden>목록 접기 <span aria-hidden="true">↑</span></button>
    </details>
  </section>`;
}

// Keep stable markers around generated HTML. The checked-in home page is both an
// authored UI and a deploy artifact; never consume one-time placeholder tokens.
function homepageMeta(today, events = []) {
  const year = Number(String(today).slice(0, 4));
  const nextYear = year + 1;
  const includesNextYear = today.slice(5, 7) === "12" && events.some(event =>
    isHomepageEvent(event, today) && event.concertDate.startsWith(`${nextYear}-`));
  const headingYear = includesNextYear ? `${year}·${nextYear}` : String(year);
  const descriptionYear = includesNextYear ? `${year}년과 ${nextYear}년` : `${year}년`;
  return {
    year,
    headingYear,
    title: `${headingYear} J-POP 내한 공연·티켓팅 일정 | J-LIVE`,
    description: `${descriptionYear} 한국에서 열리는 J-POP 내한 공연과 예매 오픈 일정을 공식 출처 기준으로 확인하세요.`,
    ogDescription: `${descriptionYear} J-POP 내한 공연일과 예매 오픈 일정을 공식 출처 기준으로 확인하세요.`
  };
}

function renderHomepage(template, events, aliases, today) {
  const meta = homepageMeta(today, events);
  const slots = {
    TITLE: `<title>${escapeHtml(meta.title)}</title>`,
    DESCRIPTION: `<meta name="description" content="${escapeHtml(meta.description)}">`,
    OG_TITLE: `<meta property="og:title" content="${escapeHtml(meta.title)}">`,
    OG_DESCRIPTION: `<meta property="og:description" content="${escapeHtml(meta.ogDescription)}">`,
    HEADING: `<span>${escapeHtml(meta.headingYear)} J-POP 내한</span>`
  };
  for (const [name, markup] of Object.entries(slots)) {
    const start = `<!-- HOME_${name}_START -->`;
    const end = `<!-- HOME_${name}_END -->`;
    if (template.split(start).length !== 2 || template.split(end).length !== 2 || template.indexOf(start) > template.indexOf(end)) {
      throw new Error(`Missing or duplicated home template slot: ${name}`);
    }
    template = template.slice(0, template.indexOf(start) + start.length) + markup + template.slice(template.indexOf(end));
  }
  if (!/<!-- SEO_UPCOMING_START -->[\s\S]*?<!-- SEO_UPCOMING_END -->/.test(template)) throw new Error("Missing homepage schedule slot");
  return template.replace(/<!-- SEO_UPCOMING_START -->[\s\S]*?<!-- SEO_UPCOMING_END -->/,
    () => `<!-- SEO_UPCOMING_START -->\n    ${homepageScheduleMarkup(events, aliases, today)}\n    <!-- SEO_UPCOMING_END -->`);
}

function structuredData(event, group, canonical, siteUrl, now = new Date()) {
  const availability = visitor.ticketAvailability(event, now).key === "sold_out"
    ? "https://schema.org/SoldOut"
    : visitor.ticketAvailability(event, now).key === "in_stock"
      ? "https://schema.org/InStock"
      : undefined;
  const offer = event.vendorUrl ? {
    "@type": "Offer",
    url: event.vendorUrl,
    ...(availability ? { availability } : {}),
    ...(visitor.isVerifiedDate(event, "ticketDate") && event.ticketDate ? { validFrom: isoDateTime(event.ticketDate, event.ticketTime) } : {}),
    ...(event.price && visitor.isVerifiedDate(event, "price") ? { priceCurrency: event.priceCurrency || "KRW", price: event.price } : {})
  } : undefined;

  const image = artistImageUrl(event, siteUrl);
  return JSON.stringify({
    "@context": "https://schema.org", "@type": "MusicEvent",
    name: `${event.artist} 내한 공연`,
    description: `${event.artist} 내한 공연 일정, 예매 정보, 공연장 안내와 대표곡을 정리했습니다.`,
    startDate: isoDateTime(event.concertDate, event.time),
    endDate: eventEndDate(event),
    ...(image ? { image: [image] } : {}),
    eventStatus: event.status === "cancelled" ? "https://schema.org/EventCancelled" : event.status === "postponed" ? "https://schema.org/EventPostponed" : "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: event.venue, address: { "@type": "PostalAddress", addressCountry: "KR" } },
    performer: { "@type": "MusicGroup", name: event.artist },
    ...(event.organizer?.name && event.organizer?.url ? { organizer: { "@type": "Organization", name: event.organizer.name, url: event.organizer.url } } : {}),
    offers: offer,
    url: canonical
  }).replace(/</g, "\\u003c");
}

function articleStructuredData(event, canonical, siteUrl) {
  const image = artistImageUrl(event, siteUrl);
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${event.artist} 내한 공연 일정·예매·관람 가이드`,
    description: `${event.artist} 내한 공연의 공식 일정, 예매 정보, 공연장 이동과 대표곡을 직접 확인해 정리했습니다.`,
    ...(image ? { image: [image] } : {}),
    ...(event.articleUpdatedAt ? { dateModified: event.articleUpdatedAt } : {}),
    author: { "@type": "Person", name: "여일육", url: `${siteUrl}/calendar/about` },
    publisher: { "@type": "Organization", name: "제이라이브 코리아", url: `${siteUrl}/calendar/` },
    mainEntityOfPage: { "@type": "WebPage", "@id": canonical }
  }).replace(/</g, "\\u003c");
}

function renderEventPage({ event, events, group, primary, editorial, review, siteUrl, template, today, artistProfileSlug = "", artistEvents = [] }) {
  const canonical = `${siteUrl}/calendar/events/${encodeURIComponent(primary.id)}`;
  const image = artistImageInfo(event, siteUrl);
  const socialImage = image.url;
  const pageImage = socialImage.startsWith(`${siteUrl}/calendar/`)
      ? `../${socialImage.slice(`${siteUrl}/calendar/`.length)}`
      : socialImage;
  const imageAlt = `${event.artist} 공식 프로필`;
  const imageMetadata = socialImage ? `<meta property="og:image" content="${escapeHtml(socialImage)}"><meta property="og:image:alt" content="${escapeHtml(imageAlt)}">` : "";
  const pageDecision = event.id === primary.id ? eventPageDecision(event, editorial, review, today) : { indexable: false, adsAllowed: false, needsRecheck: false, archive: false };
  const indexable = pageDecision.indexable;
  const years = [...new Set(group.map(item => item.concertDate.slice(0, 4)))].join("·");
  const [, month, day] = event.concertDate.split("-").map(Number);
  const searchName = eventTicketGuide(event, editorial, group)?.displayName || event.artist;
  const title = `${searchName} 내한 ${years} 예매 일정 | ${month}월 ${day}일 공연 정보`;
  const dates = group.map(item => humanDate(item.concertDate, item.time)).join(", ");
  const description = `${searchName} 내한 공연은 ${dates} ${event.venue}에서 열립니다. 예매 정보와 공식 출처를 확인하세요.`;
  const artistProfile = editorial.artistProfiles?.[event.artist] || null;
  const artistIntro = artistProfile?.summary || "";
  const artistProfileLink = artistProfileSlug
    ? `<a class="artist-profile-link" href="../artists/${encodeURIComponent(artistProfileSlug)}">${escapeHtml(event.artist)} 아티스트 정보 · 내한 이력과 예정 공연 →</a>`
    : "";
  const artistTimeline = sameArtistTimelineMarkup(event, artistEvents, group, today);
  const songs = (event.songs || []).filter(song => song[0] && song[2]);
  const seriesSummary = event.status === "cancelled" ? "이 공연은 공식 취소 상태로 기록되어 있습니다. 자세한 변경 내용은 연결된 공식 출처를 확인하세요." : event.status === "postponed" ? "이 공연은 공식 연기 상태로 기록되어 있습니다. 새 일정은 연결된 공식 출처를 확인하세요." : pageDecision.archive || event.concertDate < today ? `지난 공연 기록입니다. 일정과 예매 조건은 당시의 기록이며 현재 판매 상태를 나타내지 않습니다. 동일 시리즈에는 ${group.length}회 공연 기록이 있습니다.` : group.length > 1 ? `이번 내한은 ${group.length}회 공연으로 진행됩니다. 날짜별 공연 시각과 예매 조건이 달라질 수 있으므로 선택한 회차를 확인하세요.` : "";
  const robots = indexable ? "index,follow,max-image-preview:large" : "noindex,follow";
  const ticketAnalysis = ticketGuideMarkup(event, editorial, group);
  const action = visitor.ticketAction(event, buildInstant(today));
  const quickPrices = (event.seatPrices || []).filter(item => Number.isFinite(Number(item.price)) && Number(item.price) > 0);
  const quickPrice = quickPrices.length ? (quickPrices.every(item => (item.priceCurrency || event.priceCurrency || "KRW") === "KRW")
    ? `${quickPrices.length > 1 ? "최저 " : ""}${Math.min(...quickPrices.map(item => Number(item.price))).toLocaleString("ko-KR")}원`
    : "좌석별 가격 확인") : visitor.priceStatus(event).label;
  const detailGuides = [richEventGuideMarkup(event, editorial, primary)].filter(Boolean).join("\n            ");

  return template
    .replace("<head>", `<head>${pageDecision.adsAllowed ? `\n  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3081918168688274" crossorigin="anonymous"></script>\n${fundingChoicesSnippet}` : ""}`)
    .replace("<title>공연 상세 | 제이라이브 코리아</title>", `<title>${escapeHtml(title)}</title>`)
    .replace('content="J-POP 내한 공연 일정, 예매 정보, 공연장 교통과 대표곡을 확인하세요."', `content="${escapeHtml(description)}"`)
    .replace(/\s*<meta name="robots" content="noindex,follow">\r?\n?/, "\n")
    .replace('<link rel="canonical" id="canonicalLink" href="">', `<link rel="canonical" id="canonicalLink" href="${escapeHtml(canonical)}">\n  <meta name="author" content="여일육">\n  <meta name="robots" content="${robots}">\n  <meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="제이라이브 코리아">\n  <meta property="og:type" content="article"><meta property="og:title" content="${escapeHtml(title)}">\n  <meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(canonical)}">\n  ${imageMetadata}\n  <meta name="twitter:card" content="${socialImage ? "summary_large_image" : "summary"}">\n  <script type="application/ld+json" id="eventStructuredData">${structuredData(event, group, canonical, siteUrl, buildInstant(today))}</script>\n  <script type="application/ld+json" id="articleStructuredData">${articleStructuredData(event, canonical, siteUrl)}</script>`)
    .replace("<body>", `<body data-event-id="${escapeHtml(event.id)}">`)
    .replace('<article id="eventArticle" hidden>', '<article id="eventArticle">')
    .replace('<img id="eventPhoto" alt="" referrerpolicy="no-referrer" width="1200" height="675" decoding="async" fetchpriority="high">', pageImage ? `<img id="eventPhoto" src="${escapeHtml(pageImage)}" alt="${escapeHtml(imageAlt)}" referrerpolicy="no-referrer" width="1200" height="675" decoding="async" fetchpriority="high">` : "")
    .replace('<p id="eventGenre"></p>', `<p id="eventGenre">${escapeHtml(event.genre || "J-POP")}</p>`)
    .replace('<h1 id="eventArtist"></h1>', `<h1 id="eventArtist">${escapeHtml(event.artist)}</h1>`)
    .replace('<strong id="eventSummary"></strong>', `<strong id="eventSummary">${escapeHtml(`${event.status === "cancelled" ? "공식 취소 · " : event.status === "postponed" ? "공식 연기 · " : ""}${dates} · ${event.venue}`)}</strong>`)
    .replace('<!-- EVENT_SERIES -->', group.length > 1 ? `<section class="editorial-section series-section"><div class="section-kicker">CONCERT DATES</div><h2>확인된 공연 일정</h2><p id="seriesSummary">${escapeHtml(seriesSummary)}</p><ul class="series-date-list" id="seriesDates">${seriesDatesMarkup(group, event.id)}</ul></section>` : "")
    .replace('<ul class="series-date-list" id="seriesDates"></ul>', `<ul class="series-date-list" id="seriesDates">${seriesDatesMarkup(group, event.id)}</ul>`)
    .replace('<!-- EVENT_ARTIST_INTRO -->', artistIntro || artistProfileLink || artistTimeline ? `<section class="editorial-section" id="artistIntroSection"><div class="section-kicker">ARTIST</div><h2>${artistIntro ? "아티스트 소개" : "아티스트 정보"}</h2>${artistIntro ? `<p id="artistIntro">${escapeHtml(artistIntro)}</p><p class="artist-profile-source"><a href="${escapeHtml(artistProfile.source)}" target="_blank" rel="noopener noreferrer">아티스트 공식 프로필 ↗</a> · 공식 프로필 확인 ${escapeHtml(artistProfile.verifiedAt || "미기록")}</p>` : ""}${artistProfileLink}${artistTimeline}</section>` : "")
    .replace('<!-- EVENT_VENUE_GUIDE -->', `<section class="editorial-section" id="venueGuideSection"><div class="section-kicker">VENUE & PREPARATION</div><h2>공연장·관람 준비</h2>${venueGuideLink(event, editorial)}</section>`)
    .replace('<!-- EVENT_TICKET_ANALYSIS -->', ticketAnalysis || "<!-- no event-specific ticket analysis -->")
    .replace('<!-- EVENT_SONGS -->', songs.length ? `<section class="editorial-section"><div class="section-kicker">YOUTUBE LINKS</div><h2>관련 곡 영상</h2><div class="song-list" id="eventSongs">${songsMarkup({ ...event, songs })}</div></section>` : "")
    .replace('<div class="related-event-grid" id="relatedEvents"></div>', `<div class="related-event-grid" id="relatedEvents">${relatedEventsMarkup(event, events, today)}</div>`)
    .replace(/<section class="editorial-section">\s*<div class="section-kicker">SOURCES<\/div>/, `${detailGuides ? `${detailGuides}\n            ` : ""}<section class="editorial-section">\n              <div class="section-kicker">SOURCES</div>`)
    .replace('<div class="source-links" id="eventSources"></div>', `<div class="source-links" id="eventSources">${sourcesMarkup(event)}</div>`)
    .replace('<p class="verified-copy" id="eventVerified"></p>', `<p class="verified-copy" id="eventVerified">${escapeHtml(visitor.verificationSummary(event))}</p>${pageDecision.needsRecheck ? `<p class="content-note">정보 재확인 대상입니다. 위에 적힌 항목별 확인일을 보고 예매 전 공식 출처에서 현재 안내를 다시 확인하세요.</p>` : ""}`)
    .replace('<dd id="factDate"></dd>', `<dd id="factDate">${escapeHtml(humanDate(event.concertDate, event.time))}</dd>`)
    .replace('<dd id="factVenue"></dd>', `<dd id="factVenue">${escapeHtml(event.venue)}</dd>`)
    .replace('<dd id="factPrice"></dd>', `<dd id="factPrice">${escapeHtml(Array.isArray(event.seatPrices) && event.seatPrices.length ? event.seatPrices.map(item => `${item.name} ${Number(item.price).toLocaleString("ko-KR")}원`).join(" · ") : editorial.ticketGuides?.[event.artist]?.price || visitor.priceStatus(event).label)}</dd>`)
    .replace('<dd id="factPresale"></dd>', `<dd id="factPresale">${escapeHtml(presaleDisplay(event))}</dd>`)
    .replace('<dt>일반예매</dt><dd id="factTicket"></dd>', `<dt>${escapeHtml(event.ticketLabel || "일반예매")}</dt><dd id="factTicket">${escapeHtml(ticketDateDisplay(event))}</dd>`)
    .replace('<dd id="factVendor"></dd>', `<dd id="factVendor">${escapeHtml(event.vendor || "미정")}</dd>`)
    .replace('<dd id="factAvailability"></dd>', `<dd id="factAvailability">${escapeHtml(ticketAvailabilityDisplay(event))}</dd>`)
    .replace('<dd id="factScheduleVerified"></dd>', `<dd id="factScheduleVerified">${escapeHtml(visitor.verificationDates(event).schedule || "미기록")}</dd>`)
    .replace('<dd id="factPriceVerified"></dd>', `<dd id="factPriceVerified">${escapeHtml(visitor.verificationDates(event).price || "미기록")}</dd>`)
    .replace('<span id="eventQuickPrice"></span>', `<span id="eventQuickPrice">${escapeHtml(quickPrice)}</span>`)
    .replace('<span id="eventQuickState"></span>', `<span id="eventQuickState">${escapeHtml(visitor.ticketAvailability(event, buildInstant(today)).key === "unknown" ? visitor.ticketStatus(event, buildInstant(today)).label + " · 판매 미확인" : ticketAvailabilityDisplay(event))}</span>`)
    .replace('<a class="ticket-button" id="eventTicket" target="_blank" rel="noopener noreferrer">공식 예매처 확인 ↗</a>', `<a class="ticket-button" id="eventTicket" href="${escapeHtml(action.href || "#eventSources")}"${action.href ? ` target="_blank" rel="noopener noreferrer" data-track-vendor="${escapeHtml(event.vendor || "미정")}"` : ""}>${escapeHtml(action.href ? action.label + " ↗" : "공식 출처 보기 ↓")}</a>`)
    .replaceAll('href="./', 'href="../').replaceAll('src="./', 'src="../')
    .replace(/^[ \t]+$/gm, "");
}

function venueSourcesMarkup(guide) {
  return (guide.sources || []).map(source => `<a class="source-link" href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.label)} ↗</a>`).join("");
}

function venueRelatedEventsMarkup(guide, events = [], today = seoulDateKey()) {
  const related = events
    .filter(event => event.status === "confirmed" && guide.venues?.includes(event.venue) && /^\d{4}-\d{2}-\d{2}$/.test(event.concertDate || ""))
    .sort((left, right) => left.concertDate.localeCompare(right.concertDate) || left.artist.localeCompare(right.artist, "ko"));
  if (!related.length) return "";
  const item = event => `<li><a href="../../events/${encodeURIComponent(event.id)}">${escapeHtml(event.artist)} · ${escapeHtml(humanDate(event.concertDate, event.time))} 공연 상세 보기 →</a></li>`;
  const upcoming = related.filter(event => event.concertDate >= today);
  const past = related.filter(event => event.concertDate < today);
  return `<section class="related-venue-events" aria-labelledby="relatedVenueEventsTitle"><h2 id="relatedVenueEventsTitle">이 공연장에 등록된 공연 상세</h2><p>회차별 예매·입장 정보는 각 공연 페이지에서 확인하세요. 지난 공연은 당시 기록입니다.</p>${upcoming.length ? `<h3>예정 공연</h3><ul>${upcoming.map(item).join("")}</ul>` : `<p>현재 예정된 공개 공연이 없습니다.</p>`}${past.length ? `<details><summary>지난 공연 상세 ${past.length}건 보기</summary><ul>${past.map(item).join("")}</ul></details>` : ""}</section>`;
}

function venueFacilityMapMarkup(slug, sections, verifiedAt) {
  // These three facilities previously used hand-drawn restroom/gate/locker pins
  // that could be mistaken for permanent public facility plans. Link to the
  // venue's own current map instead of reproducing unverified event layouts.
  if (["kspo-dome", "inspire-arena", "kintex-second-exhibition"].includes(slug)) return "";
  const sectionTarget = key => {
    const index = sections.findIndex(([sectionKey]) => sectionKey === key);
    return index < 0 ? "#venue-sources" : `#venue-${index + 1}`;
  };
  const wc = (x, y, label) => `<a href="${sectionTarget("restroom")}" aria-label="${escapeHtml(label)}"><g class="map-wc"><circle cx="${x}" cy="${y}" r="27"/><text x="${x}" y="${y + 6}">WC</text></g></a>`;
  const gate = (x, y, text, label = `${text} 입장구`) => `<a href="${sectionTarget("arrival")}" aria-label="${escapeHtml(label)}"><g class="map-gate"><rect x="${x}" y="${y}" width="70" height="34" rx="9"/><text x="${x + 35}" y="${y + 23}">${escapeHtml(text)}</text></g></a>`;
  const maps = {
    "kspo-dome": {
      title: "KSPO DOME 화장실·게이트 약도",
      note: "올림픽공원 공식 안내도와 사용자가 제공한 2026 KING GNU 공연 현장 안내도를 바탕으로 단순화했습니다. WC는 해당 공연의 참고 위치이며 상시 개방 위치가 아닙니다.",
      source: "https://www.ksponco.or.kr/sports/map",
      sourceLabel: "올림픽공원 공식 지도",
      svg: `<path class="map-road" d="M18 174 C155 124 192 34 340 22 S610 76 742 42"/><path class="map-road" d="M32 544 C158 465 230 486 337 584"/><path class="map-road" d="M548 596 C588 505 676 486 748 458"/>
        <rect class="map-landmark" x="250" y="20" width="304" height="86" rx="28"/><text class="map-landmark-label" x="402" y="70">올림픽수영장</text>
        <path class="map-landmark" d="M18 214 Q138 146 222 214 V438 Q100 476 18 410Z"/><text class="map-landmark-label" x="116" y="324">88잔디마당</text>
        <rect class="map-landmark" x="66" y="492" width="266" height="92" rx="44"/><text class="map-landmark-label" x="199" y="532">티켓링크 라이브 아레나</text>
        <rect class="map-landmark" x="523" y="499" width="212" height="82" rx="28"/><text class="map-landmark-label" x="629" y="536">핸드볼경기장</text>
        <circle class="map-dome-ring" cx="428" cy="316" r="190"/><circle class="map-dome" cx="428" cy="316" r="158"/><text class="map-dome-title" x="428" y="305">KSPO DOME</text><text class="map-dome-subtitle" x="428" y="333">올림픽체조경기장</text>
        ${gate(536, 138, "2-3")}${gate(228, 292, "2-2")}${gate(526, 454, "2-1")}${wc(242, 132, "북서쪽 화장실 안내")}${wc(446, 506, "남쪽 화장실 안내")}
        <g class="map-parking"><path d="M620 92 H704"/><path d="M696 84 L710 92 L696 100"/><circle cx="606" cy="92" r="26"/><text x="606" y="98">P5</text></g><text class="map-small-label" x="654" y="72">동2문·P5 방향</text>
        <g class="map-temporary"><circle cx="644" cy="410" r="23"/><text x="644" y="416">!</text></g><text class="map-small-label" x="644" y="447">임시 부스</text>`
    },
    "olympic-hall": {
      title: "올림픽홀 1층 시설 약도",
      note: "공식 1층 평면도의 관객 로비·객석·화장실 위치 관계를 단순화했습니다.",
      source: "https://www.ksponco.or.kr/attachFiles/download/kspo/olympichall_1.pdf",
      sourceLabel: "올림픽홀 공식 1층 도면",
      svg: `<rect class="map-building" x="58" y="42" width="644" height="520" rx="30"/>
        <rect class="map-zone service" x="92" y="226" width="170" height="98" rx="18"/><text class="map-zone-label" x="177" y="281">로비</text>
        <rect class="map-zone primary" x="292" y="94" width="356" height="342" rx="80"/><rect class="map-detail-box dark" x="370" y="116" width="200" height="52" rx="12"/><text class="map-detail-label light" x="470" y="148">무대</text><path class="map-detail-line light" d="M330 194 H610"/><text class="map-zone-label light" x="470" y="265">올림픽홀 객석</text><text class="map-zone-sub light" x="470" y="294">1층 객석 · 후면 조정실</text>
        <rect class="map-zone secondary" x="292" y="456" width="356" height="72" rx="22"/><text class="map-zone-label" x="470" y="499">대중음악전시관·VIP실</text>
        ${wc(251, 424, "1층 로비 인근 화장실 안내")}${gate(92, 412, "ENT", "올림픽홀 관객 입구")}`
    },
    "kintex-second-exhibition": {
      title: "킨텍스 제2전시장 9·10홀 약도",
      note: "공식 제2전시장 안내도와 편의시설 안내를 기준으로 9홀·10홀·물품보관함의 위치 관계만 표시했습니다. 화장실·게이트의 정확한 좌표와 공연 관객 이용 조건은 공연 당일 공식 도면·공지로 확인해야 합니다.",
      source: "https://www.kintex.com/web/ko/html/facility/exhibition_facility_02.do",
      sourceLabel: "킨텍스 제2전시장 공식 도면",
      svg: `<rect class="map-building" x="42" y="54" width="676" height="500" rx="24"/>
        <rect class="map-zone muted" x="76" y="92" width="108" height="300" rx="12"/><text class="map-zone-label" x="130" y="248">8홀</text>
        <rect class="map-zone primary" x="200" y="92" width="218" height="300" rx="12"/><path class="map-detail-line light" d="M309 92 V392"/><text class="map-detail-label light" x="255" y="222">9A</text><text class="map-detail-label light" x="364" y="222">9B</text><text class="map-zone-sub light" x="309" y="126">9홀</text>
        <rect class="map-zone primary" x="434" y="92" width="218" height="300" rx="12"/><path class="map-detail-line light" d="M543 92 V392"/><text class="map-detail-label light" x="489" y="222">10A</text><text class="map-detail-label light" x="598" y="222">10B</text><text class="map-zone-sub light" x="543" y="126">10홀</text>
        <rect class="map-zone service" x="76" y="420" width="576" height="76" rx="18"/><text class="map-zone-label" x="364" y="453">관객 로비·중앙 통로</text><text class="map-zone-sub" x="222" y="480">홀별 지원시설</text><text class="map-zone-sub" x="505" y="480">10홀 앞 물품보관함</text>
        ${wc(426, 452, "9홀과 10홀 사이 로비 화장실 안내")}${wc(664, 452, "10홀 로비 화장실 안내")}${gate(270, 510, "ENTRY", "제2전시장 관객 진입 방향")}`
    },
    "jangchung-gymnasium": {
      title: "장충체육관 출입·편의시설 약도",
      note: "공식 시설 안내의 동대입구역 연결통로·주출입구·2층 물품보관실 표기를 단순화했습니다. 물품보관실의 콘서트 관객 이용 조건과 화장실의 정확한 좌표는 행사 당일 확인해야 합니다.",
      source: "https://www.sisul.or.kr/open_content/jangchung/introduce/facility.jsp",
      sourceLabel: "장충체육관 공식 시설 안내",
      svg: `<path class="map-flow" d="M40 300 H174"/><text class="map-small-label" x="106" y="276">동대입구역 5번 출구</text>
        <ellipse class="map-dome-ring" cx="430" cy="300" rx="244" ry="214"/><ellipse class="map-level-ring" cx="430" cy="300" rx="220" ry="190"/><ellipse class="map-dome" cx="430" cy="300" rx="174" ry="144"/>
        <text class="map-dome-title" x="430" y="290">장충체육관</text><text class="map-dome-subtitle" x="430" y="320">주경기장</text><text class="map-small-label light" x="430" y="104">3F 경기장·라운지</text><text class="map-small-label light" x="430" y="478">2F 안내·매표·물품보관</text>
        ${gate(174, 282, "연결", "지하철 연결통로 입구")}${gate(624, 282, "주출입", "장충체육관 주출입구")}${wc(284, 126, "1층 장애인 전용 화장실")}${wc(576, 126, "1층 장애인 전용 화장실")}<text class="map-small-label" x="690" y="230">P1·P2 주차 방향</text>`
    },
    "inspire-arena": {
      title: "인스파이어 아레나 리조트 동선 약도",
      note: "공식 리조트 교통·아레나 안내를 기준으로 리조트 교통 서비스와 아레나의 관계를 단순화했습니다. 공연별 도심 셔틀, 실제 하차 지점·게이트·화장실 위치는 해당 공연 공지에서 확인해야 합니다.",
      source: "https://www.inspireresorts.com/ko/entertainment/inspire-arena",
      sourceLabel: "인스파이어 아레나 공식 안내",
      svg: `<rect class="map-zone service" x="48" y="228" width="150" height="92" rx="28"/><text class="map-zone-label" x="123" y="266">리조트 교통</text><text class="map-zone-sub" x="123" y="292">당일 안내 확인</text>
        <path class="map-flow" d="M198 274 H310"/><rect class="map-zone secondary" x="310" y="190" width="172" height="168" rx="34"/><text class="map-zone-label" x="396" y="266">리조트 내부</text><text class="map-zone-sub" x="396" y="292">오로라 통로</text>
        <path class="map-flow" d="M482 274 H552"/><rect class="map-zone primary" x="552" y="90" width="160" height="368" rx="64"/><rect class="map-detail-box dark" x="576" y="124" width="112" height="64" rx="16"/><text class="map-detail-label light" x="632" y="153">2~4F</text><text class="map-zone-sub light" x="632" y="174">스탠드</text><rect class="map-detail-box dark" x="576" y="214" width="112" height="116" rx="22"/><text class="map-detail-label light" x="632" y="265">1F 플로어</text><text class="map-zone-sub light" x="632" y="290">공연별 배치</text><text class="map-zone-sub light" x="632" y="390">아레나 로비</text>
        ${gate(520, 257, "GATE", "아레나 관객 입구")}${wc(396, 394, "리조트 공용 화장실 위치 현장 확인")}
        <g class="map-temporary"><circle cx="632" cy="510" r="23"/><text x="632" y="516">!</text></g><text class="map-small-label" x="632" y="548">층별 WC·임시 부스 확인</text>`
    },
    "gonggam-hall": {
      title: "공감센터 공감홀 층별 약도",
      note: "공식 홈페이지에 공개된 1층 관객 로비, 1·2층 객석과 3층 부대공간 관계를 표시했습니다. 화장실 세부 좌표는 현장에서 확인해야 합니다.",
      source: "https://www.gongamcenter.com/",
      sourceLabel: "공감센터 공식 시설 안내",
      svg: `<rect class="map-building" x="112" y="54" width="536" height="500" rx="24"/>
        <rect class="map-zone secondary" x="148" y="88" width="464" height="82" rx="16"/><text class="map-zone-label" x="380" y="137">3F 부대 공간</text>
        <rect class="map-zone primary" x="148" y="190" width="464" height="108" rx="18"/><text class="map-zone-label light" x="380" y="240">2F 객석 300석</text>
        <rect class="map-zone primary" x="148" y="318" width="464" height="120" rx="18"/><rect class="map-detail-box dark" x="166" y="336" width="94" height="84" rx="12"/><text class="map-detail-label light" x="213" y="382">무대</text><path class="map-detail-line light" d="M280 336 V420"/><text class="map-zone-label light" x="444" y="374">1F 객석 702석</text><text class="map-zone-sub light" x="444" y="401">고정 객석</text>
        <rect class="map-zone service" x="148" y="458" width="464" height="62" rx="16"/><text class="map-zone-label" x="380" y="497">1F 관객 로비</text>
        ${gate(345, 522, "ENTRY", "공감홀 관객 입구")}<g class="map-temporary"><circle cx="644" cy="488" r="23"/><text x="644" y="494">!</text></g><text class="map-small-label" x="684" y="494">WC 확인</text>`
    },
    "wanderloch-hall": {
      title: "YES24 원더로크홀 B3 약도",
      note: "공식 시설 설명의 엘리베이터, 인포메이션 데스크, 로비, 보관함 138개와 공연장 관계를 단순화했습니다. 무대 방향은 이해를 위한 표현이며 공연별 배치가 우선합니다.",
      source: "https://www.wanderlochhall.com/index",
      sourceLabel: "원더로크홀 공식 시설 안내",
      svg: `<rect class="map-building" x="56" y="62" width="648" height="470" rx="28"/>
        <rect class="map-zone service" x="90" y="98" width="154" height="100" rx="20"/><text class="map-zone-label" x="167" y="138">엘리베이터</text><text class="map-zone-sub" x="167" y="164">B3 도착</text>
        <rect class="map-zone secondary" x="266" y="98" width="192" height="100" rx="20"/><text class="map-zone-label" x="362" y="138">인포 데스크</text><text class="map-zone-sub" x="362" y="164">티켓·MD</text>
        <rect class="map-zone service" x="480" y="98" width="190" height="100" rx="20"/><text class="map-zone-label" x="575" y="138">물품보관함</text><text class="map-zone-sub" x="575" y="164">138개</text>
        <rect class="map-zone secondary" x="90" y="224" width="580" height="92" rx="22"/><text class="map-zone-label" x="380" y="276">200㎡ 로비·실내 대기</text>
        <rect class="map-zone primary" x="90" y="342" width="580" height="150" rx="34"/><rect class="map-detail-box dark" x="112" y="365" width="112" height="104" rx="20"/><text class="map-detail-label light" x="168" y="421">무대</text><path class="map-detail-line light" d="M244 365 V469"/><text class="map-zone-label light" x="424" y="398">1F 스탠딩 플로어</text><text class="map-zone-sub light" x="424" y="426">최대 540명</text><text class="map-zone-sub light" x="424" y="454">2F A~E열 111석</text>
        ${gate(345, 300, "HALL", "공연장 입장구")}<g class="map-temporary"><circle cx="700" cy="272" r="23"/><text x="700" y="278">!</text></g><text class="map-small-label" x="650" y="312">WC 현장 확인</text>`
    },
    "gocheok-sky-dome": {
      title: "고척스카이돔 관객 동선 약도",
      note: "공식 시설 안내를 기준으로 구일역 보행로, 외부광장, 돔 관람층과 화장실 관계를 표시했습니다. WC 아이콘은 층별 이용 지점의 개념 표시이며 정확한 좌표와 콘서트 게이트는 현장 안내가 우선입니다.",
      source: "https://www.sisul.or.kr/open_content/skydome/introduce/facility.jsp",
      sourceLabel: "고척스카이돔 공식 시설 안내",
      svg: `<rect class="map-zone service" x="34" y="250" width="128" height="74" rx="20"/><text class="map-zone-label" x="98" y="281">구일역</text><text class="map-zone-sub" x="98" y="305">보행로</text><path class="map-flow" d="M162 287 H242"/>
        <ellipse class="map-dome-ring" cx="470" cy="292" rx="250" ry="220"/><ellipse class="map-level-ring" cx="470" cy="292" rx="222" ry="194"/><ellipse class="map-dome" cx="470" cy="292" rx="176" ry="146"/>
        <text class="map-dome-title" x="470" y="272">고척스카이돔</text><text class="map-dome-subtitle" x="470" y="302">1F 플로어·공연별 무대</text><text class="map-small-label light" x="470" y="117">2F 관람석</text><text class="map-small-label light" x="470" y="480">3F 스카이박스 · 4F 관람층</text>
        ${gate(220, 270, "PLAZA", "외부 보행광장 진입")} ${wc(332, 126, "관람층 화장실 안내")}${wc(608, 126, "관람층 화장실 안내")}${wc(332, 458, "관람층 화장실 안내")}${wc(608, 458, "관람층 화장실 안내")}
        <g class="map-temporary"><circle cx="714" cy="292" r="23"/><text x="714" y="298">!</text></g><text class="map-small-label" x="682" y="336">게이트 현장 확인</text>`
    }
  };
  const map = maps[slug];
  if (!map) return "";
  return `<section class="venue-site-map" id="facility-map" aria-labelledby="facility-map-title">
      <div class="site-map-heading"><div><span class="section-kicker">VENUE SITE MAP</span><h2 id="facility-map-title">${escapeHtml(map.title)}</h2></div><span>축척 아님 · ${escapeHtml(verifiedAt || "확인일 미표기")} 확인</span></div>
      <p class="site-map-note">${escapeHtml(map.note)}</p>
      <div class="site-map-layout">
        <ul class="site-map-legend" aria-label="약도 범례">
          <li><span class="map-key wc">WC</span><strong>화장실</strong></li>
          <li><span class="map-key gate">IN</span><strong>관객 입장·이동</strong></li>
          <li><span class="map-key parking">■</span><strong>공식 확인 시설</strong></li>
          <li><span class="map-key temporary">!</span><strong>공연별·현장 확인</strong></li>
        </ul>
        <div class="site-map-canvas">
          <svg class="venue-site-map-svg" viewBox="0 0 760 620" role="img" aria-label="${escapeHtml(map.title)}">${map.svg}</svg>
        </div>
      </div>
      <div class="site-map-actions"><a href="${sectionTarget("restroom")}">화장실 안내 보기</a><a href="${escapeHtml(map.source)}" target="_blank" rel="noopener noreferrer">${escapeHtml(map.sourceLabel)} ↗</a><a href="#venue-sources">전체 출처 보기</a></div>
    </section>`;
}

function venueVerificationMarkup(guide) {
  const rows = [
    ["공식 확인 정보", guide.officialFacts],
    ["공연별로 다시 확인", guide.eventSpecific],
    ["확인되지 않았을 때의 대안", guide.unknownAction]
  ].filter(([, value]) => value);
  if (!rows.length) return "";
  return `<section class="venue-decision-guide venue-verification-guide">
      <span class="section-kicker">CHECK BEFORE YOU GO</span><h2>확인된 정보와 당일 확인 항목</h2>
      <dl class="analysis-list">${rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
      <a class="inline-guide-link" href="#venue-sources">공식 시설·교통 안내 열기 →</a>
    </section>`;
}

function venuePageHtml(slug, guide, siteUrl, events = [], today = seoulDateKey()) {
  const canonical = `${siteUrl}/calendar/guides/venues/${encodeURIComponent(slug)}`;
  const sections = [
    ["transit", "지하철·버스에서 공연장까지", guide.transit],
    ["capacity", "좌석·수용 규모", guide.capacity],
    ["arrival", "입장 줄까지의 동선", guide.arrival],
    ["restroom", "화장실", guide.restroom],
    ["storage", "물품 보관", guide.storage],
    ["parking", "관객 주차", guide.parking],
    ["waiting", "스탠딩·현장 대기", guide.waiting],
    ["return", "귀가와 막차", guide.return]
  ].filter(([, , body]) => body);
  const description = guide.seoDescription || `${guide.name} 교통, 입장 동선, 화장실, 물품 보관과 귀가 정보를 공식 출처 기준으로 정리했습니다.`;
  const title = guide.seoTitle || `${guide.name} 교통·화장실·물품보관 가이드`;
  const facilityMap = venueFacilityMapMarkup(slug, sections, guide.verifiedAt);
  const relatedEvents = venueRelatedEventsMarkup(guide, events, today);
  const officialMapLink = guide.officialMapUrl ? `<p class="venue-official-map"><a class="inline-guide-link" href="${escapeHtml(guide.officialMapUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(guide.officialMapLabel || `${guide.name} 공식 지도`)} ↗</a><span>현장 층·구역과 행사별 통제는 공식 지도 및 공연 공지에서 다시 확인하세요.</span></p>` : "";
  const decisionGuide = guide.firstDecision && guide.variable ? `<section class="venue-decision-guide">
      <span class="section-kicker">BEFORE YOU GO</span><h2>처음 가기 전에 먼저 정할 것</h2><p>${escapeHtml(guide.firstDecision)}</p>
      <h3>공연별로 다시 확인할 것</h3><p>${escapeHtml(guide.variable)}</p>
    </section>` : "";
  const verificationGuide = venueVerificationMarkup(guide);
  const socialImage = `${siteUrl}/calendar/assets/brand/j-live-social-card.png`;
  const articleData = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: `${guide.name} 공연장 현장 가이드`,
    description,
    image: [`${siteUrl}/calendar/assets/brand/j-live-app-logo.png`],
    dateModified: guide.verifiedAt,
    author: { "@type": "Person", name: "여일육", url: `${siteUrl}/calendar/about` },
    publisher: { "@type": "Organization", name: "제이라이브 코리아", url: `${siteUrl}/calendar/` },
    mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
    inLanguage: "ko-KR"
  };
  const breadcrumbData = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "J-LIVE", item: `${siteUrl}/calendar/` },
      { "@type": "ListItem", position: 2, name: "공연장 가이드", item: `${siteUrl}/calendar/guides/venues/` },
      { "@type": "ListItem", position: 3, name: guide.name, item: canonical }
    ]
  };
  return `<!doctype html>
<html lang="ko"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="author" content="여일육"><meta name="robots" content="index,follow,max-image-preview:large">
  <meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="제이라이브 코리아">
  <meta property="og:type" content="article"><meta property="og:title" content="${escapeHtml(title)} | 제이라이브 코리아">
  <meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${escapeHtml(socialImage)}"><meta property="og:image:alt" content="제이라이브 코리아 로고">
  <meta name="twitter:card" content="summary_large_image">
  <title>${escapeHtml(title)} | 제이라이브 코리아</title>
  <link rel="canonical" href="${escapeHtml(canonical)}"><link rel="stylesheet" href="../../styles.css?v=20260906content1">
  <script type="application/ld+json">${JSON.stringify(articleData)}</script>
  <script type="application/ld+json">${JSON.stringify(breadcrumbData)}</script>
</head><body><div class="shell info-shell">
  <header><a class="brand" href="../../"><span class="brand-mark">J</span> 제이라이브 코리아</a><a class="ghost-button" href="./">공연장 목록</a></header>
  <main class="guide-article venue-article"><span class="section-kicker">VENUE FIELD GUIDE</span><h1>${escapeHtml(guide.name)}</h1>
    <p class="guide-lead">${escapeHtml(guide.summary)}</p>
    <p class="guide-updated"><a href="../../about" rel="author">여일육 작성</a> · <a href="../verification">편집·검증 기준</a> · 마지막 시설 확인 ${escapeHtml(guide.verifiedAt)}</p>
    ${[officialMapLink, decisionGuide, verificationGuide || "<!-- no venue verification details -->"].filter(Boolean).join("\n    ")}
    <nav class="venue-section-nav" aria-label="이 페이지 목차">${facilityMap ? '<a href="#facility-map">시설 지도</a>' : ""}${sections.map(([, title], index) => `<a href="#venue-${index + 1}">${escapeHtml(title)}</a>`).join("")}</nav>
    ${facilityMap}
    ${sections.map(([, title, body], index) => `<section id="venue-${index + 1}"><h2>${escapeHtml(title)}</h2><p>${escapeHtml(body)}</p></section>`).join("\n    ")}
${relatedEvents ? `    ${relatedEvents}\n` : ""}    <section id="venue-sources"><h2>출처와 확인일</h2><div class="source-links">${venueSourcesMarkup(guide)}</div><p class="guide-updated">마지막 확인: ${escapeHtml(guide.verifiedAt)} · 공연 당일 운영은 주최사 공지를 우선합니다.</p></section>
  </main><footer class="site-footer"><nav><a href="./">공연장 가이드</a><a href="../../corrections">정보 수정 요청</a></nav></footer>
</div></body></html>\n`.replace(/^[ \t]+$/gm, "");
}

function venueIndexHtml(venueGuides, siteUrl) {
  const guides = Object.entries(venueGuides || {});
  const canonical = `${siteUrl}/calendar/guides/venues/`;
  const title = "J-POP 내한 공연장 위치·교통 안내 | 제이라이브 코리아";
  const description = "J-POP 내한 주요 공연장의 공식 위치·교통·시설 정보와 공연마다 달라지는 입장·보관 확인 항목을 공연장별로 정리했습니다.";
  const socialImage = `${siteUrl}/calendar/assets/brand/j-live-social-card.png`;
  const brief = (value, limit = 105) => {
    const text = String(value || "확인된 정보 없음").trim();
    return text.length > limit ? `${text.slice(0, limit).replace(/\s+\S*$/, "")}…` : text;
  };
  const comparisonRows = guides.map(([slug, guide]) => `<tr><th scope="row"><a href="./${encodeURIComponent(slug)}">${escapeHtml(guide.name)}</a></th><td>${escapeHtml(brief(guide.transit))}</td><td>${escapeHtml(brief(guide.storage))}</td><td>${escapeHtml(guide.verifiedAt)}</td></tr>`).join("");
  return `<!doctype html>
<html lang="ko"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapeHtml(description)}">
  <meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="제이라이브 코리아">
  <meta property="og:type" content="website"><meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${escapeHtml(socialImage)}"><meta property="og:image:alt" content="제이라이브 코리아 로고">
  <meta name="twitter:card" content="summary_large_image">
  <title>${escapeHtml(title)}</title>
  <link rel="canonical" href="${escapeHtml(canonical)}"><link rel="stylesheet" href="../../styles.css?v=20260825conversion1">
</head><body><div class="shell info-shell">
  <header><a class="brand" href="../../"><span class="brand-mark">J</span> 제이라이브 코리아</a><a class="ghost-button" href="../../">공연 달력</a></header>
  <main class="guide-article venue-index"><span class="section-kicker">VENUE CATEGORY</span><h1>공연장 위치·교통 안내</h1>
    <p class="guide-lead">공식 주소·지도·대중교통과 확인된 상시 시설 정보를 먼저 제공합니다. 게이트, 임시 보관, 재입장, 공연별 셔틀은 해당 공연의 공지와 구분합니다.</p>
    <section class="venue-compare-section" aria-labelledby="venueCompareTitle"><h2 id="venueCompareTitle">공연장별 접근·시설 정보 한눈에 비교</h2><p>표의 시설 정보는 연결된 운영기관 안내를 기준으로 합니다. 이용시간·행사 접근은 달라질 수 있으므로 출발 전 공식 출처와 공연 공지를 다시 확인하세요.</p><div class="venue-table-wrap"><table class="venue-compare-table"><thead><tr><th>공연장</th><th>대중교통·접근 핵심</th><th>물품 보관 확인</th><th>확인일</th></tr></thead><tbody>${comparisonRows}</tbody></table></div></section>
    <div class="venue-card-grid">${guides.map(([slug, guide]) => `<a class="venue-card" href="./${encodeURIComponent(slug)}"><span>${escapeHtml(guide.venues.join(" · "))}</span><strong>${escapeHtml(guide.name)}</strong><p>${escapeHtml(guide.summary)}</p><em>마지막 확인 ${escapeHtml(guide.verifiedAt)}</em></a>`).join("")}</div>
  </main><footer class="site-footer"><nav><a href="../../about">소개</a><a href="../../corrections">정보 수정 요청</a></nav></footer>
</div></body></html>\n`;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

function rankedCounts(values) {
  const counts = new Map();
  for (const value of values.filter(Boolean)) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts].map(([label, count]) => ({ label, count })).sort((left, right) => right.count - left.count || left.label.localeCompare(right.label, "ko"));
}

function reportBars(items, formatter) {
  const maximum = Math.max(...items.map(item => item.count), 1);
  return `<div class="report-bars">${items.map(item => `<div class="report-bar"><div><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml(formatter(item.count))}</span></div><span class="report-bar-track"><i style="width:${Math.max(6, Math.round(item.count / maximum * 100))}%"></i></span></div>`).join("")}</div>`;
}

function dataReportHtml(events, siteUrl, today) {
  const year = "2026";
  const yearEvents = events.filter(event => event.status === "confirmed" && event.concertDate?.startsWith(`${year}-`));
  const distinctConcertDates = new Set(yearEvents.map(event => event.concertDate));
  const seriesGroups = [...buildSeries(yearEvents, `${year}-01-01`).groups.values()];
  const series = seriesGroups.map(group => group[0]);
  const monthCounts = Array.from({ length: 12 }, (_, index) => ({ label: `${index + 1}월`, count: yearEvents.filter(event => Number(event.concertDate.slice(5, 7)) === index + 1).length }));
  const activeMonths = monthCounts.filter(item => item.count > 0);
  const venueCounts = rankedCounts(yearEvents.map(event => event.venue));
  const vendorCounts = rankedCounts(series.map(event => event.vendor));
  const artists = new Set(yearEvents.map(event => event.artist));
  const groupPrices = group => {
    const seats = group.flatMap(event => event.seatPrices || [])
      .filter(item => (!item.priceCurrency || item.priceCurrency === "KRW") && Number.isFinite(Number(item.price)) && Number(item.price) > 0)
      .map(item => Number(item.price));
    if (seats.length) return seats;
    return group.filter(event => !event.priceCurrency || event.priceCurrency === "KRW")
      .map(event => Number(event.price)).filter(price => Number.isFinite(price) && price > 0);
  };
  const priced = seriesGroups.map(group => {
    const prices = groupPrices(group);
    return prices.length ? Math.min(...prices) : null;
  }).filter(price => price !== null);
  const highestSeats = seriesGroups.flatMap(group => group.flatMap(event => event.seatPrices || [])
    .filter(item => (!item.priceCurrency || item.priceCurrency === "KRW") && Number.isFinite(Number(item.price)) && Number(item.price) > 0)
    .map(item => Number(item.price)));
  const presales = seriesGroups.filter(group => group.some(event => event.presaleDate)).length;
  const ticketed = seriesGroups.filter(group => group.some(event => event.ticketDate)).length;
  const leadDays = seriesGroups.map(group => {
    const ticketDate = group.find(event => event.ticketDate)?.ticketDate;
    if (!ticketDate) return null;
    const days = Math.round((new Date(`${group[0].concertDate}T00:00:00Z`) - new Date(`${ticketDate}T00:00:00Z`)) / 86400000);
    return days >= 0 ? days : null;
  }).filter(value => value !== null);
  const highestMonthCount = Math.max(...activeMonths.map(item => item.count), 0);
  const busiestMonths = activeMonths.filter(item => item.count === highestMonthCount);
  const topVenue = venueCounts[0];
  const topVendor = vendorCounts[0];
  const medianPrice = median(priced);
  const maxPrice = highestSeats.length ? Math.max(...highestSeats) : null;
  const medianLead = median(leadDays);
  const canonical = `${siteUrl}/calendar/reports/2026-jpop-live`;
  const title = "2026 J-POP 내한 공연 데이터 리포트 | 제이라이브 코리아";
  const description = `공식 출처로 확인한 2026년 일본 아티스트 내한 ${series.length}개 공연 시리즈의 월별 일정, 공연장, 예매처, 가격과 선예매 현황을 분석했습니다.`;
  const socialImage = `${siteUrl}/calendar/assets/brand/j-live-social-card.png`;
  const sourceRows = seriesGroups.map(group => {
    const first = group[0];
    const dates = group.map(event => humanDate(event.concertDate, event.time || "시간 미확인")).join(" · ");
    const prices = new Map();
    for (const event of group) {
      for (const seat of event.seatPrices || []) {
        if ((!seat.priceCurrency || seat.priceCurrency === "KRW") && Number(seat.price) > 0) prices.set(`${seat.name}|${seat.price}`, `${seat.name} ${Number(seat.price).toLocaleString("ko-KR")}원`);
      }
      if (!(event.seatPrices || []).length && (!event.priceCurrency || event.priceCurrency === "KRW") && Number(event.price) > 0) prices.set(`공식 가격|${event.price}`, `공식 페이지 표기 ${Number(event.price).toLocaleString("ko-KR")}원`);
    }
    const sources = [...new Set(group.flatMap(event => [...(event.sources || []), event.vendorUrl]).filter(Boolean))];
    const sourceLinks = sources.map(source => {
      try { return `<a href="${escapeHtml(source)}" target="_blank" rel="noopener noreferrer">${escapeHtml(new URL(source).hostname.replace(/^www\./, ""))} ↗</a>`; }
      catch { return ""; }
    }).filter(Boolean).join(" · ");
    const verifiedAt = group.flatMap(event => [event.priceVerifiedAt, event.verification?.price?.verifiedAt, event.scheduleVerifiedAt, event.verifiedAt]).filter(Boolean).sort().at(-1) || "미기록";
    return `<tr><th scope="row"><a href="../events/${encodeURIComponent(first.id)}">${escapeHtml(first.artist)}</a></th><td>${escapeHtml(dates)}</td><td>${escapeHtml([...prices.values()].join(" · ") || "원화 가격 미확인")}</td><td>${sourceLinks || "출처 링크 미등록"}</td><td>${escapeHtml(verifiedAt)}</td></tr>`;
  }).join("");
  const datasetData = {
    "@context": "https://schema.org", "@type": "Dataset", name: title, description, url: canonical,
    creator: { "@type": "Person", name: "여일육", url: `${siteUrl}/calendar/about` },
    publisher: { "@type": "Organization", name: "제이라이브 코리아", url: `${siteUrl}/calendar/` },
    dateModified: today, temporalCoverage: "2026-01-01/2026-12-31", inLanguage: "ko-KR",
    variableMeasured: ["공연 시리즈 수", "공연 회차 수", "서로 다른 공연 날짜 수", "아티스트 수", "월별 공연 회차", "공연장별 공연 회차", "예매처별 공연 시리즈", "티켓 가격", "선예매 공개 여부"]
  };
  const breadcrumbData = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "J-LIVE", item: `${siteUrl}/calendar/` },
    { "@type": "ListItem", position: 2, name: "데이터 리포트", item: canonical }
  ] };
  return `<!doctype html>
<html lang="ko"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="description" content="${escapeHtml(description)}"><meta name="author" content="여일육"><meta name="robots" content="index,follow,max-image-preview:large">
  <meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="제이라이브 코리아"><meta property="og:type" content="article">
  <meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${escapeHtml(socialImage)}"><meta property="og:image:alt" content="제이라이브 코리아 2026 J-POP 내한 데이터 리포트"><meta name="twitter:card" content="summary_large_image">
  <title>${escapeHtml(title)}</title><link rel="canonical" href="${escapeHtml(canonical)}"><link rel="stylesheet" href="../styles.css?v=20260825conversion1">
  <script type="application/ld+json">${JSON.stringify(datasetData)}</script><script type="application/ld+json">${JSON.stringify(breadcrumbData)}</script>
</head><body><div class="shell info-shell">
  <header><a class="brand" href="../"><span class="brand-mark">J</span> 제이라이브 코리아</a><a class="ghost-button" href="../">공연 달력</a></header>
  <main class="guide-article data-report"><span class="section-kicker">J-LIVE ORIGINAL DATA</span><h1>2026 J-POP 내한<br>데이터 리포트</h1>
    <p class="guide-lead">공식 예매처·주최사·아티스트 발표를 대조해 축적한 J-LIVE 공연 기록을 직접 분석했습니다. 단순 목록이 아니라 공연이 언제 집중되고, 어떤 공연장과 예매처가 많이 쓰이며, 티켓 가격과 선예매가 어떻게 구성되는지 보여줍니다.</p>
    <p class="report-scope-note"><strong>집계 범위:</strong> J-LIVE가 공식 출처로 확인해 기록한 2026년 한국 공연입니다. 전체 한국 공연 시장 통계가 아닙니다. <strong>데이터 기준일:</strong> ${escapeHtml(today)}</p>
    <p class="guide-updated"><a href="../about" rel="author">여일육 작성·분석</a> · <a href="../guides/verification">집계·검증 기준</a></p>
    <section class="report-method"><h2>먼저, 숫자를 세는 기준</h2><p><strong>공연 시리즈</strong>는 같은 아티스트·공연장·예매 페이지로 묶인 기록입니다. 같은 날 2회 공연이면 회차 2개, 서로 다른 날짜면 날짜 2일로 세며, 공연장과 예매 페이지가 같은 페스티벌도 아티스트별 원자료 기록으로 나뉠 수 있어 이 수치는 페스티벌 행사 수와 같지 않습니다. <strong>기록된 아티스트 표기</strong>는 원본 공연 항목의 artist 필드 고유값입니다. 현재 원본에는 단독·페스티벌 출연 유형을 가르는 필드가 없어 전체 페스티벌 라인업 인원이나 단독 아티스트 수로 해석할 수 없습니다. 가격 중앙값은 시리즈 내 확인된 원화 좌석 등급 중 최저 액면가를 기준으로 하고, 확인된 최고 권종가는 명명된 좌석 유형만 포함합니다. ‘매진’이나 공연장 최대 수용 인원으로 관객 수를 추정하지 않습니다.</p></section>
    <section class="report-summary" aria-labelledby="reportSummaryTitle"><h2 id="reportSummaryTitle">한눈에 보는 2026년</h2><div class="report-stat-grid">
      <div><span>확인된 공연 시리즈</span><strong>${series.length}</strong><small>같은 아티스트·장소·예매 페이지로 묶은 기록</small></div><div><span>확인된 공연 회차</span><strong>${yearEvents.length}</strong><small>같은 날 2회 공연도 각각 1회</small></div><div><span>서로 다른 공연 날짜</span><strong>${distinctConcertDates.size}</strong><small>하루 여러 회차는 1일</small></div><div><span>기록된 아티스트 표기</span><strong>${artists.size}</strong><small>원본 artist 필드의 고유값</small></div><div><span>가격 확인률</span><strong>${series.length ? Math.round(priced.length / series.length * 100) : 0}%</strong><small>${priced.length}/${series.length}개 시리즈</small></div>
    </div></section>
    <section><span class="section-kicker">WHEN</span><h2>공연은 언제 집중됐나</h2><p>${busiestMonths.length ? `${busiestMonths.map(item => item.label).join("·")}이 ${highestMonthCount}개 공연 회차로 공동 최다입니다.` : "확인된 공연 회차가 없습니다."} 같은 날 여러 회차는 각각 반영하며, 월별 수치는 공식 출처로 확인된 예정·종료 공연을 함께 반영하므로 새 공연이 추가되면 달라집니다.</p>${reportBars(activeMonths, count => `${count}회차`)}</section>
    <section><span class="section-kicker">WHERE</span><h2>가장 많이 쓰인 공연장</h2><p>${topVenue ? `${topVenue.label}에서 ${topVenue.count}개 공연 회차가 확인됐습니다.` : "확인된 공연장이 없습니다."} 같은 날 여러 회차도 각각 반영하므로, 서로 다른 공연 날짜 수와는 다른 지표입니다.</p>${reportBars(venueCounts.slice(0, 8), count => `${count}회차`)}</section>
    <section><span class="section-kicker">TICKETING</span><h2>예매처와 선예매 공개 현황</h2><p>${topVendor ? `${topVendor.label}이 ${topVendor.count}개 시리즈로 가장 많이 사용됐습니다.` : "확인된 예매처가 없습니다."} 일반예매 날짜는 ${ticketed}/${series.length}개, 선예매는 ${presales}/${series.length}개 시리즈에서 공식 발표가 확인됐습니다. 선예매가 없다는 뜻이 아니라, 공개된 일정이 확인된 경우만 셌습니다.</p>${reportBars(vendorCounts, count => `${count}개 시리즈`)}</section>
    <section><span class="section-kicker">PRICE</span><h2>티켓 가격은 어느 정도였나</h2><div class="report-price-grid"><div><span>시리즈별 최저 원화 권종 중앙값</span><strong>${medianPrice ? `${medianPrice.toLocaleString("ko-KR")}원` : "자료 부족"}</strong></div><div><span>확인된 최고 명명 권종가</span><strong>${maxPrice ? `${maxPrice.toLocaleString("ko-KR")}원` : "자료 부족"}</strong></div><div><span>일반예매→첫 공연 중앙값</span><strong>${medianLead !== null ? `${medianLead}일 전` : "자료 부족"}</strong></div></div><p>중앙값은 각 시리즈에서 확인된 권종 중 가장 낮은 원화 액면가 1개씩을 사용합니다. VIP·스탠딩·다일권 등 좌석 성격이 다른 가격은 원자료 표에서 이름을 보존하며, 서로의 혜택이나 품질을 금액만으로 비교하지 않습니다. 예매 수수료·배송비는 제외한 값입니다.</p></section>
    <section><span class="section-kicker">WHAT THIS MEANS</span><h2>팬 입장에서 읽을 수 있는 것</h2><ul><li>공연이 몰리는 달에는 같은 예매처의 티켓 오픈과 공연장 귀가 수요가 겹칠 수 있어 일정 저장이 더 중요합니다.</li><li>선예매는 모든 공연의 기본 절차가 아닙니다. 팬클럽 가입 전 실제 한국 공연 공지의 대상 회원·가입 마감일을 먼저 확인해야 합니다.</li><li>표시 가격은 예매 수수료·배송비를 제외한 티켓 액면가 기준입니다. 최종 결제 금액은 예매 단계에서 다시 확인해야 합니다.</li></ul></section>
    <section><h2>분석에 사용한 전체 공연 기록</h2><p>아래 원자료 표는 시리즈별 공연 날짜·회차, 동일 통화의 권종 가격, 공식 아티스트·주최사·예매처 출처와 마지막 기록 확인일을 보여줍니다. 가격 유형은 일반권·VIP·특전석을 한 가격으로 합치지 않으며, 가격이 없는 것은 미확인으로 둡니다. 공연 구분(단독·페스티벌 출연)을 별도 원본 필드로 관리하지 않아 참여 아티스트 수는 등록된 공연 기록의 아티스트 표기 수이며, 전체 페스티벌 라인업 집계가 아닙니다. 통계의 집계 단위는 위 방법 설명을 따릅니다.</p><details class="report-raw-data"><summary>전체 ${series.length}개 시리즈 원자료 표 보기</summary><div class="venue-table-wrap"><table class="venue-compare-table"><thead><tr><th scope="col">아티스트·상세</th><th scope="col">공연일·회차</th><th scope="col">공식 가격 유형</th><th scope="col">공식 자료 출처</th><th scope="col">마지막 기록 확인</th></tr></thead><tbody>${sourceRows}</tbody></table></div></details><a class="inline-guide-link" href="../">전체 공연 캘린더 보기 →</a></section>
    <section><h2>한계와 수정 원칙</h2><p><strong>원자료 생성일</strong>은 ${escapeHtml(today)}이며, 이 리포트의 계산 기준일입니다. <strong>공식 정보 확인일</strong>은 공연마다 다르며 상세페이지에 별도로 표시됩니다. 발표 전 공연, 비공개 초청 행사, 가격이 이미지로만 제공되어 아직 검증하지 못한 권종은 빠질 수 있습니다. 공식 공지가 바뀌면 원자료와 리포트를 함께 갱신하며, 오류는 정보 수정 요청으로 접수합니다.</p><a class="inline-guide-link" href="../corrections">데이터 오류 제보하기 →</a></section>
  </main><footer class="site-footer"><nav><a href="../about">소개</a><a href="../guides/verification">검증 기준</a><a href="../corrections">정보 수정 요청</a></nav></footer>
</div></body></html>\n`;
}

function weeklyRedirectRules(redirects, weekStart) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) throw new Error(`Invalid weekly redirect date: ${weekStart}`);
  const marker = /(^# BEGIN GENERATED WEEKLY REDIRECTS\r?\n)[\s\S]*?(^# END GENERATED WEEKLY REDIRECTS$)/m;
  if (!marker.test(redirects)) throw new Error("Missing generated weekly redirect markers in _redirects");
  return redirects.replace(marker, `$1/calendar/weekly/index.html  /calendar/weekly/${weekStart}  302\n/calendar/weekly/  /calendar/weekly/${weekStart}  302\n/calendar/weekly  /calendar/weekly/${weekStart}  302\n$2`);
}

function main() {
  const today = process.env.BUILD_DATE || seoulDateKey();
  const allEvents = JSON.parse(readUtf8(path.join(calendar, "data", "events.json")));
  const events = allEvents.filter(event => event.status === "confirmed");
  const aliases = JSON.parse(readUtf8(path.join(calendar, "data", "artist-aliases.json")));
  const editorial = loadEditorial(path.join(calendar, "content.js"));
  const pageReviews = JSON.parse(readUtf8(path.join(calendar, "data", "page-reviews.json")));
  const configText = readUtf8(path.join(calendar, "site-config.js"));
  const siteUrlMatch = configText.match(/siteUrl:\s*"([^"]+)"/);
  const siteUrl = (siteUrlMatch ? siteUrlMatch[1] : "https://example.com").replace(/\/$/, "");
  const template = readUtf8(path.join(root, "tools", "event-page-template.html"));
  const homepageTemplate = readUtf8(path.join(calendar, "index.html"));
  const eventsDirectory = path.join(calendar, "events");
  fs.mkdirSync(eventsDirectory, { recursive: true });
  for (const filename of fs.readdirSync(eventsDirectory)) if (filename.endsWith(".html")) fs.unlinkSync(path.join(eventsDirectory, filename));

  const pageEvents = allEvents.filter(isPublicEvent);
  const { primaryById, groupById } = buildSeries(pageEvents, today);
  const confirmedSeries = buildSeries(events, today);
  const futurePrimaryEvents = events.filter(event => confirmedSeries.primaryById.get(event.id).id === event.id && confirmedSeries.groupById.get(event.id).some(item => item.concertDate >= today));
  const artistProfileSlugs = new Map();
  for (const event of events) if (!artistProfileSlugs.has(event.artist)) artistProfileSlugs.set(event.artist, artistSlug(event));
  for (const event of pageEvents) {
    const confirmed = event.status === "confirmed";
    const html = renderEventPage({
      event,
      events: futurePrimaryEvents,
      group: confirmed ? confirmedSeries.groupById.get(event.id) : groupById.get(event.id),
      primary: confirmed ? confirmedSeries.primaryById.get(event.id) : primaryById.get(event.id),
      editorial,
      review: pageReviews.reviews[event.id],
      siteUrl,
      template,
      today,
      artistProfileSlug: artistProfileSlugs.get(event.artist) || "",
      artistEvents: pageEvents
    });
    writeUtf8(path.join(eventsDirectory, `${event.id}.html`), html);
  }

  const venueDirectory = path.join(calendar, "guides", "venues");
  fs.mkdirSync(venueDirectory, { recursive: true });
  for (const filename of fs.readdirSync(venueDirectory)) if (filename.endsWith(".html")) fs.unlinkSync(path.join(venueDirectory, filename));
  for (const [slug, guide] of Object.entries(editorial.venueGuides || {})) writeUtf8(path.join(venueDirectory, `${slug}.html`), venuePageHtml(slug, guide, siteUrl, pageEvents, today));
  writeUtf8(path.join(venueDirectory, "index.html"), venueIndexHtml(editorial.venueGuides, siteUrl));
  writeUtf8(path.join(calendar, "guides", "venues.html"), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="robots" content="noindex,follow"><link rel="canonical" href="${siteUrl}/calendar/guides/venues/"><meta http-equiv="refresh" content="0;url=./venues/"><title>공연장 가이드로 이동</title></head><body><a href="./venues/">공연장 가이드로 이동</a></body></html>\n`);

  const reportDirectory = path.join(calendar, "reports");
  fs.mkdirSync(reportDirectory, { recursive: true });
  writeUtf8(path.join(reportDirectory, "2026-jpop-live.html"), dataReportHtml(events, siteUrl, today));
  // The single annual editorial overview is generated from the same public
  // records. It starts noindex and ad-free until a separate content review.
  writeUtf8(path.join(reportDirectory, "2027-jpop-calendar.html"), annualScheduleHtml({
    year: "2027", events: pageEvents, aliases, siteUrl, today, artistProfileSlugs
  }));

  const artistGroups = new Map();
  for (const event of events) {
    if (!artistGroups.has(event.artist)) artistGroups.set(event.artist, []);
    artistGroups.get(event.artist).push(event);
  }
  const artistDirectory = path.join(calendar, "artists");
  fs.mkdirSync(artistDirectory, { recursive: true });
  for (const filename of fs.readdirSync(artistDirectory)) if (filename.endsWith(".html")) fs.unlinkSync(path.join(artistDirectory, filename));
  const indexablePrimaryEvents = events.filter(event => {
    if (confirmedSeries.primaryById.get(event.id)?.id !== event.id) return false;
    const review = pageReviews.reviews[event.id];
    return eventPageDecision(event, editorial, review, today).indexable;
  });
  const indexableArtists = new Set(indexablePrimaryEvents.map(event => event.artist));
  for (const [artist, artistEvents] of artistGroups) {
    writeUtf8(path.join(artistDirectory, `${artistSlug(artistEvents[0])}.html`), artistPageHtml({ artist, events: artistEvents, aliases, editorial, siteUrl, today, indexable: indexableArtists.has(artist) }));
  }
  writeUtf8(path.join(artistDirectory, "index.html"), artistIndexHtml({ groups: artistGroups, aliases, siteUrl, today }));

  const snapshotFile = path.join(calendar, "data", "event-snapshot.json");
  const updatesFile = path.join(calendar, "data", "updates.json");
  const previousSnapshot = fs.existsSync(snapshotFile) ? JSON.parse(readUtf8(snapshotFile)) : {};
  const previousUpdates = fs.existsSync(updatesFile) ? JSON.parse(readUtf8(updatesFile)) : [];
  const updates = buildUpdateHistory(allEvents, previousSnapshot, previousUpdates, today);
  writeUtf8(snapshotFile, `${JSON.stringify(snapshotEvents(allEvents), null, 2)}\n`);
  writeUtf8(updatesFile, `${JSON.stringify(updates, null, 2)}\n`);
  writeUtf8(path.join(calendar, "updates.html"), updatesPageHtml({ updates, siteUrl, validEventIds: new Set(events.map(event => event.id)) }));

  const weekly = weeklyPageHtml({ events: allEvents, aliases, editorial, siteUrl, today });
  const weeklyDirectory = path.join(calendar, "weekly");
  fs.mkdirSync(weeklyDirectory, { recursive: true });
  // Keep dated pages as stable weekly snapshots so old shares and bookmarks stay valid.
  writeUtf8(path.join(weeklyDirectory, `${weekly.start}.html`), weekly.html);
  writeUtf8(path.join(weeklyDirectory, "index.html"), weekly.html);
  const weeks = fs.readdirSync(weeklyDirectory).filter(name => /^\d{4}-\d{2}-\d{2}\.html$/.test(name)).map(name => name.slice(0, -5));
  for (const week of weeks) {
    if (week === weekly.start) continue;
    const filename = path.join(weeklyDirectory, `${week}.html`);
    const original = readUtf8(filename);
    const repaired = repairWeeklySnapshotNavigation(original);
    if (repaired !== original) writeUtf8(filename, repaired);
  }
  writeUtf8(path.join(weeklyDirectory, "archive.html"), weeklyArchiveHtml({ weeks, currentWeek: weekly.start, siteUrl }));
  const redirectsFile = path.join(root, "_redirects");
  writeUtf8(redirectsFile, weeklyRedirectRules(readUtf8(redirectsFile), weekly.start));

  const venuePaths = Object.entries(editorial.venueGuides || {}).map(([slug, guide]) => ({
    path: `/calendar/guides/venues/${encodeURIComponent(slug)}`,
    lastmod: guide.verifiedAt || today
  }));
  const artistPaths = [...artistGroups.entries()].filter(([artist]) => indexableArtists.has(artist)).map(([artist, artistEvents]) => ({
    path: `/calendar/artists/${encodeURIComponent(artistSlug(artistEvents[0]))}`,
    lastmod: [editorial.artistProfiles?.[artist]?.verifiedAt, ...artistEvents.map(event => event.verifiedAt)].filter(Boolean).sort().at(-1)
  }));
  const artistDirectoryLastmod = artistPaths.map(item => item.lastmod).filter(Boolean).sort().at(-1);
  const staticPaths = [
    { path: "/calendar/", lastmod: today },
    { path: "/calendar/about" },
    { path: "/calendar/artists/", lastmod: artistDirectoryLastmod },
    { path: "/calendar/fanclubs/" },
    { path: "/calendar/festivals/wonderlivet-2026" },
    { path: "/calendar/guides/venues/" },
    { path: "/calendar/guides/verification" },
    { path: "/calendar/reports/2026-jpop-live", lastmod: today },
    { path: "/calendar/stories/why-j-live" }
  ];
  const primaryEvents = indexablePrimaryEvents;
  const homepage = renderHomepage(homepageTemplate, pageEvents, aliases, today);
  writeUtf8(path.join(calendar, "index.html"), homepage);
  const lastmod = today;
  const urls = [
    ...staticPaths.map(item => ({ loc: `${siteUrl}${item.path}`, lastmod: item.lastmod })),
    ...venuePaths.map(venue => ({ loc: `${siteUrl}${venue.path}`, lastmod: venue.lastmod })),
    ...artistPaths.map(artist => ({ loc: `${siteUrl}${artist.path}`, lastmod: artist.lastmod })),
    ...primaryEvents.map(event => ({ loc: `${siteUrl}/calendar/events/${encodeURIComponent(event.id)}`, lastmod: event.verifiedAt || lastmod }))
  ];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(item => `  <url><loc>${escapeHtml(item.loc)}</loc>${item.lastmod ? `<lastmod>${item.lastmod}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`;
  writeUtf8(path.join(root, "sitemap.xml"), sitemap);
  writeUtf8(path.join(root, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /calendar/admin.html\nSitemap: ${siteUrl}/sitemap.xml\n`);
  console.log(`Generated ${events.length} pages; ${primaryEvents.length} reviewed event series are indexable for ${siteUrl}`);
}

if (require.main === module) main();
module.exports = { articleStructuredData, assertCleanText, buildSeries, dataReportHtml, eventPageDecision, hasEditorialGuide, hasIndexableEventContent, hasReviewedEventQuality, homepageMeta, homepageScheduleMarkup, humanDate, isFreshlyVerified, isHomepageEvent, isHostingConfirmedPending, isPublicEvent, monthGroupsMarkup, relatedEvents, renderEventPage, renderHomepage, richEventGuideMarkup, seatPriceMarkup, songsMarkup, sourceLabel, sourcesMarkup, ticketGroups, ticketGroupsMarkup, seoulDateKey, seriesDatesMarkup, seriesKey, structuredData, ticketDateDisplay, ticketGuideMarkup, venueFacilityMapMarkup, venueGuideForEvent, venueRelatedEventsMarkup, venueIndexHtml, venuePageHtml, weeklyRedirectRules, youtubeVideoId };
