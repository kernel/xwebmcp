const api = async path => {
  const res = await fetch(path, { headers: { accept: "application/json" }, signal: context.signal ? AbortSignal.any([context.signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000) });
  if (res.status === 403 || res.status === 429) return { status: res.status, body: null };
  const raw = await res.text();
  let body = null;
  try { body = JSON.parse(raw); } catch {}
  return { status: res.status, body: body && typeof body === "object" ? body : null };
};

const blocked = response => {
  if (response?.status === 429) return fail("rate_limited", "Fandango returned HTTP 429; wait a few minutes before trying again.");
  if (response?.status === 403) return fail("challenge", "Fandango refused the request (HTTP 403), which usually means bot protection; wait or use another browser session.");
  return null;
};
const readShowtimesAndCalendar = async (showtimesPath, calendarPath) => {
  const [shows, calendar] = await Promise.allSettled([api(showtimesPath), api(calendarPath)]);
  if (context.signal?.aborted) throw context.signal.reason;
  const stop = blocked(shows.value) || blocked(calendar.value);
  if (stop) return { error: stop };
  if (shows.status === "rejected") throw shows.reason;
  return { shows: shows.value, calendar: calendar.value };
};
const text = v => typeof v === "string" && v.trim() ? v.trim() : null;
const pathOf = (link, suffix) => {
  if (typeof link !== "string" || !link.startsWith("/") || link.startsWith("//")) return null;
  try { const u = new URL(link, ORIGIN); return u.origin === ORIGIN && suffix.test(u.pathname) ? u.pathname : null; } catch { return null; }
};

const theaterPath = (link, id) => id && pathOf(link, new RegExp("-" + id + "/theater-page/?$", "i"));

const ticketOffersRegistered = async self => {
  try {
    const registry = globalThis.document?.modelContext ?? globalThis.navigator?.modelContext;
    const tools = await registry?.getTools?.();
    if (!Array.isArray(tools)) return null;
    const names = tools.filter(t => !t?.window || t.window === window)
      .map(t => String(t?.name ?? t).replace(/^custom\.[^.]+\./, ""));
    // A list missing the running tool may omit other custom registrations too.
    if (names.includes("get_ticket_offers")) return true;
    return names.includes(self) ? false : null;
  } catch { return null; }
};

const previewUnavailable = (s, status, input, preview) => {
  if (status !== "available") return "The screening is " + status + ".";
  if (s.expired !== false || s.isSoldOut !== false) return "The site's availability flags are incomplete.";
  if (preview.ticketing !== true) return "The site does not confirm online ticketing for this theater.";
  if (preview.reserved !== true) return "The site does not confirm reserved seating for this screening.";
  if (!input.format || input.format.length > 100 || !Number.isSafeInteger(input.showtime_id) || input.showtime_id < 1 || input.showtime_id > 999999999999) return "The screening has no usable format or showtime id.";
  if (!input.local_time || ![0, 86400000].includes(Date.parse(input.date) - Date.parse(input.showing_date))) return "The screening time must fall on the showing day or the following day.";
  if (preview.registered === false) return "get_ticket_offers is not registered on this page.";
  return null;
};

const statuses = { available: "available", pastshowtime: "past", disabled: "unavailable", restricted: "restricted" };
const readShowtime = (s, preview) => {
  const match = typeof s?.ticketingDate === "string" && /^(\d{4}-\d{2}-\d{2})\+((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(s.ticketingDate);
  const when = match && isDate(match[1]) ? match : null;
  const timeText = text(s?.date) ?? when?.[2];
  if (!timeText) throw new Error("Fandango returned a screening without a readable time.");
  let status = typeof s.type === "string" && Object.hasOwn(statuses, s.type) ? statuses[s.type] : "unknown";
  if (s.expired === true) status = "past";
  if (s.isSoldOut === true || s.type === "soldout") status = "sold_out";
  const id = Number.isInteger(s.id) ? s.id : null;
  const input = { ...preview.selection, date: when?.[1] ?? null, local_time: when?.[2] ?? null, showtime_id: id };
  const reason = previewUnavailable(s, status, input, preview);
  return {
    local_date: input.date, local_time: input.local_time, time_text: timeText, status, site_status: text(s.type), showtime_id: id,
    ticket_preview: { tool: "get_ticket_offers", registered: preview.registered, reason, input: reason ? null : input }
  };
};
const readScreenings = (variants, selection, ticketing, registered) => {
  const screenings = [];
  if (!Array.isArray(variants)) return { screenings, incomplete: true };
  let incomplete = false;
  for (const variant of variants) {
    if (!Array.isArray(variant?.amenityGroups)) {
      incomplete = true;
      continue;
    }
    const format = text(variant.filmFormatHeader);
    for (const group of variant.amenityGroups) {
      if (!Array.isArray(group?.showtimes)) {
        incomplete = true;
        continue;
      }
      if (!group.showtimes.length) continue;
      const preview = { selection: { ...selection, format }, ticketing, reserved: group.hasReservedSeating, registered };
      screenings.push({
        format,
        amenities: Array.isArray(group.amenities) ? group.amenities.map(a => text(a?.name)).filter(Boolean).slice(0, 20) : [],
        reserved_seating: group.hasReservedSeating === true,
        showtimes: group.showtimes.map(s => readShowtime(s, preview))
      });
    }
  }
  return { screenings, incomplete };
};
