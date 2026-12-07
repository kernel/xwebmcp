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

const statuses = { available: "available", pastshowtime: "past", disabled: "unavailable", restricted: "restricted" };
const readShowtime = s => {
  const match = /^(\d{4}-\d{2}-\d{2})\+((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(s?.ticketingDate ?? "");
  const when = match && isDate(match[1]) ? match : null;
  const timeText = text(s?.date) ?? when?.[2];
  if (!timeText) throw new Error("Fandango returned a screening without a readable time.");
  let status = Object.hasOwn(statuses, s.type) ? statuses[s.type] : "unknown";
  if (s.expired === true) status = "past";
  if (s.isSoldOut === true || s.type === "soldout") status = "sold_out";
  return { local_date: when?.[1] ?? null, local_time: when?.[2] ?? null, time_text: timeText, status, site_status: text(s.type), showtime_id: Number.isInteger(s.id) ? s.id : null };
};
const readScreenings = variants => (Array.isArray(variants) ? variants : []).flatMap(v =>
  (Array.isArray(v?.amenityGroups) ? v.amenityGroups : []).flatMap(group => {
    if (!Array.isArray(group?.showtimes) || !group.showtimes.length) return [];
    return [{
      format: text(v.filmFormatHeader),
      amenities: Array.isArray(group.amenities) ? group.amenities.map(a => text(a?.name)).filter(Boolean).slice(0, 20) : [],
      reserved_seating: group.hasReservedSeating === true,
      showtimes: group.showtimes.map(readShowtime)
    }];
  })
);
