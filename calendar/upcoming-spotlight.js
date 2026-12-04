"use strict";
(function (root) {
  function minutes(value) {
    const m = String(value || '').trim().match(/^(?:(오전|오후|낮|밤)\s*)?(\d{1,2})(?::(\d{2})|시(?:\s*(\d{1,2})분)?)$/);
    if (!m) return null;
    let h = Number(m[2]), min = Number(m[3] || m[4] || 0);
    if (min > 59 || h > 23 || (m[1] && (h < 1 || h > 12))) return null;
    if (m[1] === '오전' && h === 12) h = 0;
    if (['오후','밤'].includes(m[1]) && h < 12) h += 12;
    return h * 60 + min;
  }
  function validDate(date) {
    return /^\d{4}-\d{2}-\d{2}$/.test(date || '') && !Number.isNaN(Date.parse(date + 'T00:00:00Z')) && new Date(date + 'T00:00:00Z').toISOString().slice(0,10) === date;
  }
  function selectSpotlight(events, now = new Date()) {
    const kst = new Date(now.getTime() + 9 * 3600000).toISOString();
    const today = kst.slice(0,10), current = Number(kst.slice(11,13))*60 + Number(kst.slice(14,16));
    const future = (date, time) => validDate(date) && (date > today || (date === today && (minutes(time) === null || minutes(time) > current)));
    const eligible = events.filter(e => !['cancelled','postponed'].includes(e.status) && !['cancelled','postponed'].includes(e.hostingStatus) && (e.status === 'confirmed' || (e.status === 'pending' && e.hostingStatus === 'confirmed')) && future(e.concertDate,e.time));
    const order = (a,b) => a.date.localeCompare(b.date) || (minutes(a.time) ?? 9999) - (minutes(b.time) ?? 9999) || a.id.localeCompare(b.id);
    const shows = eligible.map(e=>({date:e.concertDate,time:e.time,id:e.id,event:e})).sort(order).slice(0,3).map(x=>x.event);
    const tickets = eligible.flatMap(schedule => ['presale','ticket'].map(kind => {
      const field = kind + 'Date', date = schedule[field], time = schedule[kind + 'Time'];
      const record = schedule.verification?.[field], general = schedule.verification?.[kind === 'ticket' ? 'ticketing' : 'presale'];
      const status = kind === 'ticket' ? schedule.ticketingStatus : schedule.presaleStatus;
      const verified = kind === 'presale'
        ? record?.status === 'confirmed'
        : typeof record?.status === 'string' ? record.status === 'confirmed' : schedule.ticketingStatus === 'confirmed';
      // A confirmed date cannot resolve an explicit parent announcement conflict.
      const parentStatus = schedule.verification?.ticketing?.status;
      if (!verified || (schedule.ticketingStatus && schedule.ticketingStatus !== 'confirmed') || (parentStatus && parentStatus !== 'confirmed') || (status && status !== 'confirmed') || (general?.status && general.status !== 'confirmed') || !future(date,time)) return null;
      return {schedule, kind, date, time, id:schedule.id};
    }).filter(Boolean)).sort(order);
    const seen = new Set();
    const uniqueTickets = tickets.filter(item => {
      const e = item.schedule;
      // Only group when identity has positive evidence; never merge different artists.
      const identity = e.seriesId ? ['series', e.seriesId] : e.artist && e.venue && e.vendorUrl ? ['url', e.venue, e.vendorUrl] : ['event', e.id];
      const key = JSON.stringify([e.artist, ...identity, item.kind, item.date, minutes(item.time) ?? item.time ?? '', item.kind === 'ticket' ? (e.ticketLabel || '일반예매') : '선예매', e.presaleStatus || '', e.presaleCondition || e.presaleEligibility || e.presaleAudience || '']);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0,3);
    return {shows,tickets:uniqueTickets};
  }
  const api = {selectSpotlight};
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.JLIVE_SPOTLIGHT = api;
})(typeof window === 'object' ? window : globalThis);
