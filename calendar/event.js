"use strict";

const config = window.JLIVE_CONFIG || {};
const editorial = window.JLIVE_CONTENT || { artists: {}, venues: {}, ticketTips: {} };
const params = new URLSearchParams(location.search);
// A generated event document owns its identity and verified editorial metadata.
// A query parameter is only a fallback for an unpopulated legacy shell.
const serverEventId = document.body.dataset.eventId || "";
const eventId = serverEventId || params.get("id") || "";
const weekdaysLong = ["일", "월", "화", "수", "목", "금", "토"];

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
})[character]);

function parseDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function humanDate(value, time = "") {
  if (!value) return "미정";
  const date = parseDate(value);
  const text = `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일(${weekdaysLong[date.getDay()]})`;
  return time ? `${text} ${time}` : text;
}

function isPublicEvent(event) {
  return ["confirmed", "cancelled", "postponed"].includes(event.status)
    || (event.status === "pending" && event.hostingStatus === "confirmed");
}

function ticketDateDisplay(event) {
  if (!event.ticketDate) return window.JLIVE_VISITOR?.ticketStatus(event).label || "정보 미확인";
  if (!window.JLIVE_VISITOR?.isVerifiedDate(event, "ticketDate")) return "예매 일정 미확인";
  return humanDate(event.ticketDate, event.ticketTime);
}

function presaleDisplay(event) {
  if (event.presaleDate) return window.JLIVE_VISITOR?.isVerifiedDate(event, "presaleDate") ? humanDate(event.presaleDate, event.presaleTime) : "예매 일정 미확인";
  if (event.presaleStatus === "none") return "없음";
  if (event.presaleStatus === "checking") return "예매 일정 확인 중";
  if (event.ticketingStatus === "pending_announcement" || event.verification?.ticketing?.status === "pending_announcement") return "예매 일정 발표 대기";
  if (event.ticketingStatus === "conflict" || event.verification?.ticketing?.status === "conflict") return "예매 일정 확인 중";
  return "예매 일정 미확인";
}

function ticketAvailabilityDisplay(event) {
  const status = window.JLIVE_VISITOR?.ticketAvailability(event);
  return status ? `${status.label}${status.note ? ` · ${status.note}` : ""}` : "현재 판매 상태는 공식 예매처에서 확인";
}

function priceDisplay(event) {
  if (Array.isArray(event.seatPrices) && event.seatPrices.length) {
    return event.seatPrices.map(item => `${item.name} ${Number(item.price).toLocaleString("ko-KR")}원`).join(" · ");
  }
  return editorial.ticketGuides?.[event.artist]?.price || window.JLIVE_VISITOR?.priceStatus(event).label || "가격 미확인";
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

function isoDateTime(date, time) {
  if (!date) return "";
  const matched = String(time || "").match(/(오전|오후|낮)\s*(\d{1,2}):(\d{2})/);
  if (!matched) return date;
  let hour = Number(matched[2]);
  if (matched[1] === "오후" && hour < 12) hour += 12;
  if (matched[1] === "오전" && hour === 12) hour = 0;
  return `${date}T${String(hour).padStart(2, "0")}:${matched[3]}:00+09:00`;
}

function sameSeries(left, right) {
  return left.artist === right.artist
    && left.venue === right.venue
    && (left.vendorUrl || left.vendor || "") === (right.vendorUrl || right.vendor || "");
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
        + (Math.abs(parseDate(item.concertDate) - parseDate(event.concertDate)) <= 30 * 86400000 ? 2 : 0)
    }))
    .sort((left, right) => right.score - left.score || left.item.concertDate.localeCompare(right.item.concertDate))
    .filter(({ item }) => !seenArtists.has(item.artist) && seenArtists.add(item.artist))
    .slice(0, 3)
    .map(({ item }) => item);
}

function renderRelatedEvents(event, events) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const base = location.pathname.includes("/calendar/events/") ? "./" : "./events/";
  const related = relatedEvents(event, events, today);
  const section = document.querySelector(".related-events-section");
  section.hidden = related.length === 0;
  document.querySelector("#relatedEvents").innerHTML = related.map(item => `
    <a href="${base}${encodeURIComponent(item.id)}" data-related-event="${escapeHtml(item.id)}">
      <span>${escapeHtml(item.genre || "J-POP")}</span>
      <strong>${escapeHtml(item.artist)}</strong>
      <p>${escapeHtml(humanDate(item.concertDate, item.time))}</p>
      <em>${escapeHtml(item.venue)}</em>
    </a>`).join("");
}

function renderSeries(event, events) {
  const series = events
    .filter(item => isPublicEvent(item) && sameSeries(item, event))
    .sort((a, b) => a.concertDate.localeCompare(b.concertDate) || (a.time || "").localeCompare(b.time || ""));
  const summary = document.querySelector("#seriesSummary");
  const dates = document.querySelector("#seriesDates");
  if (!summary || !dates) return series;
  summary.textContent = series.length > 1
    ? `이번 내한은 ${series.length}회 공연으로 진행됩니다. 날짜별 공연 시각과 예매 조건을 확인하세요.`
    : "";
  const base = location.pathname.includes("/calendar/events/") ? "./" : "./events/";
  dates.innerHTML = series.map(item => `
    <li class="${item.id === event.id ? "active" : ""}">
      <a href="${base}${encodeURIComponent(item.id)}">${escapeHtml(humanDate(item.concertDate, item.time))}</a>
    </li>`).join("");
  return series;
}

function addStructuredData(event) {
  const canonicalElement = document.querySelector("#canonicalLink");
  const canonical = canonicalElement?.getAttribute("href") || (location.pathname.includes("/calendar/events/")
    ? `${config.siteUrl || location.origin}/calendar/events/${encodeURIComponent(event.id)}`
    : `${config.siteUrl || location.origin}/calendar/event?id=${encodeURIComponent(event.id)}`);
  const existingScript = document.querySelector("#eventStructuredData");
  if (serverEventId === event.id && existingScript?.textContent.trim()) return;
  const script = existingScript || document.createElement("script");
  script.type = "application/ld+json";
  script.id = "eventStructuredData";
  const eventStatus = event.status === "cancelled" ? "https://schema.org/EventCancelled" : event.status === "postponed" ? "https://schema.org/EventPostponed" : "https://schema.org/EventScheduled";
  script.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "MusicEvent",
    name: `${event.artist} 내한 공연`,
    startDate: isoDateTime(event.concertDate, event.time),
    eventStatus,
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: event.venue,
      address: { "@type": "PostalAddress", addressCountry: "KR" }
    },
    performer: { "@type": "MusicGroup", name: event.artist },
    offers: event.vendorUrl ? {
      "@type": "Offer",
      url: event.vendorUrl,
      validFrom: isoDateTime(event.ticketDate, event.ticketTime)
    } : undefined,
    url: canonical
  });
  if (!script.isConnected) document.head.append(script);
}

function hydrateEventMetadata(event, events) {
  const canonicalElement = document.querySelector("#canonicalLink");
  // Preserve the generator's reviewed/localized title, description, OG data,
  // canonical representative and index directive on ordinary event URLs.
  if (serverEventId === event.id && canonicalElement?.getAttribute("href")) return;

  const [year, month, day] = event.concertDate.split("-").map(Number);
  const title = `${event.artist} 내한 ${year} | ${month}월 ${day}일 공연·예매 정보`;
  const description = `${humanDate(event.concertDate, event.time)}, ${event.venue}에서 열리는 ${event.artist} 내한 공연의 예매 일정과 공식 출처입니다.`;
  document.title = title;
  const descriptionElement = document.querySelector('meta[name="description"]');
  if (descriptionElement) descriptionElement.content = description;
  // A legacy shell is not index-approved; its canonical is the corresponding
  // generated clean route (or series representative), never a query URL.
  const series = events.filter(item => sameSeries(item, event) && (event.status === "confirmed" ? item.status === "confirmed" : isPublicEvent(item)))
    .sort((a, b) => a.concertDate.localeCompare(b.concertDate) || (a.time || "").localeCompare(b.time || ""));
  const today = window.JLIVE_VISITOR.seoulDateParts().date;
  const primary = series.find(item => item.concertDate >= today) || series.at(-1) || event;
  const canonical = `${config.siteUrl || location.origin}/calendar/events/${encodeURIComponent(primary.id)}`;
  if (canonicalElement) canonicalElement.href = canonical;
  for (const [property, content] of [["og:title", title], ["og:description", description], ["og:url", canonical]]) {
    const element = document.querySelector(`meta[property="${property}"]`);
    if (element) element.content = content;
  }
}

function renderEvent(event, events) {
  document.body.dataset.eventId = event.id;
  hydrateEventMetadata(event, events);

  document.querySelector("#eventArtist").textContent = event.artist;
  document.querySelector("#eventGenre").textContent = event.genre || "J-POP";
  const statusPrefix = event.status === "cancelled" ? "공식 취소 · " : event.status === "postponed" ? "공식 연기 · " : "";
  document.querySelector("#eventSummary").textContent = `${statusPrefix}${humanDate(event.concertDate, event.time)} · ${event.venue}`;
  renderSeries(event, events);
  const artistIntro = document.querySelector("#artistIntro");
  if (artistIntro) artistIntro.textContent = editorial.artistProfiles?.[event.artist]?.summary || "";
  const venueGuide = document.querySelector("#venueGuide");
  if (venueGuide) venueGuide.textContent = editorial.venues[event.venue] || "";
  const ticketTip = document.querySelector("#ticketTip");
  if (ticketTip) ticketTip.textContent = editorial.ticketTips[event.vendor] ||
    "공식 예매처 로그인과 본인인증, 결제수단을 미리 점검하고 공지된 예매 시작 시각보다 여유 있게 접속하세요.";

  document.querySelector("#factDate").textContent = humanDate(event.concertDate, event.time);
  document.querySelector("#factVenue").textContent = event.venue;
  document.querySelector("#factPresale").textContent = presaleDisplay(event);
  document.querySelector("#factTicket").textContent = ticketDateDisplay(event);
  document.querySelector("#factVendor").textContent = event.vendor || "미정";
  document.querySelector("#factPrice").textContent = priceDisplay(event);
  document.querySelector("#factAvailability").textContent = ticketAvailabilityDisplay(event);
  const verificationDates = window.JLIVE_VISITOR?.verificationDates(event) || {};
  document.querySelector("#factScheduleVerified").textContent = verificationDates.schedule || "미기록";
  document.querySelector("#factPriceVerified").textContent = verificationDates.price || "미기록";
  document.querySelector("#eventVerified").textContent = window.JLIVE_VISITOR?.verificationSummary(event) || `일정 확인 ${verificationDates.schedule || "미기록"} · 가격 확인 ${verificationDates.price || "미기록"} · 판매 상태 확인 ${verificationDates.availability || "미확인"}`;

  const ticket = document.querySelector("#eventTicket");
  const action = window.JLIVE_VISITOR.ticketAction(event);
  ticket.hidden = false;
  ticket.href = action.href || "#eventSources";
  ticket.textContent = action.href ? action.label + " ↗" : "공식 출처 보기 ↓";
  if (action.href) {
    ticket.target = "_blank";
    ticket.rel = "noopener noreferrer";
    ticket.dataset.trackVendor = event.vendor || "미정";
  } else {
    ticket.removeAttribute("target");
    ticket.removeAttribute("rel");
    delete ticket.dataset.trackVendor;
  }
  renderPersonalActions(event);
  const correctionBase = location.pathname.includes("/calendar/events/") ? "../corrections" : "./corrections";
  document.querySelector("#correctionLink").href = `${correctionBase}?event=${encodeURIComponent(event.id)}&artist=${encodeURIComponent(event.artist)}`;

  const songsElement = document.querySelector("#eventSongs");
  if (songsElement) songsElement.innerHTML = (event.songs || []).slice(0, 3).map(song => {
    return `
    <a class="song" href="${escapeHtml(song[2])}" target="_blank" rel="noopener noreferrer">
      <span class="play">▶</span><span>${escapeHtml(song[0])}</span><em>YouTube 영상</em>
    </a>`;
  }).join("");
  document.querySelector("#eventSources").innerHTML = (event.sources || []).map(source => {
    const url = typeof source === "object" ? source.url : source;
    return `<a class="source-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(sourceLabel(source))} ↗</a>`;
  }).join("");
  renderRelatedEvents(event, events);

  const photo = document.querySelector("#eventPhoto");
  if (photo) {
    const staticPhoto = photo.getAttribute("src");
    const localPhoto = window.JLIVE_ARTIST_IMAGES.localUrl(event);
    const photoUrl = staticPhoto || localPhoto;
    photo.hidden = !photoUrl;
    if (photoUrl && !staticPhoto) photo.src = photoUrl;
    if (photoUrl) photo.onerror = () => {
      photo.onerror = null;
      photo.removeAttribute("src");
      photo.hidden = true;
    };
  }

  addStructuredData(event);
  const loading = document.querySelector("#eventLoading");
  loading.replaceChildren();
  loading.hidden = true;
  document.querySelector("#eventArticle").hidden = false;
}

function renderPersonalActions(event) {
  const favoriteApi = window.JLIVE_FAVORITES;
  const buttons = [["events", event.id, document.querySelector("#eventSaveButton")],["artists", event.artist, document.querySelector("#eventArtistSaveButton")]];
  const feedback = document.querySelector("#eventActionFeedback");
  const update = () => {
    const saved = favoriteApi.read();
    for (const [kind, value, button] of buttons) {
      const selected = saved[kind].includes(value);
      button.hidden = false;
      button.setAttribute("aria-pressed", String(selected));
      button.textContent = selected ? kind === "events" ? "✓ 공연 저장됨" : "✓ 관심 등록됨" : kind === "events" ? "＋ 공연 저장" : "♡ 아티스트 관심";
    }
  };
  for (const [kind, value, button] of buttons) button.addEventListener("click", () => {
    const saved = favoriteApi.read();
    const saving = !saved[kind].includes(value);
    const next = favoriteApi.write({...saved,[kind]:favoriteApi.toggle(saved[kind],value)});
    window.dispatchEvent(new CustomEvent("jlive:favorites-changed", {detail:next}));
    window.JLIVE_ANALYTICS.track("favorites_snapshot", {events:next.events.length, artists:next.artists.length});
    if (saving) window.JLIVE_ANALYTICS.track("favorite_save", kind === "events" ? {type:kind,event_id:value} : {type:kind,artist:value});
    update();
    if (feedback) feedback.textContent = saving ? "이 브라우저에 저장했어요." : "저장을 해제했어요.";
  });
  window.addEventListener("storage", event => { if (event.key === favoriteApi.STORAGE_KEY) update(); });
  window.addEventListener("pageshow", update);
  update();

  const prices = (event.seatPrices || []).filter(item => Number.isFinite(Number(item.price)) && Number(item.price) > 0);
  document.querySelector("#eventQuickPrice").textContent = prices.length
    ? prices.every(item => (item.priceCurrency || event.priceCurrency || "KRW") === "KRW")
      ? `${prices.length > 1 ? "최저 " : ""}${Math.min(...prices.map(item => Number(item.price))).toLocaleString("ko-KR")}원`
      : "좌석별 가격 확인"
    : window.JLIVE_VISITOR.priceStatus(event).label;
  const availability = window.JLIVE_VISITOR.ticketAvailability(event);
  document.querySelector("#eventQuickState").textContent = availability.key === "unknown"
    ? window.JLIVE_VISITOR.ticketStatus(event).label + " · 판매 미확인"
    : `${availability.label}${availability.note ? " · " + availability.note : ""}`;
  const calendars = document.querySelector("#eventCalendarActions");
  const kinds = ["concert", "presale", "ticket"].filter(kind => window.JLIVE_ICAL.eligible(event,kind));
  calendars.hidden = kinds.length === 0;
  calendars.replaceChildren();
  for (const kind of kinds) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = (kind === "concert" ? "공연" : kind === "presale" ? "선예매" : event.ticketLabel || "일반예매") + " 캘린더 추가";
    button.addEventListener("click", () => {
      if (window.JLIVE_ICAL.download(event,kind) && feedback) feedback.textContent = "캘린더 파일을 다운로드했어요.";
    });
    calendars.append(button);
  }
}

async function initializeEvent() {
  if (!eventId) throw new Error("공연 식별자가 없습니다.");
  const loading = document.querySelector("#eventLoading");
  if (document.querySelector("#eventArticle").hidden) {
    loading.textContent = "공연 정보를 불러오는 중입니다.";
    loading.hidden = false;
  }
  const events = await window.JLIVE_EVENT_DATA.loadEvents(fetch, window.JLIVE_VISITOR.seoulDateParts().date, { staticUrl: "/calendar/data/events.json" });
  const event = events.find(item => item.id === eventId && isPublicEvent(item));
  if (!event) throw new Error("공연을 찾을 수 없습니다.");
  renderEvent(event, events);
}

document.querySelector("#relatedEvents").addEventListener("click", clickEvent => {
  const link = clickEvent.target.closest("[data-related-event]");
  if (link) window.JLIVE_ANALYTICS.track("event_detail_open", { event_id: link.dataset.relatedEvent, source: "related_events" });
});

initializeEvent().catch(error => {
  const indexPath = location.pathname.includes("/calendar/events/") ? "../" : "./";
  const loading = document.querySelector("#eventLoading");
  document.querySelector("#eventArticle").hidden = true;
  document.querySelectorAll(".google-auto-placed, ins.adsbygoogle, [data-ad-status]").forEach(element => element.remove());
  document.querySelectorAll('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]').forEach(element => element.remove());
  loading.hidden = false;
  loading.innerHTML = `<strong>공연 정보를 표시할 수 없습니다.</strong><span>${escapeHtml(error.message)}</span><a href="${indexPath}">전체 달력으로 돌아가기</a>`;
});
