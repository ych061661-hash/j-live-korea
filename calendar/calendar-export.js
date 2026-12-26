"use strict";

(function exposeCalendarExport(root) {
  const fields = {
    concert: { date: "concertDate", time: "time", verifiedTime: "concertTime", label: "공연" },
    ticket: { date: "ticketDate", time: "ticketTime", verifiedTime: "ticketTime", label: "일반예매" },
    presale: { date: "presaleDate", time: "presaleTime", verifiedTime: "presaleTime", label: "선예매" }
  };
  const validHttps = value => {
    try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
  };
  const explicitProof = fact => fact?.status === "confirmed" && Array.isArray(fact.sources) && fact.sources.some(validHttps);
  function kstUtc(date, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return null;
    const match = String(time || "").trim().match(/^(오전|오후|낮|밤)?\s*(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const [, part, h, m] = match;
    let hour = Number(h);
    const minute = Number(m);
    if (minute > 59 || hour > 23 || (part && (hour < 1 || hour > 12))) return null;
    if (part === "오전" && hour === 12) hour = 0;
    if (["오후", "낮", "밤"].includes(part) && hour !== 12) hour += 12;
    if (part === "밤" && hour === 12) return null; // midnight date ambiguity
    const normalized = `${date}T${String(hour).padStart(2,"0")}:${m}:00`;
    const instant = new Date(normalized + "+09:00");
    if (!Number.isFinite(instant.getTime()) || new Date(instant.getTime() + 32400000).toISOString().slice(0,19) !== normalized) return null;
    return instant;
  }
  function eligible(event, kind, now = new Date()) {
    const f = fields[kind], v = event?.verification || {};
    if (!f || !event?.id || !event.artist || !event.venue) return null;
    if (!(event.status === "confirmed" || (event.status === "pending" && event.hostingStatus === "confirmed"))) return null;
    if (["concertDate", "concertTime", "hosting", "venue"].some(k => ["conflict", "cancelled", "postponed"].includes(v[k]?.status))) return null;
    if (!explicitProof(v[f.date])) return null;
    // The existing ticket schema records date/time under the same official
    // ticketDate/presaleDate proof. An explicit time status always takes priority.
    if (kind === "concert") { if (!explicitProof(v.concertTime)) return null; }
    else {
      if (["conflict", "pending_announcement", "unverified"].includes(event.ticketingStatus) ||
          ["conflict", "pending_announcement", "unverified"].includes(v.ticketing?.status)) return null;
      if (v[f.verifiedTime] ? !explicitProof(v[f.verifiedTime]) : event.ticketingStatus !== "confirmed") return null;
    }
    const start = kstUtc(event[f.date], event[f.time]);
    if (!start || start <= now) return null;
    const concertStart = kstUtc(event.concertDate, event.time);
    const localToday = new Date(now.getTime()+32400000).toISOString().slice(0,10);
    if (kind !== "concert" && (event.concertDate < localToday || (concertStart && start >= concertStart))) return null;
    return { start, label: kind === "ticket" ? event.ticketLabel || f.label : f.label };
  }
  const escape = value => String(value ?? "").replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
  const iso = date => date.toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
  function fold(line) {
    let output = "", bytes = 0;
    const encoder = new TextEncoder();
    for (const char of line) {
      const length = encoder.encode(char).length;
      if (bytes + length > 75) { output += "\r\n "; bytes = 1; }
      output += char;
      bytes += length;
    }
    return output;
  }
  function build(event, kind, now = new Date()) {
    const e = eligible(event, kind, now);
    if (!e) return null;
    const stableId = String(event.id).replace(/[^a-zA-Z0-9._-]/g,"-");
    const url = `https://j-live.kr/calendar/events/${encodeURIComponent(event.id)}`;
    const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//J-LIVE//Concert Calendar//KO","CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",`UID:${stableId}-${kind}@j-live.kr`,`DTSTAMP:${iso(now)}`,`DTSTART:${iso(e.start)}`,
      `SUMMARY:${escape(event.artist + " " + e.label)}`,`LOCATION:${escape(kind === "concert" ? event.venue : event.vendor || "공식 예매처")}`,
      `DESCRIPTION:${escape("한국시간(KST) 기준 시작 시각. 종료 시각은 미확인입니다. 변경 여부는 공식 출처에서 확인하세요. " + url + (validHttps(event.vendorUrl) ? "\n공식 URL: " + event.vendorUrl : ""))}`,
      `URL:${url}`,"END:VEVENT","END:VCALENDAR"];
    return { fileName:`j-live-${stableId}-${kind}.ics`, text:lines.map(fold).join("\r\n")+"\r\n" };
  }
  function download(event, kind) {
    const file = build(event, kind);
    if (!file) return false;
    const url = URL.createObjectURL(new Blob([file.text], {type:"text/calendar;charset=utf-8"}));
    const a = document.createElement("a");
    a.href = url; a.download = file.fileName; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }
  root.JLIVE_ICAL = { eligible, kstUtc, build, download };
  if (typeof module === "object" && module.exports) module.exports = root.JLIVE_ICAL;
})(typeof window === "object" ? window : globalThis);
