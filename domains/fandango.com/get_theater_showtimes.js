[{
  kind: "page",
  match: { url_patterns: ["https://www.fandango.com/*"] },
  tool: {
    name: "get_theater_showtimes",
    title: "Get a Fandango theater's showtimes for one day",
    description: "Get one US theater's movies and showtimes for a local showing day, plus theater details and dates with showtimes. Use next_offset with the returned date to read the next page of movies. Get theater_id from search or search_theaters. Each movie lists screenings grouped by format (Standard, 3D, IMAX and so on) with the amenities that apply (reserved seating, closed caption, recliners and so on); each showtime has its local date and time, a status (available, sold_out, past, unavailable, restricted or unknown) and Fandango's showtime id when the site gives one. Without date the site's current showing day is used and returned as date. Each showtime includes ticket_preview with an exact get_ticket_offers input or the reason a preview is unavailable. Only lists showtimes: it does not open ticket pages, pick seats, or report prices, fees or seat availability, and an 'available' status does not guarantee tickets can be bought. Runs inside the current www.fandango.com page without navigating. Read-only; works signed out and does not return favorite or account state.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["theater_id"],
      properties: {
        theater_id: { type: "string", pattern: "^[A-Za-z0-9]{3,12}$", description: "Fandango theater id such as AAODQ, from search or search_theaters. Case does not matter." },
        date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Local calendar date at the theater, YYYY-MM-DD. Default: the site's current showing day." },
        limit: { type: "integer", minimum: 1, maximum: 60, default: 40, description: "Maximum movies to return, in the site's order." },
        offset: { type: "integer", minimum: 0, default: 0, description: "Index of the first movie to return, from next_offset on the previous page." }
      }
    },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false,
          required: ["status", "date", "observed_at", "theater", "total_movies", "offset", "next_offset", "truncated", "warnings", "movies", "available_dates"],
          properties: {
            status: { const: "ok" },
            date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "The local date the showtimes are for." },
            observed_at: { type: "string", description: "ISO timestamp of the lookup; showtimes and sold-out flags change during the day." },
            theater: {
              type: "object", additionalProperties: false,
              required: ["theater_id", "name", "url", "address", "chain", "phone", "ticketing_available", "has_reserved_seating"],
              properties: {
                theater_id: { type: "string", pattern: "^[A-Z0-9]{3,12}$" },
                name: { type: "string" },
                url: { type: "string", format: "uri", description: "The theater page on www.fandango.com." },
                address: {
                  type: "object", additionalProperties: false, required: ["street", "city", "state", "zip"],
                  properties: { street: { type: ["string", "null"] }, city: { type: ["string", "null"] }, state: { type: ["string", "null"] }, zip: { type: ["string", "null"] } }
                },
                chain: { type: ["string", "null"] },
                phone: { type: ["string", "null"] },
                ticketing_available: { type: "boolean", description: "True when Fandango sells tickets online for this theater." },
                has_reserved_seating: { type: "boolean" }
              }
            },
            total_movies: { type: "integer", minimum: 1, description: "Movies with showtimes on that date before limit was applied." },
            offset: { type: "integer", minimum: 0 },
            next_offset: { type: ["integer", "null"], minimum: 1, description: "Index of the next movie, or null on the final page." },
            truncated: { type: "boolean", description: "True when pagination or unreadable records left movies out of this response." },
            warnings: { type: "array", items: { type: "string" }, description: "Limits of the movie data returned." },
            movies: {
              type: "array", minItems: 1,
              items: {
                type: "object", additionalProperties: false,
                required: ["movie_id", "title", "rating", "runtime_minutes", "release_date", "genres", "url", "screenings"],
                properties: {
                  movie_id: { type: "string", pattern: "^\\d{1,9}$", description: "Fandango movie id; pass it with a ZIP to get_movie_showtimes for nearby theaters." },
                  title: { type: "string" },
                  rating: { type: ["string", "null"], description: "MPAA-style rating as listed, for example PG-13." },
                  runtime_minutes: { type: ["integer", "null"] },
                  release_date: { type: ["string", "null"], description: "YYYY-MM-DD, as listed by the site." },
                  genres: { type: "array", items: { type: "string" } },
                  url: { type: ["string", "null"], format: "uri", description: "The movie page on www.fandango.com." },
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
            available_dates: { type: ["array", "null"], items: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, description: "Up to 120 dates with showtimes at this theater, or null when the site's calendar could not be read." }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "date", "observed_at", "theater", "available_dates", "message"],
          properties: {
            status: { const: "no_showtimes" },
            date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            observed_at: { type: "string" },
            theater: {
              type: "object", additionalProperties: false,
              required: ["theater_id", "name", "url", "address", "chain", "phone", "ticketing_available", "has_reserved_seating"],
              properties: {
                theater_id: { type: "string", pattern: "^[A-Z0-9]{3,12}$" },
                name: { type: "string" },
                url: { type: "string", format: "uri", description: "The theater page on www.fandango.com." },
                address: {
                  type: "object", additionalProperties: false, required: ["street", "city", "state", "zip"],
                  properties: { street: { type: ["string", "null"] }, city: { type: ["string", "null"] }, state: { type: ["string", "null"] }, zip: { type: ["string", "null"] } }
                },
                chain: { type: ["string", "null"] },
                phone: { type: ["string", "null"] },
                ticketing_available: { type: "boolean", description: "True when Fandango sells tickets online for this theater." },
                has_reserved_seating: { type: "boolean" }
              }
            },
            available_dates: { type: ["array", "null"], items: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" } },
            message: { type: "string" }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
          properties: { status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "region_blocked", "challenge", "rate_limited", "theater_not_found", "site_error", "canceled"] }, error_message: { type: "string", minLength: 1 } }
        }
      ]
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  execute: async (input, context = {}) => {
    const ORIGIN = "https://www.fandango.com";
    const fail = (kind, message) => ({ status: "error", error_kind: kind, error_message: message });
    const allowed = ["theater_id", "date", "limit", "offset"];
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(k => !allowed.includes(k))) return fail("invalid_input", "Unknown or missing input; allowed fields are " + allowed.join(", ") + ".");
    if (typeof input.theater_id !== "string" || !/^[A-Za-z0-9]{3,12}$/.test(input.theater_id)) return fail("invalid_input", "theater_id must be a Fandango theater id of 3 to 12 letters or digits, such as AAODQ.");
    const theaterId = input.theater_id.toUpperCase();
    const isDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z")) && new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
    if (input.date !== undefined && !isDate(input.date)) return fail("invalid_input", "date must be a real calendar date, YYYY-MM-DD.");
    const limit = input.limit === undefined ? 40 : input.limit;
    if (!Number.isInteger(limit) || limit < 1 || limit > 60) return fail("invalid_input", "limit must be an integer from 1 to 60.");
    const offset = input.offset === undefined ? 0 : input.offset;
    if (!Number.isSafeInteger(offset) || offset < 0) return fail("invalid_input", "offset must be a nonnegative safe integer.");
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

    try {
      if (window.location.origin !== ORIGIN) return fail("wrong_page", "Open any https://www.fandango.com page first; this tool calls the site's showtimes from that page.");
      if (window.location.pathname === "/region-error") return fail("region_blocked", "This tab is on Fandango's /region-error page: the site is US-only and did not accept this browser's network location. Use a US network location and reload.");
      const showtimesPath = "/napi/theaterMovieShowtimes/" + theaterId + "?chainCode=&" + (input.date ? "startDate=" + input.date + "&" : "") + "isdesktop=true&partnerRestrictedTicketing=";
      const { shows, calendar, error } = await readShowtimesAndCalendar(showtimesPath, "/napi/theaterCalendar/" + theaterId);
      if (error) return error;
      if (shows.status >= 400 || !shows.body) return fail("site_error", "Fandango's showtimes returned HTTP " + shows.status + (shows.body ? " with an unexpected response shape." : " with a non-JSON body."));
      const vm = shows.body.viewModel;
      if (!vm) {
        if (shows.body.error === true) return fail("theater_not_found", "Fandango does not recognize theater_id " + theaterId + ". Get ids from search or search_theaters.");
        return fail("site_error", "Fandango's showtimes response had no showtime data; the site may have changed.");
      }
      const details = vm.theater?.details;
      if (!details || !Array.isArray(vm.movies)) return fail("site_error", "Fandango's showtimes response had an unexpected shape; the site may have changed.");
      // With no showtimes on the requested day the site leaves date null.
      const shown = isDate(vm.date) ? vm.date : null;
      if (vm.movies.length && !shown) return fail("site_error", "Fandango's showtimes response had movies but no date; the site may have changed.");
      const calendarBody = calendar && calendar.status < 400 ? calendar.body : null;
      const day = shown ?? input.date ?? (isDate(calendarBody?.selectedDate) ? calendarBody.selectedDate : null);
      if (!day) return fail("site_error", "Fandango's showtimes response did not say which date it covers; pass date explicitly.");

      const path = theaterPath(details.theaterPageUrl, theaterId);
      const returnedId = typeof details.id === "string" || Number.isSafeInteger(details.id) ? String(details.id).toUpperCase() : null;
      if (returnedId !== theaterId || !text(details.name) || !path) return fail("site_error", "Fandango's showtimes response had an unexpected theater record; the site may have changed.");
      const theater = {
        theater_id: theaterId, name: text(details.name), url: ORIGIN + path,
        address: { street: [details.address1, details.address2].map(text).filter(Boolean).join(", ") || null, city: text(details.city), state: text(details.state), zip: text(details.zip) },
        chain: text(details.chainName), phone: text(details.phone),
        ticketing_available: details.isTicketing === true, has_reserved_seating: details.hasReservedSeating === true
      };
      const allDates = Array.isArray(calendarBody?.showtimeDates) && calendarBody.isEmpty !== true
        ? calendarBody.showtimeDates.filter(isDate) : null;
      const dates = allDates?.slice(0, 120) ?? null;

      // For a date far enough in the past the site answers with its current day instead of the requested one.
      if (shown && input.date && shown !== input.date) {
        if (allDates && !allDates.includes(input.date)) return { status: "no_showtimes", date: input.date, observed_at: observedAt, theater, available_dates: dates, message: "Fandango has no showtimes at " + theater.name + " on " + input.date + " (it answered with " + shown + " instead, which it does for dates it does not list). Dates with showtimes are in available_dates." };
        return fail("site_error", "Fandango returned showtimes for " + shown + " instead of the requested " + input.date + ".");
      }

      const registered = await ticketOffersRegistered("get_theater_showtimes");
      if (context.signal?.aborted) throw context.signal.reason;
      let unreadableMovies = 0;
      const movies = vm.movies.flatMap(m => {
        const id = Number.isInteger(m?.id) && m.id > 0 && m.id <= 999999999 ? String(m.id) : null;
        const record = id && text(m.title) && readScreenings(m.variants, { movie_id: id, theater_id: theaterId, showing_date: day }, details.isTicketing, registered);
        if (!record || record.incomplete) unreadableMovies++;
        if (!record?.screenings.length) return [];
        const moviePath = pathOf(m.mopURI, new RegExp("-" + id + "/movie-overview/?$"));
        return [{
          movie_id: id, title: text(m.title), rating: text(m.rating),
          runtime_minutes: Number.isInteger(m.runtime) && m.runtime > 0 ? m.runtime : null,
          release_date: /^\d{4}-\d{2}-\d{2}$/.test(m.releaseDate ?? "") ? m.releaseDate : null,
          genres: Array.isArray(m.genres) ? m.genres.filter(g => typeof g === "string") : [],
          url: moviePath ? ORIGIN + moviePath : null, screenings: record.screenings
        }];
      });
      if (!movies.length && unreadableMovies) return fail("site_error", "Fandango returned unreadable movie records. The theater's showtimes could not be determined.");
      if (!movies.length) return { status: "no_showtimes", date: day, observed_at: observedAt, theater, available_dates: dates, message: "Fandango lists no showtimes at " + theater.name + " on " + day + (dates?.length ? ". Dates with showtimes are in available_dates." : ".") };
      if (offset >= movies.length) return fail("invalid_input", "offset is past the " + movies.length + " movies with showtimes.");
      const nextOffset = offset + limit < movies.length ? offset + limit : null;
      const warnings = unreadableMovies ? ["Unreadable movie or screening data was omitted."] : [];
      return { status: "ok", date: day, observed_at: observedAt, theater, total_movies: movies.length, offset, next_offset: nextOffset, truncated: offset > 0 || nextOffset !== null || unreadableMovies > 0, warnings, movies: movies.slice(offset, offset + limit), available_dates: dates };
    } catch (error) {
      if (context.signal?.aborted) return fail("canceled", "The read was canceled.");
      if (error && error.name === "TimeoutError") return fail("site_error", "Fandango did not answer within 20 seconds.");
      return fail("site_error", "The request from the page failed: " + (error && error.message ? error.message : String(error)));
    }
  }
}]
