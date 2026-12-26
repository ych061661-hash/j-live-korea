"use strict";

const fs = require("fs");
const path = require("path");
const { festflowFestivalsFor } = require("./festflow-links");
const visitor = require("../calendar/visitor-utils");

const artistAssets = path.resolve(__dirname, "../calendar/assets/artists");

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
})[character]);

const artistSlug = event => String(event.id).replace(/-\d{4}-\d{2}-\d{2}$/, "");
const parseDate = value => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
};
const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const timeMinutes = value => {
  const text = String(value || "").trim();
  const numeric = text.match(/^(\d{1,2}):(\d{2})$/);
  if (numeric) return Number(numeric[1]) * 60 + Number(numeric[2]);
  const korean = text.match(/^(오전|오후)\s*(\d{1,2}):(\d{2})$/);
  if (!korean) return Number.MAX_SAFE_INTEGER;
  let hour = Number(korean[2]) % 12;
  if (korean[1] === "오후") hour += 12;
  return hour * 60 + Number(korean[3]);
};
const humanDate = (value, time = "") => {
  if (!value) return "미정";
  const date = parseDate(value);
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][date.getDay()];
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일(${weekday})${time ? ` ${time}` : ""}`;
};

const ticketDateDisplay = event => {
  if (!event.ticketDate) return "";
  return visitor.isVerifiedDate(event, "ticketDate")
    ? humanDate(event.ticketDate, event.ticketTime)
    : "예매 일정 미확인";
};

const verifiedAttendance = event => Number.isFinite(event.attendance)
  && event.attendance > 0
  && event.attendanceSource
  && (event.attendanceSourceType !== "press" || event.attendancePublisher);

function pageShell({ title, description, canonical, body, siteUrl, depth = "..", robots = "index,follow,max-image-preview:large", includeAds = true, image = undefined }) {
  const socialImage = image === undefined ? `${siteUrl}/calendar/assets/brand/j-live-social-card.png` : image;
  const socialImageMarkup = socialImage ? `<meta property="og:image" content="${escapeHtml(socialImage)}"><meta property="og:image:alt" content="제이라이브 코리아 페이지 미리보기">` : "";
  const twitterCard = socialImage ? "summary_large_image" : "summary";
  return `<!doctype html>
<html lang="ko"><head>
${includeAds ? '  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3081918168688274" crossorigin="anonymous"></script>\n' : ""}  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="${escapeHtml(robots)}">
  <meta name="description" content="${escapeHtml(description)}">
  <meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:type" content="website">
  <meta property="og:locale" content="ko_KR"><meta property="og:site_name" content="제이라이브 코리아">
${socialImageMarkup ? `  ${socialImageMarkup}\n` : ""}  <meta name="twitter:card" content="${twitterCard}">
  <title>${escapeHtml(title)}</title><link rel="canonical" href="${escapeHtml(canonical)}">
  <link rel="stylesheet" href="${depth}/styles.css?v=20260825conversion1">
  <script src="${depth}/site-config.js?v=20260729ga"></script><script src="${depth}/analytics.js" defer></script><script src="${depth}/site.js?v=20260925noavatarfallback1" defer></script>
</head><body><div class="shell info-shell">
  <header><a class="brand" href="${depth}/"><span class="brand-mark">J</span> 제이라이브 코리아</a><nav class="page-nav"><a href="${depth}/weekly/">이번 주</a><a href="${depth}/updates">업데이트</a><a href="${depth}/artists/">아티스트</a></nav></header>
  ${body}
  <footer class="site-footer"><nav><a href="${depth}/about">소개</a><a href="${depth}/privacy">개인정보처리방침</a><a href="${depth}/corrections">정보 수정 요청</a></nav><p>${escapeHtml(siteUrl.replace(/^https?:\/\//, ""))} · 공식 출처 기준 J-POP 내한 정보</p></footer>
</div></body></html>\n`;
}

function languageNames(artist, aliases = []) {
  const names = [artist, ...aliases];
  return {
    korean: names.find(name => /[가-힣]/.test(name)) || artist,
    english: names.find(name => /[A-Za-z]/.test(name)) || artist,
    japanese: names.find(name => /[\u3040-\u30ff\u3400-\u9fff]/.test(name)) || artist
  };
}

function imageUrl(event, siteUrl) {
  if (event.youtubeProfileImage && !/^https?:\/\//i.test(event.youtubeProfileImage)) {
    const relativePath = String(event.youtubeProfileImage).replace(/^\.\//, "");
    const assetPath = path.resolve(__dirname, "../calendar", relativePath);
    return assetPath.startsWith(`${artistAssets}${path.sep}`) && fs.existsSync(assetPath)
      ? `${siteUrl}/calendar/${relativePath}`
      : "";
  }
  const channel = String(event.youtubeChannel || "").replace(/^@/, "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return channel && fs.existsSync(path.join(artistAssets, `${channel}.jpg`))
    ? `${siteUrl}/calendar/assets/artists/${channel}.jpg`
    : "";
}

function artistPageHtml({ artist, events, aliases, editorial, siteUrl, today, indexable = true }) {
  const sorted = [...events].sort((a, b) => a.concertDate.localeCompare(b.concertDate));
  const latest = [...sorted].reverse().find(event => event.songs?.length) || sorted[sorted.length - 1];
  const slug = artistSlug(sorted[0]);
  const eligibleUpcoming = event => event.concertDate >= today && !["cancelled", "postponed"].includes(event.status);
  const upcoming = sorted.filter(eligibleUpcoming);
  const past = sorted.filter(event => event.concertDate < today && event.status === "confirmed").reverse();
  const names = languageNames(artist, aliases[artist]);
  const profileImage = imageUrl(latest, siteUrl);
  const songs = (latest.songs || []).slice(0, 3);
  const venues = [...new Set(sorted.map(event => event.venue))];
  const festflowFestivals = festflowFestivalsFor(artist);
  const vendors = [...new Map(sorted.filter(event => event.vendorUrl).map(event => [event.vendor, event.vendorUrl])).entries()];
  const profile = editorial.artistProfiles?.[artist];
  const eventRows = list => list.length ? list.map(event => {
    const dates = visitor.verificationDates(event);
    const now = new Date(`${today}T12:00:00+09:00`);
    const ticketStatus = visitor.ticketStatus(event, now);
    const availability = visitor.ticketAvailability(event, now);
    const ticketDate = ticketDateDisplay(event);
    return `<li><a href="../events/${encodeURIComponent(event.id)}"><strong>${escapeHtml(humanDate(event.concertDate, event.time))}</strong><span>${escapeHtml(event.venue)} · ${escapeHtml(event.vendor || "예매처 미정")}</span><span class="artist-event-ticket-status">${escapeHtml(ticketStatus.label)}${ticketDate ? ` · 일반예매 ${escapeHtml(ticketDate)}` : ""} · 판매 상태 ${escapeHtml(availability.label)}</span><small>일정 확인 ${escapeHtml(dates.schedule || "미기록")} · 가격 확인 ${escapeHtml(dates.price || "미기록")} · 판매 상태 확인 ${escapeHtml(dates.availability || "미확인")}</small></a></li>`;
  }).join("") : "<li class=\"empty-row\">확인된 일정이 없습니다.</li>";
  const historyGroups = new Map();
  for (const event of past) {
    const key = `${event.venue}\u0000${event.vendorUrl || event.vendor || event.id}`;
    if (!historyGroups.has(key)) historyGroups.set(key, []);
    historyGroups.get(key).push(event);
  }
  const historyRows = [...historyGroups.values()].map(group => {
    group.sort((a, b) => a.concertDate.localeCompare(b.concertDate));
    const first = group[0];
    const last = group[group.length - 1];
    const attendance = group.find(verifiedAttendance);
    const dates = first.concertDate === last.concertDate
      ? humanDate(first.concertDate, first.time)
      : `${humanDate(first.concertDate)} ~ ${humanDate(last.concertDate)}`;
    return `<li><a class="artist-history-main" href="../events/${encodeURIComponent(first.id)}"><time>${escapeHtml(dates)}</time><strong>${escapeHtml(first.venue)}</strong><span>${group.length}회 공연</span></a><div class="artist-history-audience"><small>공식 관객 수</small><b>${attendance ? `${Number(attendance.attendance).toLocaleString("ko-KR")}명` : "미공개"}</b>${attendance?.attendanceScope ? `<span>${escapeHtml(attendance.attendanceScope)}</span>` : ""}${attendance?.attendanceSource ? `<a href="${escapeHtml(attendance.attendanceSource)}" target="_blank" rel="noopener noreferrer">${escapeHtml(attendance.attendancePublisher || "공식 발표")} 확인 ↗</a>` : ""}</div></li>`;
  }).join("");
  const upcomingSection = upcoming.length
    ? `<section><span class="section-kicker">UPCOMING KOREA SHOWS</span><h2>예정된 한국 공연</h2><ul class="artist-event-list">${eventRows(upcoming)}</ul></section>`
    : `<section><span class="section-kicker">UPCOMING KOREA SHOWS</span><h2>예정된 한국 공연</h2><p class="empty-row">현재 예정된 공연이 없습니다.</p></section>`;
  const historySection = past.length
    ? `<section class="artist-history"><span class="section-kicker">KOREA HISTORY</span><h2>공식 확인 내한 이력</h2><ol class="artist-history-list">${historyRows}</ol><p class="artist-history-note">J-LIVE가 공식 출처로 확인한 기록만 표시하며, 관객 수는 발표된 경우에만 제공합니다.</p></section>`
    : '<p class="artist-history-empty empty-row">J-LIVE에서 공식 확인한 과거 내한 기록은 아직 없습니다.</p>';
  const body = `<main class="artist-profile">
    <section class="artist-profile-hero">${profileImage ? `<img src="${escapeHtml(profileImage)}" alt="${escapeHtml(`${artist} 프로필 이미지`)}" width="800" height="800" loading="eager" decoding="async">` : ""}<div${profileImage ? "" : ' style="grid-column:1 / -1"'}><span class="section-kicker">ARTIST PROFILE</span><h1>${escapeHtml(artist)}</h1>${profile ? `<p>${escapeHtml(profile.summary)}</p><p class="artist-profile-source"><a href="${escapeHtml(profile.source)}" target="_blank" rel="noopener noreferrer">아티스트 공식 프로필 ↗</a> · 공식 프로필 확인 ${escapeHtml(profile.verifiedAt || "미기록")}</p>` : ""}</div></section>
    <section class="artist-name-grid" aria-label="아티스트 이름 표기"><div><small>한국어</small><strong>${escapeHtml(names.korean)}</strong></div><div><small>English</small><strong>${escapeHtml(names.english)}</strong></div><div><small>日本語</small><strong>${escapeHtml(names.japanese)}</strong></div></section>
    <div class="artist-profile-grid">
      ${upcomingSection}
      ${historySection}
    </div>
    <section class="artist-songs"><span class="section-kicker">YOUTUBE LINKS</span><h2>관련 곡 영상</h2><div class="song-list">${songs.map(song => `<a class="song" href="${escapeHtml(song[2])}" target="_blank" rel="noopener noreferrer"><span class="play">▶</span><span>${escapeHtml(song[0])}</span><em>YouTube 영상</em></a>`).join("")}</div></section>
    <section class="artist-related"><div><h2>관련 공연장</h2><p>${venues.map(escapeHtml).join(" · ")}</p></div><div><h2>예매처</h2><p>${vendors.length ? vendors.map(([name, url]) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" data-track-vendor="${escapeHtml(name)}">${escapeHtml(name)} ↗</a>`).join(" · ") : "확인된 예매처가 없습니다."}</p></div></section>${festflowFestivals.length ? `<section class="artist-festivals"><h2>페스티벌 출연</h2><p>${escapeHtml(artist)}의 일본 페스티벌 출연 라인업은 <a href="https://festflow.kr" target="_blank" rel="noopener noreferrer">페스플로우</a>에서 확인할 수 있습니다.</p><p>${festflowFestivals.map(f => `<a href="https://festflow.kr/festivals/${encodeURIComponent(f.slug)}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.name)} ↗</a>`).join(" · ")}</p></section>` : ""}
  </main>`;
  return pageShell({
    title: `${artist} 내한 공연·곡 영상·지난 기록 | 제이라이브 코리아`,
    description: `${artist}의 예정된 한국 공연, 공식 확인 내한 이력, 관련 곡 영상과 예매처를 확인하세요.`,
    canonical: `${siteUrl}/calendar/artists/${encodeURIComponent(slug)}`,
    body, siteUrl,
    robots: indexable ? "index,follow,max-image-preview:large" : "noindex,follow",
    includeAds: false,
    image: profileImage || null
  });
}

function artistIndexHtml({ groups, aliases, siteUrl, today }) {
  const entries = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  const confirmedDates = entries.flatMap(([, events]) => events);
  const upcomingArtists = entries.filter(([, events]) => events.some(event => event.concertDate >= today && !["cancelled", "postponed"].includes(event.status))).length;
  const pastDates = confirmedDates.filter(event => event.concertDate < today).length;
  const cards = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([artist, events]) => {
    const sorted = [...events].sort((a, b) => a.concertDate.localeCompare(b.concertDate));
    const next = sorted.find(event => event.concertDate >= today && !["cancelled", "postponed"].includes(event.status));
    const names = languageNames(artist, aliases[artist]);
    return `<a class="artist-index-card" href="./${encodeURIComponent(artistSlug(sorted[0]))}"><span>${escapeHtml(names.korean)}</span><strong>${escapeHtml(artist)}</strong><small>${next ? `다음 공연 ${escapeHtml(humanDate(next.concertDate))}` : `지난 공연일 ${sorted.length}일 기록`}</small></a>`;
  }).join("") || '<p class="empty-row">현재 공식 확인된 아티스트 공연 기록이 없습니다. <a href="../#calendar">전체 공연 달력 보기 →</a></p>';
  const body = `<main class="directory-page artist-directory-page">
    <section class="artist-directory-hero"><div><span class="section-kicker">ARTIST DIRECTORY</span><h1>내한 아티스트</h1><p class="guide-lead">한국어로 검색할 때와 공식 영문·일문 표기가 다르더라도 같은 아티스트를 찾을 수 있도록 이름과 한국 공연 기록을 연결했습니다. 공식 발표가 확인된 공연만 집계하며, 발표 전 소문이나 출처가 충돌하는 일정은 목록에 넣지 않습니다.</p><p class="guide-updated"><a href="../about" rel="author">여일육 편집</a> · 데이터 기준일 ${escapeHtml(today)}</p></div><div class="artist-directory-stats" aria-label="아티스트 디렉터리 요약"><div><span>확인된 아티스트</span><strong>${entries.length}</strong><small>공식 공연 기록 기준</small></div><div><span>예정 공연 보유</span><strong>${upcomingArtists}</strong><small>${escapeHtml(today)} 이후</small></div><div><span>지난 공연일 기록</span><strong>${pastDates}</strong><small>날짜별 공연 수</small></div></div></section>
    <section class="artist-directory-guide"><span class="section-kicker">HOW TO READ</span><h2>목록을 읽는 방법</h2><div class="artist-directory-guide-grid"><article><strong>한글명과 공식 표기</strong><p>카드 위쪽에는 국내에서 주로 쓰는 한글명을, 가운데에는 아티스트가 사용하는 공식 영문·일문 표기를 표시합니다. 캘린더 검색에서는 등록된 별칭도 함께 비교합니다.</p></article><article><strong>다음 공연 날짜</strong><p>오늘 이후 공식 확인된 한국 공연이 있으면 가장 가까운 날짜를 보여줍니다. 이틀 이상 이어지는 공연은 첫 공연일을 표시하고 상세페이지에서 전체 회차를 확인할 수 있습니다.</p></article><article><strong>지난 공연일 기록</strong><p>표시 숫자는 별도 내한 횟수가 아니라 J-LIVE에 확인된 실제 공연 날짜 수입니다. 같은 투어의 이틀 공연도 공연일 2일로 세며, 기록이 추가되면 수치가 바뀔 수 있습니다.</p></article></div></section>
    <section class="artist-directory-list"><div class="artist-directory-heading"><div><span class="section-kicker">CONFIRMED ARTISTS</span><h2>공식 확인 아티스트 목록</h2></div><p>카드를 선택하면 대표곡 3곡, 다음 한국 공연, 공식 확인된 지난 공연일과 예매처를 볼 수 있습니다.</p></div><div class="artist-index-grid">${cards}</div></section>
    <section class="artist-directory-policy"><span class="section-kicker">EDITORIAL STANDARD</span><h2>누구를 목록에 포함하나요</h2><p>한국에서 열리는 공연이 공식 예매처, 주최사 또는 아티스트 공식 채널에서 확인된 일본 아티스트를 다룹니다. 록·팝뿐 아니라 일본 재즈, 애니메이션 음악 연주 프로젝트와 한국 페스티벌 출연도 공식 공연 기록이 있으면 포함할 수 있습니다. 국적이나 장르만으로 자동 등록하지 않으며, 날짜·공연장·예매처가 서로 충돌하거나 아직 발표되지 않은 정보는 확정 목록에서 제외합니다.</p><div class="artist-directory-links"><a href="../guides/verification">검증 기준 자세히 보기 →</a><a href="../reports/2026-jpop-live">2026 내한 데이터 리포트 →</a><a href="../corrections">누락·오류 제보하기 →</a></div></section>
  </main>`;
  return pageShell({
    title: "J-POP 내한 아티스트 목록 | 제이라이브 코리아",
    description: "한국에서 공연하는 일본 아티스트의 예정 공연, 지난 내한 기록과 대표곡을 확인하세요.",
    canonical: `${siteUrl}/calendar/artists/`,
    body,
    siteUrl,
    includeAds: false
  });
}

function mondayFor(today) {
  const date = parseDate(today);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date;
}

// The weekly page is a discovery surface, not a new editorial/index approval.
const isWeeklyPublic = event => (event.status === "confirmed" || (event.status === "pending" && event.hostingStatus === "confirmed"))
  && event.ticketingStatus !== "conflict" && event.verification?.ticketing?.status !== "conflict";
const weeklyNavigation = '<nav class="weekly-nav" aria-label="주간 일정 이동"><a href="../#homeSchedule">전체 예정 공연 보기</a><a href="./archive">지난 주간 일정</a><a href="./">이번 주 일정</a></nav>';

function weeklyTicketIsVerified(event, field) {
  if (!visitor.isVerifiedDate(event, field)) return false;
  // Use the same conservative rule as the homepage spotlight for presales.
  if (field === "presaleDate" && event.verification?.presaleDate?.status !== "confirmed") return false;
  const statuses = [event.ticketingStatus, event.verification?.ticketing?.status];
  if (field === "presaleDate") statuses.push(event.presaleStatus, event.verification?.presale?.status);
  return statuses.every(status => !status || status === "confirmed");
}

function weeklyPageHtml({ events, aliases, editorial, siteUrl, today }) {
  const monday = mondayFor(today);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const start = dateKey(monday);
  const end = dateKey(sunday);
  const publicEvents = events.filter(isWeeklyPublic);
  const concerts = publicEvents
    .filter(event => event.concertDate >= start && event.concertDate <= end)
    .sort((a, b) => a.concertDate.localeCompare(b.concertDate) || timeMinutes(a.time) - timeMinutes(b.time) || a.id.localeCompare(b.id));
  const ticketItems = [];
  const seen = new Set();
  for (const event of publicEvents) {
    for (const [type, date, time, field] of [["선예매", event.presaleDate, event.presaleTime, "presaleDate"], [event.ticketLabel || "일반예매", event.ticketDate, event.ticketTime, "ticketDate"]]) {
      const identity = event.seriesId || (event.vendorUrl && event.venue ? `${event.venue}|${event.vendorUrl}` : event.id);
      const key = JSON.stringify([field, type, event.artist, identity, date, time || "", event.presaleCondition || event.presaleEligibility || event.presaleAudience || ""]);
      if (!date || date < start || date > end || seen.has(key) || !weeklyTicketIsVerified(event, field)) continue;
      seen.add(key);
      ticketItems.push({ event, type, date, time });
    }
  }
  ticketItems.sort((a, b) => a.date.localeCompare(b.date) || timeMinutes(a.time) - timeMinutes(b.time) || a.event.id.localeCompare(b.event.id));
  const artistSlugs = new Map();
  for (const event of events) if (event.status === "confirmed" && !artistSlugs.has(event.artist)) artistSlugs.set(event.artist, artistSlug(event));
  const eventCard = event => {
    const pending = event.status === "pending";
    const slug = artistSlugs.get(event.artist);
    const name = escapeHtml(event.artist);
    const artistLink = slug ? `<a href="../artists/${encodeURIComponent(slug)}">${name}</a>` : `<a href="../events/${encodeURIComponent(event.id)}">${name}</a>`;
    const safeFact = (value, field) => !value || (event.verification?.[field]?.status && event.verification[field].status !== "confirmed") ? "" : value;
    const vendorConfirmed = event.status === "confirmed" || (event.ticketingStatus === "confirmed" && (!event.verification?.ticketing?.status || event.verification.ticketing.status === "confirmed"));
    const vendorLink = vendorConfirmed && event.vendorUrl ? `<a href="${escapeHtml(event.vendorUrl)}" target="_blank" rel="noopener noreferrer" data-track-vendor="${escapeHtml(event.vendor || "미정")}">예매처 확인 ↗</a>` : "";
    const songs = !pending || event.verification?.representativeSongs?.status === "confirmed" ? (event.songs || []) : [];
    return `<article class="weekly-card"><div><span class="section-kicker">${escapeHtml(humanDate(event.concertDate, safeFact(event.time, "concertTime") || "시간 미확인"))}</span><h3>${artistLink}</h3><p>${escapeHtml(safeFact(event.venue, "venue") || "공연장 미확인")} · ${escapeHtml(vendorConfirmed && event.vendor || "예매처 확인 중")}</p>${pending ? '<p>공연 개최 확인 · 일부 세부 정보 확인 중</p>' : ""}</div><div class="weekly-songs">${songs.slice(0, 3).map(song => `<a href="${escapeHtml(song[2])}" target="_blank" rel="noopener noreferrer">▶ ${escapeHtml(song[0])}</a>`).join("")}</div><div class="weekly-actions"><a href="../events/${encodeURIComponent(event.id)}">공연 정보</a>${vendorLink}</div></article>`;
  };
  const body = `<main class="weekly-page"><span class="section-kicker">WEEKLY J-POP</span><h1>${humanDate(start)}–${humanDate(end)}</h1><p class="guide-lead">이 기간 한국에서 열리는 J-POP 공연과 공식 확인된 티켓팅 일정을 정리했습니다. 일부 세부 정보가 확인 중인 공연은 구분하여 표시합니다.</p>${weeklyNavigation}<button class="share-page-button" type="button" data-share-page>이 주간 일정 공유</button>
    <section><h2>주간 공연</h2><div class="weekly-grid">${concerts.length ? concerts.map(eventCard).join("") : '<div class="empty-row"><p>이 기간에는 등록된 공연이 없습니다.</p><a href="../#calendar">전체 달력에서 다른 날짜 보기 →</a></div>'}</div></section>
    <section><h2>주간 티켓팅</h2><div class="weekly-ticket-list">${ticketItems.length ? ticketItems.map(item => `<article><time>${escapeHtml(humanDate(item.date, item.time || "시간 미확인"))}</time><strong>${escapeHtml(item.event.artist)} · ${escapeHtml(item.type)}</strong><span>${escapeHtml(item.event.venue || "공연장 미확인")}</span><a href="../events/${encodeURIComponent(item.event.id)}">공연·예매 정보</a>${item.event.vendorUrl ? `<a href="${escapeHtml(item.event.vendorUrl)}" target="_blank" rel="noopener noreferrer" data-track-vendor="${escapeHtml(item.event.vendor || "미정")}">예매처 확인 ↗</a>` : ""}</article>`).join("") : '<div class="empty-row"><p>이 기간에는 확인된 예매 일정이 없습니다.</p><a href="../#homeSchedule">전체 예매 일정 보기 →</a></div>'}</div></section>
  </main>`;
  return {
    start,
    html: pageShell({
      title: `[내한정보] ${monday.getFullYear()}년 ${monday.getMonth() + 1}월 ${Math.ceil(monday.getDate() / 7)}주차 J-POP 공연·티켓팅`,
      description: `${humanDate(start)}부터 ${humanDate(end)}까지의 J-POP 내한 공연, 선예매와 일반예매 일정입니다.`,
      canonical: `${siteUrl}/calendar/weekly/${start}`,
      body, siteUrl,
      robots: "noindex,follow",
      includeAds: false
    })
  };
}

function weeklyArchiveHtml({ weeks, currentWeek, siteUrl }) {
  const entries = [...new Set(weeks)].filter(week => /^\d{4}-\d{2}-\d{2}$/.test(week) && week < currentWeek).sort().reverse();
  const links = entries.map(week => {
    const sunday = parseDate(week); sunday.setDate(sunday.getDate() + 6);
    return `<li><a href="./${week}">${escapeHtml(humanDate(week))}–${escapeHtml(humanDate(dateKey(sunday)))} →</a></li>`;
  }).join("");
  const body = `<main class="weekly-page"><span class="section-kicker">WEEKLY ARCHIVE</span><h1>지난 주간 일정</h1><p class="guide-lead">당시 공개된 일정을 기록한 페이지입니다. 변경·취소 및 예매 정보는 해당 공연 상세에서 최신 내용을 확인하세요.</p><nav class="weekly-nav"><a href="./">이번 주 일정</a><a href="../#homeSchedule">전체 예정 공연</a></nav><ul>${links || "<li>기록된 지난 주간 일정이 없습니다.</li>"}</ul></main>`;
  return pageShell({ title: "지난 주간 J-POP 내한 일정 | J-LIVE", description: "J-LIVE에 기록된 지난 주간 공연과 예매 일정 목록입니다.", canonical: `${siteUrl}/calendar/weekly/archive`, body, siteUrl, robots: "noindex,follow", includeAds: false });
}

// Keep the original cards in old snapshots, but repair the misleading rotating index link.
function repairWeeklySnapshotNavigation(html) {
  return html.replace(/<nav class="weekly-nav" aria-label="주간 일정 이동">[\s\S]*?<\/nav>/, weeklyNavigation);
}

const updateLabels = {
  announcement: "신규 공연", "ticket-open": "티켓 오픈", "ticket-change": "예매 일정 변경", "extra-show": "추가 회차",
  "extra-seat": "추가 좌석", restock: "취소표", cancellation: "취소", postponement: "연기"
};
const snapshotFields = ["artist", "concertDate", "time", "venue", "vendor", "vendorUrl", "ticketDate", "ticketTime", "presaleDate", "presaleTime", "presaleStatus", "status", "ticketLabel", "verifiedAt", "scheduleVerifiedAt", "priceVerifiedAt", "sources", "price", "priceCurrency", "seatPrices", "ticketAvailability", "ticketStatusVerifiedAt", "ticketStatusSource", "seriesId", "hostingStatus", "ticketingStatus", "verification"];
const snapshotEvents = events => Object.fromEntries(events.map(event => [event.id, Object.fromEntries(snapshotFields.map(field => [field, event[field] ?? null]))]));
const updateId = (event, kind, date) => `${date}-${kind}-${event.id}`.replace(/[^a-zA-Z0-9가-힣._-]+/g, "-");
const makeUpdate = (event, kind, date, summary) => ({
  id: updateId(event, kind, date), date, kind, label: updateLabels[kind], artist: event.artist,
  eventId: event.id, concertDate: event.concertDate, summary,
  url: event.sources?.[0] || event.vendorUrl || "", verifiedAt: event.verifiedAt || date,
  recordedAt: date, dateMeaning: "recorded"
});

function classifyTicketLabel(label = "") {
  if (/취소표/.test(label)) return "restock";
  if (/추가|시야/.test(label)) return "extra-seat";
  return "";
}

function ticketScheduleItems(event) {
  const items = [];
  if (event.presaleDate) items.push(`선예매 ${humanDate(event.presaleDate, event.presaleTime)}`);
  if (event.ticketDate) items.push(`일반예매 ${humanDate(event.ticketDate, event.ticketTime)}`);
  return items;
}

function ticketScheduleSummary(event, prefix) {
  const items = ticketScheduleItems(event);
  if (!items.length) return "";
  return `${prefix} ${items.join(", ")}.`;
}

const comparableTicketScheduleValue = value => value == null || value === "" ? null : value;

function buildUpdateHistory(events, previousSnapshot = {}, previousUpdates = [], today) {
  const additions = [];
  const previousEvents = Object.values(previousSnapshot);
  if (Object.keys(previousSnapshot).length === 0) {
    const seededSeries = new Set();
    const seededTickets = new Set();
    for (const event of events.filter(item => item.status === "confirmed")) {
      const series = `${event.artist}|${event.venue}|${event.vendorUrl || event.vendor || ""}`;
      if (!seededSeries.has(series)) {
        additions.push(makeUpdate(event, "announcement", event.verifiedAt || today, `${humanDate(event.concertDate, event.time)} ${event.venue} 공연이 공식 확인됐습니다.`));
        seededSeries.add(series);
      }
      const ticketSeries = `${series}|${event.presaleDate || ""}|${event.presaleTime || ""}|${event.ticketDate || ""}|${event.ticketTime || ""}`;
      if ((event.presaleDate || event.ticketDate) && !seededTickets.has(ticketSeries)) {
        additions.push(makeUpdate(event, "ticket-open", event.verifiedAt || today, ticketScheduleSummary(event, "예매 일정이 공개됐습니다.")));
        seededTickets.add(ticketSeries);
      }
      const special = classifyTicketLabel(event.ticketLabel);
      if (special) additions.push(makeUpdate(event, special, event.verifiedAt || today, `${event.ticketLabel} 일정이 ${humanDate(event.ticketDate, event.ticketTime)}로 확인됐습니다.`));
    }
  } else {
    for (const event of events) {
      if (event.status !== "confirmed") continue;
      const before = previousSnapshot[event.id];
      const date = event.verifiedAt || today;
      if (!before) {
        const kind = previousEvents.some(item => item.artist === event.artist) ? "extra-show" : "announcement";
        additions.push(makeUpdate(event, kind, date, kind === "extra-show" ? `${humanDate(event.concertDate, event.time)} 추가 회차가 발표됐습니다.` : `${humanDate(event.concertDate, event.time)} ${event.venue} 공연이 발표됐습니다.`));
        if (event.presaleDate || event.ticketDate) additions.push(makeUpdate(event, "ticket-open", date, ticketScheduleSummary(event, "예매 일정이 공개됐습니다.")));
        const special = classifyTicketLabel(event.ticketLabel);
        if (special) additions.push(makeUpdate(event, special, date, `${event.ticketLabel} 일정이 ${humanDate(event.ticketDate, event.ticketTime)}로 확인됐습니다.`));
        continue;
      }
      const status = String(event.status || "").toLowerCase();
      if (before.status !== event.status && /cancel|취소/.test(status)) additions.push(makeUpdate(event, "cancellation", date, `${humanDate(event.concertDate)} 공연 취소가 확인됐습니다.`));
      if (before.status !== event.status && /postpone|연기/.test(status)) additions.push(makeUpdate(event, "postponement", date, `${humanDate(event.concertDate)} 공연 연기가 확인됐습니다.`));
      if (before.status === event.status && before.concertDate !== (event.concertDate ?? null)) additions.push(makeUpdate(event, "postponement", date, `공연일이 ${humanDate(before.concertDate)}에서 ${humanDate(event.concertDate)}로 변경됐습니다.`));
      if (before.status === event.status && before.venue !== (event.venue ?? null)) additions.push(makeUpdate(event, "announcement", date, `공연장이 ${before.venue}에서 ${event.venue}로 변경됐습니다.`));
      if (["ticketDate", "ticketTime", "presaleDate", "presaleTime"].some(field => comparableTicketScheduleValue(before[field]) !== comparableTicketScheduleValue(event[field]))) {
        const hadSchedule = Boolean(before.ticketDate || before.presaleDate);
        const kind = hadSchedule ? "ticket-change" : "ticket-open";
        const currentSchedule = ticketScheduleItems(event).join(", ");
        const previousSchedule = ticketScheduleItems(before).join(", ") || "등록된 일정 없음";
        const summary = currentSchedule
          ? hadSchedule
            ? `예매 일정이 변경됐습니다. 변경 전 ${previousSchedule} → 변경 후 ${currentSchedule}.`
            : `예매 일정이 공개됐습니다. ${currentSchedule}.`
          : "";
        if (summary) additions.push(makeUpdate(event, kind, date, summary));
      }
      const special = classifyTicketLabel(event.ticketLabel);
      if (special && before.ticketLabel !== event.ticketLabel) additions.push(makeUpdate(event, special, date, `${event.ticketLabel} 일정이 ${humanDate(event.ticketDate, event.ticketTime)}로 확인됐습니다.`));
    }
  }
  const merged = new Map(previousUpdates.map(update => [update.id, update.dateMeaning ? update : {
    ...update, recordedAt: update.date, dateMeaning: "recorded"
  }]));
  for (const update of additions) merged.set(update.id, update);
  const deduped = new Map();
  for (const update of merged.values()) {
    const key = `${update.kind}|${update.artist}|${update.date}|${update.summary}`;
    if (!deduped.has(key)) deduped.set(key, update);
  }
  return [...deduped.values()].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}


// One annual planning view rebuilt from public records; editorial approval remains separate.
function annualScheduleHtml({ year = "2027", events = [], aliases = {}, siteUrl, today, artistProfileSlugs = new Map() }) {
  const yearText = String(year);
  if (!/^\d{4}$/.test(yearText)) throw new Error("Invalid annual overview year");
  const isHostingPending = event => event.status === "pending" && event.hostingStatus === "confirmed";
  const validDate = date => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && date.startsWith(yearText + "-") && dateKey(parseDate(date)) === date;
  const seen = new Set();
  const rows = events.filter(event => event.id && event.artist && validDate(event.concertDate)
    && (event.status === "confirmed" || isHostingPending(event))
    && event.ticketingStatus !== "conflict" && event.verification?.ticketing?.status !== "conflict"
    && !seen.has(event.id) && seen.add(event.id))
    .sort((a,b) => a.concertDate.localeCompare(b.concertDate)
      || timeMinutes(a.time) - timeMinutes(b.time) || a.id.localeCompare(b.id));
  const months = Array.from({length:12}, (_,i) => {
    const n = i + 1;
    const key = `${yearText}-${String(n).padStart(2,"0")}`;
    return { n, key, items: rows.filter(item => item.concertDate.startsWith(key + "-")) };
  });
  const now = new Date(`${today}T00:00:00+09:00`);
  const upcoming = rows.filter(item => item.concertDate >= today);
  const published = rows.filter(item => item.status === "confirmed").length;
  const waiting = rows.length - published;
  const uniqueArtists = new Set(rows.map(item => item.artist)).size;
  const rowHtml = event => {
    const names = languageNames(event.artist, aliases[event.artist] || []);
    const name = names.korean !== event.artist ? `${names.korean} (${event.artist})` : event.artist;
    const date = parseDate(event.concertDate);
    const weekday = ["일","월","화","수","목","금","토"][date.getDay()];
    const isPast = event.concertDate < today;
    const ticketDate = event.ticketDate && visitor.isVerifiedDate(event,"ticketDate") ? ticketDateDisplay(event) : "";
    const ticket = isPast ? "지난 공연 기록" : [isHostingPending(event) ? "개최 확인·세부 검증 중" : "", ticketDate ? "일반예매 " + ticketDate : visitor.ticketStatus(event,now).label].filter(Boolean).join(" · ");
    const schedule = visitor.verificationDates(event).schedule;
    const profileSlug = artistProfileSlugs.get(event.artist);
    return `<li class="annual-event"><time class="annual-event-date" datetime="${escapeHtml(event.concertDate)}"><strong>${date.getDate()}</strong><span>${weekday}요일</span></time><div class="annual-event-copy"><a class="annual-event-name" href="../events/${encodeURIComponent(event.id)}">${escapeHtml(name)} <span aria-hidden="true">→</span></a><p>${escapeHtml(event.time || "시간 미확인")} · ${escapeHtml(event.venue || "장소 미확인")}</p><small>${escapeHtml(ticket)}${schedule ? " · 일정 확인 " + escapeHtml(schedule) : " · 일정 확인일 미기록"}</small>${profileSlug ? `<a class="annual-artist-link" href="../artists/${encodeURIComponent(profileSlug)}">아티스트 내한 이력</a>` : ""}</div></li>`;
  };
  const monthHtml = month => {
    const dayCounts = new Map();
    for (const event of month.items) dayCounts.set(event.concertDate, (dayCounts.get(event.concertDate) || 0) + 1);
    const busyDays = [...dayCounts].filter(([,count]) => count > 1);
    const artistCount = new Set(month.items.map(item => item.artist)).size;
    const note = busyDays.length ? `<p class="annual-month-note">${busyDays.map(([day,count]) => `${Number(day.slice(-2))}일 ${count}회`).join(" · ")}: 같은 날 여러 회차가 열립니다. 시작 시각과 공연장 간 이동 시간을 확인하세요.</p>` : "";
    return `<section class="annual-month" id="month-${month.n}" aria-labelledby="annual-month-${month.n}"><h2 id="annual-month-${month.n}">${month.n}월 <span>${month.items.length ? `${month.items.length}회 · ${artistCount}팀` : "공개 기록 0회"}</span></h2>${month.items.length ? note + `<ol class="annual-event-list">${month.items.map(rowHtml).join("")}</ol>` : '<p class="annual-empty">아직 J-LIVE 공개 기록이 없습니다. 미발표 또는 미수록 공연이 있을 수 있습니다.</p>'}</section>`;
  };
  const quickMonth = upcoming.length ? Number(upcoming[0].concertDate.slice(5,7)) : 1;
  const body = `<main class="annual-page">
    <nav class="annual-breadcrumb" aria-label="현재 위치"><a href="../">공연 캘린더</a><span aria-hidden="true"> / </span><span>${yearText}년 내한 일정</span></nav>
    <span class="section-kicker">J-LIVE / YEARLY CALENDAR</span><h1>${yearText}년 J-POP 내한<br>월별 공연 일정</h1>
    <p class="guide-lead">관심 공연을 고르고 날짜가 겹치는지 확인하세요. 공식 출처에 근거한 공개 회차를 모아, 예매와 관람 준비까지 상세 페이지로 연결합니다.</p>
    <div class="annual-stats" aria-label="공개 기록 요약"><div><strong>${rows.length}<small>회</small></strong><span>공개 공연 회차</span></div><div><strong>${uniqueArtists}<small>팀</small></strong><span>아티스트</span></div><div><strong>${upcoming.length}<small>회</small></strong><span>오늘·이후 일정</span></div></div>
    <p class="annual-scope">데이터 기준일 <time datetime="${escapeHtml(today)}">${escapeHtml(today)}</time> (한국 시간) · 일정 확정 ${published}회${waiting ? ` · 개최 확인·세부 검증 중 ${waiting}회` : ""}. 각 공연의 실제 확인일은 아래 표시 또는 상세 페이지를 확인하세요. 전체 내한 공연 시장 통계가 아니며, 취소·연기·정보 충돌 일정은 이 목록에서 제외합니다.</p>
    <nav class="annual-month-nav" aria-label="월별 바로가기">${months.map(month => `<a href="#month-${month.n}"${month.n === quickMonth ? ' class="annual-next-month"' : ""}><strong>${month.n}월</strong><span>${month.items.length}회</span></a>`).join("")}</nav>
    <div class="annual-actions"><a href="../weekly/">이번 주 일정·예매 오픈 →</a><a href="../alerts/">새 공연 알림 신청 →</a></div>
    ${months.map(monthHtml).join("")}
    <section class="annual-planning" aria-labelledby="annual-planning-title"><span class="section-kicker">PLAN YOUR SHOW</span><h2 id="annual-planning-title">내한 공연을 고른 뒤</h2><ol>
      <li><h3>예매 전</h3><p>일반예매와 선예매 날짜는 공연 날짜와 다릅니다. 아직 오픈되지 않은 회차는 이번 주 목록에서 확인하고, 이미 예매가 열린 회차는 날짜만으로 판매 중이라고 판단하지 마세요.</p><a href="../weekly/">예매 일정 찾아보기 →</a></li>
      <li><h3>권종을 고를 때</h3><p>같은 가격이라도 스탠딩과 지정석은 관람 방식이 다릅니다. VIP 특전, 매수 제한, 본인 확인, 시야 제한은 공연 상세의 공식 조건을 비교하세요.</p><a href="../guides/standing-concert">스탠딩 공연 준비 안내 →</a></li>
      <li><h3>공연 당일</h3><p>주최사의 최신 입장 안내, 티켓 수령과 반입 조건을 확인하고 귀가 경로를 미리 확보하세요. 이름이 비슷한 공연장은 실제 주소를 다시 확인합니다.</p><a href="../guides/venues/">공연장 가이드 →</a></li></ol>
      <p class="annual-scope">공식 출처 확인 범위와 AI 보조 편집 원칙은 <a href="../guides/verification">편집·검증 기준</a>에 공개되어 있습니다. 잘못된 정보는 <a href="../corrections">수정 요청</a>으로 알려주세요.</p>
    </section>
  </main>`;
  return pageShell({
    title: `${yearText}년 J-POP 내한 공연 월별 일정 | 제이라이브 코리아`,
    description: `${yearText}년 한국 J-POP 내한 공연 일정과 같은 날 열리는 회차를 월별로 보고 예매·입장 준비를 확인하세요.`,
    canonical: `${siteUrl}/calendar/reports/${yearText}-jpop-calendar`,
    body, siteUrl, robots:"noindex,follow", includeAds:false
  }).replace("</head>", '  <link rel="stylesheet" href="../annual-overview.css?v=20261226">\n</head>');
}

function updatesPageHtml({ updates, siteUrl, validEventIds = null }) {
  const hasPage = eventId => eventId && (!validEventIds || validEventIds.has(eventId));
  const cards = updates.slice(0, 100).map(update => {
    const date = update.recordedAt || update.date;
    const recorded = update.dateMeaning === "recorded" || !update.dateMeaning;
    const label = recorded && ["announcement", "ticket-open"].includes(update.kind) ? "J-LIVE 기록" : update.label;
    const dateNote = recorded ? "J-LIVE에 정보를 추가하거나 공식 내용을 다시 확인한 날" : "공식 발표·변경일";
    const summary = recorded && update.kind === "announcement"
      ? update.summary.replace(/공연이 (?:발표됐습니다|공식 확인됐습니다)\.?$/, "공연 정보를 J-LIVE에 추가했습니다. 공식 발표일은 출처에서 확인하세요.")
      : recorded && update.kind === "ticket-open"
        ? update.summary.replace(/^예매 일정이 공개됐습니다\./, "예매 일정을 J-LIVE에 기록했습니다.")
        : update.summary;
    return `<article class="update-card" data-kind="${escapeHtml(update.kind)}"><time datetime="${escapeHtml(date)}">${escapeHtml(humanDate(date))}</time><span>${escapeHtml(label)}</span><h2>${escapeHtml(update.artist)}</h2><p>${escapeHtml(summary)}</p><small class="update-date-note">${escapeHtml(dateNote)}</small><div>${hasPage(update.eventId) ? `<a href="./events/${encodeURIComponent(update.eventId)}">공연 정보</a>` : update.eventId ? '<span class="update-pending">상세 검증 중</span>' : ""}${update.url ? `<a href="${escapeHtml(update.url)}" target="_blank" rel="noopener noreferrer">공식 출처 ↗</a>` : ""}</div></article>`;
  }).join("");
  return pageShell({
    title: "J-POP 내한 공연 업데이트 | 제이라이브 코리아",
    description: "신규 공연, 예매 일정 변경, 추가 좌석·회차와 공연 취소·연기 기록을 날짜순으로 확인하세요.",
    canonical: `${siteUrl}/calendar/updates`,
    body: `<main class="updates-page"><span class="section-kicker">CHANGELOG</span><h1>공연 업데이트</h1><p class="guide-lead">공식 발표일과 J-LIVE 기록일을 구분해, 무엇이 언제 확인·변경됐는지 공식 출처와 함께 남깁니다.</p><div class="update-feed">${cards || '<p class="empty-row">기록된 변경 사항이 없습니다.</p>'}</div></main>`,
    siteUrl,
    depth: ".",
    robots: "noindex,follow",
    includeAds: false
  });
}

module.exports = {
  annualScheduleHtml, artistIndexHtml, artistPageHtml, artistSlug, buildUpdateHistory, dateKey, humanDate,
  mondayFor, repairWeeklySnapshotNavigation, snapshotEvents, timeMinutes, updatesPageHtml, weeklyArchiveHtml, weeklyPageHtml
};
