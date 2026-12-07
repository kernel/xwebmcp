[{
  kind: "page",
  match: { url_patterns: ["https://www.fandango.com/*"] },
  tool: {
    name: "get_movie_showtimes",
    title: "Get a movie's showtimes at Fandango theaters near a ZIP code",
    description: "Get one movie's showtimes on Fandango for one local calendar date at the theaters near a US ZIP code, in the site's order (nearest first when checked), as the movie page's showtimes list shows them. Get movie_id from search or get_theater_showtimes. Keep the returned date when paging. Use next_offset within the current page, then start next_page at offset zero. Each theater lists screenings grouped by format (Standard, 3D, IMAX and so on) with the amenities that apply; each showtime has its local date and time, a status (available, sold_out, past, unavailable, restricted or unknown) and Fandango's showtime id when the site gives one. The ZIP is required because the site otherwise guesses a location from the network address. Without date the site's current showing day for that movie and ZIP is used and returned as date. Each showtime includes ticket_preview with an exact get_ticket_offers input or the reason a preview is unavailable. Only lists showtimes: it does not open ticket pages, pick seats, or report prices, fees or seat availability, and an 'available' status does not guarantee tickets can be bought. Runs inside the current www.fandango.com page without navigating. Read-only; works signed out and does not return favorite or account state.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["movie_id", "zip"],
      properties: {
        movie_id: { type: "string", pattern: "^\\d{1,9}$", description: "Fandango movie id, the number at the end of a movie page's path segment (for example 243819 in /some-title-243819/movie-overview), from search or get_theater_showtimes." },
        zip: { type: "string", pattern: "^\\d{5}$", description: "5-digit US ZIP code the theaters are near." },
        date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Local calendar date at the theaters, YYYY-MM-DD. Default: the site's current showing day for the movie and ZIP." },
        page: { type: "integer", minimum: 1, default: 1, description: "Fandango theater results page, starting at 1." },
        limit: { type: "integer", minimum: 1, maximum: 40, default: 10, description: "Maximum theaters to return, in the site's order." },
        offset: { type: "integer", minimum: 0, maximum: 999, default: 0, description: "Index on the current Fandango page; use next_offset from the previous call." }
      }
    },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false,
          required: ["status", "movie_id", "zip", "date", "observed_at", "total_theaters", "page", "next_page", "offset", "next_offset", "truncated", "warnings", "theaters", "available_dates"],
          properties: {
            status: { const: "ok" },
            movie_id: { type: "string", pattern: "^\\d{1,9}$" },
            zip: { type: "string", pattern: "^\\d{5}$" },
            date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "The local date the showtimes are for." },
            observed_at: { type: "string", description: "ISO timestamp of the lookup; showtimes and sold-out flags change during the day." },
            total_theaters: { type: "integer", minimum: 0, description: "Theaters with showtimes on this Fandango page before offset and limit." },
            page: { type: "integer", minimum: 1 },
            next_page: { type: ["integer", "null"], minimum: 2, description: "Next Fandango page to request at offset zero once the current page is exhausted." },
            offset: { type: "integer", minimum: 0, maximum: 999 },
            next_offset: { type: ["integer", "null"], minimum: 1, description: "Next offset within the current Fandango page, or null when that page is exhausted." },
            truncated: { type: "boolean", description: "True when this response covers only part of the theater list across all reported pages." },
            warnings: { type: "array", items: { type: "string" }, description: "Limits of the theater data returned." },
            theaters: {
              type: "array",
              items: {
                type: "object", additionalProperties: false,
                required: ["theater_id", "name", "url", "distance_miles", "address", "chain_code", "ticketing_available", "screenings"],
                properties: {
                  theater_id: { type: "string", pattern: "^[A-Z0-9]{3,12}$", description: "Fandango theater id; pass it to get_theater_showtimes for the theater's other movies." },
                  name: { type: "string" },
                  url: { type: "string", format: "uri", description: "The theater page on www.fandango.com." },
                  distance_miles: { type: ["number", "null"], description: "Distance from the ZIP as reported by the site." },
                  address: {
                    type: "object", additionalProperties: false, required: ["street", "city", "state", "zip"],
                    properties: { street: { type: ["string", "null"] }, city: { type: ["string", "null"] }, state: { type: ["string", "null"] }, zip: { type: ["string", "null"] } }
                  },
                  chain_code: { type: ["string", "null"], description: "The site's chain code, for example AMC." },
                  ticketing_available: { type: "boolean", description: "True when Fandango sells tickets online for this theater." },
                  screenings: {
                    type: "array", minItems: 1,
                    items: {
                      type: "object", additionalProperties: false, required: ["format", "amenities", "reserved_seating", "showtimes"],
                      properties: {
                        format: { type: ["string", "null"], description: "Format heading such as Standard or 3D." },
                        amenities: { type: "array", items: { type: "string" }, description: "Amenity and policy names the site attaches to these showtimes." },
                        reserved_seating: { type: "boolean" },
                        showtimes: {
                          type: "array", minItems: 1,
                          items:
                            // @xwebmcp-inline lib/fandango-showtime-schema.js
                            ({
                              type: "object", additionalProperties: false, required: ["local_date", "local_time", "time_text", "status", "site_status", "showtime_id", "ticket_preview"],
                              properties: {
                                local_date: { type: ["string", "null"], description: "YYYY-MM-DD at the theater." },
                                local_time: { type: ["string", "null"], description: "HH:MM 24-hour at the theater." },
                                time_text: { type: "string", description: "The site's display time, or its 24-hour local time when the display label is missing." },
                                status: { enum: ["available", "sold_out", "past", "unavailable", "restricted", "unknown"], description: "unavailable is a showtime the site lists but marks disabled and restricted one it marks restricted; the site gives no reason for either, so do not read restricted as available or unavailable. unknown is any other site word (see site_status)." },
                                site_status: { type: ["string", "null"], description: "The site's own status word." },
                                showtime_id: { type: ["integer", "null"], description: "Fandango's showtime id; null when the site omits it, which it does for some theaters." },
                                ticket_preview: {
                                  type: "object", additionalProperties: false, required: ["tool", "registered", "reason", "input"],
                                  properties: {
                                    tool: { const: "get_ticket_offers" },
                                    registered: { type: ["boolean", "null"], description: "Whether get_ticket_offers is registered on this page. Null when registration is unknown." },
                                    reason: { type: ["string", "null"], description: "Why this screening cannot be passed to the preview, or null when an input is available." },
                                    input: {
                                      type: ["object", "null"], additionalProperties: false,
                                      required: ["movie_id", "theater_id", "showing_date", "date", "local_time", "format", "showtime_id"],
                                      properties: {
                                        movie_id: { type: "string", pattern: "^\\d{1,9}$" }, theater_id: { type: "string", pattern: "^[A-Z0-9]{3,12}$" },
                                        showing_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
                                        local_time: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" }, format: { type: "string", minLength: 1, maxLength: 100 },
                                        showtime_id: { type: "integer", minimum: 1, maximum: 999999999999 }
                                      }
                                    }
                                  }
                                }
                              }
                            })
                            // @xwebmcp-end
                        }
                      }
                    }
                  }
                }
              }
            },
            available_dates: { type: ["array", "null"], items: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, description: "Up to 120 dates with showtimes for this movie near the ZIP, or null when the site's calendar could not be read." }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "movie_id", "zip", "date", "observed_at", "available_dates", "message"],
          properties: {
            status: { const: "no_showtimes" },
            movie_id: { type: "string", pattern: "^\\d{1,9}$" },
            zip: { type: "string", pattern: "^\\d{5}$" },
            date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            observed_at: { type: "string" },
            available_dates: { type: "array", items: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, description: "Up to 120 dates that have showtimes for this movie near the ZIP." },
            message: { type: "string" }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
          properties: { status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "region_blocked", "challenge", "rate_limited", "not_found", "site_error", "canceled"] }, error_message: { type: "string", minLength: 1 } }
        }
      ]
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  execute: async (input, context = {}) => {
    const ORIGIN = "https://www.fandango.com";
    const fail = (kind, message) => ({ status: "error", error_kind: kind, error_message: message });
    const allowed = ["movie_id", "zip", "date", "page", "limit", "offset"];
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(k => !allowed.includes(k))) return fail("invalid_input", "Unknown or missing input; allowed fields are " + allowed.join(", ") + ".");
    if (typeof input.movie_id !== "string" || !/^\d{1,9}$/.test(input.movie_id)) return fail("invalid_input", "movie_id must be a Fandango movie id of 1 to 9 digits, such as 243819.");
    if (typeof input.zip !== "string" || !/^\d{5}$/.test(input.zip)) return fail("invalid_input", "zip must be a 5-digit US ZIP code.");
    const isDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
    if (input.date !== undefined && !isDate(input.date)) return fail("invalid_input", "date must be a real calendar date, YYYY-MM-DD.");
    const page = input.page === undefined ? 1 : input.page;
    if (!Number.isSafeInteger(page) || page < 1) return fail("invalid_input", "page must be a positive safe integer.");
    const limit = input.limit === undefined ? 10 : input.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > 40) return fail("invalid_input", "limit must be an integer from 1 to 40.");
    const offset = input.offset === undefined ? 0 : input.offset;
    if (!Number.isInteger(offset) || offset < 0 || offset > 999) return fail("invalid_input", "offset must be an integer from 0 to 999.");
    const movieId = input.movie_id;
    const zip = input.zip;
    const observedAt = new Date().toISOString();

    // @xwebmcp-inline lib/fandango-showtimes.js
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
    // @xwebmcp-end
    // The site's calendar for this movie near the ZIP. The title segment of its path is not used by the site (a
    // placeholder returns the same dates), so it is fixed here; an unknown movie or ZIP comes back as hasCalendar false.
    const calendarPath = "/napi/movieCalendar/movie-" + movieId + "?postalCode=" + zip + "&zip=" + zip;
    const parseCalendar = res => {
      if (!res) return { error: fail("site_error", "Fandango's showtime calendar could not be read.") };
      const stop = blocked(res);
      if (stop) return { error: stop };
      if (res.status >= 400 || !res.body) return { error: fail("site_error", "Fandango's showtime calendar returned HTTP " + res.status + (res.body ? " with an unexpected response shape." : " with a non-JSON body.")) };
      if (typeof res.body.hasCalendar !== "boolean") return { error: fail("site_error", "Fandango's showtime calendar had an unexpected shape; the site may have changed.") };
      if (!res.body.hasCalendar) return { dates: null, selected: null };
      const cal = res.body.movieCalendar;
      if (!Array.isArray(cal?.showtimeDates)) return { error: fail("site_error", "Fandango reported a calendar without a list of showing dates.") };
      if (!input.date && !isDate(cal.selectedDate)) return { error: fail("site_error", "Fandango reported a calendar without a valid selected date. Supply date explicitly.") };
      return { dates: cal.showtimeDates.filter(isDate), selected: cal.selectedDate };
    };
    const notFound = () => fail("not_found", "Fandango has no showtime calendar for movie_id " + movieId + " near ZIP " + zip + ". The movie id or ZIP is not recognized, or the movie has no showtimes near that ZIP.");

    try {
      if (window.location.origin !== ORIGIN) return fail("wrong_page", "Open any https://www.fandango.com page first; this tool calls the site's showtimes from that page.");
      if (window.location.pathname === "/region-error") return fail("region_blocked", "This tab is on Fandango's /region-error page: the site is US-only and did not accept this browser's network location. Use a US network location and reload.");

      const groupingsPath = day => "/napi/theaterShowtimeGroupings/" + movieId + "/" + day + "?isdesktop=true&postalCode=" + zip + "&zip=" + zip + "&isDesktopMOP=true&partnerRestrictedTicketing=" + (page > 1 ? "&page=" + page : "");
      let date = input.date ?? null;
      let calendar, res;
      if (date) {
        const pair = await readShowtimesAndCalendar(groupingsPath(date), calendarPath);
        if (pair.error) return pair.error;
        res = pair.shows;
        calendar = parseCalendar(pair.calendar);
      } else {
        calendar = parseCalendar(await api(calendarPath));
        if (calendar.error) return calendar.error;
        if (!calendar.selected) return notFound();
        date = calendar.selected;
        res = await api(groupingsPath(date));
        const stop = blocked(res);
        if (stop) return stop;
      }
      if (res.status >= 400 || !res.body) return fail("site_error", "Fandango's showtimes returned HTTP " + res.status + (res.body ? " with an unexpected response shape." : " with a non-JSON body."));
      const dates = calendar.dates?.slice(0, 120) ?? null;
      const list = res.body.theaterShowtimes?.theaters;
      const pages = res.body.theaterShowtimes?.paginated?.totalPages;
      if (page > 1 && Number.isSafeInteger(pages) && page > pages) return fail("invalid_input", "Fandango lists only " + pages + " theater pages for this search.");
      // hasShowtimes false covers an empty day (empty theaters list) and an unknown movie or ZIP (no list at all);
      // the calendar tells them apart.
      if (res.body.hasShowtimes === false) {
        if (calendar.error) return calendar.error;
        if (!calendar.dates) return notFound();
        if (page > 1) return fail("invalid_input", "Fandango returned no showtimes on this page. Start again at page 1.");
        return { status: "no_showtimes", movie_id: movieId, zip, date, observed_at: observedAt, available_dates: dates, message: "Fandango lists no showtimes for movie_id " + movieId + " near ZIP " + zip + " on " + date + (calendar.dates.length ? ". Dates with showtimes are in available_dates." : ".") };
      }
      if (!Array.isArray(list) || !list.length) return fail("site_error", "Fandango's showtimes response had no theater list; the site may have changed.");
      // For a date far enough in the past the site answers with its current day instead of the requested one.
      if (res.body.theaterShowtimes.date !== date) {
        if (calendar.dates && !calendar.dates.includes(date)) return { status: "no_showtimes", movie_id: movieId, zip, date, observed_at: observedAt, available_dates: dates, message: "Fandango has no showtimes for movie_id " + movieId + " near ZIP " + zip + " on " + date + " (it answered with " + res.body.theaterShowtimes.date + " instead, which it does for dates it does not list). Dates with showtimes are in available_dates." };
        return fail("site_error", "Fandango returned showtimes for " + res.body.theaterShowtimes.date + " instead of the requested " + date + ".");
      }

      const registered = await ticketOffersRegistered("get_movie_showtimes");
      if (context.signal?.aborted) throw context.signal.reason;
      let unreadableTheaters = 0;
      const theaters = list.flatMap(t => {
        const id = typeof t?.id === "string" && /^[A-Za-z0-9]{3,12}$/.test(t.id) ? t.id.toUpperCase() : null;
        const path = theaterPath(t?.theaterPageUrl, id);
        const record = path && text(t.name) && readScreenings(t.variants, { movie_id: movieId, theater_id: id, showing_date: date }, t.isTicketing, registered);
        if (!record || record.incomplete) unreadableTheaters++;
        if (!record?.screenings.length) return [];
        return [{
          theater_id: id, name: text(t.name), url: ORIGIN + path,
          distance_miles: Number.isFinite(t.distance) ? Math.round(t.distance * 100) / 100 : null,
          address: { street: [t.address1, t.address2].map(text).filter(Boolean).join(", ") || null, city: text(t.city), state: text(t.state), zip: text(t.zip) },
          chain_code: text(t.chainCode), ticketing_available: t.isTicketing === true, screenings: record.screenings
        }];
      });
      if (!theaters.length && unreadableTheaters) return fail("site_error", "Fandango returned unreadable theater records; showtimes could not be determined.");
      const morePages = Number.isSafeInteger(pages) && page < pages;
      if (!theaters.length && page === 1 && !morePages) return { status: "no_showtimes", movie_id: movieId, zip, date, observed_at: observedAt, available_dates: dates ?? [], message: "Fandango returned theaters for movie_id " + movieId + " near ZIP " + zip + " on " + date + " but none had showtimes." };
      if (offset > 0 && offset >= theaters.length) return fail("invalid_input", "offset " + offset + " is past the " + theaters.length + " theater(s) with showtimes; use an offset below that.");
      const nextOffset = offset + limit < theaters.length ? offset + limit : null;
      const nextPage = nextOffset === null && morePages ? page + 1 : null;
      const warnings = [];
      if (Number.isSafeInteger(pages) && pages > 1) warnings.push("Showing page " + page + " of " + pages + " pages of theaters.");
      if (unreadableTheaters) warnings.push("Unreadable theater or screening data was omitted.");
      return {
        status: "ok", movie_id: movieId, zip, date, observed_at: observedAt, total_theaters: theaters.length,
        page, next_page: nextPage, offset, next_offset: nextOffset,
        truncated: page > 1 || morePages || offset > 0 || nextOffset !== null || unreadableTheaters > 0,
        warnings, theaters: theaters.slice(offset, offset + limit), available_dates: dates
      };
    } catch (error) {
      if (context.signal?.aborted) return fail("canceled", "The read was canceled.");
      if (error && error.name === "TimeoutError") return fail("site_error", "Fandango did not answer within 20 seconds.");
      return fail("site_error", "The request from the page failed: " + (error && error.message ? error.message : String(error)));
    }
  }
}]
