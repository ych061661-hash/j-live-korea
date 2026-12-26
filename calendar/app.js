"use strict";

const typeLabels = { concert: "공연", ticket: "일반예매", presale: "선예매", festival: "페스티벌" };
const weekdays = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];
const filters = new Set(Object.keys(typeLabels));
const personalToolsTemplate = document.querySelector("#personalToolsTemplate");
if (personalToolsTemplate && !document.querySelector("#myShows")) {
  personalToolsTemplate.replaceWith(personalToolsTemplate.content.cloneNode(true));
}

const calendarSection = document.querySelector("#calendar");
const calendar = document.querySelector("#calendarGrid");
const calendarDateList = document.querySelector("#calendarDateList");
const calendarWeekdays = document.querySelector("#calendarWeekdays");
const calendarListStatus = document.querySelector("#calendarListStatus");
const weekendEvents = document.querySelector("#weekendEvents");
const weekendSpotlight = document.querySelector(".weekend-spotlight");
const weekendKicker = document.querySelector("#weekendKicker")
  || document.querySelector(".weekend-heading .section-kicker");
const weekendTitle = document.querySelector("#weekendTitle");
const weekendCopy = document.querySelector("#weekendCopy")
  || document.querySelector(".weekend-heading > p");
const attendanceRanking = document.querySelector("#attendanceRanking");
const attendanceEmpty = document.querySelector("#attendanceEmpty");
const attendanceBoard = document.querySelector("#attendanceBoard");
const artistSearch = document.querySelector("#artistSearch");
const artistSearchResults = document.querySelector("#artistSearchResults");
const artistSearchReset = document.querySelector("#artistSearchReset");
const homeSchedule = document.querySelector("#homeSchedule");
const homeScheduleDisclosure = document.querySelector("#homeScheduleDisclosure");
const homeScheduleCount = document.querySelector("#homeScheduleCount");
const homeScheduleCollapseBottom = document.querySelector("#homeScheduleCollapseBottom");
const homeScheduleList = document.querySelector("#homeScheduleList");
const homeScheduleStatus = document.querySelector("#homeScheduleStatus");
const homeTicketFallback = document.querySelector("#homeTicketFallback");
const myShowEvents = document.querySelector("#myShowEvents");
const myShowsEmpty = document.querySelector("#myShowsEmpty");
const myShows = document.querySelector("#myShows");
const myShowsNav = document.querySelector("#myShowsNav");
const myShowsSummary = document.querySelector("#myShowsSummary");
const myShowsRecordLink = document.querySelector("#myShowsRecordLink");
const attendanceLedgerDisclosure = document.querySelector("#attendanceLedgerDisclosure");
const myShowsUpcomingCount = document.querySelector("#myShowsUpcomingCount");
const myShowsWeeklySales = document.querySelector("#myShowsWeeklySales");
const myShowsAttendanceCount = document.querySelector("#myShowsAttendanceCount");
const myShowsFeature = document.querySelector("#myShowsFeature");
const myShowsFeatureLink = document.querySelector("#myShowsFeatureLink");
const myShowsFeatureImage = document.querySelector("#myShowsFeatureImage");
const myShowsFeatureArtist = document.querySelector("#myShowsFeatureArtist");
const myShowsFeatureMeta = document.querySelector("#myShowsFeatureMeta");
const myShowsFeatureDday = document.querySelector("#myShowsFeatureDday");
const myShowsFeatureNav = document.querySelector("#myShowsFeatureNav");
const myShowsFeaturePosition = document.querySelector("#myShowsFeaturePosition");
const myShowsFeaturePrev = document.querySelector("#myShowsFeaturePrev");
const myShowsFeatureNext = document.querySelector("#myShowsFeatureNext");
const myShowsAlerts = document.querySelector("#myShowsAlerts");
const savedArtists = document.querySelector("#savedArtists");
const saveEventButton = document.querySelector("#saveEventButton");
const saveArtistButton = document.querySelector("#saveArtistButton");
const alertButton = document.querySelector("#alertButton");
const alertPlan = document.querySelector("#alertPlan");
const attendanceAddButton = document.querySelector("#attendanceAddButton");
const attendanceImageButton = document.querySelector("#attendanceImageButton");
const attendanceFormWrap = document.querySelector("#attendanceFormWrap");
const attendanceForm = document.querySelector("#attendanceForm");
const attendanceCancelButton = document.querySelector("#attendanceCancelButton");
const attendanceFormTotal = document.querySelector("#attendanceFormTotal");
const attendanceEventSearch = document.querySelector("#attendanceEventSearch");
const attendanceEventResults = document.querySelector("#attendanceEventResults");
const attendancePriceOptions = document.querySelector("#attendancePriceOptions");
const attendanceShowCount = document.querySelector("#attendanceShowCount");
const attendanceTicketCount = document.querySelector("#attendanceTicketCount");
const attendanceTotal = document.querySelector("#attendanceTotal");
const attendanceRecords = document.querySelector("#attendanceRecords");
const attendanceRecordsEmpty = document.querySelector("#attendanceRecordsEmpty");
let artistAliases = {};
let schedules = [];
let schedulesReady = false;
let festivalLineups = [];
let attendanceSchedules = [];
let updates = [];
let historicalLoad = null;
let historicalAttendance = [];
let updatesLoad = null;
let selectedId = "";
let selectedType = "concert";
let selectedDateKey = "";
let viewDate = new Date();
let savedFavorites = window.JLIVE_FAVORITES.read();
let attendanceLog = window.JLIVE_ATTENDANCE.read();
let alertSettings = window.JLIVE_ALERTS.read();
let emptySearchTimer = 0;
let myShowsFeatureSchedules = [];
let myShowsFeatureIndex = 0;
let mobileDetailHistoryActive = false;
let mobileDetailScrollY = 0;
let mobileDetailReturnFocus = null;
let mobileDetailReturnFocusSelector = "";
let mobileDetailRestoreSearchResults = false;
let homeScheduleView = "concert";
let calendarMode = "grid";
let restoredHomeScheduleState = null;
const homeScheduleStateKey = "j-live-home-schedule-state";
const mobileQuery = window.matchMedia("(max-width: 820px)");

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
})[char]);
const typeLabel = (type, schedule) => type === "ticket" && schedule.ticketLabel
  ? schedule.ticketLabel
  : typeLabels[type];

function parseDate(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(key) {
  if (!key) return "미정";
  const date = parseDate(key);
  return `${date.getMonth() + 1}월 ${date.getDate()}일 ${weekdays[date.getDay()]}`;
}

function formatAttendanceDate(key) {
  if (!key) return "미정";
  const date = parseDate(key);
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일 ${weekdays[date.getDay()]}`;
}

function formatScheduleDate(key, time = "") {
  const formatted = formatDate(key);
  return key && time ? `${formatted} · ${time}` : formatted;
}

function isPublicSchedule(schedule) {
  return schedule.status === "confirmed"
    || (schedule.status === "pending" && schedule.hostingStatus === "confirmed");
}

function ticketDateDisplay(schedule) {
  if (!schedule.ticketDate) return window.JLIVE_VISITOR?.ticketStatus(schedule).label || "정보 미확인";
  if (!window.JLIVE_VISITOR?.isVerifiedDate(schedule, "ticketDate")) return "예매 일정 미확인";
  return formatScheduleDate(schedule.ticketDate, schedule.ticketTime);
}

function scheduleVerificationDisplay(schedule) {
  const dates = window.JLIVE_VISITOR?.verificationDates(schedule) || {};
  return `일정 확인 ${dates.schedule || "미기록"} · 가격 확인 ${dates.price || "미기록"} · 판매 상태 확인 ${dates.availability || "미확인"}`;
}

function timeMinutes(value = "") {
  if (window.JLIVE_VISITOR) return window.JLIVE_VISITOR.timeMinutes(value);
  const match = String(value).match(/(오전|오후|낮|밤)?\s*(\d{1,2})(?::(\d{2}))?/);
  if (!match) return Number.MAX_SAFE_INTEGER;
  let hour = Number(match[2]);
  const minute = Number(match[3] || 0);
  if (["오후", "밤"].includes(match[1]) && hour < 12) hour += 12;
  if (match[1] === "오전" && hour === 12) hour = 0;
  return hour * 60 + minute;
}

function seoulDateParts(now = new Date()) {
  if (window.JLIVE_VISITOR) return window.JLIVE_VISITOR.seoulDateParts(now);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const value = type => parts.find(part => part.type === type)?.value || "";
  return { date: `${value("year")}-${value("month")}-${value("day")}`, minutes: Number(value("hour")) * 60 + Number(value("minute")) };
}

function hasStarted(schedule, now = new Date()) {
  const current = seoulDateParts(now);
  if (schedule.concertDate < current.date) return true;
  if (schedule.concertDate > current.date || !schedule.time) return false;
  return timeMinutes(schedule.time) <= current.minutes;
}

function homeScheduleIsPublic(schedule) {
  return isPublicSchedule(schedule)
    && schedule.ticketingStatus !== "conflict"
    && schedule.verification?.ticketing?.status !== "conflict";
}

function homeArtistName(schedule) {
  const names = [schedule.artist, ...(artistAliases[schedule.artist] || [])]
    .map(name => String(name || "").trim())
    .filter((name, index, all) => name && all.indexOf(name) === index);
  const korean = names.find(name => /[가-힣]/.test(name));
  return korean && korean !== schedule.artist ? `${korean} (${schedule.artist})` : schedule.artist;
}

function homePriceMarkup(schedule) {
  const prices = (schedule.seatPrices || []).filter(price => Number.isFinite(Number(price.price)) && price.price > 0);
  if (!prices.length) return window.JLIVE_VISITOR?.priceStatus(schedule).label || "가격 미확인";
  const currencies = [...new Set(prices.map(item => item.priceCurrency || schedule.priceCurrency || "KRW"))];
  if (currencies.length !== 1 || currencies[0] !== "KRW") return escapeHtml(prices.map(item => `${item.name} ${Number(item.price).toLocaleString("ko-KR")} ${item.priceCurrency || schedule.priceCurrency || ""}`.trim()).join(" · "));
  const minimum = Math.min(...prices.map(price => Number(price.price)));
  const detail = prices.map(price => `${price.name} ${Number(price.price).toLocaleString("ko-KR")}원`).join(" · ");
  return prices.length === 1 ? escapeHtml(detail) : `<span>최저 ${minimum.toLocaleString("ko-KR")}원</span><details><summary>좌석별 가격 ${prices.length}개</summary><span>${escapeHtml(detail)}</span></details>`;
}

function scheduleSearchFields(schedule) {
  const dates = [schedule.concertDate, schedule.ticketDate, schedule.presaleDate].filter(Boolean).flatMap(value => {
    const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return [];
    return [`${Number(match[2])}월 ${Number(match[3])}일`, `${Number(match[2])}월${Number(match[3])}일`, `${Number(match[2])}/${Number(match[3])}`];
  });
  return [schedule.artist, ...(artistAliases[schedule.artist] || []), schedule.venue, schedule.concertDate, schedule.ticketDate, schedule.presaleDate, ...dates].filter(Boolean);
}

function scheduleMatchesSearch(schedule, query) {
  const normalized = normalizeSearchText(query);
  return !normalized || scheduleSearchFields(schedule).some(value => normalizeSearchText(value).includes(normalized));
}

function homeMatchesSearch(schedule, query) {
  if (!query) return true;
  return scheduleMatchesSearch(schedule, query);
}

function homeSeriesKey(schedule) {
  return [schedule.artist, schedule.venue, schedule.vendorUrl || schedule.vendor || ""].join("\u0000");
}

function homePriceSummary(schedule) {
  const prices = (schedule.seatPrices || []).filter(item => Number.isFinite(Number(item.price)) && Number(item.price) > 0);
  if (!prices.length) return window.JLIVE_VISITOR.priceStatus(schedule).label;
  const currencies = [...new Set(prices.map(item => item.priceCurrency || schedule.priceCurrency || "KRW"))];
  if (currencies.length !== 1 || currencies[0] !== "KRW")
    return prices.map(item => `${item.name} ${Number(item.price).toLocaleString("ko-KR")} ${item.priceCurrency || schedule.priceCurrency || ""}`.trim()).join(" · ");
  return `${prices.length > 1 ? "최저 " : ""}${Math.min(...prices.map(item => Number(item.price))).toLocaleString("ko-KR")}원`;
}

function renderHomeConcertCard(series) {
  const occurrences = Array.isArray(series) ? series : [series];
  const schedule = occurrences[0];
  const ticketState = window.JLIVE_VISITOR.ticketStatus(schedule);
  const availability = window.JLIVE_VISITOR.ticketAvailability(schedule);
  const status = availability.key === "unknown" ? ticketState.label : `${availability.label}${availability.note ? " · " + availability.note : ""}`;
  const multi = occurrences.length > 1;
  const dates = occurrences.map(item => `<li><a href="./events/${encodeURIComponent(item.id)}"><time>${escapeHtml(formatAttendanceDate(item.concertDate))}${item.time ? ` · ${escapeHtml(item.time)}` : " · 시간 미확인"}</time><span>회차 상세 →</span></a>${multi ? `<small>${escapeHtml(window.JLIVE_VISITOR.ticketStatus(item).label)} · ${escapeHtml(ticketAvailabilityDisplay(item))} · ${escapeHtml(item.ticketLabel || "일반예매")} ${escapeHtml(ticketDateDisplay(item))} · 선예매 ${escapeHtml(presaleDisplay(item))} · 가격 ${homePriceMarkup(item)}</small>` : ""}</li>`).join("");
  const prices = new Set(occurrences.map(item => JSON.stringify(item.seatPrices || [])));
  const priceSummary = prices.size === 1 ? homePriceSummary(schedule) : "회차별 가격 확인";
  const action = window.JLIVE_VISITOR.ticketAction(schedule);
  const detailHref = `./events/${encodeURIComponent(schedule.id)}`;
  const saveKind = multi ? "artists" : "events";
  const saveValue = multi ? schedule.artist : schedule.id;
  const saved = savedFavorites[saveKind].includes(saveValue);
  return `<article class="home-schedule-card" data-home-event-id="${escapeHtml(schedule.id)}">
    <div class="schedule-card-main"><p class="schedule-date">${escapeHtml(formatAttendanceDate(schedule.concertDate))}${schedule.time ? " · " + escapeHtml(schedule.time) : " · 시간 미확인"}${multi ? ` 외 ${occurrences.length - 1}회` : ""}</p>
    <h3><a href="${detailHref}">${escapeHtml(homeArtistName(schedule))}</a></h3>
    <p class="schedule-venue"><span class="schedule-venue-name">${escapeHtml(schedule.venue || "미확인")}</span><span class="schedule-price-summary"><span class="schedule-price-separator" aria-hidden="true"> · </span>${escapeHtml(priceSummary)}</span></p><p class="schedule-status-text">${escapeHtml(status)}${availability.key === "unknown" ? '<span> · 판매 미확인</span>' : ''}</p></div>
    <div class="schedule-actions"><a href="${detailHref}">공연 상세 →</a><button type="button" data-list-save-kind="${saveKind}" data-list-save-value="${escapeHtml(saveValue)}" aria-pressed="${saved}">${saved ? "✓ 저장됨" : multi ? "♡ 아티스트 관심" : "＋ 공연 저장"}</button></div>
    <details class="schedule-more"><summary>${multi ? `회차 ${occurrences.length}개 · 예매·가격 정보` : "예매·좌석·검증 정보"}</summary>
    <dl><div><dt>회차</dt><dd><ul class="home-series-dates">${dates}</ul></dd></div><div><dt>공연장</dt><dd>${escapeHtml(schedule.venue || "미확인")}</dd></div><div><dt>예매 일정</dt><dd>${escapeHtml(ticketState.label)}${ticketState.note ? ` · ${escapeHtml(ticketState.note)}` : ""}</dd></div><div><dt>판매 상태</dt><dd>${escapeHtml(ticketAvailabilityDisplay(schedule))}</dd></div>${!multi ? `<div><dt>${escapeHtml(schedule.ticketLabel || "일반예매")}</dt><dd>${escapeHtml(ticketDateDisplay(schedule))}</dd></div><div><dt>선예매</dt><dd>${escapeHtml(presaleDisplay(schedule))}</dd></div><div><dt>가격</dt><dd>${homePriceMarkup(schedule)}</dd></div>` : prices.size === 1 ? `<div><dt>가격</dt><dd>${homePriceMarkup(schedule)}</dd></div>` : ""}</dl>
    <p class="home-schedule-verified">${escapeHtml(scheduleVerificationDisplay(schedule))}</p>
    ${action.href ? `<div class="home-schedule-links"><a href="${escapeHtml(action.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(action.label)} ↗</a></div>` : ""}</details></article>`;
}

function homeMonthNavigation(keys, kind = "concert") {
  if (!keys.length) return "";
  const prefix = kind === "ticket" ? "ticket-month-" : "upcoming-month-";
  return `<nav class="home-month-jumps" aria-label="예정 일정 월별 바로가기"><span>월별 바로가기</span><div>${keys.map(key => {
    const [year, month] = key.split("-").map(Number);
    return `<a href="#${prefix}${escapeHtml(key)}"><time datetime="${escapeHtml(key)}">${year}년 ${month}월</time></a>`;
  }).join("")}</div></nav>`;
}

function renderHomeSchedule() {
  if (!homeSchedule || !homeScheduleList) return;
  const query = normalizeSearchText(artistSearch?.value || "");
  const current = seoulDateParts();
  const allPublicSchedules = schedules.filter(homeScheduleIsPublic);
  if (homeScheduleCount) homeScheduleCount.textContent = `${allPublicSchedules.filter(schedule => !hasStarted(schedule)).length}회차`;
  const publicSchedules = allPublicSchedules.filter(schedule => homeMatchesSearch(schedule, query));
  document.querySelectorAll("[data-home-view]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.homeView === homeScheduleView)));
  if (homeTicketFallback) homeTicketFallback.hidden = true;
  if (homeScheduleView === "ticket") {
    const ticketRows = publicSchedules.flatMap(schedule => [["선예매", schedule.presaleDate, schedule.presaleTime, "presaleDate"], [schedule.ticketLabel || "일반예매", schedule.ticketDate, schedule.ticketTime, "ticketDate"]].map(([label, date, time, field]) => ({ schedule, label, date, time: time || "", field }))).filter(item => item.date && window.JLIVE_VISITOR?.isVerifiedDate(item.schedule, item.field) && !["cancelled", "postponed"].includes(item.schedule.status) && (item.date > current.date || (item.date === current.date && (item.time ? timeMinutes(item.time) > current.minutes : true))) && !hasStarted(item.schedule));
    const groups = new Map();
    for (const item of ticketRows) {
      const key = [item.schedule.artist, item.schedule.venue, item.schedule.vendorUrl || "", item.label, item.date, item.time, item.schedule.presaleStatus || "", item.schedule.presaleCondition || item.schedule.presaleEligibility || item.schedule.presaleAudience || ""].join("\u0000");
      if (!groups.has(key)) groups.set(key, { ...item, schedules: [] });
      groups.get(key).schedules.push(item.schedule);
    }
    const sortedGroups = [...groups.values()].sort((a, b) => a.date.localeCompare(b.date) || timeMinutes(a.time) - timeMinutes(b.time) || a.schedule.artist.localeCompare(b.schedule.artist));
    const ticketMonths = new Map();
    for (const group of sortedGroups) {
      const key = group.date.slice(0, 7);
      if (!ticketMonths.has(key)) ticketMonths.set(key, []);
      ticketMonths.get(key).push(group);
    }
    const ticketCard = group => `<article class="home-ticket-card"><span class="section-kicker">${escapeHtml(group.label)}</span><h3>${escapeHtml(homeArtistName(group.schedule))}</h3><p><strong>${escapeHtml(formatAttendanceDate(group.date))}${group.time ? ` · ${escapeHtml(group.time)}` : " · 시간 미확인"}</strong></p><p>대상 공연: ${escapeHtml(group.schedules.map(schedule => `${formatDate(schedule.concertDate)}${schedule.time ? ` ${schedule.time}` : " 시간 미확인"}`).join(" · "))}</p><a href="./events/${encodeURIComponent(group.schedule.id)}">공연·예매 조건 보기 <span aria-hidden="true">→</span></a></article>`;
    homeScheduleList.innerHTML = ticketMonths.size ? homeMonthNavigation([...ticketMonths.keys()], "ticket") + [...ticketMonths.entries()].map(([key, entries]) => {
      const [year, month] = key.split("-").map(Number);
      return `<section class="home-schedule-month" id="ticket-month-${escapeHtml(key)}"><h3>${year}년 ${month}월</h3><div class="home-ticket-grid">${entries.map(ticketCard).join("")}</div></section>`;
    }).join("") : `<p class="home-schedule-empty">${query ? "검색어와 일치하는 예매 오픈 예정 일정이 없습니다." : "현재 예매 오픈 예정으로 확인된 일정이 없습니다. 예매일이 발표 대기인 공연은 다가오는 공연에서 확인할 수 있습니다."}</p>`;
    homeScheduleStatus.textContent = "예매 시작 날짜와 시각 순으로 보여줍니다. 시간이 미확인인 당일 일정은 이미 오픈했다고 단정하지 않습니다.";
    return;
  }
  const upcoming = publicSchedules.filter(schedule => !hasStarted(schedule)).sort((a, b) => a.concertDate.localeCompare(b.concertDate) || timeMinutes(a.time) - timeMinutes(b.time) || a.id.localeCompare(b.id));
  const months = new Map();
  const series = new Map();
  for (const schedule of upcoming) {
    const key = `${schedule.concertDate.slice(0, 7)}\u0000${homeSeriesKey(schedule)}`;
    if (!series.has(key)) series.set(key, []);
    series.get(key).push(schedule);
  }
  for (const occurrences of series.values()) {
    const schedule = occurrences[0];
    const key = schedule.concertDate.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(occurrences);
  }
  homeScheduleList.innerHTML = months.size ? homeMonthNavigation([...months.keys()]) + [...months.entries()].map(([key, entries]) => { const [year, month] = key.split("-").map(Number); return `<section class="home-schedule-month" id="upcoming-month-${escapeHtml(key)}"><h3>${year}년 ${month}월</h3><div class="home-schedule-grid">${entries.map(renderHomeConcertCard).join("")}</div></section>`; }).join("") : `<p class="home-schedule-empty">${query ? "검색어와 일치하는 예정 공연이 없습니다." : "현재 공개 가능한 예정 공연이 없습니다."}</p>`;
  homeScheduleStatus.textContent = query ? `“${artistSearch.value.trim()}” 검색 결과를 공연일과 시작 시각 순으로 보여줍니다.` : "다가오는 공연을 공연일과 시작 시각 순으로 보여줍니다.";
}

function saveHomeScheduleState() {
  const state = {
    query: artistSearch?.value || "",
    view: homeScheduleView,
    calendarMode,
    expanded: homeScheduleDisclosure?.open === true,
    scrollY: window.scrollY,
    month: `${viewDate.getFullYear()}-${String(viewDate.getMonth() + 1).padStart(2, "0")}`,
    selectedId,
    selectedType,
    selectedDateKey
  };
  try {
    history.replaceState({ ...(history.state || {}), homeSchedule: state }, "");
  } catch {}
  try { sessionStorage.setItem(homeScheduleStateKey, JSON.stringify(state)); } catch {}
  return state;
}

function restoreHomeScheduleState() {
  try {
    const state = history.state?.homeSchedule || JSON.parse(sessionStorage.getItem(homeScheduleStateKey) || "{}");
    restoredHomeScheduleState = state;
    const isReturn = performance.getEntriesByType("navigation")[0]?.type === "back_forward";
    if (isReturn && homeScheduleDisclosure && typeof history.state?.homeSchedule?.expanded === "boolean") {
      homeScheduleDisclosure.open = history.state.homeSchedule.expanded;
    }
    if (typeof state.query === "string") artistSearch.value = state.query;
    if (state.view === "ticket" || state.view === "concert") homeScheduleView = state.view;
    if (state.calendarMode === "grid" || state.calendarMode === "list") calendarMode = state.calendarMode;
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(state.month || "")) {
      const [year, month] = state.month.split("-").map(Number);
      viewDate = new Date(year, month - 1, 1);
    }
    artistSearchReset.hidden = !artistSearch.value.trim();
    if (Number.isFinite(state.scrollY) && state.scrollY > 0) requestAnimationFrame(() => window.scrollTo(0, state.scrollY));
  } catch {}
}

function eventsForDate(key) {
  const events = schedules.flatMap(schedule => [
    schedule.concertDate === key && { type: "concert", schedule },
    schedule.ticketDate === key && { type: "ticket", schedule },
    schedule.presaleDate === key && { type: "presale", schedule }
  ].filter(Boolean));
  const seenTicketEvents = new Set();
  const festivalEvents = festivalLineups.flatMap(lineup => (lineup.days || [])
    .filter(day => day.date === key)
    .map(day => ({
      type: "festival",
      schedule: {
        id: `${lineup.id}-${day.date}`,
        artist: lineup.name,
        genre: "FESTIVAL",
        concertDate: day.date,
        venue: lineup.venue,
        festivalId: lineup.id,
        festivalUrl: `./festivals/${encodeURIComponent(lineup.id)}`
      }
    })));
  return [...events, ...festivalEvents].filter(({ type, schedule }) => {
    if (type === "concert") return true;
    const time = type === "ticket" ? schedule.ticketTime : schedule.presaleTime;
    const eventKey = `${type}|${schedule.artist}|${time || ""}`;
    if (seenTicketEvents.has(eventKey)) return false;
    seenTicketEvents.add(eventKey);
    return true;
  }).sort((left, right) => {
    const leftTime = left.type === "concert" ? left.schedule.time
      : left.type === "ticket" ? left.schedule.ticketTime : left.schedule.presaleTime;
    const rightTime = right.type === "concert" ? right.schedule.time
      : right.type === "ticket" ? right.schedule.ticketTime : right.schedule.presaleTime;
    return timeMinutes(leftTime) - timeMinutes(rightTime)
      || left.schedule.artist.localeCompare(right.schedule.artist)
      || left.schedule.id.localeCompare(right.schedule.id);
  });
}

function presaleDisplay(schedule) {
  if (schedule.presaleDate) return window.JLIVE_VISITOR?.isVerifiedDate(schedule, "presaleDate") ? formatScheduleDate(schedule.presaleDate, schedule.presaleTime) : "예매 일정 미확인";
  if (schedule.presaleStatus === "none") return "없음";
  if (schedule.presaleStatus === "checking" || schedule.ticketingStatus === "conflict" || schedule.verification?.ticketing?.status === "conflict") return "예매 일정 확인 중";
  if (schedule.ticketingStatus === "pending_announcement" || schedule.verification?.ticketing?.status === "pending_announcement") return "예매 일정 발표 대기";
  return "예매 일정 미확인";
}

function ticketAvailabilityDisplay(schedule) {
  const status = window.JLIVE_VISITOR?.ticketAvailability(schedule);
  return status ? `${status.label}${status.note ? ` · ${status.note}` : ""}` : "현재 판매 상태는 공식 예매처에서 확인";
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

const formatWon = value => `${Math.max(0, Number(value) || 0).toLocaleString("ko-KR")}원`;

function eligibleAttendanceEvents() {
  const today = dateKey(new Date());
  return attendanceSchedules.filter(schedule => schedule.concertDate <= today)
    .sort((a, b) => b.concertDate.localeCompare(a.concertDate) || a.artist.localeCompare(b.artist));
}

function updateAttendanceFormTotal() {
  const data = new FormData(attendanceForm);
  const total = Math.max(0, Number(data.get("unitPrice")) || 0)
    * Math.min(20, Math.max(1, Number(data.get("quantity")) || 1));
  attendanceFormTotal.textContent = formatWon(Math.round(total));
}

function closeAttendanceForm() {
  attendanceFormWrap.hidden = true;
  attendanceAddButton.setAttribute("aria-expanded", "false");
  attendanceAddButton.textContent = "＋ 관람 기록";
  attendanceForm.reset();
  attendanceForm.elements.recordId.value = "";
  attendanceForm.elements.eventId.value = "";
  attendanceForm.elements.quantity.value = "1";
  attendanceEventSearch.setCustomValidity("");
  attendanceEventResults.hidden = true;
  attendancePriceOptions.hidden = true;
  attendancePriceOptions.innerHTML = "";
  attendanceEventSearch.setAttribute("aria-expanded", "false");
  updateAttendanceFormTotal();
}

function refreshAttendanceSchedules() {
  const scheduleIds = new Set(schedules.map(event => event.id));
  attendanceSchedules = [...schedules, ...historicalAttendance.filter(event => event.status === "confirmed" && !scheduleIds.has(event.id))
    .map(event => ({ ...event, historical: true }))];
}

function loadHistoricalAttendance() {
  if (historicalLoad) return historicalLoad;
  const { optionalJson } = window.JLIVE_EVENT_DATA;
  historicalLoad = Promise.all([
    optionalJson(fetch, "./data/historical-events-2023.json", []),
    optionalJson(fetch, "./data/historical-events.json", [])
  ]).then(histories => {
    historicalAttendance = histories.flat();
    refreshAttendanceSchedules();
    renderAttendanceLog();
  });
  return historicalLoad;
}

async function openAttendanceForm(record = null) {
  await loadHistoricalAttendance();
  const events = eligibleAttendanceEvents();
  const recordSchedule = record && attendanceSchedules.find(schedule => schedule.id === record.eventId);
  attendanceForm.elements.recordId.value = record?.id || "";
  attendanceForm.elements.eventId.value = record?.eventId || "";
  attendanceEventSearch.value = record
    ? `${formatAttendanceDate(recordSchedule?.concertDate || record.concertDate)} · ${recordSchedule?.artist || record.artist}`
    : "";
  attendanceEventSearch.placeholder = events.length
    ? "아티스트, 공연장 또는 날짜 검색"
    : "기록 가능한 지난 공연이 없습니다";
  attendanceForm.elements.unitPrice.value = record?.unitPrice || "";
  attendanceForm.elements.quantity.value = record?.quantity || 1;
  attendanceFormWrap.hidden = false;
  attendanceAddButton.setAttribute("aria-expanded", "true");
  attendanceAddButton.textContent = record ? "기록 수정 중" : "기록 입력 중";
  renderAttendancePrices(recordSchedule, false);
  updateAttendanceFormTotal();
  (record ? attendanceForm.elements.unitPrice : attendanceEventSearch).focus();
}

function renderAttendanceLog() {
  const summary = window.JLIVE_ATTENDANCE.summarize(attendanceLog);
  attendanceShowCount.textContent = String(summary.shows);
  attendanceTicketCount.textContent = String(summary.tickets);
  attendanceTotal.textContent = formatWon(summary.total);
  attendanceRecordsEmpty.hidden = attendanceLog.length > 0;
  attendanceRecords.innerHTML = [...attendanceLog]
    .sort((a, b) => (b.concertDate || "").localeCompare(a.concertDate || "") || b.createdAt.localeCompare(a.createdAt))
    .map(record => {
      const schedule = attendanceSchedules.find(item => item.id === record.eventId);
      const artist = schedule?.artist || record.artist || "공연 정보 없음";
      const venue = schedule?.venue || record.venue || "공연장 미입력";
      const concertDate = schedule?.concertDate || record.concertDate;
      const total = window.JLIVE_ATTENDANCE.totalFor(record);
      return `<article class="attendance-record">
        <div class="attendance-record-main"><time>${escapeHtml(formatAttendanceDate(concertDate))}</time><strong>${escapeHtml(artist)}</strong><span>${escapeHtml(venue)}</span></div>
        <div class="attendance-record-price"><small>${formatWon(record.unitPrice)} × ${record.quantity}매</small><strong>${formatWon(total)}</strong></div>
        <div class="attendance-record-actions"><button type="button" data-edit-attendance="${escapeHtml(record.id)}">수정</button><button type="button" data-delete-attendance="${escapeHtml(record.id)}">삭제</button></div>
      </article>`;
    }).join("");
}

function drawRoundRect(context, x, y, width, height, radius, fill, stroke = "") {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  if (fill) {
    context.fillStyle = fill;
    context.fill();
  }
  if (stroke) {
    context.strokeStyle = stroke;
    context.stroke();
  }
}

function attendanceImageRecords() {
  return [...attendanceLog]
    .sort((a, b) => (b.concertDate || "").localeCompare(a.concertDate || "") || b.createdAt.localeCompare(a.createdAt))
    .map(record => {
      const schedule = attendanceSchedules.find(item => item.id === record.eventId);
      return {
        artist: schedule?.artist || record.artist || "공연 정보 없음",
        venue: schedule?.venue || record.venue || "공연장 미입력",
        concertDate: schedule?.concertDate || record.concertDate,
        quantity: Math.max(1, Number(record.quantity) || 1),
        unitPrice: Math.max(0, Number(record.unitPrice) || 0),
        total: window.JLIVE_ATTENDANCE.totalFor(record)
      };
    });
}

async function saveAttendanceImage() {
  const records = attendanceImageRecords();
  if (!records.length) {
    window.alert("저장할 관람 기록이 없습니다.");
    return;
  }

  attendanceImageButton.disabled = true;
  attendanceImageButton.textContent = "이미지 만드는 중";
  try {
    await document.fonts?.ready;
    const scale = 2;
    const width = 1200;
    const padding = 48;
    const rowHeight = 104;
    const height = 310 + records.length * rowHeight;
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const context = canvas.getContext("2d");
    context.scale(scale, scale);
    context.textBaseline = "middle";
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.fillStyle = "#0b0c0f";
    context.fillRect(0, 0, width, height);

    context.font = "800 15px Pretendard, Arial, sans-serif";
    context.fillStyle = "#d7ff4f";
    context.fillText("MY CONCERT LOG", padding, 52);
    context.font = "800 34px Pretendard, Arial, sans-serif";
    context.fillStyle = "#f5f5f2";
    context.fillText("관람 기록과 지출", padding, 94);
    context.font = "500 14px Pretendard, Arial, sans-serif";
    context.fillStyle = "#85878e";
    context.fillText("J-LIVE · 이 브라우저에 저장된 나의 공연 기록", padding, 128);

    const summary = window.JLIVE_ATTENDANCE.summarize(attendanceLog);
    const cards = [
      ["관람 공연", `${summary.shows}개`],
      ["티켓", `${summary.tickets}매`],
      ["총 사용액", formatWon(summary.total)]
    ];
    const cardGap = 12;
    const cardWidth = (width - padding * 2 - cardGap * 2) / 3;
    cards.forEach(([label, value], index) => {
      const x = padding + index * (cardWidth + cardGap);
      drawRoundRect(context, x, 154, cardWidth, 92, 16, "#171a16", "#35421d");
      context.font = "600 12px Pretendard, Arial, sans-serif";
      context.fillStyle = "#858a80";
      context.fillText(label, x + 20, 178);
      context.font = "800 25px Pretendard, Arial, sans-serif";
      context.fillStyle = "#d7ff4f";
      context.fillText(value, x + 20, 215);
    });

    records.forEach((record, index) => {
      const y = 270 + index * rowHeight;
      drawRoundRect(context, padding, y, width - padding * 2, 88, 14, "#111216", "#292b31");
      context.font = "500 11px Pretendard, Arial, sans-serif";
      context.fillStyle = "#767981";
      context.fillText(formatAttendanceDate(record.concertDate), padding + 20, y + 20);
      context.font = "800 17px Pretendard, Arial, sans-serif";
      context.fillStyle = "#f0f1ed";
      context.fillText(record.artist, padding + 20, y + 46, 570);
      context.font = "500 12px Pretendard, Arial, sans-serif";
      context.fillStyle = "#85878e";
      context.fillText(record.venue, padding + 20, y + 68, 570);
      context.textAlign = "right";
      context.font = "500 11px Pretendard, Arial, sans-serif";
      context.fillStyle = "#777981";
      context.fillText(`${formatWon(record.unitPrice)} × ${record.quantity}매`, width - padding - 20, y + 25);
      context.font = "800 21px Pretendard, Arial, sans-serif";
      context.fillStyle = "#d7ff4f";
      context.fillText(formatWon(record.total), width - padding - 20, y + 57);
      context.textAlign = "left";
    });

    context.font = "500 11px Pretendard, Arial, sans-serif";
    context.fillStyle = "#55585f";
    context.fillText(`j-live.kr · ${new Date().toLocaleDateString("ko-KR")} 저장`, padding, height - 20);

    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG creation failed");
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `j-live-concert-log-${dateKey(new Date())}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    window.JLIVE_ANALYTICS.track("attendance_image_download", { records: records.length });
  } catch (error) {
    console.error(error);
    window.alert("이미지를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.");
  } finally {
    attendanceImageButton.disabled = false;
    attendanceImageButton.textContent = "이미지 저장";
  }
}

const normalizeSearchText = value => String(value || "")
  .normalize("NFKC")
  .toLocaleLowerCase()
  .replace(/[\s\p{P}\p{S}]/gu, "");

function festivalArtistSearchMatches(value) {
  const query = normalizeSearchText(value);
  if (!query) return [];
  return festivalLineups.flatMap(lineup => (lineup.days || []).flatMap(day => (day.artists || []).map(artist => ({
    artist,
    lineup,
    day
  })))).filter(item => [
    item.artist,
    ...(artistAliases[item.artist] || []),
    item.lineup.name,
    item.lineup.nameKo
  ].filter(Boolean).some(field => normalizeSearchText(field).includes(query)));
}

function attendanceEventLabel(schedule) {
  return `${formatAttendanceDate(schedule.concertDate)} · ${schedule.artist} · ${schedule.venue}`;
}

function renderAttendanceEventSearch() {
  const query = normalizeSearchText(attendanceEventSearch.value);
  const matches = eligibleAttendanceEvents().filter(schedule => !query || [
    schedule.artist,
    schedule.venue,
    schedule.concertDate,
    formatDate(schedule.concertDate),
    formatAttendanceDate(schedule.concertDate),
    ...(artistAliases[schedule.artist] || [])
  ].some(value => normalizeSearchText(value).includes(query))).slice(0, 8);
  attendanceEventResults.innerHTML = matches.length
    ? matches.map(schedule => `<button type="button" role="option" data-attendance-event="${escapeHtml(schedule.id)}"><strong>${escapeHtml(schedule.artist)}</strong><span>${escapeHtml(schedule.venue)}</span><time>${escapeHtml(formatAttendanceDate(schedule.concertDate))}</time></button>`).join("")
    : '<p>검색 결과가 없습니다.</p>';
  attendanceEventResults.hidden = false;
  attendanceEventSearch.setAttribute("aria-expanded", "true");
}

function selectAttendanceEvent(schedule) {
  if (!schedule) return;
  attendanceForm.elements.eventId.value = schedule.id;
  attendanceEventSearch.value = attendanceEventLabel(schedule);
  attendanceEventSearch.setCustomValidity("");
  attendanceEventResults.hidden = true;
  attendanceEventSearch.setAttribute("aria-expanded", "false");
  renderAttendancePrices(schedule, true);
}

function attendancePrices(schedule) {
  if (!schedule) return [];
  const prices = Array.isArray(schedule.seatPrices) ? schedule.seatPrices : [];
  const normalized = prices
    .map(item => ({ name: String(item?.name || "티켓"), price: Number(item?.price) || 0 }))
    .filter(item => item.price > 0);
  if (!normalized.length && Number(schedule.price) > 0) {
    normalized.push({ name: "공식 등록 가격", price: Number(schedule.price) });
  }
  return normalized.filter((item, index, items) => items.findIndex(candidate =>
    candidate.name === item.name && candidate.price === item.price) === index);
}

function renderAttendancePrices(schedule, autofill) {
  const prices = attendancePrices(schedule);
  attendancePriceOptions.hidden = prices.length === 0;
  const priceTitle = schedule?.historical ? "등록된 과거 티켓 가격" : "확인된 티켓 가격";
  const priceNote = schedule?.historical
    ? "사용자 제공 과거 자료 기준입니다. 실제 결제 내역과 다르면 직접 입력하세요."
    : "실제로 결제한 가격을 선택하거나 아래에 직접 입력하세요.";
  attendancePriceOptions.innerHTML = prices.length ? `
    <span>${priceTitle}</span>
    <div>${prices.map(item => `<button type="button" data-attendance-price="${item.price}"><b>${escapeHtml(item.name)}</b><em>${escapeHtml(formatWon(item.price))}</em></button>`).join("")}</div>
    <small>${priceNote}</small>` : "";
  if (autofill && prices.length === 1) {
    attendanceForm.elements.unitPrice.value = String(prices[0].price);
    updateAttendanceFormTotal();
  }
}

function renderArtistSearch() {
  const query = normalizeSearchText(artistSearch.value);
  artistSearchResults.hidden = !query;
  if (!query) return;
  if (!schedulesReady) {
    artistSearchResults.innerHTML = '<div class="artist-search-empty"><strong>공연 일정을 불러오는 중입니다.</strong><span>잠시 후 검색 결과가 표시됩니다.</span></div>';
    return;
  }

  const indexedMatches = window.JLIVE_SEARCH?.findMatches(schedules, artistAliases, query) || [];
  const matches = schedules.filter(schedule => indexedMatches.some(item => item.id === schedule.id) || scheduleMatchesSearch(schedule, query));
  const festivalMatches = festivalArtistSearchMatches(query);
  const scheduleResults = matches.map(schedule => {
    const status = window.JLIVE_VISITOR?.ticketStatus(schedule) || { label: "정보 미확인" };
    const action = window.JLIVE_VISITOR.ticketAction(schedule);
    return `
      <div class="artist-search-result-row">
        <button class="artist-search-result" type="button" data-id="${escapeHtml(schedule.id)}">
          <strong>${escapeHtml(homeArtistName(schedule))}</strong>
          <small>${escapeHtml(schedule.venue || "공연장 미확인")} · ${escapeHtml(status.label)}</small>
          <time>${escapeHtml(formatScheduleDate(schedule.concertDate, schedule.time || "시간 미확인"))}</time>
        </button>
        <a class="artist-search-ticket" href="./events/${encodeURIComponent(schedule.id)}" aria-label="${escapeHtml(schedule.artist)} ${action.key === "record" ? "공연 기록 보기" : "공연 상세 보기"}">${action.key === "record" ? "공연 기록" : "상세 →"}</a>
        ${action.href ? `<a class="artist-search-ticket" href="${escapeHtml(action.href)}" data-search-ticket="${escapeHtml(schedule.id)}" target="_blank" rel="noopener noreferrer">${escapeHtml(action.label)} ↗</a>` : ""}
      </div>`;
  }).join("");
  const festivalResults = festivalMatches.map(item => `
      <div class="artist-search-result-row festival-search-row">
        <a class="artist-search-result festival-search-result" href="./festivals/${encodeURIComponent(item.lineup.id)}" aria-label="${escapeHtml(item.artist)} ${escapeHtml(item.lineup.name)} 라인업 보기">
          <strong>${escapeHtml(item.artist)}</strong>
          <small>${escapeHtml(item.lineup.nameKo || item.lineup.name)} · ${escapeHtml(formatDate(item.day.date))} · ${escapeHtml(item.lineup.venue)}</small>
          <time>라인업</time>
        </a>
      </div>`).join("");
  artistSearchResults.innerHTML = matches.length || festivalMatches.length
    ? `${scheduleResults}${festivalResults}`
    : (() => {
      const alternatives = window.JLIVE_SEARCH?.suggestions(schedules, artistAliases, query) || [];
      return `<div class="artist-search-empty"><strong>검색 결과가 없습니다.</strong><span>아티스트·공연장·공연 날짜를 다시 확인하거나 날짜 형식(2026-10-03, 10월 3일)을 바꿔 검색해 보세요.</span>${alternatives.length ? `<small>혹시 이 공연을 찾으셨나요?</small><div class="artist-search-suggestions">${alternatives.map(schedule => `<button type="button" data-id="${escapeHtml(schedule.id)}">${escapeHtml(schedule.artist)}</button>`).join("")}</div>` : ""}<button type="button" data-clear-search>검색어 지우기</button><a href="#homeSchedule" data-show-all-schedules>전체 예정 공연 보기 →</a></div>`;
    })();
}

function closeArtistSearch(clearValue = false) {
  if (clearValue) artistSearch.value = "";
  artistSearchResults.hidden = true;
  artistSearch.blur();
}

function calendarArtistName(schedule) {
  if (!mobileQuery.matches) return schedule.artist;
  const aliases = (artistAliases[schedule.artist] || [])
    .map(name => String(name).trim())
    .filter(Boolean);
  const koreanAliases = aliases.filter(name => /[가-힣]/u.test(name));
  const candidates = koreanAliases.length ? koreanAliases : [...aliases, schedule.artist];
  const shortest = candidates.reduce((current, name) =>
    [...name].length < [...current].length ? name : current, candidates[0]);
  const words = shortest.split(/\s+/);
  return [...shortest].length > 8 && words.length > 2 ? words.slice(-2).join(" ") : shortest;
}

function weekendRangeFor(key) {
  const date = parseDate(key);
  const saturday = new Date(date);
  saturday.setDate(date.getDate() + (date.getDay() === 0 ? -1 : 6 - date.getDay()));
  const sunday = new Date(saturday);
  sunday.setDate(saturday.getDate() + 1);
  return { saturday, sunday };
}

function formatWeekendKicker(saturday, sunday) {
  const month = saturday.toLocaleDateString("en-US", { month: "long" }).toUpperCase();
  return saturday.getMonth() === sunday.getMonth()
    ? `${month} ${saturday.getDate()}-${sunday.getDate()}`
    : `${month} ${saturday.getDate()}-${sunday.toLocaleDateString("en-US", { month: "long" }).toUpperCase()} ${sunday.getDate()}`;
}

function formatWeekendTitle(saturday, sunday) {
  const start = `${saturday.getMonth() + 1}월 ${saturday.getDate()}일`;
  const end = saturday.getMonth() === sunday.getMonth()
    ? `${sunday.getDate()}일`
    : `${sunday.getMonth() + 1}월 ${sunday.getDate()}일`;
  return `${start}-${end} 주말 공연`;
}

function renderWeekendSpotlight() {
  const { shows: events, tickets } = window.JLIVE_SPOTLIGHT.selectSpotlight(schedules);
  weekendSpotlight.hidden = false;
  const todayKst = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const spotlightDate = (date, time) => (date.slice(0,4) !== todayKst.slice(0,4) ? date.slice(0,4) + "년 " : "") + formatScheduleDate(date,time);
  const countdown = date => {
    const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${todayKst}T00:00:00Z`)) / 86400000);
    return days === 0 ? "D-day" : `D-${days}`;
  };
  const photo = schedule => {
    const url = window.JLIVE_ARTIST_IMAGES.localUrl(schedule);
    return `<span class="spotlight-avatar" aria-hidden="true">${url ? `<img src="${escapeHtml(url)}" alt="" loading="lazy">` : ""}</span>`;
  };
  const content = (schedule, date, detail, venue = "") => `<span class="spotlight-row-content"><span class="spotlight-row-title"><strong title="${escapeHtml(schedule.artist)}">${escapeHtml(schedule.artist)}</strong><span class="spotlight-countdown">${escapeHtml(countdown(date))}</span></span><small title="${escapeHtml(venue ? detail + " · " + venue : detail)}"><span class="spotlight-row-date">${escapeHtml(detail)}</span>${venue ? `<span class="spotlight-row-venue"><span class="spotlight-venue-separator" aria-hidden="true"> · </span>${escapeHtml(venue)}</span>` : ""}</small></span><span class="spotlight-row-arrow" aria-hidden="true">↗</span>`;
  const ticketList = document.querySelector("#spotlightTickets");
  ticketList.innerHTML = tickets.map(({ schedule, kind, date, time }) => {
    const detail = `${kind === "presale" ? "선예매" : schedule.ticketLabel || "일반예매"} · ${spotlightDate(date, time || "시간 미확인")}`;
    return `<a class="spotlight-ticket spotlight-row" href="./events/${encodeURIComponent(schedule.id)}">${photo(schedule)}${content(schedule, date, detail)}</a>`;
  }).join("") || '<p class="spotlight-empty">확인된 예매 예정 일정이 없습니다.</p>';

  weekendEvents.innerHTML = events.map(schedule => {
    const detail = spotlightDate(schedule.concertDate, schedule.time || "시간 미확인");
    const venue = schedule.venue || "공연장 미확인";
    return `
      <a class="weekend-card spotlight-row" href="./events/${encodeURIComponent(schedule.id)}"
        aria-label="${escapeHtml(schedule.artist)} ${escapeHtml(formatDate(schedule.concertDate))} ${escapeHtml(schedule.time || "시간 미정")} 공연 상세 보기">
        ${photo(schedule)}${content(schedule, schedule.concertDate, detail, venue)}
      </a>`;
  }).join("") || '<p class="spotlight-empty">예정된 공연이 없습니다.</p>';

  weekendSpotlight.querySelectorAll(".spotlight-avatar img").forEach(image => {
    image.addEventListener("error", () => {
      image.onerror = null;
      image.remove();
    });
  });
}

function updateSaveButtons(schedule) {
  const eventSaved = savedFavorites.events.includes(schedule.id);
  const artistSaved = savedFavorites.artists.includes(schedule.artist);
  saveEventButton.setAttribute("aria-pressed", String(eventSaved));
  saveArtistButton.setAttribute("aria-pressed", String(artistSaved));
  saveEventButton.textContent = eventSaved ? "✓ 공연 저장됨" : "＋ 공연 저장";
  saveArtistButton.textContent = artistSaved ? "♥ 관심 아티스트" : "♡ 아티스트 관심";
}

function renderMyShowsFeature(today) {
  const count = myShowsFeatureSchedules.length;
  myShowsFeature.hidden = count === 0;
  if (!count) return;
  myShowsFeatureIndex = (myShowsFeatureIndex + count) % count;
  const nextShow = myShowsFeatureSchedules[myShowsFeatureIndex];
  const daysUntil = Math.max(0, Math.round((parseDate(nextShow.concertDate) - parseDate(today)) / 86400000));
  const localPhoto = window.JLIVE_ARTIST_IMAGES.localUrl(nextShow);
  const featureImageContainer = myShowsFeatureImage.closest(".my-shows-feature-image");
  myShowsFeatureLink.href = `./events/${encodeURIComponent(nextShow.id)}`;
  myShowsFeatureArtist.textContent = nextShow.artist;
  myShowsFeatureMeta.textContent = `${formatDate(nextShow.concertDate)} · ${nextShow.venue}`;
  myShowsFeatureDday.textContent = daysUntil ? `D-${daysUntil}` : "D-DAY";
  myShowsFeaturePosition.textContent = `${myShowsFeatureIndex + 1} / ${count}`;
  myShowsFeatureNav.hidden = count < 2;
  const photoUrl = localPhoto;
  myShowsFeatureImage.alt = photoUrl ? `${nextShow.artist} 프로필` : "";
  myShowsFeatureImage.hidden = !photoUrl;
  if (featureImageContainer) featureImageContainer.hidden = !photoUrl;
  if (photoUrl) myShowsFeatureImage.src = photoUrl;
  else myShowsFeatureImage.removeAttribute("src");
  myShowsFeatureImage.onerror = () => {
    myShowsFeatureImage.onerror = null;
    myShowsFeatureImage.removeAttribute("src");
    myShowsFeatureImage.hidden = true;
    if (featureImageContainer) featureImageContainer.hidden = true;
  };
  myShowsFeatureLink.classList.remove("is-changing");
  void myShowsFeatureLink.offsetWidth;
  myShowsFeatureLink.classList.add("is-changing");
}

function moveMyShowsFeature(direction) {
  if (myShowsFeatureSchedules.length < 2) return;
  myShowsFeatureIndex += direction;
  renderMyShowsFeature(dateKey(new Date()));
}

function renderMyShows() {
  const today = dateKey(new Date());
  const upcoming = window.JLIVE_FAVORITES.upcoming(schedules, savedFavorites, today);
  const savedCount = savedFavorites.artists.length + savedFavorites.events.length;
  const now = parseDate(today);
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const mondayKey = dateKey(monday);
  const sundayKey = dateKey(sunday);
  const matchesSaved = schedule => savedFavorites.events.includes(schedule.id) || savedFavorites.artists.includes(schedule.artist);
  const weeklySales = schedules.reduce((count, schedule) => count
    + (matchesSaved(schedule) && schedule.presaleDate >= mondayKey && schedule.presaleDate <= sundayKey ? 1 : 0)
    + (matchesSaved(schedule) && schedule.ticketDate >= mondayKey && schedule.ticketDate <= sundayKey ? 1 : 0), 0);

  const attendanceSummary = window.JLIVE_ATTENDANCE.summarize(attendanceLog);
  myShows.hidden = false;
  myShowsNav.hidden = false;
  const savedBadge = document.querySelector("#quickSavedCount");
  if (savedBadge) { savedBadge.hidden = !savedCount; savedBadge.textContent = String(savedCount); }
  refreshListSaveButtons();
  myShowsSummary.textContent = savedCount
    ? `관심 아티스트 ${savedFavorites.artists.length}명 · 저장 공연 ${savedFavorites.events.length}개`
    : "로그인 없이 이 브라우저에만 저장됩니다.";
  myShowsUpcomingCount.textContent = String(upcoming.length);
  myShowsWeeklySales.textContent = String(weeklySales);
  myShowsAttendanceCount.textContent = String(attendanceSummary.shows);

  myShowsFeatureSchedules = upcoming;
  if (myShowsFeatureIndex >= upcoming.length) myShowsFeatureIndex = 0;
  renderMyShowsFeature(today);

  savedArtists.hidden = savedFavorites.artists.length === 0;
  savedArtists.innerHTML = savedFavorites.artists.map(artist => `
    <span><b>${escapeHtml(artist)}</b><button type="button" data-remove-artist="${escapeHtml(artist)}"
      aria-label="${escapeHtml(artist)} 관심 해제">×</button></span>
  `).join("");

  myShowsEmpty.hidden = upcoming.length > 0;
  myShowsEmpty.innerHTML = savedCount
    ? "<strong>저장한 항목의 예정 공연이 없습니다.</strong><span>새 내한 일정이 추가되면 이곳에 자동으로 표시됩니다.</span>"
    : "<strong>아직 저장한 공연이 없습니다.</strong><span>공연 목록이나 상세에서 공연과 아티스트를 저장할 수 있어요.</span><a href=\"#calendar\">공연 찾기</a>";

  myShowEvents.innerHTML = upcoming.map(schedule => {
    const savedByArtist = savedFavorites.artists.includes(schedule.artist);
    const savedEvent = savedFavorites.events.includes(schedule.id);
    return `
      <article class="my-show-card">
        <button class="my-show-open" type="button" data-open-saved="${escapeHtml(schedule.id)}">
          <span class="my-show-card-top">
            <small>${escapeHtml(savedByArtist ? "관심 아티스트" : "저장 공연")}</small>
            <time>${escapeHtml(formatDate(schedule.concertDate))}</time>
          </span>
          <strong>${escapeHtml(schedule.artist)}</strong>
          <em>${escapeHtml(schedule.venue)} · ${escapeHtml(schedule.time || "시간 미정")}</em>
          <span class="my-show-sales">
            <span><i class="presale"></i>선예매 <b>${escapeHtml(presaleDisplay(schedule))}</b></span>
            <span><i class="ticket"></i>${escapeHtml(schedule.ticketLabel || "일반예매")} <b>${escapeHtml(formatScheduleDate(schedule.ticketDate, schedule.ticketTime))}</b></span>
          </span>
        </button>
        ${savedEvent ? `<button class="my-show-remove" type="button" data-remove-event="${escapeHtml(schedule.id)}"
          aria-label="${escapeHtml(schedule.artist)} 공연 저장 해제">저장 해제</button>` : ""}
      </article>`;
  }).join("");
  renderAlertPlan();
}

function renderAlertPlan() {
  const rows = window.JLIVE_ALERTS.upcoming(schedules, savedFavorites, dateKey(new Date()));
  myShowsAlerts.hidden = rows.length === 0;
  alertPlan.innerHTML = rows.map(row => `<span><b>${escapeHtml(formatDate(row.date))}</b> · ${escapeHtml(row.artist)} ${escapeHtml(row.label)} ${escapeHtml(row.time || "")}</span>`).join("");
  if (!("Notification" in window)) {
    alertButton.hidden = true;
    return;
  }
  const active = alertSettings.enabled && Notification.permission === "granted";
  alertButton.hidden = false;
  alertButton.setAttribute("aria-pressed", String(active));
  alertButton.textContent = Notification.permission === "denied" ? "브라우저에서 알림 차단됨" : active ? "예매 알림 켜짐" : "예매 알림 켜기";
}

async function sendDueAlerts() {
  if (!alertSettings.enabled || !("Notification" in window) || Notification.permission !== "granted") return;
  updatesLoad ||= window.JLIVE_EVENT_DATA.optionalJson(fetch, "./data/updates.json", []);
  updates = await updatesLoad;
  const due = window.JLIVE_ALERTS.buildAlerts(schedules, updates, savedFavorites, dateKey(new Date()))
    .filter(alert => !alertSettings.sent.includes(alert.id));
  if (!due.length) return;
  const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.ready.catch(() => null) : null;
  for (const alert of due) {
    const options = { body: alert.body, icon: "./assets/brand/j-live-app-logo.png", data: { url: alert.url } };
    if (registration) await registration.showNotification(alert.title, options);
    else new Notification(alert.title, options);
  }
  alertSettings = window.JLIVE_ALERTS.write({ ...alertSettings, sent: [...alertSettings.sent, ...due.map(alert => alert.id)] });
}

function renderAttendanceRanking() {
  if (!attendanceRanking) return;
  const today = dateKey(new Date());
  const ranked = schedules
    .filter(schedule => schedule.concertDate < today
      && Number.isFinite(schedule.attendance)
      && schedule.attendance > 0
      && schedule.attendanceSource
      && (schedule.attendanceSourceType !== "press" || schedule.attendancePublisher))
    .sort((a, b) => b.concertDate.localeCompare(a.concertDate) || a.artist.localeCompare(b.artist));

  attendanceRanking.innerHTML = ranked.map(schedule => `
    <li>
      <div>
        <a href="./events/${encodeURIComponent(schedule.id)}"><strong>${escapeHtml(schedule.artist)}</strong></a>
        <small>${escapeHtml(schedule.attendanceScope || `단일 회차 · ${formatDate(schedule.concertDate)}`)} · ${escapeHtml(schedule.venue)}</small>
        <a class="attendance-source" href="${escapeHtml(schedule.attendanceSource)}" target="_blank" rel="noopener noreferrer">공식 발표 근거 · ${escapeHtml(schedule.attendanceVerifiedAt || "검증일 미정")} ↗</a>
      </div>
      <b>${schedule.attendance.toLocaleString("ko-KR")}명</b>
    </li>
  `).join("");
  attendanceBoard.hidden = ranked.length === 0;
  attendanceEmpty.hidden = ranked.length > 0;
}

function revealCalendarApp() {
  const app = document.querySelector(".app");
  app.hidden = false;
  app.setAttribute("aria-busy", "false");
  // A direct #calendar link can arrive while the app is hidden during hydration.
  // Back/forward navigation keeps the saved scroll position instead.
  if (performance.getEntriesByType("navigation")[0]?.type !== "back_forward") {
    if (location.hash === "#calendar" || /^#(?:upcoming|ticket)-month-\d{4}-\d{2}$/.test(location.hash)) {
      requestAnimationFrame(() => {
        const target = location.hash === "#calendar" ? calendarSection : document.getElementById(location.hash.slice(1)) || homeSchedule;
        target?.scrollIntoView({block:"start", behavior:"instant"});
      });
    }
  }
}

function renderCalendarDateList(monthDays, visibleCount) {
  const showList = mobileQuery.matches && calendarMode === "list";
  calendar.hidden = showList;
  calendarWeekdays.hidden = showList;
  calendarDateList.hidden = !showList;
  document.querySelectorAll("[data-calendar-mode]").forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.calendarMode === (showList ? "list" : "grid"))));
  calendarListStatus.textContent = showList ? `이번 달 선택한 일정 ${visibleCount}개, ${monthDays.length}일` : "";
  if (!showList) {
    calendarDateList.replaceChildren();
    return;
  }
  calendarDateList.innerHTML = monthDays.map(({key,events}) => {
    const heading = formatDate(key);
    const selected = selectedDateKey === key;
    const rows = events.map(({type,schedule}) => {
      const time = type === "ticket" ? schedule.ticketTime : type === "presale" ? schedule.presaleTime : schedule.time;
      const label = typeLabel(type,schedule);
      const name = homeArtistName(schedule);
      const verifiedTicketDate = type === "ticket" || type === "presale" ? window.JLIVE_VISITOR.isVerifiedDate(schedule,type === "ticket" ? "ticketDate" : "presaleDate") : true;
      const meta = type === "festival" ? "라인업 보기" : !verifiedTicketDate ? "예매 일정 확인 중" : (time || "시간 미확인");
      const contents = `<span class="calendar-list-type ${escapeHtml(type)}">${escapeHtml(label)}</span><span class="calendar-list-main"><strong>${escapeHtml(name)}</strong><span class="calendar-list-meta">${escapeHtml(meta)}</span></span><span class="calendar-list-arrow" aria-hidden="true">→</span>`;
      if (type === "festival") return `<li><a class="calendar-list-event" href="${escapeHtml(schedule.festivalUrl)}">${contents}</a></li>`;
      const active = selected && selectedId === schedule.id && selectedType === type;
      return `<li><button type="button" class="calendar-list-event" data-calendar-event-id="${escapeHtml(schedule.id)}" data-calendar-event-type="${escapeHtml(type)}" data-calendar-date="${escapeHtml(key)}" data-calendar-focus="${escapeHtml(key+":"+type+":"+schedule.id)}"${active ? ' aria-current="true"' : ''} aria-label="${escapeHtml(name + ' · ' + label + ' · ' + meta + ' 상세')}">${contents}</button></li>`;
    }).join("");
    return `<section class="calendar-list-day${selected ? " is-selected" : ""}" aria-labelledby="calendar-list-day-${escapeHtml(key)}"><h3 id="calendar-list-day-${escapeHtml(key)}"><button type="button" class="calendar-list-date" data-calendar-date="${escapeHtml(key)}" data-calendar-focus="${escapeHtml("date:"+key)}" aria-label="${escapeHtml(heading + ', 일정 ' + events.length + '개 보기')}"><span>${escapeHtml(heading)}</span><small>${events.length}건 <span aria-hidden="true">→</span></small></button></h3><ul>${rows}</ul></section>`;
  }).join("");
}

function renderCalendar() {
  calendar.innerHTML = "";
  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  document.querySelector("#monthTitle").textContent = `${year}년 ${month + 1}월`;
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  let visibleCount = 0;
  const monthDays = [];

  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = dateKey(date);
    const events = eventsForDate(key).filter(({ type }) => filters.has(type));
    if (date.getMonth() === month) {
      visibleCount += events.length;
      if (events.length) monthDays.push({key,events});
    }
    const day = document.createElement("article");
    day.className = [
      "day",
      date.getMonth() !== month ? "outside" : "",
      events.length ? "has-event" : "",
      key === dateKey(new Date()) ? "today" : "",
      key === selectedDateKey ? "selected" : ""
    ].filter(Boolean).join(" ");
    day.dataset.date = key;
    day.tabIndex = 0;
    day.setAttribute("role", "gridcell");
    day.setAttribute("aria-selected", String(key === selectedDateKey));
    day.setAttribute("aria-label", `${formatDate(key)}${events.length ? `, 일정 ${events.length}개` : ", 등록된 일정 없음"}`);
    if (events.length > 2) {
      const visibleRows = Math.min(events.length, 6);
      const expandedStackHeight = Math.max(150, visibleRows * 27 - 5);
      day.classList.add("has-many");
      day.style.setProperty("--expanded-stack-height", `${expandedStackHeight}px`);
      day.style.setProperty("--expand-by", `${Math.max(96, expandedStackHeight - 44)}px`);
    }
    const preview = events.length ? `<span class="day-mobile-preview" aria-hidden="true"><span class="day-mobile-name ${events[0].type}">${escapeHtml(calendarArtistName(events[0].schedule))}</span>${events.length > 1 ? `<span class="day-more">외 ${events.length - 1}건</span>` : ""}</span>` : "";
    day.innerHTML = `<span class="day-number">${date.getDate()}</span>${preview}<div class="event-stack"></div>`;
    const stack = day.querySelector(".event-stack");

    events.forEach(({ type, schedule }) => {
      if (!filters.has(type)) return;
      const chip = document.createElement("a");
      const displayArtist = calendarArtistName(schedule);
      const isFestival = type === "festival";
      chip.href = isFestival ? schedule.festivalUrl : `./events/${encodeURIComponent(schedule.id)}`;
      chip.className = `event-chip ${type}`;
      chip.title = `${schedule.artist} · ${typeLabel(type, schedule)}`;
      chip.setAttribute("aria-label", `${schedule.artist} ${typeLabel(type, schedule)}`);
      chip.innerHTML = `<span>${escapeHtml(typeLabel(type, schedule))}</span><span>${escapeHtml(displayArtist)}</span>`;
      chip.addEventListener("click", () => window.JLIVE_ANALYTICS.track(isFestival ? "festival_lineup_open" : "event_detail_open", {
        event_id: schedule.id,
        artist: schedule.artist,
        source: "calendar"
      }));
      stack.append(chip);
    });
    calendar.append(day);
  }
  const emptyCalendar = document.querySelector("#emptyCalendar");
  emptyCalendar.textContent = visibleCount > 0 ? "" : filters.size < Object.keys(typeLabels).length ? "선택한 필터에 해당하는 일정이 없습니다." : "이 달에는 등록된 일정이 없습니다.";
  emptyCalendar.hidden = visibleCount > 0;
  renderCalendarDateList(monthDays, visibleCount);
}

function renderLineup(key) {
  const lineup = document.querySelector("#dayLineup");
  const previousScroll = lineup.dataset.date === key ? lineup.scrollLeft : 0;
  lineup.innerHTML = eventsForDate(key).filter(({ type }) => filters.has(type)).map(({ type, schedule }) => {
    if (type === "festival") return `<a class="lineup-button" href="${escapeHtml(schedule.festivalUrl)}"><strong>${escapeHtml(schedule.artist)}</strong><small>페스티벌 · 라인업 보기 →</small></a>`;
    const time = type === "ticket" ? schedule.ticketTime : type === "presale" ? schedule.presaleTime : schedule.time;
    const active = schedule.id === selectedId && type === selectedType;
    return `<button type="button" class="lineup-button ${active ? "active" : ""}" aria-pressed="${active}" data-id="${escapeHtml(schedule.id)}" data-type="${type}">
      <strong>${escapeHtml(schedule.artist)}</strong><small>${escapeHtml(typeLabel(type, schedule))} · ${escapeHtml(time || "시간 미정")}</small></button>`;
  }).join("");
  lineup.dataset.date = key;
  lineup.dataset.count = String(lineup.children.length);
  lineup.scrollLeft = previousScroll;
  const hint = document.querySelector("#detailLineupHint");
  hint.hidden = lineup.children.length <= 1;
  hint.textContent = `같은 날짜 일정 ${lineup.children.length}개 · 좌우로 보기`;
}

// A different selected artist must never display the previous portrait. Each
// request gets its own image element, so an old load/error/decode callback can't
// reveal a different artist or erase the image belonging to a newer selection.
function renderDetailPhoto(schedule) {
  const previous = document.querySelector("#artistPhoto");
  previous.hidden = true;
  previous.removeAttribute("src");
  previous.alt = "";
  previous.onload = null;
  previous.onerror = null;
  const photo = previous.cloneNode(false);
  previous.replaceWith(photo);
  const visual = photo.closest(".detail-visual");
  visual.dataset.photoState = "empty";
  const localPhoto = schedule && window.JLIVE_ARTIST_IMAGES.localUrl(schedule);
  if (!localPhoto) return;
  const expectedUrl = new URL(localPhoto, document.baseURI).href;
  const isCurrent = () => photo.isConnected && photo.src === expectedUrl;
  const fail = () => {
    if (!isCurrent()) return;
    photo.hidden = true;
    photo.onload = null;
    photo.onerror = null;
    photo.removeAttribute("src");
    photo.alt = "";
    visual.dataset.photoState = "empty";
  };
  photo.onerror = fail;
  photo.onload = async () => {
    try { if (typeof photo.decode === "function") await photo.decode(); }
    catch { fail(); return; }
    if (!isCurrent()) return;
    if (!photo.naturalWidth || photo.currentSrc !== expectedUrl) { fail(); return; }
    photo.alt = `${schedule.artist} YouTube 프로필`;
    photo.hidden = false;
    photo.onload = null;
    photo.onerror = null;
    visual.dataset.photoState = "ready";
  };
  visual.dataset.photoState = "loading";
  photo.src = expectedUrl;
}

function detailPriceSummary(schedule) {
  const unknown = () => window.JLIVE_VISITOR.priceStatus(schedule).label;
  const proof = schedule.verification?.price;
  if (proof?.status && proof.status !== "confirmed") return unknown();
  const officialSource = source => {
    try { const url = new URL(typeof source === "object" ? source.url : source); return url.protocol === "https:" && !url.username && !url.password; }
    catch { return false; }
  };
  const verified = proof?.status === "confirmed" && proof.sources?.some(officialSource)
    || /^\d{4}-\d{2}-\d{2}$/.test(String(schedule.priceVerifiedAt || "")) && schedule.sources?.some(officialSource);
  if (!verified) return unknown();
  const toAmount = item => ({price:Number(item.price), currency:item.priceCurrency || schedule.priceCurrency});
  const validAmount = item => Number.isFinite(item.price) && item.price > 0 && /^[A-Z]{3}$/.test(item.currency || "");
  const tiers = (schedule.seatPrices || []).map(toAmount).filter(validAmount);
  const scalar = toAmount(schedule);
  const amounts = tiers.length ? tiers : validAmount(scalar) ? [scalar] : [];
  if (!amounts.length) return unknown();
  const currencies = [...new Set(amounts.map(item => item.currency))];
  const format = (price, currency) => `${price.toLocaleString("ko-KR")}${currency === "KRW" ? "원" : ` ${currency}`}`;
  if (currencies.length !== 1) return amounts.map(item => format(item.price,item.currency)).join(" · ");
  const values = amounts.map(item => item.price);
  const min = Math.min(...values), max = Math.max(...values), currency = currencies[0];
  return min === max ? format(min,currency) : `${min.toLocaleString("ko-KR")}~${format(max,currency)}`;
}

// Move the existing controls, not copies. On mobile their DOM/focus order is
// the same as the visible high-priority action order; desktop restores the
// original layout after the verification and song sections.
function syncDetailActionLayout() {
  const actions = document.querySelector("#detailActions");
  const layout = mobileQuery.matches ? "mobile" : "desktop";
  if (actions.dataset.layout === layout) return;
  const focused = actions.contains(document.activeElement) ? document.activeElement : null;
  const save = actions.querySelector(".save-actions");
  const ticket = document.querySelector("#ticketButton");
  const detail = document.querySelector("#detailPageButton");
  const downloads = document.querySelector("#detailCalendarActions");
  if (layout === "mobile") {
    document.querySelector(".detail-primary-info").after(actions);
    actions.append(ticket,save,detail,downloads);
  } else {
    document.querySelector("#songsSection").after(actions);
    actions.append(save,downloads,detail,ticket);
  }
  actions.dataset.layout = layout;
  focused?.focus({preventScroll:true});
}

function renderDetail(schedule, type) {
  document.querySelector("#detailEmpty").hidden = true;
  document.querySelector("#detailBody").hidden = false;
  document.querySelector("#detailLabel").textContent = typeLabel(type, schedule);
  document.querySelector("#detailGenre").textContent = schedule.genre || "J-POP";
  document.querySelector("#detailArtist").textContent = schedule.artist;
  document.querySelector("#detailDate").textContent = `${formatDate(schedule.concertDate)} · ${schedule.time || "시간 미정"}`;
  document.querySelector("#detailVenue").textContent = schedule.venue;
  document.querySelector("#detailPrice").textContent = detailPriceSummary(schedule);
  document.querySelector("#detailPresale").textContent = presaleDisplay(schedule);
  document.querySelector("#detailTicket").textContent = ticketDateDisplay(schedule);
  document.querySelector("#detailVendor").textContent = schedule.vendor || "미정";
  document.querySelector("#detailAvailability").textContent = ticketAvailabilityDisplay(schedule);
  document.querySelector("#verifiedAt").textContent = scheduleVerificationDisplay(schedule);
  document.querySelector("#sourceLinks").innerHTML = (schedule.sources || []).map(source => {
    const url = typeof source === "object" ? source.url : source;
    return `<a class="source-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(sourceLabel(source))} ↗</a>`;
  }).join("");

  renderDetailPhoto(schedule);

  const songs = Array.isArray(schedule.songs) ? schedule.songs : [];
  document.querySelector("#songsSection").hidden = songs.length === 0;
  document.querySelector("#songList").innerHTML = songs.map(song => `
    <a class="song" href="${escapeHtml(song[2])}" target="_blank" rel="noopener noreferrer">
      <span class="play">▶</span><span>${escapeHtml(song[0])}</span><em>${escapeHtml(song[1] || "")}</em>
    </a>`).join("");

  const ticketButton = document.querySelector("#ticketButton");
  const action = window.JLIVE_VISITOR.ticketAction(schedule);
  ticketButton.hidden = !action.href;
  if (action.href) ticketButton.href = action.href;
  else ticketButton.removeAttribute("href");
  ticketButton.textContent = action.label + " ↗";
  const detailLink = document.querySelector("#detailPageButton");
  detailLink.href = `./events/${encodeURIComponent(schedule.id)}`;
  detailLink.textContent = action.key === "record" ? "지난 공연 기록 보기 →" : "공연 정보 자세히 보기 →";
  const downloads = document.querySelector("#detailCalendarActions");
  const kinds = ["concert","presale","ticket"].filter(kind => window.JLIVE_ICAL.eligible(schedule,kind));
  downloads.hidden = !kinds.length;
  downloads.innerHTML = kinds.map(kind => `<button type="button" data-ics-kind="${kind}">${kind === "concert" ? "공연" : kind === "presale" ? "선예매" : "일반예매"} 캘린더 추가</button>`).join("");
  updateSaveButtons(schedule);
  syncDetailActionLayout();
  if (mobileQuery.matches) document.querySelector("#detailPanel").scrollTop = 0;
}

function setMobileDetailIsolation(open) {
  const calendarArea = document.querySelector(".calendar-area");
  const panel = document.querySelector("#detailPanel");
  calendarArea?.toggleAttribute("inert", open);
  document.querySelectorAll(".shell > :not(.app)").forEach(element => element.toggleAttribute("inert", open));
  if (open) {
    panel?.setAttribute("role", "dialog");
    panel?.setAttribute("aria-modal", "true");
  } else {
    panel?.removeAttribute("role");
    panel?.removeAttribute("aria-modal");
  }
}

function openMobileDetail(schedule, returnFocus = document.activeElement) {
  if (!mobileQuery.matches || mobileDetailHistoryActive) return;
  mobileDetailScrollY = window.scrollY;
  mobileDetailReturnFocus = returnFocus instanceof HTMLElement ? returnFocus : null;
  mobileDetailRestoreSearchResults = Boolean(mobileDetailReturnFocus?.closest("#artistSearchResults"));
  const activeDay = mobileDetailReturnFocus?.closest(".day[data-date]");
  mobileDetailReturnFocusSelector = activeDay?.dataset.date ? `.day[data-date="${activeDay.dataset.date}"]` : "";
  const listTrigger = mobileDetailReturnFocus?.closest("[data-calendar-focus]");
  if (listTrigger) mobileDetailReturnFocusSelector = `[data-calendar-focus="${CSS.escape(listTrigger.dataset.calendarFocus)}"]`;
  if (!mobileDetailHistoryActive) {
    mobileDetailHistoryActive = true;
    history.pushState({ jLiveMobileDetail: true, eventId: schedule?.id || "" }, "", `#show-${encodeURIComponent(schedule?.id || "detail")}`);
  }
  setMobileDetailIsolation(true);
  document.body.classList.add("mobile-detail-open");
  requestAnimationFrame(() => document.querySelector("#closeDetail")?.focus({ preventScroll: true }));
}

function closeMobileDetail({ fromHistory = false } = {}) {
  document.body.classList.remove("mobile-detail-open");
  setMobileDetailIsolation(false);
  if (mobileDetailHistoryActive && !fromHistory) {
    history.back();
    return;
  }
  mobileDetailHistoryActive = false;
  requestAnimationFrame(() => {
    if (mobileDetailRestoreSearchResults) artistSearchResults.hidden = false;
    window.scrollTo({ top: mobileDetailScrollY, behavior: "auto" });
    const returnTarget = mobileDetailReturnFocusSelector ? document.querySelector(mobileDetailReturnFocusSelector) : mobileDetailReturnFocus;
    returnTarget?.focus({ preventScroll: true });
    mobileDetailReturnFocus = null;
    mobileDetailReturnFocusSelector = "";
    mobileDetailRestoreSearchResults = false;
  });
}

function selectSchedule(schedule, type = "concert", key = schedule.concertDate, openDetail = true, returnFocus = document.activeElement) {
  selectedId = schedule.id;
  selectedType = type;
  selectedDateKey = key;
  renderDetail(schedule, type);
  renderLineup(key);
  renderCalendar();
  saveHomeScheduleState();
  if (openDetail) openMobileDetail(schedule, returnFocus);
}

function selectCalendarDate(key, returnFocus = document.activeElement) {
  const dayEvents = eventsForDate(key);
  const firstEvent = dayEvents.find(({ type }) => type !== "festival" && filters.has(type));
  if (firstEvent) {
    selectSchedule(firstEvent.schedule, firstEvent.type, key, true, returnFocus);
    return;
  }
  const festivalEvent = dayEvents.find(({ type }) => type === "festival");
  if (festivalEvent) {
    window.JLIVE_ANALYTICS.track("festival_lineup_open", { event_id: festivalEvent.schedule.festivalId, source: "calendar_day" });
    window.location.href = festivalEvent.schedule.festivalUrl;
    return;
  }
  selectedId = "";
  selectedType = "concert";
  selectedDateKey = key;
  document.querySelector("#detailBody").hidden = true;
  renderDetailPhoto(null);
  document.querySelector("#detailPanel").scrollTop = 0;
  const empty = document.querySelector("#detailEmpty");
  empty.hidden = false;
  empty.innerHTML = `<strong>${escapeHtml(formatDate(key))}</strong><span>이 날짜에는 등록된 공연이나 예매 일정이 없습니다.</span>`;
  renderCalendar();
  saveHomeScheduleState();
  window.JLIVE_ANALYTICS.track("calendar_empty_date_select", { date: key });
  openMobileDetail(null, returnFocus);
}

document.querySelector("#dayLineup").addEventListener("click", event => {
  const button = event.target.closest("[data-id]");
  if (!button) return;
  const schedule = schedules.find(item => item.id === button.dataset.id);
  if (schedule) {
    const type = button.dataset.type;
    selectSchedule(schedule, type, selectedDateKey, false);
    [...document.querySelectorAll("#dayLineup [data-id]")].find(item => item.dataset.id === schedule.id && item.dataset.type === type)?.focus({preventScroll:true});
  }
});

function refreshListSaveButtons() {
  document.querySelectorAll("[data-list-save-kind]").forEach(button => {
    const kind = button.dataset.listSaveKind;
    const saved = savedFavorites[kind].includes(button.dataset.listSaveValue);
    button.setAttribute("aria-pressed", String(saved));
    button.textContent = saved ? "✓ 저장됨" : kind === "artists" ? "♡ 아티스트 관심" : "＋ 공연 저장";
  });
}

function saveFavorites(next) {
  savedFavorites = window.JLIVE_FAVORITES.write(next);
  window.dispatchEvent(new CustomEvent("jlive:favorites-changed", { detail: savedFavorites }));
  window.JLIVE_EMAIL_ALERTS?.sync(savedFavorites).catch(() => {});
  window.JLIVE_ANALYTICS.track("favorites_snapshot", { events: savedFavorites.events.length, artists: savedFavorites.artists.length });
  renderMyShows();
  const selected = schedules.find(schedule => schedule.id === selectedId);
  if (selected) updateSaveButtons(selected);
}

document.querySelector("#detailCalendarActions").addEventListener("click", event => {
  const button = event.target.closest("[data-ics-kind]");
  const schedule = schedules.find(item => item.id === selectedId);
  if (button && schedule) window.JLIVE_ICAL.download(schedule, button.dataset.icsKind);
});

saveEventButton.addEventListener("click", () => {
  if (!selectedId) return;
  const saving = !savedFavorites.events.includes(selectedId);
  saveFavorites({
    ...savedFavorites,
    events: window.JLIVE_FAVORITES.toggle(savedFavorites.events, selectedId)
  });
  if (saving) window.JLIVE_ANALYTICS.track("favorite_save", { type: "events", event_id: selectedId });
});

saveArtistButton.addEventListener("click", () => {
  const schedule = schedules.find(item => item.id === selectedId);
  if (!schedule) return;
  const saving = !savedFavorites.artists.includes(schedule.artist);
  saveFavorites({
    ...savedFavorites,
    artists: window.JLIVE_FAVORITES.toggle(savedFavorites.artists, schedule.artist)
  });
  if (saving) window.JLIVE_ANALYTICS.track("favorite_save", { type: "artists", artist: schedule.artist });
});

alertButton.addEventListener("click", async () => {
  if (!("Notification" in window) || Notification.permission === "denied") return;
  if (alertSettings.enabled && Notification.permission === "granted") {
    alertSettings = window.JLIVE_ALERTS.write({ ...alertSettings, enabled: false });
    renderAlertPlan();
    return;
  }
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  alertSettings = window.JLIVE_ALERTS.write({ ...alertSettings, enabled: permission === "granted" });
  renderAlertPlan();
  await sendDueAlerts();
});

myShowsRecordLink.addEventListener("click", () => {
  attendanceLedgerDisclosure.open = true;
  requestAnimationFrame(() => attendanceLedgerDisclosure.querySelector("summary")?.focus());
});

savedArtists.addEventListener("click", event => {
  const button = event.target.closest("[data-remove-artist]");
  if (!button) return;
  saveFavorites({
    ...savedFavorites,
    artists: savedFavorites.artists.filter(artist => artist !== button.dataset.removeArtist)
  });
});

myShowEvents.addEventListener("click", event => {
  const removeButton = event.target.closest("[data-remove-event]");
  if (removeButton) {
    saveFavorites({
      ...savedFavorites,
      events: savedFavorites.events.filter(id => id !== removeButton.dataset.removeEvent)
    });
    return;
  }

  const openButton = event.target.closest("[data-open-saved]");
  const schedule = openButton && schedules.find(item => item.id === openButton.dataset.openSaved);
  if (!schedule) return;
  viewDate = parseDate(schedule.concertDate);
  selectSchedule(schedule, "concert", schedule.concertDate);
  document.querySelector(".app").scrollIntoView({ behavior: "smooth", block: "start" });
});

myShowsFeaturePrev.addEventListener("click", () => moveMyShowsFeature(-1));
myShowsFeatureNext.addEventListener("click", () => moveMyShowsFeature(1));

setInterval(() => {
  if (myShowsFeatureSchedules.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (myShowsFeature.matches(":hover") || myShowsFeature.contains(document.activeElement)) return;
  moveMyShowsFeature(1);
}, 5000);

attendanceLedgerDisclosure.addEventListener("toggle", () => {
  if (attendanceLedgerDisclosure.open && schedulesReady) void loadHistoricalAttendance();
});
attendanceAddButton.addEventListener("click", () => {
  if (attendanceFormWrap.hidden) void openAttendanceForm();
  else closeAttendanceForm();
});
attendanceImageButton.addEventListener("click", saveAttendanceImage);
attendanceCancelButton.addEventListener("click", closeAttendanceForm);
attendanceForm.addEventListener("input", updateAttendanceFormTotal);
attendanceEventSearch.addEventListener("focus", renderAttendanceEventSearch);
attendanceEventSearch.addEventListener("input", () => {
  attendanceForm.elements.eventId.value = "";
  attendancePriceOptions.hidden = true;
  attendancePriceOptions.innerHTML = "";
  attendanceEventSearch.setCustomValidity("");
  renderAttendanceEventSearch();
});
attendanceEventSearch.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  attendanceEventResults.hidden = true;
  attendanceEventSearch.setAttribute("aria-expanded", "false");
});
document.addEventListener("pointerdown", event => {
  if (attendanceEventResults.hidden || event.target.closest(".attendance-event-picker")) return;
  attendanceEventResults.hidden = true;
  attendanceEventSearch.setAttribute("aria-expanded", "false");
});
attendanceEventResults.addEventListener("click", event => {
  const button = event.target.closest("[data-attendance-event]");
  if (!button) return;
  selectAttendanceEvent(attendanceSchedules.find(schedule => schedule.id === button.dataset.attendanceEvent));
});
attendancePriceOptions.addEventListener("click", event => {
  const button = event.target.closest("[data-attendance-price]");
  if (!button) return;
  attendanceForm.elements.unitPrice.value = button.dataset.attendancePrice;
  updateAttendanceFormTotal();
  attendancePriceOptions.querySelectorAll("button").forEach(item => {
    item.classList.toggle("is-selected", item === button);
  });
});
attendanceForm.addEventListener("submit", event => {
  event.preventDefault();
  const data = new FormData(attendanceForm);
  const schedule = attendanceSchedules.find(item => item.id === data.get("eventId"));
  const existing = attendanceLog.find(record => record.id === data.get("recordId"));
  const keepsUnavailableEvent = existing && data.get("eventId") === existing.eventId;
  if (!schedule && !keepsUnavailableEvent) {
    attendanceEventSearch.setCustomValidity("검색 결과에서 관람한 공연을 선택해 주세요.");
    attendanceEventSearch.reportValidity();
    return;
  }
  const record = {
    id: existing?.id || `${data.get("eventId")}-${Date.now()}`,
    eventId: data.get("eventId"),
    artist: schedule?.artist || existing?.artist,
    venue: schedule?.venue || existing?.venue,
    concertDate: schedule?.concertDate || existing?.concertDate,
    seat: existing?.seat || "좌석 미입력",
    unitPrice: data.get("unitPrice"),
    quantity: data.get("quantity"),
    createdAt: existing?.createdAt || new Date().toISOString()
  };
  attendanceLog = window.JLIVE_ATTENDANCE.write(window.JLIVE_ATTENDANCE.upsert(attendanceLog, record));
  window.JLIVE_ANALYTICS.track("attendance_record_save", { edit: Boolean(existing) });
  closeAttendanceForm();
  renderAttendanceLog();
  renderMyShows();
});
attendanceRecords.addEventListener("click", event => {
  const editButton = event.target.closest("[data-edit-attendance]");
  if (editButton) {
    const record = attendanceLog.find(item => item.id === editButton.dataset.editAttendance);
    if (record) openAttendanceForm(record);
    return;
  }
  const deleteButton = event.target.closest("[data-delete-attendance]");
  if (!deleteButton || !window.confirm("이 관람 기록을 삭제할까요?")) return;
  attendanceLog = window.JLIVE_ATTENDANCE.write(window.JLIVE_ATTENDANCE.remove(attendanceLog, deleteButton.dataset.deleteAttendance));
  window.JLIVE_ANALYTICS.track("attendance_record_delete");
  renderAttendanceLog();
  renderMyShows();
});

artistSearch.addEventListener("input", renderArtistSearch);
artistSearch.addEventListener("input", () => {
  artistSearchReset.hidden = !artistSearch.value.trim();
  renderHomeSchedule();
  saveHomeScheduleState();
  clearTimeout(emptySearchTimer);
  const value = artistSearch.value.trim();
  emptySearchTimer = setTimeout(() => {
    const query = normalizeSearchText(value);
    const match = window.JLIVE_SEARCH?.findMatches(schedules, artistAliases, query)?.[0] || schedules.find(schedule =>
      [schedule.artist, ...(artistAliases[schedule.artist] || []), schedule.venue, schedule.concertDate].some(name => normalizeSearchText(name).includes(query)));
    if (query && value === artistSearch.value.trim() && match) {
      window.JLIVE_ANALYTICS.track("artist_search", { artist: match.artist });
    } else if (query && value === artistSearch.value.trim()) {
      const searchTerm = window.JLIVE_ANALYTICS.safeSearchTerm(value);
      if (searchTerm) window.JLIVE_ANALYTICS.track("empty_search", {
        search_term: searchTerm,
        search_language: window.JLIVE_ANALYTICS.searchLanguage(searchTerm),
        term_length: [...searchTerm].length
      });
    }
  }, 800);
});
artistSearch.addEventListener("focus", renderArtistSearch);
artistSearch.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  artistSearch.value = "";
  artistSearchReset.hidden = true;
  renderArtistSearch();
  renderHomeSchedule();
  saveHomeScheduleState();
});
artistSearchReset?.addEventListener("click", () => {
  artistSearch.value = "";
  artistSearchReset.hidden = true;
  renderArtistSearch();
  renderHomeSchedule();
  saveHomeScheduleState();
  artistSearch.focus();
});
document.querySelectorAll("[data-home-view]").forEach(button => button.addEventListener("click", () => {
  homeScheduleView = button.dataset.homeView === "ticket" ? "ticket" : "concert";
  renderHomeSchedule();
  saveHomeScheduleState();
}));
function openHomeScheduleFromHash() {
  if (location.hash === "#homeSchedule" && homeScheduleDisclosure) homeScheduleDisclosure.open = true;
  const monthHash = location.hash.match(/^#(upcoming|ticket)-month-\d{4}-\d{2}$/);
  if (!monthHash || !homeScheduleDisclosure) return;
  homeScheduleDisclosure.open = true;
  const nextView = monthHash[1] === "ticket" ? "ticket" : "concert";
  if (homeScheduleView !== nextView) {
    homeScheduleView = nextView;
    if (schedulesReady) {
      renderHomeSchedule();
      requestAnimationFrame(() => (document.getElementById(location.hash.slice(1)) || homeSchedule)?.scrollIntoView({block:"start"}));
    }
  }
}
openHomeScheduleFromHash();
window.addEventListener("hashchange", openHomeScheduleFromHash);
if (homeScheduleCollapseBottom && homeScheduleDisclosure) {
  homeScheduleCollapseBottom.hidden = false;
  homeScheduleCollapseBottom.addEventListener("click", () => {
    homeScheduleDisclosure.open = false;
    homeScheduleDisclosure.querySelector("summary")?.focus({preventScroll:true});
    homeSchedule?.scrollIntoView({block:"start"});
  });
}
document.querySelectorAll("[data-home-view-link]").forEach(link => link.addEventListener("click", event => {
  if (homeScheduleDisclosure) homeScheduleDisclosure.open = true;
  homeScheduleView = link.dataset.homeViewLink === "ticket" ? "ticket" : "concert";
  renderHomeSchedule();
  saveHomeScheduleState();
}));
homeSchedule?.addEventListener("click", event => {
  const save = event.target.closest("[data-list-save-kind]");
  if (save) {
    const kind = save.dataset.listSaveKind;
    const value = save.dataset.listSaveValue;
    if (!["events", "artists"].includes(kind)) return;
    const saving = !savedFavorites[kind].includes(value);
    saveFavorites({ ...savedFavorites, [kind]: window.JLIVE_FAVORITES.toggle(savedFavorites[kind], value) });
    if (saving) window.JLIVE_ANALYTICS.track("favorite_save", kind === "events" ? {type:kind,event_id:value} : {type:kind,artist:value});
    return;
  }
  const link = event.target.closest("a[href*='./events/']");
  if (!link || (event.button && event.button !== 0) || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  saveHomeScheduleState();
  location.assign(link.href);
});
window.addEventListener("pagehide", saveHomeScheduleState);
window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  restoreHomeScheduleState();
  renderArtistSearch();
  renderHomeSchedule();
  savedFavorites = window.JLIVE_FAVORITES.read();
  renderMyShows();
});
artistSearchResults.addEventListener("click", event => {
  if (event.target.closest("[data-clear-search], [data-show-all-schedules]")) {
    event.preventDefault();
    artistSearch.value = "";
    artistSearchReset.hidden = true;
    renderArtistSearch();
    renderHomeSchedule();
    saveHomeScheduleState();
    if (event.target.closest("[data-show-all-schedules]")) {
      if (homeScheduleDisclosure) homeScheduleDisclosure.open = true;
      homeScheduleView = "concert";
      renderHomeSchedule();
      saveHomeScheduleState();
      homeSchedule?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    else artistSearch.focus();
    return;
  }
  const ticketLink = event.target.closest("[data-search-ticket]");
  if (ticketLink) {
    const schedule = schedules.find(item => item.id === ticketLink.dataset.searchTicket);
    if (schedule) window.JLIVE_ANALYTICS.track("ticket_click", {
      vendor: schedule.vendor || "미정",
      event_id: schedule.id,
      artist: schedule.artist,
      link_url: schedule.vendorUrl,
      source: "artist_search"
    });
    return;
  }
  const button = event.target.closest("[data-id]");
  const schedule = button && schedules.find(item => item.id === button.dataset.id);
  if (!schedule) return;
  window.JLIVE_ANALYTICS.track("artist_result_open", { artist: schedule.artist });
  viewDate = parseDate(schedule.concertDate);
  closeArtistSearch(false);
  saveHomeScheduleState();
  selectSchedule(schedule, "concert", schedule.concertDate, true, button);
});

document.querySelector("#ticketButton").addEventListener("click", () => {
  const schedule = schedules.find(item => item.id === selectedId);
  if (schedule) window.JLIVE_ANALYTICS.track("ticket_click", {
    vendor: schedule.vendor || "미정",
    event_id: schedule.id,
    artist: schedule.artist,
    link_url: schedule.vendorUrl
  });
});

document.querySelector("#detailPageButton").addEventListener("click", () => {
  const schedule = schedules.find(item => item.id === selectedId);
  if (schedule) window.JLIVE_ANALYTICS.track("event_detail_open", { event_id: schedule.id, artist: schedule.artist });
});

document.querySelectorAll("[data-calendar-mode]").forEach(button => button.addEventListener("click", () => {
  calendarMode = button.dataset.calendarMode === "list" ? "list" : "grid";
  renderCalendar();
  saveHomeScheduleState();
}));
calendarDateList.addEventListener("click", event => {
  const trigger = event.target.closest("button[data-calendar-date]");
  if (!trigger) return;
  const key = trigger.dataset.calendarDate;
  const id = trigger.dataset.calendarEventId;
  if (!id) return selectCalendarDate(key,trigger);
  const type = trigger.dataset.calendarEventType;
  const match = eventsForDate(key).find(item => filters.has(item.type) && item.type === type && item.schedule.id === id);
  if (match) selectSchedule(match.schedule,type,key,true,trigger);
});

document.querySelectorAll(".filter").forEach(button => button.addEventListener("click", () => {
  filters.has(button.dataset.type) ? filters.delete(button.dataset.type) : filters.add(button.dataset.type);
  button.classList.toggle("active", filters.has(button.dataset.type));
  button.setAttribute("aria-pressed", String(filters.has(button.dataset.type)));
  renderCalendar();
}));

document.querySelector("#prevMonth").addEventListener("click", () => {
  viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() - 1, 1);
  renderCalendar();
  saveHomeScheduleState();
});
document.querySelector("#nextMonth").addEventListener("click", () => {
  viewDate = new Date(viewDate.getFullYear(), viewDate.getMonth() + 1, 1);
  renderCalendar();
  saveHomeScheduleState();
});
document.querySelector("#notifyButton").addEventListener("click", async event => {
  try {
    await navigator.clipboard.writeText(location.href);
    event.currentTarget.textContent = "주소 복사 완료";
  } catch {
    event.currentTarget.textContent = "주소창에서 복사해 주세요";
  }
  setTimeout(() => { event.currentTarget.textContent = "일정 공유"; }, 1800);
});
document.querySelector("#closeDetail").addEventListener("click", closeMobileDetail);
document.querySelector("#mobileDetailBackdrop").addEventListener("click", closeMobileDetail);
window.addEventListener("popstate", () => {
  if (!mobileDetailHistoryActive && !document.body.classList.contains("mobile-detail-open")) return;
  closeMobileDetail({ fromHistory: true });
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.body.classList.contains("mobile-detail-open")) closeMobileDetail();
});
mobileQuery.addEventListener("change", event => {
  syncDetailActionLayout();
  if (!event.matches) closeMobileDetail();
  renderCalendar();
});
window.addEventListener("storage", event => {
  if (event.key === window.JLIVE_FAVORITES.STORAGE_KEY) {
    savedFavorites = window.JLIVE_FAVORITES.read();
    renderMyShows();
    const selected = schedules.find(schedule => schedule.id === selectedId);
    if (selected) updateSaveButtons(selected);
  }
  if (event.key === window.JLIVE_ATTENDANCE.STORAGE_KEY) {
    attendanceLog = window.JLIVE_ATTENDANCE.read();
    renderAttendanceLog();
    renderMyShows();
  }
});

calendar.addEventListener("mousemove", event => {
  if (innerWidth <= 820) return;
  const hoveredDay = event.target.closest(".day");
  document.querySelectorAll(".day").forEach(day => {
    if (hoveredDay) {
      day.style.setProperty("--scale", day === hoveredDay ? "1.045" : "1");
      day.style.setProperty("--z", day === hoveredDay ? "20" : "1");
      return;
    }
    const rect = day.getBoundingClientRect();
    const distance = Math.hypot(event.clientX - (rect.left + rect.width / 2), event.clientY - (rect.top + rect.height / 2));
    const influence = Math.max(0, 1 - distance / 175);
    day.style.setProperty("--scale", (1 + influence * .13).toFixed(3));
    day.style.setProperty("--z", String(Math.round(influence * 10) + 1));
  });
});
calendar.addEventListener("mouseleave", () => document.querySelectorAll(".day").forEach(day => {
  day.style.removeProperty("--scale");
  day.style.removeProperty("--z");
}));
calendar.addEventListener("click", event => {
  if (event.target.closest(".event-chip")) return;
  const day = event.target.closest(".day");
  if (day) selectCalendarDate(day.dataset.date, day);
});
calendar.addEventListener("keydown", event => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const day = event.target.closest(".day");
  if (!day || event.target.closest(".event-chip")) return;
  event.preventDefault();
  selectCalendarDate(day.dataset.date, day);
});

async function initialize() {
  try {
    const { loadEvents, optionalJson } = window.JLIVE_EVENT_DATA;
    const [primaryEvents, aliases, lineups] = await Promise.all([
      loadEvents(fetch, dateKey(new Date())),
      optionalJson(fetch, "./data/artist-aliases.json", {}),
      optionalJson(fetch, "./data/festival-lineups.json", [])
    ]);
    schedules = primaryEvents.filter(isPublicSchedule);
    artistAliases = aliases;
    festivalLineups = lineups;
    refreshAttendanceSchedules();
    schedules.sort((a, b) => a.concertDate.localeCompare(b.concertDate));
    schedulesReady = true;
    restoreHomeScheduleState();
    openHomeScheduleFromHash();
    renderArtistSearch();
    renderHomeSchedule();
    renderWeekendSpotlight();
    renderMyShows();
    if (location.hash === "#myShows") requestAnimationFrame(() => myShows.scrollIntoView({block:"start"}));
    renderAttendanceLog();
    window.JLIVE_ANALYTICS.track("favorites_snapshot", { events: savedFavorites.events.length, artists: savedFavorites.artists.length });
    // The calendar and its first search results must not wait for an optional
    // notification service worker or historical records.
    if (attendanceLedgerDisclosure.open || attendanceLog.length) void loadHistoricalAttendance();
    void sendDueAlerts().catch(() => {});
    renderAttendanceRanking();
    const upcoming = schedules.find(event => event.concertDate >= dateKey(new Date())) || schedules[0];
    if (!upcoming) {
      document.querySelector("#detailEmpty").innerHTML = "<strong>공식 확인된 공연이 없습니다.</strong><span>새로운 일정이 확인되면 이곳에 표시됩니다.</span>";
      document.querySelector("#detailEmpty").hidden = false;
      renderCalendar();
      revealCalendarApp();
      return;
    }
    const restoredSchedule = schedules.find(event => event.id === restoredHomeScheduleState?.selectedId);
    const initialSchedule = restoredSchedule || upcoming;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(restoredHomeScheduleState?.month || "")) {
      viewDate = parseDate(initialSchedule.concertDate);
    }
    const initialDateKey = restoredSchedule && schedules.some(event => event.id === restoredHomeScheduleState.selectedId && event.concertDate === restoredHomeScheduleState.selectedDateKey)
      ? restoredHomeScheduleState.selectedDateKey
      : initialSchedule.concertDate;
    selectSchedule(restoredSchedule || initialSchedule, restoredSchedule ? restoredHomeScheduleState.selectedType || "concert" : "concert", initialDateKey, false);
    revealCalendarApp();
  } catch (error) {
    document.querySelector("#detailEmpty").innerHTML = `<strong>데이터 연결 오류</strong><span>${escapeHtml(error.message)}</span>`;
    document.querySelector("#detailEmpty").hidden = false;
    renderCalendar();
    revealCalendarApp();
  }
}
initialize();

{
  const originalShareButton = document.querySelector("#notifyButton");
  const shareButton = originalShareButton.cloneNode(true);
  originalShareButton.replaceWith(shareButton);

  shareButton.addEventListener("click", async () => {
    const shareData = {
      title: document.title || "J-LIVE Korea",
      text: "J-POP 내한 공연 일정을 확인해보세요.",
      url: location.href
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
        shareButton.textContent = "공유창 열림";
        window.JLIVE_ANALYTICS.track("schedule_share", { method: "web_share", content_type: "calendar" });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(location.href);
        shareButton.textContent = "주소 복사 완료";
        window.JLIVE_ANALYTICS.track("schedule_share", { method: "clipboard", content_type: "calendar" });
      } else {
        prompt("이 주소를 복사해 주세요.", location.href);
        shareButton.textContent = "주소 복사";
        window.JLIVE_ANALYTICS.track("schedule_share", { method: "prompt", content_type: "calendar" });
      }
    } catch (error) {
      shareButton.textContent = error.name === "AbortError" ? "공유 취소됨" : "주소창에서 복사해 주세요";
    }

    setTimeout(() => {
      shareButton.textContent = "일정 공유";
    }, 1800);
  });
}
