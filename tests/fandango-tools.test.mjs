import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

// Harness for the fandango.com public read tools. Every page and API interaction is stubbed; nothing here
// contacts the live site. Titles, theaters, ids and links below are fabricated.
const NAMES = ["search", "search_theaters", "get_movie_showtimes", "get_theater_showtimes"];
const sources = Object.fromEntries(NAMES.map(name => [name, readFileSync(new URL(`../domains/fandango.com/${name}.js`, import.meta.url), "utf8")]));
const registry = JSON.parse(readFileSync(new URL("../registry.json", import.meta.url), "utf8"));
const plain = value => JSON.parse(JSON.stringify(value));
const HOME = "https://www.fandango.com/";

function conforms(schema, value) {
  if ("const" in schema && value !== schema.const) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type && ![schema.type].flat().some(type => {
    if (type === "null") return value === null;
    if (type === "integer") return Number.isInteger(value);
    if (type === "array") return Array.isArray(value);
    if (type === "object") return value !== null && typeof value === "object" && !Array.isArray(value);
    return typeof value === type;
  })) return false;
  if (schema.oneOf && schema.oneOf.filter(s => conforms(s, value)).length !== 1) return false;
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) return false;
    if (schema.uniqueItems && new Set(value.map(v => JSON.stringify(v))).size !== value.length) return false;
    if (schema.items && !value.every(item => conforms(schema.items, item))) return false;
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    if (schema.required?.some(key => !Object.hasOwn(value, key))) return false;
    if (schema.properties) {
      if (Object.entries(schema.properties).some(([key, s]) => key in value && !conforms(s, value[key]))) return false;
      if (schema.additionalProperties === false && Object.keys(value).some(key => !(key in schema.properties))) return false;
    }
  }
  if (typeof value === "string") {
    if (value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? Infinity)) return false;
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) return false;
    if (schema.format === "uri" && !URL.canParse(value)) return false;
  }
  if (typeof value === "number") {
    if (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity)) return false;
  }
  return true;
}

// --- fabricated site data ---------------------------------------------------------------------------

const AUTOCOMPLETE = {
  isEmpty: false, seeMoreLink: "/search?q=example",
  resultsByType: {
    movies: {
      type: "movies", items: [
        { id: "m1", name: "Example Movie (2026)", link: "/example-movie-2026-100001/movie-overview", releaseDate: "2026-07-31T00:00:00", poster: { thumbnailUrl: "https://images.fandango.com/p.png" } },
        { id: "m2", name: "Off Site Movie", link: "https://elsewhere.example/off-site-100002/movie-overview", releaseDate: "2026-01-01T00:00:00" },
        { id: "m3", name: "Protocol Relative Movie", link: "//elsewhere.example/proto-100003/movie-overview" },
        { id: "m4", name: "Backslash Movie", link: "/\\elsewhere.example/back-100004/movie-overview" },
        { id: "m5", name: "Movie Without Id", link: "/example-movie/movie-overview" },
        { id: "m6", name: "Undated Movie", link: "/undated-movie-100006/movie-overview?cmp=x#frag" }
      ]
    },
    theaters: { type: "theaters", items: [{ id: "t1", name: "Example Cinema 12", link: "/example-cinema-12-AAAAA/theater-page" }, { id: "t3", name: "Lower Case Cinema", link: "/lower-case-cinema-bbbbb/theater-page" }, { id: "t2", name: "No Link Cinema", link: "/nowhere" }] },
    locations: { type: "locations", items: [{ id: "l1", name: "Springfield, IL", link: "/springfield_il_movietimes", state: "IL" }, { id: "l3", name: "Port Example, CA", link: "/port+example_ca_movietimes", state: "CA" }, { id: "l4", name: "Coeur d'Example, ID", link: "/coeur+d'example_id_movietimes", state: "ID" }, { id: "l2", name: "Odd Place", link: "/somewhere-else", state: "" }] },
    people: { type: "people", items: [{ id: "p1", name: "Example Person", link: "/people/example-person-777" }, { id: "p2", name: "Other Link", link: "/other/example" }] }
  }
};

const theaterRecord = (id, name, extra = {}) => ({
  id, name, theaterPageUrl: `/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "")}-${id.toLowerCase()}/theater-page`,
  address1: "1 Example St", address2: "Suite 2", city: "Springfield", state: "IL", zip: "62701", chainName: "Example Chain", chainCode: "EXC", phone: "555-0100",
  distance: 1.23456, isTicketing: true, hasReservedSeating: true, hasConcessions: false, isOpen: true, isTemporarilyClosed: false,
  amenities: [{ name: "Digital Projection" }, { name: "Reserved Seating" }], agePolicy: "<p>Fabricated policy</p>", geo: { latitude: 1, longitude: 2 }, ...extra
});
const NEARBY = { chainInfo: "", concessionsEnabled: true, expandedSearch: true, filteredTheaters: [], theaters: [theaterRecord("AAAAA", "Example Cinema 12 "), theaterRecord("BBBBB", "Second Cinema", { distance: 4.5, chainName: "", phone: "", address2: "", isTicketing: false, isOpen: false })], theatersUri: "/movietimes" };

const showtime = (extra = {}) => ({
  date: "7:00p", ticketingDate: "2026-10-02+19:00", type: "available", expired: false, isSoldOut: false, id: 900001, filmFormat: [],
  showtimeHashCode: "v2-fabricated", ticketingJumpPageURL: "https://tickets.fandango.com/transaction/ticketing/mobile/jump.aspx?fabricated=1", ...extra
});
const group = (showtimes, extra = {}) => ({ amenities: [{ id: 1, name: "Reserved seating" }, { id: 2, name: "Closed caption" }], hasReservedSeating: true, showtimes, ...extra });
const movie = (id, title, groups, extra = {}) => ({
  id, title, runtime: 120, releaseDate: "2026-09-18", rating: "PG-13", genres: ["Drama", "Comedy"], isFavorite: false,
  mopURI: `/${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${id}/movie-overview`, poster: { size: { 100: "https://images.fandango.com/p.png" } },
  variants: groups.map(([header, g]) => ({ filmFormatHeader: header, amenityGroups: [g] })), ...extra
});
const THEATER_DAY = (extra = {}) => ({
  viewModel: {
    theater: { isTicketing: true, details: theaterRecord("AAAAA", "Example Cinema 12 ", { chainName: "Example Chain", agePolicy: "<p>x</p>" }) },
    date: "2026-10-02", formats: ["3D"],
    movies: [
      movie(100001, "Example Movie", [["Standard", group([showtime(), showtime({ date: "10:15p", ticketingDate: "2026-10-02+22:15", id: 900002, type: "soldout", isSoldOut: true })])], ["3D", group([showtime({ date: "4:00p", ticketingDate: "2026-10-02+16:00", id: 900003, type: "pastshowtime", expired: true })], { hasReservedSeating: false, amenities: [] })]]),
      movie(100002, "Second Movie", [["Standard", group([showtime({ id: 900004, type: "disabled" }), showtime({ id: 900005, type: "somethingnew" }), showtime({ id: 900006, expired: true }), showtime({ id: "not-a-number", ticketingDate: "garbled" })])]], { runtime: 0, rating: "", releaseDate: null, genres: [], mopURI: "https://elsewhere.example/x-100002/movie-overview" }),
      movie(100003, "Empty Movie", [["Standard", group([])]]),
      { id: "bad", title: "Bad Movie", variants: [] }
    ],
    ...extra
  }
});
const THEATER_CALENDAR = { showtimeDates: ["2026-10-02", "2026-10-03", "not-a-date"], startDateFull: "2026-10-02", endDateFull: "2026-10-03", selectedDate: "2026-10-02", firstShowtime: "2026-10-02", isEmpty: false };

const groupingTheater = (id, name, extra = {}) => ({
  id: id.toLowerCase(), name, theaterPageUrl: `/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${id.toLowerCase()}/theater-page`, distance: 0.6841852324640593, isTicketing: true,
  address1: "9 Example Ave", address2: "", city: "Springfield", state: "IL", zip: "62701", chainCode: "EXC", amenities: [{ name: "Stadium Seating", promotedAmenity: false }], isFavorite: false,
  variants: [{ filmFormatHeader: "Standard", amenityGroups: [group([showtime(), showtime({ date: "9:40p", ticketingDate: "2026-10-02+21:40", id: 900010 })])] }, { filmFormatHeader: "IMAX", amenityGroups: [group([showtime({ id: 900011 })], { hasReservedSeating: false, amenities: [] })] }],
  ...extra
});
const GROUPINGS = (extra = {}) => ({
  hasShowtimes: true, error: null, date: "2026-10-02",
  theaterShowtimes: {
    date: "2026-10-02",
    theaters: [groupingTheater("CCCCC", "First Cinema"), groupingTheater("DDDDD", "Second Cinema ", { variants: [] }), groupingTheater("EEEEE", "Third Cinema")],
    formats: { availableFormats: ["3D"], all: ["imax"] }, paginated: { totalPages: 1 }
  },
  ...extra
});
const MOVIE_CALENDAR = { movieCalendar: { showtimeDates: ["2026-10-02", "2026-10-03", "2026-10-04"], selectedDate: "2026-10-02", startDateFull: "2026-10-02", endDateFull: "2026-10-04" }, hasCalendar: true, error: null, markup: null, selectedDate: "2026-10-02" };
const NO_CALENDAR = { movieCalendar: {}, hasCalendar: false, error: "unable to retrieve movie info", markup: null, selectedDate: null };

// --- harness ------------------------------------------------------------------------------------------

function harness(name, o = {}) {
  const calls = { fetches: [] };
  const route = path => {
    if (o.route) { const forced = o.route(path); if (forced) return forced; }
    if (path.startsWith("/napi/home/autocompleteDesktopSearch")) return { status: 200, body: AUTOCOMPLETE };
    if (path.startsWith("/napi/nearbyTheaters")) return { status: 200, body: NEARBY };
    if (path.startsWith("/napi/theaterMovieShowtimes/")) return { status: 200, body: THEATER_DAY() };
    if (path.startsWith("/napi/theaterCalendar/")) return { status: 200, body: THEATER_CALENDAR };
    if (path.startsWith("/napi/theaterShowtimeGroupings/")) return { status: 200, body: GROUPINGS() };
    if (path.startsWith("/napi/movieCalendar/")) return { status: 200, body: MOVIE_CALENDAR };
    return { status: 404, body: {} };
  };
  const pageContext = () => ({
    window: { location: new URL(o.url ?? HOME) },
    document: { modelContext: o.modelContext },
    JSON, URL, URLSearchParams, Promise, Date, Number, Object, Array, String, RegExp, Set, Math, Error,
    AbortSignal: { timeout: ms => ({ timeoutMs: ms }), any: signals => ({ any: signals }) },
    fetch: async (path, init) => {
      calls.fetches.push({ path, init });
      assert.ok(path.startsWith("/napi/"), "only same-origin /napi/ reads are allowed: " + path);
      assert.deepEqual(Object.keys(init ?? {}).sort(), ["headers", "signal"], "requests are plain GETs without a body, method or credentials override");
      if (o.throws) throw o.throws;
      const r = route(path);
      return { status: r.status, text: r.text ?? (async () => (r.body === undefined ? "<html>not json</html>" : JSON.stringify(r.body))) };
    }
  });
  const [definition] = runInNewContext(`(${sources[name]})`, {});
  // Page tools are re-created from their source inside the page, so only page globals are visible to them.
  const execute = runInNewContext("(" + definition.execute.toString() + ")", pageContext());
  return {
    definition, calls,
    run: async (input, context) => {
      const result = plain(await execute(input, context));
      assert.ok(conforms(definition.tool.outputSchema, result), `${name} output violates its schema: ${JSON.stringify(result)}`);
      return result;
    }
  };
}
const paths = h => h.calls.fetches.map(f => f.path);

// --- structure ----------------------------------------------------------------------------------------

for (const name of NAMES) {
  test(`${name}: single-expression page tool with typed schemas, narrowed patterns and a registry entry`, () => {
    assert.ok(!/;\s*$/.test(sources[name]), "no trailing semicolon");
    const { definition } = harness(name);
    assert.equal(definition.kind, "page");
    assert.equal(definition.tool.name, name);
    assert.deepEqual(plain(definition.match.url_patterns), ["https://www.fandango.com/*"]);
    assert.equal(definition.tool.inputSchema.type, "object");
    assert.equal(definition.tool.inputSchema.additionalProperties, false);
    assert.equal(definition.tool.outputSchema.oneOf.length >= 3, true);
    assert.deepEqual(plain(definition.tool.annotations), { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true });
    assert.ok(definition.tool.description.length > 200 && /read-only/i.test(definition.tool.description));
    const entry = registry.tools.find(t => t.domain === "fandango.com" && t.tool === name);
    assert.ok(entry, "registry entry missing");
    assert.equal(entry.kind, "page");
    assert.notEqual(entry.status, "broken");
    assert.deepEqual(entry.url_patterns, ["https://www.fandango.com/*"]);
    assert.equal(entry.file, `domains/fandango.com/${name}.js`);
  });

  test(`${name}: source never reaches purchase, seat, account, favorite or storage surfaces`, () => {
    const forbidden = /tickets\.fandango|seatMap|snapi|napi\/favorite|movieTickets|fanClub|checkout|cart|ticketingJumpPageURL|showtimeHashCode|isFavorite|favTheaterOnly|localStorage|sessionStorage|document\.cookie|XMLHttpRequest|credentials|method:|\.click\(|location\.(assign|href\s*=)/i;
    const code = sources[name].slice(sources[name].indexOf("execute:"));
    assert.ok(!forbidden.test(code), "forbidden reference: " + forbidden.exec(code)?.[0]);
  });
}

test("registry lists every fandango.com tool exactly once, sorted", () => {
  const entries = registry.tools.filter(t => t.domain === "fandango.com");
  assert.deepEqual(entries.map(t => t.tool).sort(), [...NAMES, "get_movie", "list_movies", "get_ticket_offers", "prepare_ticket_plan"].sort());
  const all = registry.tools.map(t => `${t.domain}/${t.tool}`);
  assert.deepEqual(all, [...all].sort());
});

test("tools are not available off www.fandango.com and do not touch the network on other pages", async () => {
  const bad = [
    ["search", { query: "anything" }], ["search_theaters", { zip: "60601" }],
    ["get_movie_showtimes", { movie_id: "100001", zip: "60601" }], ["get_theater_showtimes", { theater_id: "AAAAA" }]
  ];
  for (const url of ["https://example.com/", "https://tickets.fandango.com/mobileexpress/seatselection", "https://fandango.com/", "https://athome.fandango.com/"]) {
    for (const [name, input] of bad) {
      const h = harness(name, { url });
      const r = await h.run(input);
      assert.deepEqual([r.status, r.error_kind], ["error", "wrong_page"], `${name} on ${url}`);
      assert.equal(h.calls.fetches.length, 0);
    }
  }
  for (const [name, input] of bad) {
    const h = harness(name, { url: "https://www.fandango.com/region-error" });
    const r = await h.run(input);
    assert.deepEqual([r.status, r.error_kind], ["error", "region_blocked"], name);
    assert.equal(h.calls.fetches.length, 0);
  }
});

test("site failures are explicit errors, never empty successes", async () => {
  const cases = [
    ["search", { query: "example" }], ["search_theaters", { zip: "60601" }],
    ["get_movie_showtimes", { movie_id: "100001", zip: "60601", date: "2026-10-02" }], ["get_theater_showtimes", { theater_id: "AAAAA" }]
  ];
  for (const [name, input] of cases) {
    for (const [status, kind] of [[403, "challenge"], [429, "rate_limited"], [500, "site_error"]]) {
      const h = harness(name, { route: () => ({ status, body: {} }) });
      const r = await h.run(input);
      assert.deepEqual([r.status, r.error_kind], ["error", kind], `${name} HTTP ${status}`);
    }
    let h = harness(name, { route: () => ({ status: 200, body: undefined }) });
    let r = await h.run(input);
    assert.deepEqual([r.status, r.error_kind], ["error", "site_error"], `${name} non-JSON`);
    h = harness(name, { route: () => ({ status: 200, body: {} }) });
    r = await h.run(input);
    assert.equal(r.status, "error", `${name} unexpected shape`);
    h = harness(name, { throws: new Error("network down") });
    r = await h.run(input);
    assert.deepEqual([r.status, r.error_kind], ["error", "site_error"]);
    assert.match(r.error_message, /network down/);
    h = harness(name, { throws: Object.assign(new Error("timed out"), { name: "TimeoutError" }) });
    r = await h.run(input);
    assert.match(r.error_message, /20 seconds/);
    assert.deepEqual(h.calls.fetches.map(f => f.init.signal), h.calls.fetches.map(() => ({ timeoutMs: 20000 })));
  }
});

// --- search ---------------------------------------------------------------------------------------------

test("search maps suggestions to ids and canonical www URLs and drops links that leave the site", async () => {
  const h = harness("search");
  const r = await h.run({ query: "  example   movie " });
  assert.deepEqual(paths(h), ["/napi/home/autocompleteDesktopSearch?search=example%20movie"]);
  assert.equal(r.status, "ok");
  assert.equal(r.query, "example movie");
  assert.equal(r.search_url, "https://www.fandango.com/search?q=example%20movie&mode=all");
  assert.deepEqual(r.movies, [
    { movie_id: "100001", name: "Example Movie (2026)", release_date: "2026-07-31", url: "https://www.fandango.com/example-movie-2026-100001/movie-overview" },
    { movie_id: "100006", name: "Undated Movie", release_date: null, url: "https://www.fandango.com/undated-movie-100006/movie-overview" }
  ]);
  assert.deepEqual(r.theaters, [
    { theater_id: "AAAAA", name: "Example Cinema 12", url: "https://www.fandango.com/example-cinema-12-aaaaa/theater-page" },
    { theater_id: "BBBBB", name: "Lower Case Cinema", url: "https://www.fandango.com/lower-case-cinema-bbbbb/theater-page" }
  ]);
  assert.deepEqual(r.locations, [
    { name: "Springfield, IL", city: "Springfield", state: "IL", url: "https://www.fandango.com/springfield_il_movietimes" },
    { name: "Port Example, CA", city: "Port Example", state: "CA", url: "https://www.fandango.com/port-example_ca_movietimes" },
    { name: "Coeur d'Example, ID", city: "Coeur d'Example", state: "ID", url: "https://www.fandango.com/coeur-dexample_id_movietimes" }
  ]);
  assert.deepEqual(r.people, [{ name: "Example Person", url: "https://www.fandango.com/people/example-person-777" }]);
  assert.ok(!JSON.stringify(r).includes("elsewhere.example") && !JSON.stringify(r).includes("poster"));
});

test("search filters by requested types and reports no_results when nothing is left", async () => {
  let r = await harness("search").run({ query: "example", types: ["theaters"] });
  assert.equal(r.status, "ok");
  assert.deepEqual([r.movies, r.locations, r.people], [[], [], []]);
  assert.deepEqual(r.theaters.map(t => t.theater_id), ["AAAAA", "BBBBB"]);
  const only = { ...AUTOCOMPLETE, resultsByType: { ...AUTOCOMPLETE.resultsByType, people: { type: "people", items: [] } } };
  r = await harness("search", { route: () => ({ status: 200, body: only }) }).run({ query: "example", types: ["people"] });
  assert.equal(r.status, "no_results");
  assert.match(r.message, /people/);
  const empty = { isEmpty: true, seeMoreLink: "/search?q=zzz", resultsByType: { movies: { items: [] }, theaters: { items: [] }, locations: { items: [] }, people: { items: [] } } };
  r = await harness("search", { route: () => ({ status: 200, body: empty }) }).run({ query: "zzzz" });
  assert.equal(r.status, "no_results");
  assert.equal(r.search_url, "https://www.fandango.com/search?q=zzzz&mode=all");
});

// --- search_theaters ------------------------------------------------------------------------------------

test("search_theaters by ZIP returns a bounded, allowlisted theater list", async () => {
  const h = harness("search_theaters");
  const r = await h.run({ zip: "60601", limit: 5 });
  assert.deepEqual(paths(h), ["/napi/nearbyTheaters?limit=5&zipCode=60601"]);
  assert.deepEqual(r.place, { zip: "60601", city: null, state: null });
  assert.equal(r.theaters.length, 2);
  assert.equal(r.truncated, false);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.theaters[0], {
    theater_id: "AAAAA", name: "Example Cinema 12", url: "https://www.fandango.com/example-cinema-12-aaaaa/theater-page", distance_miles: 1.23,
    address: { street: "1 Example St, Suite 2", city: "Springfield", state: "IL", zip: "62701" }, chain: "Example Chain", phone: "555-0100",
    ticketing_available: true, has_reserved_seating: true, has_concessions: false, open: true, amenities: ["Digital Projection", "Reserved Seating"]
  });
  assert.deepEqual([r.theaters[1].chain, r.theaters[1].phone, r.theaters[1].ticketing_available, r.theaters[1].open, r.theaters[1].address.street], [null, null, false, false, "1 Example St"]);
  const text = JSON.stringify(r);
  assert.ok(!text.includes("Fabricated policy") && !text.includes("geo") && !text.includes("latitude"), "html policy and coordinates are not returned");
});

test("search_theaters applies the requested limit even when the site returns more venues", async () => {
  const r = await harness("search_theaters").run({ zip: "60601", limit: 1 });
  assert.deepEqual(r.theaters.map(t => t.theater_id), ["AAAAA"]);
  assert.equal(r.truncated, true);
  assert.match(r.warnings.join(" "), /limit/);
});

test("search_theaters by city and state normalizes the place and sends the site's params", async () => {
  const h = harness("search_theaters");
  const r = await h.run({ city: "  St.  Louis ", state: "mo" });
  assert.deepEqual(paths(h), ["/napi/nearbyTheaters?limit=10&city=St.+Louis&state=MO"]);
  assert.deepEqual(r.place, { zip: null, city: "St. Louis", state: "MO" });
});

test("search_theaters reports an empty site list as no_results and skips malformed records", async () => {
  let r = await harness("search_theaters", { route: () => ({ status: 200, body: { ...NEARBY, theaters: [] } }) }).run({ zip: "00000" });
  assert.equal(r.status, "no_results");
  assert.match(r.message, /unknown ZIP/);
  const odd = [
    theaterRecord("AAAAA", "Wrong Venue", { theaterPageUrl: "/second-cinema-bbbbb/theater-page" }),
    { id: "!", name: "Bad Id", theaterPageUrl: "/x-aaaaa/theater-page" },
    theaterRecord("FFFFF", "Off Site", { theaterPageUrl: "//elsewhere.example/x-fffff/theater-page" }),
    theaterRecord("GGGGG", "Wrong Page", { theaterPageUrl: "/x-ggggg/other" }),
    theaterRecord("HHHHH", "Kept", { distance: "far" })
  ];
  r = await harness("search_theaters", { route: () => ({ status: 200, body: { ...NEARBY, theaters: odd } }) }).run({ zip: "60601" });
  assert.deepEqual(r.theaters.map(t => [t.theater_id, t.distance_miles]), [["HHHHH", null]]);
  assert.equal(r.truncated, true);
  assert.match(r.warnings.join(" "), /unreadable/i);
});

// --- get_theater_showtimes ------------------------------------------------------------------------------

test("get_theater_showtimes normalizes showtimes, formats, statuses and dates", async () => {
  const h = harness("get_theater_showtimes");
  const r = await h.run({ theater_id: "aaaaa", date: "2026-10-02" });
  assert.deepEqual(paths(h).sort(), ["/napi/theaterCalendar/AAAAA", "/napi/theaterMovieShowtimes/AAAAA?chainCode=&startDate=2026-10-02&isdesktop=true&partnerRestrictedTicketing="]);
  assert.equal(r.status, "ok");
  assert.equal(r.date, "2026-10-02");
  assert.deepEqual(r.theater, {
    theater_id: "AAAAA", name: "Example Cinema 12", url: "https://www.fandango.com/example-cinema-12-aaaaa/theater-page",
    address: { street: "1 Example St, Suite 2", city: "Springfield", state: "IL", zip: "62701" }, chain: "Example Chain", phone: "555-0100", ticketing_available: true, has_reserved_seating: true
  });
  assert.deepEqual(r.available_dates, ["2026-10-02", "2026-10-03"]);
  assert.deepEqual([r.total_movies, r.truncated, r.movies.length], [2, true, 2]);
  const [first, second] = r.movies;
  assert.deepEqual([first.movie_id, first.title, first.rating, first.runtime_minutes, first.release_date, first.genres, first.url], ["100001", "Example Movie", "PG-13", 120, "2026-09-18", ["Drama", "Comedy"], "https://www.fandango.com/example-movie-100001/movie-overview"]);
  assert.deepEqual(first.screenings.map(s => [s.format, s.reserved_seating, s.amenities, s.showtimes.map(t => [t.local_date, t.local_time, t.time_text, t.status, t.site_status, t.showtime_id])]), [
    ["Standard", true, ["Reserved seating", "Closed caption"], [["2026-10-02", "19:00", "7:00p", "available", "available", 900001], ["2026-10-02", "22:15", "10:15p", "sold_out", "soldout", 900002]]],
    ["3D", false, [], [["2026-10-02", "16:00", "4:00p", "past", "pastshowtime", 900003]]]
  ]);
  assert.deepEqual([second.rating, second.runtime_minutes, second.release_date, second.genres, second.url], [null, null, null, [], null]);
  assert.deepEqual(second.screenings[0].showtimes.map(t => [t.status, t.site_status, t.showtime_id, t.local_time]), [["unavailable", "disabled", 900004, "19:00"], ["unknown", "somethingnew", 900005, "19:00"], ["past", "available", 900006, "19:00"], ["available", "available", null, null]]);
  const text = JSON.stringify(r);
  for (const leak of ["showtimeHashCode", "v2-fabricated", "tickets.fandango.com", "ticketingJumpPageURL", "isFavorite", "Fabricated"]) assert.ok(!text.includes(leak), "leaked " + leak);
});

test("theater showtimes distinguish unreadable movies from a day with no screenings", async () => {
  const run = movies => harness("get_theater_showtimes", {
    route: path => path.includes("theaterMovieShowtimes") && { status: 200, body: THEATER_DAY({ movies }) }
  }).run({ theater_id: "AAAAA" });
  const [valid, , empty] = THEATER_DAY().viewModel.movies;
  assert.equal((await run([empty])).status, "no_showtimes");
  for (const invalid of [{ ...valid, id: [valid.id] }, { ...valid, title: " " }, { ...valid, variants: null }]) {
    assert.equal((await run([invalid])).error_kind, "site_error");
    assert.equal((await run([empty, invalid])).error_kind, "site_error");
    const partial = await run([invalid, empty, valid]);
    assert.deepEqual(partial.movies.map(m => m.movie_id), ["100001"]);
    assert.equal(partial.truncated, true);
    assert.match(partial.warnings.join(" "), /unreadable/i);
  }
  const mixed = { ...valid, variants: [null, ...valid.variants, { amenityGroups: [{}] }] };
  const partial = await run([mixed]);
  assert.deepEqual(partial.movies[0].screenings.map(s => s.format), ["Standard", "3D"]);
  assert.equal(partial.truncated, true);
  assert.match(partial.warnings.join(" "), /screening/);
});

test("get_theater_showtimes without a date uses the site's day and limit truncates movies", async () => {
  const h = harness("get_theater_showtimes");
  const r = await h.run({ theater_id: "AAAAA", limit: 1 });
  assert.ok(paths(h).includes("/napi/theaterMovieShowtimes/AAAAA?chainCode=&isdesktop=true&partnerRestrictedTicketing="));
  assert.deepEqual([r.date, r.total_movies, r.truncated, r.movies.map(m => m.movie_id)], ["2026-10-02", 2, true, ["100001"]]);
});

test("get_theater_showtimes explains empty days with the calendar and rejects unknown theaters", async () => {
  const none = { viewModel: { ...THEATER_DAY().viewModel, movies: [], date: null } };
  const route = path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: none } : null);
  let r = await harness("get_theater_showtimes", { route }).run({ theater_id: "AAAAA", date: "2027-06-01" });
  assert.deepEqual([r.status, r.date, r.available_dates], ["no_showtimes", "2027-06-01", ["2026-10-02", "2026-10-03"]]);
  assert.match(r.message, /available_dates/);
  r = await harness("get_theater_showtimes", { route }).run({ theater_id: "AAAAA" });
  assert.deepEqual([r.status, r.date], ["no_showtimes", "2026-10-02"], "falls back to the calendar's selected date");
  r = await harness("get_theater_showtimes", { route: path => route(path) ?? (path.startsWith("/napi/theaterCalendar/") ? { status: 200, body: { isEmpty: true, selectedDate: "today", showtimeDates: [] } } : null) }).run({ theater_id: "AAAAA" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"], "an undated empty answer is not guessed");
  r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: { error: true } } : null) }).run({ theater_id: "ZZZZZ" });
  assert.deepEqual([r.status, r.error_kind], ["error", "theater_not_found"]);
  r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: { viewModel: { ...THEATER_DAY().viewModel, date: "2026-10-05" } } } : null) }).run({ theater_id: "AAAAA", date: "2026-10-02" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"], "a different date than requested is an error");
  r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterCalendar/") ? { status: 500, body: {} } : null) }).run({ theater_id: "AAAAA" });
  assert.equal(r.status, "ok", "an unreadable calendar only nulls available_dates");
  assert.equal(r.available_dates, null);
});

// --- get_movie_showtimes --------------------------------------------------------------------------------

test("get_movie_showtimes lists nearby theaters with the site's own request shape", async () => {
  const h = harness("get_movie_showtimes");
  const r = await h.run({ movie_id: "100001", zip: "60601", date: "2026-10-02", limit: 2 });
  assert.deepEqual(paths(h).sort(), [
    "/napi/movieCalendar/movie-100001?postalCode=60601&zip=60601",
    "/napi/theaterShowtimeGroupings/100001/2026-10-02?isdesktop=true&postalCode=60601&zip=60601&isDesktopMOP=true&partnerRestrictedTicketing="
  ]);
  assert.deepEqual([r.status, r.movie_id, r.zip, r.date, r.total_theaters, r.truncated, r.warnings], ["ok", "100001", "60601", "2026-10-02", 2, false, []]);
  assert.deepEqual(r.available_dates, ["2026-10-02", "2026-10-03", "2026-10-04"]);
  assert.deepEqual(r.theaters.map(t => t.theater_id), ["CCCCC", "EEEEE"], "theaters without showtimes are skipped");
  const preview = (local_time, showtime_id) => ({
    tool: "get_ticket_offers", registered: null, reason: null,
    input: { movie_id: "100001", theater_id: "CCCCC", showing_date: r.date, date: r.date, local_time, format: "Standard", showtime_id }
  });

  assert.deepEqual(r.theaters[0], {
    theater_id: "CCCCC", name: "First Cinema", url: "https://www.fandango.com/first-cinema-ccccc/theater-page", distance_miles: 0.68,
    address: { street: "9 Example Ave", city: "Springfield", state: "IL", zip: "62701" }, chain_code: "EXC", ticketing_available: true,
    screenings: [
      { format: "Standard", amenities: ["Reserved seating", "Closed caption"], reserved_seating: true, showtimes: [
        { local_date: "2026-10-02", local_time: "19:00", time_text: "7:00p", status: "available", site_status: "available", showtime_id: 900001, ticket_preview: preview("19:00", 900001) },
        { local_date: "2026-10-02", local_time: "21:40", time_text: "9:40p", status: "available", site_status: "available", showtime_id: 900010, ticket_preview: preview("21:40", 900010) }
      ] },
      { format: "IMAX", amenities: [], reserved_seating: false, showtimes: [{ local_date: "2026-10-02", local_time: "19:00", time_text: "7:00p", status: "available", site_status: "available", showtime_id: 900011, ticket_preview: { tool: "get_ticket_offers", registered: null, reason: "The site does not confirm reserved seating for this screening.", input: null } }] }
    ]
  });
  const text = JSON.stringify(r);
  for (const leak of ["showtimeHashCode", "v2-fabricated", "tickets.fandango.com", "isFavorite"]) assert.ok(!text.includes(leak), "leaked " + leak);
});

test("get_movie_showtimes without a date takes the site's day from its calendar first and truncates", async () => {
  const h = harness("get_movie_showtimes");
  const r = await h.run({ movie_id: "100001", zip: "60601", limit: 1 });
  assert.deepEqual(paths(h), [
    "/napi/movieCalendar/movie-100001?postalCode=60601&zip=60601",
    "/napi/theaterShowtimeGroupings/100001/2026-10-02?isdesktop=true&postalCode=60601&zip=60601&isDesktopMOP=true&partnerRestrictedTicketing="
  ]);
  assert.deepEqual([r.date, r.total_theaters, r.truncated, r.theaters.length], ["2026-10-02", 2, true, 1]);
});

test("get_movie_showtimes separates empty dates, unknown movies or ZIPs and date mismatches", async () => {
  const empty = { hasShowtimes: false, error: "unable to retrieve movie showtimes", theaterShowtimes: { theaters: [] } };
  let r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/theaterShowtimeGroupings/") ? { status: 200, body: empty } : null) }).run({ movie_id: "100001", zip: "60601", date: "2027-06-01" });
  assert.deepEqual([r.status, r.date, r.available_dates], ["no_showtimes", "2027-06-01", ["2026-10-02", "2026-10-03", "2026-10-04"]]);
  const unknown = path => (path.startsWith("/napi/movieCalendar/") ? { status: 200, body: NO_CALENDAR } : path.startsWith("/napi/theaterShowtimeGroupings/") ? { status: 200, body: empty } : null);
  r = await harness("get_movie_showtimes", { route: unknown }).run({ movie_id: "999999999", zip: "60601", date: "2026-10-02" });
  assert.deepEqual([r.status, r.error_kind], ["error", "not_found"]);
  r = await harness("get_movie_showtimes", { route: unknown }).run({ movie_id: "999999999", zip: "60601" });
  assert.deepEqual([r.status, r.error_kind], ["error", "not_found"]);
  for (const selectedDate of [undefined, "2026-02-30", ["2026-10-02"]]) {
    const h = harness("get_movie_showtimes", { route: () => ({ status: 200, body: { ...MOVIE_CALENDAR, movieCalendar: { ...MOVIE_CALENDAR.movieCalendar, selectedDate } } }) });
    assert.equal((await h.run({ movie_id: "100001", zip: "60601" })).error_kind, "site_error");
    assert.deepEqual(paths(h), ["/napi/movieCalendar/movie-100001?postalCode=60601&zip=60601"]);
  }
  const shifted = GROUPINGS(); shifted.theaterShowtimes.date = "2026-10-09";
  r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/theaterShowtimeGroupings/") ? { status: 200, body: shifted } : null) }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"]);
  r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/movieCalendar/") ? { status: 500, body: {} } : null) }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02" });
  assert.equal(r.status, "ok", "an unreadable calendar only nulls available_dates");
  assert.equal(r.available_dates, null);
  r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/movieCalendar/") ? { status: 403, body: {} } : null) }).run({ movie_id: "100001", zip: "60601" });
  assert.deepEqual([r.status, r.error_kind], ["error", "challenge"]);
});

// --- review fixes ---------------------------------------------------------------------------------------

test("search_theaters sends hyphens as spaces, keeps periods, and maps the site's unknown-city 404 to no_results", async () => {
  let h = harness("search_theaters");
  let r = await h.run({ city: "Winston-Salem", state: "nc" });
  assert.deepEqual(paths(h), ["/napi/nearbyTheaters?limit=10&city=Winston+Salem&state=NC"]);
  assert.deepEqual(r.place, { zip: null, city: "Winston-Salem", state: "NC" });
  h = harness("search_theaters");
  await h.run({ city: "St. Louis", state: "MO" });
  assert.deepEqual(paths(h), ["/napi/nearbyTheaters?limit=10&city=St.+Louis&state=MO"]);
  const unknown = { status: 404, body: { error: { error: true }, attemptedLocation: "Zzzzville, ZZ" } };
  r = await harness("search_theaters", { route: () => unknown }).run({ city: "Zzzzville", state: "ZZ" });
  assert.equal(r.status, "no_results");
  assert.match(r.message, /St\. Louis/);
  r = await harness("search_theaters", { route: () => unknown }).run({ city: "Coeur d'Alene", state: "ID" });
  assert.equal(r.status, "no_results");
  r = await harness("search_theaters", { route: () => unknown }).run({ zip: "60601" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"], "a 404 for a ZIP request is not an unknown city");
  r = await harness("search_theaters", { route: () => ({ status: 404, body: { note: "no error field" } }) }).run({ city: "Chicago", state: "IL" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"]);
});

test("showtime statuses map every site word seen live and pass unknown words through", async () => {
  const words = [["available", "available"], ["soldout", "sold_out"], ["pastshowtime", "past"], ["disabled", "unavailable"], ["restricted", "restricted"], ["somethingnew", "unknown"]];
  const times = words.map(([type], i) => showtime({ id: 910000 + i, type, date: `${i + 1}:00p`, ticketingDate: `2026-10-02+${String(i + 13).padStart(2, "0")}:00` }));
  times.push(showtime({ type: "available", isSoldOut: true }));
  const expired = showtime({ id: 910100, type: "available", expired: true, date: "8:00p", ticketingDate: "2026-10-02+20:00" });
  const soldExpired = showtime({ id: 910101, type: "soldout", expired: true, date: "9:00p", ticketingDate: "2026-10-02+21:00" });
  const theaterDay = THEATER_DAY(); theaterDay.viewModel.movies = [movie(100001, "Status Movie", [["Standard", group([...times, expired, soldExpired])]])];
  let r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: theaterDay } : null) }).run({ theater_id: "AAAAA" });
  const expected = [...words.map(([type, status]) => [status, type]), ["sold_out", "available"], ["past", "available"], ["sold_out", "soldout"]];
  assert.deepEqual(r.movies[0].screenings[0].showtimes.map(t => [t.status, t.site_status]), expected);
  const grouped = GROUPINGS(); grouped.theaterShowtimes.theaters = [groupingTheater("CCCCC", "Status Cinema", { variants: [{ filmFormatHeader: "Standard", amenityGroups: [group([...times, expired, soldExpired])] }] })];
  r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/theaterShowtimeGroupings/") ? { status: 200, body: grouped } : null) }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02" });
  assert.deepEqual(r.theaters[0].screenings[0].showtimes.map(t => [t.status, t.site_status]), expected);
});

test("ticket preview reports unavailable screenings and tool registration on the current page", async () => {
  const name = "get_theater_showtimes";
  for (const [modelContext, registered] of [
    [{ getTools: () => [{ name }] }, false],
    [{ getTools: () => { throw new Error("unreadable registry"); } }, null]
  ]) {
    const result = await harness(name, { modelContext }).run({ theater_id: "AAAAA" });
    const action = result.movies[0].screenings[0].showtimes[0].ticket_preview;
    assert.equal(action.registered, registered);
    if (registered === false) {
      assert.equal(action.input, null);
      assert.match(action.reason, /registered/i);
    } else {
      assert.ok(action.input);
    }
  }
  const showtimes = [
    showtime({ type: "soldout" }), showtime({ expired: true }), showtime({ isSoldOut: null }),
    showtime({ id: null }), showtime({ ticketingDate: "2026-10-04+19:00" }), showtime({ ticketingDate: ["2026-10-02+19:00"] })
  ];
  const m = movie(100001, "Example Movie", [["Standard", group(showtimes)], ["X".repeat(101), group([showtime()])]]);
  const route = path => path.includes("theaterMovieShowtimes") && { status: 200, body: THEATER_DAY({ movies: [m] }) };
  const r = await harness(name, { route }).run({ theater_id: "AAAAA" });
  for (const group of r.movies[0].screenings) for (const { ticket_preview } of group.showtimes) {
    assert.equal(ticket_preview.input, null);
    assert.ok(ticket_preview.reason);
  }
});

test("showtimes after midnight keep the next calendar date, and a missing id or ticketing flag is null or false", async () => {
  const late = showtime({ id: undefined, date: "12:15a", ticketingDate: "2026-10-03+00:15" });
  delete late.id;
  const theaterDay = THEATER_DAY(); theaterDay.viewModel.movies = [movie(100001, "Late Movie", [["Standard", group([late])]])];
  delete theaterDay.viewModel.theater.details.isTicketing; delete theaterDay.viewModel.theater.details.hasReservedSeating;
  let r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: theaterDay } : null) }).run({ theater_id: "AAAAA", date: "2026-10-02" });
  const { ticket_preview, ...time } = r.movies[0].screenings[0].showtimes[0];
  assert.equal(ticket_preview.input, null);
  assert.ok(ticket_preview.reason);
  assert.deepEqual(time, { local_date: "2026-10-03", local_time: "00:15", time_text: "12:15a", status: "available", site_status: "available", showtime_id: null });
  assert.deepEqual([r.theater.ticketing_available, r.theater.has_reserved_seating], [false, false]);
  const grouped = GROUPINGS(); grouped.theaterShowtimes.theaters = [groupingTheater("CCCCC", "Late Cinema", { isTicketing: undefined, variants: [{ filmFormatHeader: "Standard", amenityGroups: [group([late])] }] })];
  r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/theaterShowtimeGroupings/") ? { status: 200, body: grouped } : null) }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02" });
  assert.deepEqual([r.theaters[0].screenings[0].showtimes[0].local_date, r.theaters[0].screenings[0].showtimes[0].local_time, r.theaters[0].ticketing_available], ["2026-10-03", "00:15", false]);
  r = await harness("search_theaters", { route: () => ({ status: 200, body: { ...NEARBY, theaters: [theaterRecord("AAAAA", "No Flag Cinema", { isTicketing: undefined, hasReservedSeating: undefined })] } }) }).run({ zip: "60601" });
  assert.deepEqual([r.theaters[0].ticketing_available, r.theaters[0].has_reserved_seating, r.theaters[0].open], [false, false, true]);
});

test("output caps: amenities per screening and dates per calendar", async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: i, name: "Amenity " + i }));
  const dates = Array.from({ length: 150 }, (_, i) => new Date(Date.UTC(2026, 9, 2 + i)).toISOString().slice(0, 10));
  const theaterDay = THEATER_DAY(); theaterDay.viewModel.movies = [movie(100001, "Capped Movie", [["Standard", group([showtime()], { amenities: many })]])];
  let r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: theaterDay } : path.startsWith("/napi/theaterCalendar/") ? { status: 200, body: { ...THEATER_CALENDAR, showtimeDates: dates } } : null) }).run({ theater_id: "AAAAA" });
  assert.deepEqual([r.movies[0].screenings[0].amenities.length, r.available_dates.length], [20, 120]);
  const grouped = GROUPINGS(); grouped.theaterShowtimes.theaters = [groupingTheater("CCCCC", "Capped Cinema", { variants: [{ filmFormatHeader: "Standard", amenityGroups: [group([showtime()], { amenities: many })] }] })];
  r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/theaterShowtimeGroupings/") ? { status: 200, body: grouped } : path.startsWith("/napi/movieCalendar/") ? { status: 200, body: { ...MOVIE_CALENDAR, movieCalendar: { ...MOVIE_CALENDAR.movieCalendar, showtimeDates: dates } } } : null) }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02" });
  assert.deepEqual([r.theaters[0].screenings[0].amenities.length, r.available_dates.length], [20, 120]);
});

test("a past date the site answers with its current day is no_showtimes when the calendar does not list it, else an error", async () => {
  // Observed live: dates about four weeks back or more make both endpoints return the current day's data.
  let r = await harness("get_theater_showtimes").run({ theater_id: "AAAAA", date: "2026-08-15" });
  assert.deepEqual([r.status, r.date, r.available_dates], ["no_showtimes", "2026-08-15", ["2026-10-02", "2026-10-03"]]);
  assert.match(r.message, /2026-10-02 instead/);
  r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterCalendar/") ? { status: 200, body: { isEmpty: true } } : null) }).run({ theater_id: "AAAAA", date: "2026-08-15" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"], "without a calendar the mismatch cannot be explained");
  r = await harness("get_movie_showtimes").run({ movie_id: "100001", zip: "60601", date: "2026-08-15" });
  assert.deepEqual([r.status, r.date, r.available_dates], ["no_showtimes", "2026-08-15", ["2026-10-02", "2026-10-03", "2026-10-04"]]);
  r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/movieCalendar/") ? { status: 500, body: {} } : null) }).run({ movie_id: "100001", zip: "60601", date: "2026-08-15" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"]);
});

test("unrecognized response shapes are site_error, not fabricated empties or not-found outcomes", async () => {
  const groupingsWith = body => path => (path.startsWith("/napi/theaterShowtimeGroupings/") ? { status: 200, body } : null);
  for (const body of [{ hasShowtimes: true }, { hasShowtimes: true, theaterShowtimes: { theatres: [] } }, { theaterShowtimes: { theaters: [] } }, {}]) {
    const r = await harness("get_movie_showtimes", { route: groupingsWith(body) }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02" });
    assert.deepEqual([r.status, r.error_kind], ["error", "site_error"], JSON.stringify(body));
  }
  let r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/movieCalendar/") ? { status: 200, body: { cal: 1 } } : null) }).run({ movie_id: "100001", zip: "60601" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"], "a calendar without hasCalendar is not 'not found'");
  r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: { error: "rate limited" } } : null) }).run({ theater_id: "AAAAA" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"], "only the site's error:true means an unknown theater");
});

test("get_theater_showtimes limits: default 40, truncated only when movies are cut, calendar isEmpty nulls the dates", async () => {
  const twelve = THEATER_DAY(); twelve.viewModel.movies = Array.from({ length: 12 }, (_, i) => movie(100100 + i, "Movie " + i, [["Standard", group([showtime({ id: 920000 + i })])]]));
  const route = path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: twelve } : null);
  let r = await harness("get_theater_showtimes", { route }).run({ theater_id: "AAAAA" });
  assert.deepEqual([r.total_movies, r.movies.length, r.truncated], [12, 12, false], "the default limit is not smaller than 12");
  r = await harness("get_theater_showtimes", { route }).run({ theater_id: "AAAAA", limit: 12 });
  assert.deepEqual([r.movies.length, r.truncated], [12, false]);
  r = await harness("get_theater_showtimes", { route }).run({ theater_id: "AAAAA", limit: 11 });
  assert.deepEqual([r.movies.length, r.truncated], [11, true]);
  r = await harness("get_theater_showtimes", { route: path => route(path) ?? (path.startsWith("/napi/theaterCalendar/") ? { status: 200, body: { ...THEATER_CALENDAR, isEmpty: true } } : null) }).run({ theater_id: "AAAAA" });
  assert.equal(r.available_dates, null);
});

test("links written with a backslash or another origin never leave www.fandango.com", async () => {
  const theaterDay = THEATER_DAY();
  theaterDay.viewModel.movies = [movie(100001, "Backslash Movie", [["Standard", group([showtime()])]], { mopURI: "/\\elsewhere.example/x-100001/movie-overview" }), movie(100002, "Absolute Movie", [["Standard", group([showtime()])]], { mopURI: "https://elsewhere.example/x-100002/movie-overview" })];
  let r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: theaterDay } : null) }).run({ theater_id: "AAAAA" });
  assert.deepEqual(r.movies.map(m => m.url), [null, null]);
  const badTheater = THEATER_DAY(); badTheater.viewModel.theater.details.theaterPageUrl = "/\\elsewhere.example/x-aaaaa/theater-page";
  r = await harness("get_theater_showtimes", { route: path => (path.startsWith("/napi/theaterMovieShowtimes/") ? { status: 200, body: badTheater } : null) }).run({ theater_id: "AAAAA" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"]);
  const grouped = GROUPINGS(); grouped.theaterShowtimes.theaters = [groupingTheater("CCCCC", "Backslash Cinema", { theaterPageUrl: "/\\elsewhere.example/x-ccccc/theater-page" }), groupingTheater("DDDDD", "Kept Cinema")];
  r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/theaterShowtimeGroupings/") ? { status: 200, body: grouped } : null) }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02" });
  assert.deepEqual(r.theaters.map(t => t.theater_id), ["DDDDD"]);
  r = await harness("search_theaters", { route: () => ({ status: 200, body: { ...NEARBY, theaters: [theaterRecord("FFFFF", "Backslash", { theaterPageUrl: "/\\elsewhere.example/x-fffff/theater-page" })] } }) }).run({ zip: "60601" });
  assert.deepEqual([r.status, r.error_kind], ["error", "site_error"]);
});

test("get_movie_showtimes returns exactly limit theaters and marks truncation only when some were cut", async () => {
  const r = await harness("get_movie_showtimes").run({ movie_id: "100001", zip: "60601", date: "2026-10-02", limit: 2 });
  assert.deepEqual([r.total_theaters, r.theaters.length, r.truncated], [2, 2, false]);
});

test("search_theaters treats a temporarily closed theater as not open", async () => {
  const theaters = [theaterRecord("AAAAA", "Closed Cinema", { isOpen: true, isTemporarilyClosed: true }), theaterRecord("BBBBB", "Open Cinema")];
  const r = await harness("search_theaters", { route: () => ({ status: 200, body: { ...NEARBY, theaters } }) }).run({ zip: "60601" });
  assert.deepEqual(r.theaters.map(t => [t.theater_id, t.open]), [["AAAAA", false], ["BBBBB", true]]);
});

// --- inputs ---------------------------------------------------------------------------------------------

const VALID = {
  search: { query: "example", types: ["movies", "people"] },
  search_theaters: { zip: "60601", limit: 30 },
  get_movie_showtimes: { movie_id: "243819", zip: "60601", date: "2026-10-02", limit: 40 },
  get_theater_showtimes: { theater_id: "AAAAA", date: "2026-10-02", limit: 60 }
};
const INVALID = {
  search: [{}, { query: "a" }, { query: " " }, { query: "x".repeat(101) }, { query: 5 }, { query: "ok", types: [] }, { query: "ok", types: ["movies", "movies"] }, { query: "ok", types: ["shows"] }, { query: "ok", extra: 1 }, null, "ok"],
  search_theaters: [{}, { zip: "6060" }, { zip: "60601", city: "Chicago", state: "IL" }, { city: "Chicago" }, { state: "IL" }, { city: "Chicago", state: "Illinois" }, { city: "C", state: "IL" }, { city: "Chicago; DROP", state: "IL" }, { zip: "60601", limit: 0 }, { zip: "60601", limit: 31 }, { zip: "60601", limit: 1.5 }, { zip: 60601 }, { zip: "60601", extra: true }],
  get_movie_showtimes: [{}, { movie_id: "243819" }, { zip: "60601" }, { movie_id: "12345678901", zip: "60601" }, { movie_id: "abc", zip: "60601" }, { movie_id: 243819, zip: "60601" }, { movie_id: "243819", zip: "6060" }, { movie_id: "243819", zip: "60601", date: "2026-02-30" }, { movie_id: "243819", zip: "60601", date: "2026-13-01" }, { movie_id: "243819", zip: "60601", date: "2026-00-10" }, { movie_id: "243819", zip: "60601", date: "10/02/2026" }, { movie_id: "243819", zip: "60601", limit: 41 }, { movie_id: "243819", zip: "60601", limit: 0 }, { movie_id: "243819", zip: "60601", extra: 1 }],
  get_theater_showtimes: [{}, { theater_id: "AA" }, { theater_id: "AAODQ/../x" }, { theater_id: "A".repeat(13) }, { theater_id: 5 }, { theater_id: "AAODQ", date: "2026-13-01" }, { theater_id: "AAODQ", date: "2026-02-30" }, { theater_id: "AAODQ", date: "tomorrow" }, { theater_id: "AAODQ", limit: 61 }, { theater_id: "AAODQ", limit: 0 }, { theater_id: "AAODQ", extra: 1 }]
};

for (const name of NAMES) {
  test(`${name}: valid input matches the schema, malformed input is rejected before any request`, async () => {
    const h = harness(name);
    assert.ok(conforms(h.definition.tool.inputSchema, VALID[name]), "valid sample must satisfy inputSchema");
    for (const input of INVALID[name]) {
      const r = await h.run(input);
      assert.deepEqual([r.status, r.error_kind], ["error", "invalid_input"], JSON.stringify(input));
    }
    assert.equal(h.calls.fetches.length, 0);
    const result = await h.run(VALID[name]);
    assert.ok(["ok", "no_results", "no_showtimes"].includes(result.status), JSON.stringify(result).slice(0, 300));
  });
}

test("every request is a same-origin GET under /napi/ and no tool follows the ticketing links", async () => {
  for (const [name, input] of Object.entries(VALID)) {
    const h = harness(name);
    await h.run(input);
    assert.ok(h.calls.fetches.length >= 1);
    for (const { path, init } of h.calls.fetches) {
      assert.ok(path.startsWith("/napi/") && !path.includes("favTheaterOnly=true") && !/seatMap|snapi|favorite|tickets/i.test(path), path);
      assert.deepEqual(plain(init.headers), { accept: "application/json" });
    }
  }
});

test("get_movie_showtimes pages past limit with offset, so every theater the site lists is reachable", async () => {
  const theaters = Array.from({ length: 41 }, (_, i) => groupingTheater("T" + String(i).padStart(4, "0"), "Cinema " + i));
  const route = path => (path.startsWith("/napi/theaterShowtimeGroupings/") ? { status: 200, body: GROUPINGS({ theaterShowtimes: { ...GROUPINGS().theaterShowtimes, theaters } }) } : null);
  const first = await harness("get_movie_showtimes", { route }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02", limit: 40 });
  assert.deepEqual([first.total_theaters, first.theaters.length, first.offset, first.next_offset, first.truncated], [41, 40, 0, 40, true]);
  const last = await harness("get_movie_showtimes", { route }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02", limit: 40, offset: first.next_offset });
  assert.deepEqual([last.theaters.map(t => t.theater_id), last.next_offset, last.truncated], [["T0040"], null, true]);
  const past = await harness("get_movie_showtimes", { route }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02", offset: 41 });
  assert.equal(past.error_kind, "invalid_input");
});

for (const [name, input] of [["search", { query: "example" }], ["search_theaters", { zip: "60601" }], ["get_movie_showtimes", { movie_id: "100001", zip: "60601", date: "2026-10-02" }], ["get_theater_showtimes", { theater_id: "AAAAA", date: "2026-10-02" }]]) {
  test(`${name}: the caller's cancellation reaches the request and is reported as canceled`, async () => {
    const signal = { aborted: false };
    const h = harness(name, { throws: Object.assign(new Error("aborted"), { name: "AbortError" }) });
    const original = h.calls.fetches.push.bind(h.calls.fetches);
    h.calls.fetches.push = call => { signal.aborted = true; return original(call); };
    const r = await h.run(input, { signal });
    assert.equal(r.error_kind, "canceled");
    assert.ok(h.calls.fetches[0].init.signal.any.includes(signal), "the request carries the caller's signal");
  });
}

test("get_movie_showtimes surfaces challenge and rate_limited from movieCalendar even when date is supplied", async () => {
  for (const [status, kind] of [[403, "challenge"], [429, "rate_limited"]]) {
    const r = await harness("get_movie_showtimes", { route: path => (path.startsWith("/napi/movieCalendar/") ? { status, body: {} } : null) }).run({ movie_id: "100001", zip: "60601", date: "2026-10-02" });
    assert.deepEqual([r.status, r.error_kind], ["error", kind]);
  }
});

test("theater showtimes reject a mismatched venue ID or venue URL", async () => {
  for (const details of [{ id: "BBBBB" }, { theaterPageUrl: "/other-bbbbb/theater-page" }]) {
    const day = THEATER_DAY();
    Object.assign(day.viewModel.theater.details, details);
    const h = harness("get_theater_showtimes", { route: path => path.includes("theaterMovieShowtimes") && { status: 200, body: day } });
    assert.equal((await h.run(VALID.get_theater_showtimes)).error_kind, "site_error");
  }
});

for (const name of ["get_movie_showtimes", "get_theater_showtimes"]) {
  test(`${name}: a calendar block survives a showtimes connection failure`, async () => {
    for (const [status, expected] of [[403, "challenge"], [429, "rate_limited"]]) {
      const h = harness(name, { route: path => {
        if (path.includes("Calendar")) return { status };
        throw new TypeError("connection reset");
      } });
      assert.equal((await h.run(VALID[name])).error_kind, expected);
    }
  });

  test(`${name}: a disconnected optional calendar preserves the screenings`, async () => {
    const h = harness(name, { route: path => {
      if (path.includes("Calendar")) throw new TypeError("connection reset");
    } });
    const result = await h.run(VALID[name]);
    assert.equal(result.status, "ok");
    assert.equal(result.available_dates, null);
  });

  test(`${name}: a date beyond the output cap still counts when checking a day mismatch`, async () => {
    const dates = Array.from({ length: 121 }, (_, i) => new Date(Date.UTC(2026, 9, 2 + i)).toISOString().slice(0, 10));
    const route = path => {
      if (path.includes("movieCalendar")) return { status: 200, body: { ...MOVIE_CALENDAR, movieCalendar: { ...MOVIE_CALENDAR.movieCalendar, showtimeDates: dates } } };
      if (path.includes("theaterCalendar")) return { status: 200, body: { ...THEATER_CALENDAR, showtimeDates: dates } };
    };
    const result = await harness(name, { route }).run({ ...VALID[name], date: dates.at(-1) });
    assert.equal(result.error_kind, "site_error");
  });
}

for (const name of NAMES) {
  test(`${name}: canceling during the response body read returns canceled`, async () => {
    const controller = new AbortController();
    const route = path => {
      if (name.startsWith("get_") && !path.includes("Calendar")) return;
      return { status: 200, text: async () => {
        controller.abort();
        throw controller.signal.reason;
      } };
    };
    const result = await harness(name, { route }).run(VALID[name], { signal: controller.signal });
    assert.equal(result.error_kind, "canceled");
  });
}

test("a missing display time uses the ticketing time, and an unreadable screening is an error", async () => {
  const row = showtime({ date: null });
  const day = THEATER_DAY();
  const grouped = GROUPINGS();
  day.viewModel.movies[0].variants[0].amenityGroups[0].showtimes = [row];
  grouped.theaterShowtimes.theaters[0].variants[0].amenityGroups[0].showtimes = [row];
  const route = path => {
    if (path.includes("theaterMovieShowtimes")) return { status: 200, body: day };
    if (path.includes("theaterShowtimeGroupings")) return { status: 200, body: grouped };
  };
  for (const [name, key] of [["get_theater_showtimes", "movies"], ["get_movie_showtimes", "theaters"]]) {
    const result = await harness(name, { route }).run(VALID[name]);
    const screening = result[key][0].screenings[0].showtimes[0];
    assert.deepEqual([screening.showtime_id, screening.local_time, screening.time_text], [row.id, "19:00", "19:00"]);
  }
  delete row.ticketingDate;
  for (const name of ["get_theater_showtimes", "get_movie_showtimes"]) {
    assert.equal((await harness(name, { route }).run(VALID[name])).error_kind, "site_error");
  }
});

test("theater movie pagination reaches the last movie beyond the maximum page size", async () => {
  const day = THEATER_DAY();
  const firstMovie = day.viewModel.movies[0];
  day.viewModel.movies = Array.from({ length: 61 }, (_, i) => ({ ...firstMovie, id: 100100 + i }));
  const h = harness("get_theater_showtimes", { route: path => path.includes("theaterMovieShowtimes") && { status: 200, body: day } });
  const first = await h.run(VALID.get_theater_showtimes);
  assert.deepEqual([first.total_movies, first.movies.length, first.offset, first.next_offset], [61, 60, 0, 60]);
  const last = await h.run({ ...VALID.get_theater_showtimes, offset: first.next_offset });
  assert.deepEqual([last.movies.map(m => m.movie_id), last.next_offset, last.truncated], [["100160"], null, true]);
  assert.equal(last.movies[0].url, null, "the supplied URL belongs to another movie");
  assert.equal((await h.run({ ...VALID.get_theater_showtimes, offset: 61 })).error_kind, "invalid_input");
});

test("movie showtimes distinguish unreadable theaters from a day without screenings", async () => {
  const resultFor = theaters => {
    const data = GROUPINGS();
    data.theaterShowtimes.theaters = theaters;
    return harness("get_movie_showtimes", { route: path => path.includes("Groupings") && { status: 200, body: data } }).run(VALID.get_movie_showtimes);
  };
  const empty = groupingTheater("EMPTY", "Empty Cinema", { variants: [] });
  assert.equal((await resultFor([empty])).status, "no_showtimes");
  const unreadable = groupingTheater("BROKE", "Unreadable Cinema", { theaterPageUrl: "/another-cinema-valid/theater-page" });
  assert.equal((await resultFor([unreadable])).error_kind, "site_error");
  assert.equal((await resultFor([empty, { ...unreadable, theaterPageUrl: null }])).error_kind, "site_error");
  const partial = await resultFor([groupingTheater("VALID", "Readable Cinema"), unreadable]);
  assert.deepEqual(partial.theaters.map(t => t.theater_id), ["VALID"]);
  assert.equal(partial.truncated, true);
  assert.match(partial.warnings[0], /omitted/);
});

test("movie showtimes exhaust local offsets and then continue on the next site page", async () => {
  const h = harness("get_movie_showtimes", { route: path => {
    if (!path.includes("Groupings")) return;
    const data = GROUPINGS();
    data.theaterShowtimes.paginated.totalPages = 2;
    if (new URL(path, HOME).searchParams.get("page") === "2") {
      data.theaterShowtimes.theaters = [groupingTheater("FFFFF", "Far Cinema")];
    }
    return { status: 200, body: data };
  } });
  const input = { ...VALID.get_movie_showtimes, limit: 1 };
  assert.equal((await h.run({ ...input, page: 0 })).error_kind, "invalid_input");
  assert.equal(h.calls.fetches.length, 0);
  const first = await h.run(input);
  assert.match(first.warnings[0], /2 pages/);
  assert.deepEqual([first.page, first.next_offset, first.next_page], [1, 1, null]);
  const rest = await h.run({ ...input, offset: first.next_offset });
  assert.deepEqual([rest.next_offset, rest.next_page, rest.truncated], [null, 2, true]);
  const fullPage = await h.run({ ...input, limit: 40 });
  assert.deepEqual([fullPage.truncated, fullPage.next_page], [true, 2]);
  const last = await h.run({ ...input, page: rest.next_page });
  assert.deepEqual([last.page, last.theaters.map(t => t.theater_id), last.next_offset, last.next_page], [2, ["FFFFF"], null, null]);
  assert.equal((await h.run({ ...input, page: 3 })).error_kind, "invalid_input");
});
