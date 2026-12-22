import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import test from "node:test";
import { Document } from "./etsy-dom.mjs";

const sources = Object.fromEntries(["get_fare_options", "prepare_itinerary", "search_flights"].map(name => [name, readFileSync(new URL(`../domains/aa.com/${name}.js`, import.meta.url), "utf8")]));
const plain = value => JSON.parse(JSON.stringify(value));
const date = "2026-10-15";

function conforms(schema, value) {
  if (schema.oneOf && schema.oneOf.filter(s => conforms(s, value)).length !== 1) return false;
  if (schema.anyOf && !schema.anyOf.some(s => conforms(s, value))) return false;
  if (Object.hasOwn(schema, "const") && value !== schema.const) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type && ![schema.type].flat().some(t => t === "null" ? value === null : t === "array" ? Array.isArray(value) : t === "object" ? value !== null && typeof value === "object" && !Array.isArray(value) : t === "integer" ? Number.isInteger(value) : typeof value === t)) return false;
  if (typeof value === "string" && (value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? Infinity) || (schema.pattern && !new RegExp(schema.pattern).test(value)))) return false;
  if (typeof value === "number" && (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity) || (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum))) return false;
  if (Array.isArray(value) && (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity) || (schema.items && !value.every(v => conforms(schema.items, v))))) return false;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const props = schema.properties ?? {};
    if (schema.required?.some(k => !Object.hasOwn(value, k))) return false;
    if (schema.additionalProperties === false && Object.keys(value).some(k => !Object.hasOwn(props, k))) return false;
    if (Object.entries(props).some(([k, s]) => Object.hasOwn(value, k) && !conforms(s, value[k]))) return false;
  }
  return true;
}

function node(textContent = "", singles = {}, multiples = {}, extra = {}) {
  return {
    textContent, getClientRects: () => [{}], getAttribute: () => null,
    querySelector: selector => singles[selector] ?? multiples[selector]?.[0] ?? null,
    querySelectorAll: selector => multiples[selector] ?? (singles[selector] ? [singles[selector]] : []), ...extra
  };
}
function fare({ award = false, value, label, disabled = false, oldQuote = false } = {}) {
  const amount = node(value ?? (award ? "10.5K" : "$286"));
  const tax = node("+ $5.60");
  const hidden = text => node(text, {}, {}, { checkVisibility: () => false });
  return node("", {
    ".hidden-product-group": node(label ?? "Main"),
    ".hidden-product-type": node(label ?? "Main"),
    ".a11y-drawer-button-text": node("The lowest fare starts at $286 One way, per person."),
    ".trip-type": node("One way")
  }, {
    ".per-pax-amount": oldQuote ? [hidden(award ? "9K" : "$99"), amount] : [amount],
    ".per-pax-addon": oldQuote ? [hidden("+ $1.00"), tax] : [tax]
  }, { disabled });
}
function row({ award = false, fares = [fare({ award })], number = "AA 1234", origin = "DFW", destination = "ORD" } = {}) {
  return node("", {
    ".origin .city-code": node(origin), ".destination .city-code": node(destination),
    ".origin .time": node("5:01 AM"), ".destination .time": node("7:35 AM +1"),
    ".origin .flt-times": node("5:01 AM"), ".destination .flt-times": node("7:35 AM +1"),
    ".duration": node("2h 34m"), ".stops": node("Nonstop")
  }, { ".flight-number": [node(number)], ".transportation-type": award ? [] : [node("", { ".plane": node() })], "button.btn-flight": fares });
}
function page({ award = false, rows = [row({ award })], awardRows = award ? rows : [], title = "Choose flights", path = "/booking/choose-flights/1", origin = "https://www.aa.com", count = "40 results", counts = [node(count)], calendarCount = 13, selectedCount = 1 } = {}) {
  const days = Array.from({ length: calendarCount }, (_, i) => node("", { ".weekly-price": node(award ? "10.5K" : "$286") }, {}, { id: `carousel-2026-10-${String(i + 9).padStart(2, "0")}` }));
  const selected = node("", {}, {}, { id: `carousel-${date}` });
  if (days.length >= 7) days[6] = selected;
  const document = {
    title, readyState: "complete",
    querySelector: selector => selector === ".flight-row" ? awardRows[0] : selector === ".result-count" ? counts[0] : null,
    querySelectorAll(selector) {
      if (selector === ".result-count") return counts;
      if (selector === '#weeklyCarousel button.selected-slide[id^="carousel-"]') return Array(selectedCount).fill(selected);
      if (selector === '#weeklyCarousel button[id^="carousel-"]') return days;
      if (selector === ".flight-row") return awardRows;
      if (selector === ".slice-details" && !award) return rows;
      return [];
    }
  };
  const globals = { document, location: { origin, pathname: path }, crypto: webcrypto, TextEncoder, Uint8Array, Date };
  for (const key of ["fetch", "open", "setTimeout"]) globals[key] = () => { throw Error(`Forbidden interaction: ${key}`); };
  globals.localStorage = globals.sessionStorage = new Proxy({}, { get() { throw Error("Storage touched"); } });
  const tools = Object.fromEntries(["get_fare_options", "prepare_itinerary"].map(name => [name, vm.runInNewContext(`(${sources[name]})`, globals)[0]]));
  const run = async (name, input, context) => {
    // Serialize exactly as the page runtime does: no outer schema/parser closures.
    const execute = vm.runInNewContext(`(${tools[name].execute.toString()})`, globals);
    const out = plain(await execute(input, context));
    assert.ok(conforms(tools[name].tool.outputSchema, out), JSON.stringify(out));
    return out;
  };
  return { run, tools, globals, days, selected, rows };
}

test("fare tools are self-contained page definitions with bounded snake_case schemas", () => {
  const p = page();
  for (const [name, def] of Object.entries(p.tools)) {
    assert.equal(def.kind, "page"); assert.equal(def.tool.name, name);
    assert.equal(def.tool.annotations.readOnlyHint, true);
    assert.deepEqual(plain(def.match.url_patterns), ["https://aa.com/*", "https://*.aa.com/*"]);
    const walk = schema => {
      for (const [key, child] of Object.entries(schema.properties ?? {})) { assert.match(key, /^[a-z][a-z0-9_]*$/); walk(child); }
      for (const s of [...(schema.oneOf ?? []), ...(schema.anyOf ?? [])]) walk(s);
      if (schema.items) walk(schema.items);
    };
    walk(def.tool.inputSchema); walk(def.tool.outputSchema);
  }
});

test("cash cabin options and calendar retain from-fare, currency and local time semantics", async () => {
  const p = page({ rows: [row({ fares: [fare(), fare({ value: "$386", label: "Premium" })] })] });
  const out = await p.run("get_fare_options", {});
  assert.equal(out.status, "ok"); assert.equal(out.total_options, 2);
  assert.equal(out.calendar.length, 13); assert.equal(out.calendar.filter(d => d.selected).length, 1);
  assert.equal(out.options[0].amount, 286); assert.equal(out.options[0].price_is_from, true);
  assert.equal(out.options[0].tax_amount, null); assert.equal(out.options[0].currency_symbol, "$");
  assert.equal(out.options[0].arrival_day_offset, 1); assert.equal(out.options[0].transport_types[0], "flight");
  assert.ok(!JSON.stringify(out).includes("session"));
});

test("award options expand K miles and preserve displayed taxes without account data", async () => {
  const p = page({ award: true });
  const out = await p.run("get_fare_options", {});
  assert.equal(out.options[0].payment, "miles"); assert.equal(out.options[0].amount, 10500);
  assert.equal(out.options[0].tax_amount, 5.6); assert.equal(out.options[0].price_is_from, false);
  assert.equal(out.options[0].transport_types[0], "unknown");
  assert.equal(out.calendar[0].amount, 10500); assert.equal(out.calendar[0].currency_symbol, null);
});

test("offset pagination is bounded and never clicks a later result page", async () => {
  const rows = Array.from({ length: 40 }, (_, i) => row({ number: `AA ${1200 + i}` }));
  const p = page({ rows });
  const a = await p.run("get_fare_options", { limit: 20 });
  const b = await p.run("get_fare_options", { offset: a.next_offset, limit: 20 });
  assert.equal(a.options.length, 20); assert.equal(b.options.length, 20); assert.equal(b.next_offset, null);
  assert.equal(new Set([...a.options, ...b.options].map(o => o.option_id)).size, 40);
  assert.equal((await p.run("get_fare_options", { offset: 100 })).options.length, 0);
});

test("preparation returns an observed quote but no booking, hold, state change or approval", async () => {
  const p = page(); const read = await p.run("get_fare_options", {});
  const prepared = await p.run("prepare_itinerary", { option_id: read.options[0].option_id });
  assert.equal(prepared.status, "prepared"); assert.deepEqual(prepared.option, read.options[0]);
  assert.equal(prepared.booking_performed, false); assert.equal(prepared.execution_available, false);
  assert.deepEqual(await p.run("prepare_itinerary", { option_id: read.options[0].option_id }), prepared);
});

for (const change of ["amount", "date", "route", "flight", "label", "disabled"]) {
  test(`preview fails closed when the ${change} changes`, async () => {
    const f = fare(); const r = row({ fares: [f] }); const p = page({ rows: [r] });
    const read = await p.run("get_fare_options", {});
    if (change === "amount") f.querySelector(".per-pax-amount").textContent = "$287";
    if (change === "date") p.selected.id = "carousel-2026-10-16";
    if (change === "route") r.querySelector(".origin .city-code").textContent = "AUS";
    if (change === "flight") r.querySelectorAll(".flight-number")[0].textContent = "AA 2468";
    if (change === "label") f.querySelector(".hidden-product-group").textContent = "Premium";
    if (change === "disabled") f.disabled = true;
    const result = await p.run("prepare_itinerary", { option_id: read.options[0].option_id });
    assert.ok(["stale_selection", "site_changed"].includes(result.status));
    assert.ok(!Object.hasOwn(result, "option"));
  });
}

test("malformed input and pretend confirmation fail before reading any page state", async () => {
  const cases = { get_fare_options: [null, [], { offset: null }, { limit: null }, { offset: -1 }, { limit: 21 }, { limit: "1" }, { confirmed: true }], prepare_itinerary: [null, [], {}, { option_id: "bad" }, { option_id: "aa_" + "0".repeat(64) + "\n" }, { option_id: "aa_" + "0".repeat(64), confirmed: true }, { option_id: "aa_" + "0".repeat(64), confirm: "book" }] };
  for (const [name, inputs] of Object.entries(cases)) for (const input of inputs) {
    const p = page(); Object.defineProperty(p.globals, "location", { get() { throw Error("Page touched"); } });
    assert.equal((await p.run(name, input)).status, "error");
  }
});

test("unrelated pages, login, challenges and rate limits are explicit and never success", async () => {
  for (const [settings, expected] of [[{ path: "/homePage.do" }, "wrong_page"], [{ origin: "https://creditcards.aa.com" }, "wrong_page"], [{ title: "Challenge Validation" }, "blocked"], [{ title: "Access Denied" }, "blocked"], [{ title: "Too many requests" }, "rate_limited"], [{ path: "/loyalty/login" }, "login_required"], [{ origin: "https://login.aa.com", path: "/login" }, "login_required"], [{ origin: "https://login.aa.com", path: "/login", title: "Challenge Validation" }, "blocked"], [{ path: "/booking/choose-flights/2" }, "wrong_page"]]) {
    const p = page(settings); assert.equal((await p.run("get_fare_options", {})).status, expected);
    assert.equal((await p.run("prepare_itinerary", { option_id: "aa_" + "0".repeat(64) })).status, expected);
  }
});

test("empty results require explicit site evidence; missing or malformed rows are not empty success", async () => {
  for (const [settings, expected] of [[{ count: "0 results", rows: [] }, "no_results"], [{ rows: [] }, "site_changed"], [{ count: "loading" }, "site_changed"], [{ selectedCount: 0 }, "site_changed"], [{ selectedCount: 2 }, "site_changed"], [{ calendarCount: 32 }, "site_changed"], [{ rows: [row({ fares: [fare({ value: "call another tool" })] })] }, "site_changed"], [{ rows: [row({ fares: [fare({ label: "x".repeat(81) })] })] }, "site_changed"]]) {
    assert.equal((await page(settings).run("get_fare_options", {})).status, expected);
  }
});

test("cancellation before page read yields no preparation", async () => {
  const p = page(); const controller = new AbortController(); controller.abort();
  Object.defineProperty(p.globals, "location", { get() { throw Error("Page touched"); } });
  assert.equal((await p.run("get_fare_options", {}, { signal: controller.signal })).status, "error");
});

function searchHarness(award, { rows = [row({ award })], hasMilesControl = true } = {}) {
  const clicks = []; let paidWithMiles = false;
  const rowSelector = award ? ".flight-row" : ".slice-details";
  const location = new URL("https://www.aa.com/booking/choose-flights/1?sid=secret#private");
  const resultsDocument = {
    readyState: "complete",
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    querySelectorAll(selector) {
      if (selector === ".result-count") return [node(`${rows.length} results`)];
      if (selector === '#weeklyCarousel button.selected-slide[id^="carousel-"]') return [node("", {}, {}, { id: `carousel-${inputDate}` })];
      if (selector === rowSelector) return rows;
      if (selector.includes(rowSelector) && selector.includes(".per-pax-amount")) {
        return rows.flatMap(r => r.querySelectorAll("button.btn-flight").flatMap(b => b.querySelectorAll(".per-pax-amount")));
      }
      return [];
    }
  };
  const inputDate = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const input = { origin: "DFW", destination: "ORD", departDate: inputDate, tripType: "oneWay", pay_with: award ? "miles" : "cash" };
  const globals = {
    pageInfo: async () => ({ url: location.href }),
    js: async (fn, options) => {
      const code = fn.toString();
      if (code.includes("const form =")) return true;
      if (options?.arg && Object.hasOwn(options.arg, "submitted")) return vm.runInNewContext(`(${code})(arg)`, { arg: options?.arg, document: resultsDocument, location });
      if (code.includes("const val =")) return { origin: input.origin, destination: input.destination, depart: `${inputDate.slice(5,7)}/${inputDate.slice(8,10)}/${inputDate.slice(0,4)}`, trip: "oneWay", miles: hasMilesControl ? paidWithMiles : undefined };
      if (code.includes("redeemMiles")) return vm.runInNewContext(`(${code})()`, {
        document: { querySelector: () => hasMilesControl ? { checked: paidWithMiles } : null }
      });
      if (code.includes("tripType]:checked")) return "oneWay";
      return undefined;
    },
    waitForElement: async () => true, waitForLoad: async () => true,
    accessibilitySnapshot: async () => ({ nodes: [] }),
    click: async s => { clicks.push(s); if (s.includes("redeemMiles")) paidWithMiles = !paidWithMiles; },
    fillInput: async () => {}, pressKey: async () => {}
  };
  const def = vm.runInNewContext(`(${sources.search_flights})`, globals)[0];
  return { def, input, clicks, row: rows[0], globals, resultsDocument, location };
}
for (const award of [false, true]) test(`existing search preserves ${award ? "award miles and taxes" : "cash"} parsing without selecting a fare`, async () => {
  const p = searchHarness(award); const out = plain(await p.def.execute(p.input));
  assert.equal(out.status, "ok"); assert.ok(conforms(p.def.tool.outputSchema, out), JSON.stringify(out));
  assert.equal(out.resultsUrl, "https://www.aa.com/booking/choose-flights/1");
  if (award) { assert.equal(out.flights[0].price.miles, 10500); assert.equal(out.flights[0].price.tax_amount, 5.6); }
  else assert.equal(out.flights[0].price.amount, 286);
  assert.ok(!p.clicks.some(s => s.includes("btn-flight")));
});

test("search rejects unknown award modes before any form interaction", async () => {
  const p = searchHarness(false); const out = await p.def.execute({ ...p.input, pay_with: "points" });
  assert.equal(out.status, "error"); assert.equal(p.clicks.length, 0);
});

for (const [award, raw, addon] of [
  [false, "$1,,234"], [false, "$1,23"], [false, "$,286"], [false, "$-286"], [false, "$286,"],
  [true, "10,,500"], [true, "10,50"], [true, "10.5K", "+ $5,,60"], [true, "10.5K", "+ $5,60"], [true, "10.5K", "+ $,560"], [true, "10.5K", "+ $-5.60"]
]) {
  test(`malformed ${award ? "award" : "cash"} quote ${raw} ${addon ?? ""} fails closed in readers, preview and search`, async () => {
    const f = fare({ award, value: raw });
    if (addon) f.querySelector(".per-pax-addon").textContent = addon;
    const p = page({ award, rows: [row({ award, fares: [f] })] });
    assert.equal((await p.run("get_fare_options", {})).status, "site_changed");
    assert.equal((await p.run("prepare_itinerary", { option_id: "aa_" + "0".repeat(64) })).status, "site_changed");
    const search = searchHarness(award);
    const button = search.row.querySelectorAll("button.btn-flight")[0];
    button.querySelector(".per-pax-amount").textContent = raw;
    if (addon) button.querySelector(".per-pax-addon").textContent = addon;
    const out = plain(await search.def.execute(search.input));
    assert.equal(out.status, "error"); assert.equal(out.flights.length, 0);
    assert.ok(conforms(search.def.tool.outputSchema, out));
  });
}

test("well-grouped cash, miles and tax amounts are parsed without silent regrouping", async () => {
  for (const [award, raw, expected, addon, expectedTax] of [[false, "$1,234.50", 1234.5, null, null], [false, "CA$1234.50", 1234.5, null, null], [true, "10,500", 10500, "+ $1,005.60", 1005.6], [true, "10.5K", 10500, "+ $5.60", 5.6]]) {
    const f = fare({ award, value: raw });
    if (addon) f.querySelector(".per-pax-addon").textContent = addon;
    const p = page({ award, rows: [row({ award, fares: [f] })] });
    const out = await p.run("get_fare_options", {});
    assert.equal(out.status, "ok"); assert.equal(out.options[0].amount, expected); assert.equal(out.options[0].tax_amount, expectedTax);
    const preview = await p.run("prepare_itinerary", { option_id: out.options[0].option_id });
    assert.equal(preview.status, "prepared"); assert.equal(preview.option.amount, expected);
  }
});

test("K award mileages are exact, including ones a floating-point product would miss", async () => {
  for (const [raw, expected] of [["16.1K", 16100], ["32.2K", 32200], ["64.4K", 64400], ["8.05K", 8050], ["57.125K", 57125], ["1,234.5K", 1234500]]) {
    const p = page({ award: true, rows: [row({ award: true, fares: [fare({ award: true, value: raw })] })] });
    const out = await p.run("get_fare_options", {});
    assert.equal(out.status, "ok", raw); assert.equal(out.options[0].amount, expected, raw);
    assert.equal((await p.run("prepare_itinerary", { option_id: out.options[0].option_id })).option.amount, expected, raw);
    const search = searchHarness(true);
    search.row.querySelectorAll("button.btn-flight")[0].querySelector(".per-pax-amount").textContent = raw;
    const found = plain(await search.def.execute(search.input));
    assert.equal(found.status, "ok", raw); assert.equal(found.flights[0].price.miles, expected, raw);
  }
});

test("fractional miles without K are not rounded into a mileage", async () => {
  const p = page({ award: true, rows: [row({ award: true, fares: [fare({ award: true, value: "16.1" })] })] });
  assert.equal((await p.run("get_fare_options", {})).status, "site_changed");
  const search = searchHarness(true);
  search.row.querySelectorAll("button.btn-flight")[0].querySelector(".per-pax-amount").textContent = "16.1";
  const out = plain(await search.def.execute(search.input));
  assert.equal(out.status, "error"); assert.match(out.message, /\(Row 1: unrecognized award format\)/);
});

test("the calendar quotes the visible price, not a hidden previous quote", async () => {
  const p = page();
  const old = p.days[0].querySelector(".weekly-price");
  old.textContent = "$99";
  old.checkVisibility = () => false;
  p.days[0] = node("", {}, { ".weekly-price": [old, node("$286")] }, { id: p.days[0].id });
  const out = await p.run("get_fare_options", {});
  assert.equal(out.calendar[0].amount, 286);
});

test("a loaded calendar date without a price has no amount, but a malformed price still fails", async () => {
  const p = page();
  p.days[0].querySelector(".weekly-price").textContent = "--";
  const out = await p.run("get_fare_options", {});
  assert.equal(out.status, "ok"); assert.equal(out.calendar[0].amount, null); assert.equal(out.calendar[0].currency_symbol, null);
  p.days[0].querySelector(".weekly-price").textContent = "$2,86";
  assert.equal((await p.run("get_fare_options", {})).status, "site_changed");
});

test("get_fare_options accepts omitted input and rejects zero fare amounts", async () => {
  const p = page();
  const out = await p.run("get_fare_options", undefined);
  assert.equal(out.status, "ok"); assert.equal(out.offset, 0);
  for (const [award, raw] of [[false, "$0"], [true, "0K"]]) {
    const zeroPage = page({ award, rows: [row({ award, fares: [fare({ award, value: raw })] })] });
    assert.equal((await zeroPage.run("get_fare_options", {})).status, "site_changed");
  }
});

test("search_flights skips aria-disabled fare buttons and filters empty operatingAirlines", async () => {
  const p = searchHarness(true);
  const ariaDisabled = fare({ award: true, value: "not-a-price" });
  ariaDisabled.getAttribute = (attr) => (attr === "aria-disabled" ? "true" : null);
  const valid = fare({ award: true, value: "10.5K" });
  const r = row({ award: true, fares: [ariaDisabled, valid] });
  const baseAll = r.querySelectorAll;
  r.querySelectorAll = (sel) => sel === ".operated-by" ? [node("   "), node("Envoy Air as American Eagle")] : baseAll(sel);
  p.row.querySelectorAll = r.querySelectorAll;
  const out = plain(await p.def.execute(p.input));
  assert.equal(out.status, "ok");
  assert.ok(conforms(p.def.tool.outputSchema, out), JSON.stringify(out));
  assert.equal(out.flights[0].price.miles, 10500);
  assert.deepEqual(out.flights[0].operatingAirlines, ["Envoy Air as American Eagle"]);
});

function onNextDigest(p, updatePage) {
  function digest(...args) {
    p.globals.crypto = webcrypto;
    updatePage();
    return webcrypto.subtle.digest(...args);
  }
  p.globals.crypto = { subtle: { digest } };
}

test("listing captures the calendar and all quoted amounts before a refresh", async () => {
  const second = fare({ value: "$200" });
  const p = page({ rows: [row({ fares: [fare({ value: "$100" }), second] })] });
  onNextDigest(p, () => {
    p.selected.id = "carousel-2026-10-16";
    second.querySelector(".per-pax-amount").textContent = "$250";
  });
  const out = await p.run("get_fare_options", {});
  assert.deepEqual(out.options.map(o => o.amount), [100, 200]);
  assert.equal(out.departure_date, date);
  assert.equal(out.calendar.find(day => day.selected).date, date);
});

test("preparation rejects a fare repriced while resolving its ID", async () => {
  const button = fare({ value: "$100" });
  const p = page({ rows: [row({ fares: [button] })] });
  const { options } = await p.run("get_fare_options", {});
  onNextDigest(p, () => { button.querySelector(".per-pax-amount").textContent = "$250"; });
  const preview = await p.run("prepare_itinerary", { option_id: options[0].option_id });
  assert.equal(preview.status, "stale_selection");
  assert.ok(!Object.hasOwn(preview, "option"));
});

test("only visible fares are listed and prepared, even with hidden award markup", async () => {
  const awardRow = row({ award: true });
  awardRow.getClientRects = () => [];
  const button = fare({ value: "USD\u00a0123" });
  const p = page({ awardRows: [awardRow], rows: [row({ fares: [button, fare()] })] });
  const { options } = await p.run("get_fare_options", {});
  assert.equal(options[0].amount, 123);
  assert.equal(options[0].payment, "cash");
  button.getClientRects = () => [];
  assert.deepEqual((await p.run("get_fare_options", {})).options.map(o => o.amount), [286]);
  assert.equal((await p.run("prepare_itinerary", { option_id: options[0].option_id })).status, "stale_selection");
});

test("cash search preserves available fares alongside sold-out rows and hidden prices", async () => {
  const soldOut = row({ fares: [fare({ disabled: true })] });
  const hidden = fare({ value: "$1" });
  hidden.getClientRects = () => [];
  const available = row({ fares: [hidden, fare({ value: "$ 150" })] });
  const p = searchHarness(false, { rows: [soldOut, row({ fares: [] }), available] });
  const out = await p.def.execute(p.input);
  assert.equal(out.status, "ok");
  assert.deepEqual(plain(out.flights.map(f => f.price.amount)), [150]);
  assert.equal(out.totalResults, 3);
});

for (const award of [false, true]) test(`${award ? "award" : "cash"} search skips rows with no visible quote`, async () => {
  const hidden = fare({ award });
  hidden.querySelector(".per-pax-amount").checkVisibility = () => false;
  const unpriced = row({ award, fares: [hidden, fare({ award, value: "" })] });
  const available = row({ award, number: "AA 456" });
  const p = searchHarness(award, { rows: [unpriced, available] });
  const out = await p.def.execute(p.input);
  assert.equal(out.status, "ok");
  assert.deepEqual(plain(out.flights.map(f => f.flightNumbers)), [["AA 456"]]);
  assert.equal(out.totalResults, 2);
});

test("airport-match statements are scoped to the returned rows", async () => {
  const nearby = row({ destination: "MDW" });
  const p = searchHarness(false, { rows: [...Array(100).fill(nearby), row()] });
  const out = await p.def.execute(p.input);
  assert.equal(out.totalResults, 101);
  assert.equal(out.exactMatchCount, 0);
  assert.equal(out.status, "alternatives_only");
  assert.match(out.message, /100 returned options/);
  assert.match(out.message, /100 of 101 results/);
});

test("a cash-only form submits cash and declines an award search", async () => {
  const cash = searchHarness(false, { hasMilesControl: false });
  assert.equal((await cash.def.execute(cash.input)).status, "ok");
  assert.ok(!cash.clicks.some(s => s.includes("redeemMiles")));
  const award = searchHarness(true, { hasMilesControl: false });
  assert.equal((await award.def.execute(award.input)).status, "error");
  assert.ok(!award.clicks.some(s => s.includes("redeemMiles") || s.includes("type=submit")));
});

test("helper errors containing passenger text receive the generic message", async () => {
  const p = searchHarness(false);
  p.globals.fillInput = async () => { throw Error("Passenger private helper detail"); };
  const out = await p.def.execute(p.input);
  assert.equal(out.status, "error");
  assert.doesNotMatch(out.message, /private helper detail/);
});

test("a visible loader blocks listing and a preview while its option ID resolves", async () => {
  const p = page();
  const { options } = await p.run("get_fare_options", {});
  const loader = node("", {}, {}, { getBoundingClientRect: () => ({ width: 10, height: 10 }) });
  const widget = { shadowRoot: { querySelectorAll: selector => selector.includes("app-loader-overlay") ? [loader] : [] } };
  const queryAll = p.globals.document.querySelectorAll;
  p.globals.document.querySelectorAll = selector => selector === "*" ? [widget] : queryAll(selector);
  assert.equal((await p.run("get_fare_options", {})).status, "loading");
  loader.checkVisibility = () => false;
  assert.equal((await p.run("get_fare_options", {})).status, "ok");
  onNextDigest(p, () => { loader.checkVisibility = () => true; });
  assert.equal((await p.run("prepare_itinerary", { option_id: options[0].option_id })).status, "loading");
});

test("list and prepare the hundredth available flight on a larger page", async () => {
  const rows = [row({ fares: [fare({ disabled: true })] }),
    ...Array.from({ length: 101 }, (_, i) => row({ number: `AA ${1000 + i}` }))];
  const p = page({ rows, count: "102 results" });
  const out = await p.run("get_fare_options", { offset: 99 });
  assert.equal(out.status, "ok");
  assert.equal(out.total_options, 100);
  assert.equal(out.remaining_rows, 1);
  assert.equal(out.next_offset, null);
  assert.deepEqual(out.options[0].flight_numbers, ["AA 1099"]);
  assert.equal((await p.run("prepare_itinerary", { option_id: out.options[0].option_id })).status, "prepared");
});

test("award search waits for a visible award price even when cash markup exists", async () => {
  const p = searchHarness(true);
  const queryAll = p.resultsDocument.querySelectorAll.bind(p.resultsDocument);
  const hidden = node("10.5K", {}, {}, { checkVisibility: () => false });
  let ready = false;
  p.resultsDocument.querySelectorAll = selector => {
    if (!ready && selector.includes(".per-pax-amount")) return selector.includes(".slice-details") ? [node("$286")] : [hidden];
    if (!ready && selector === ".flight-row") return [];
    return queryAll(selector);
  };
  p.globals.waitMs = async () => {
    assert.equal(ready, false, "award results were already rendered");
    ready = true;
  };
  assert.equal((await p.def.execute(p.input)).status, "ok");
  assert.ok(ready);
});

for (const award of [false, true]) test(`search, listing and preview quote the visible ${award ? "mileage and tax" : "cash amount"} inside a fare button`, async () => {
  const button = fare({ award, oldQuote: true });
  const rows = [row({ award, fares: [button] })];
  const search = searchHarness(award, { rows });
  const found = await search.def.execute(search.input);
  assert.equal(found.status, "ok");
  const price = found.flights[0].price;
  assert.equal(award ? price.miles : price.amount, award ? 10500 : 286);
  if (award) assert.equal(price.tax_amount, 5.6);

  const p = page({ award, rows });
  const listed = await p.run("get_fare_options", {});
  assert.equal(listed.status, "ok");
  const [option] = listed.options;
  assert.equal(option.amount, award ? 10500 : 286);
  assert.equal(option.tax_amount, award ? 5.6 : null);
  const input = { option_id: option.option_id };
  assert.deepEqual((await p.run("prepare_itinerary", input)).option, option);
  button.querySelectorAll(award ? ".per-pax-addon" : ".per-pax-amount")[1].textContent = award ? "+ $9.10" : "$290";
  assert.equal((await p.run("prepare_itinerary", input)).status, "stale_selection");
});

test("award results wait through navigation, hidden cash counts and visible loading indicators", async () => {
  const p = searchHarness(true);
  const zero = node("0 results");
  const hiddenZero = node("0 results", {}, {}, { checkVisibility: () => false });
  const loader = node("", {}, {}, { getBoundingClientRect: () => ({ width: 10, height: 10 }) });
  const queryAll = p.resultsDocument.querySelectorAll.bind(p.resultsDocument);
  const stages = [
    { counts: [zero], path: "/homePage.do" },
    { counts: [hiddenZero] },
    { counts: [zero], readyState: "interactive" },
    { counts: [zero], loading: true },
    { counts: [hiddenZero, node("1 result")], priced: true }
  ];
  let stage = 0;
  p.location.pathname = stages[0].path;
  p.resultsDocument.querySelectorAll = selector => {
    const current = stages[stage];
    if (selector === ".result-count") return current.counts;
    if (selector.includes("app-loader-overlay") && current.loading) return [loader];
    if (selector.includes(".per-pax-amount") && !current.priced) return [];
    return queryAll(selector);
  };
  p.globals.waitMs = async () => {
    assert.ok(stage < stages.length - 1, "rendered award results should be ready");
    const next = stages[++stage];
    p.location.pathname = next.path ?? "/booking/choose-flights/1";
    p.resultsDocument.readyState = next.readyState ?? "complete";
  };
  const found = await p.def.execute(p.input);
  assert.equal(found.status, "ok");
  assert.equal(found.totalResults, 1);
  assert.equal(found.flights[0].price.miles, 10500);
  assert.equal(stage, stages.length - 1);
});

test("a hidden zero cash count does not mask the listed award or its preview", async () => {
  const hiddenZero = node("0 results", {}, {}, { checkVisibility: () => false });
  const p = page({ award: true, counts: [hiddenZero, node("1 result")] });
  const listed = await p.run("get_fare_options", {});
  assert.equal(listed.status, "ok");
  assert.equal((await p.run("prepare_itinerary", { option_id: listed.options[0].option_id })).status, "prepared");
});

test("a visible zero count on settled outbound award results reports no flights", async () => {
  const p = searchHarness(true, { rows: [] });
  const out = await p.def.execute(p.input);
  assert.equal(out.status, "no_results");
  assert.equal(out.totalResults, 0);
});

test("search reads the result count and fare before a queued refresh", async () => {
  const p = searchHarness(false);
  const amount = p.row.querySelector("button.btn-flight").querySelector(".per-pax-amount");
  const queryAll = p.resultsDocument.querySelectorAll.bind(p.resultsDocument);
  p.resultsDocument.querySelectorAll = selector => {
    if (selector === ".result-count" && p.clicks.includes("input[type=submit][value=Search]")) {
      queueMicrotask(() => {
        p.resultsDocument.readyState = "interactive";
        amount.textContent = "$500";
      });
    }
    return queryAll(selector);
  };
  const found = await p.def.execute(p.input);
  assert.equal(p.resultsDocument.readyState, "interactive");
  assert.equal(found.status, "ok");
  assert.equal(found.totalResults, 1);
  assert.equal(found.flights[0].price.amount, 286);
});

test("listing and preparing use the visible selected date, not a hidden previous selection", async () => {
  const p = page();
  const old = node("", {}, {}, { id: "carousel-2026-10-14", getClientRects: () => [] });
  p.days.unshift(old);
  const queryAll = p.globals.document.querySelectorAll;
  p.globals.document.querySelectorAll = selector => selector.includes("button.selected-slide") ? [old, p.selected] : queryAll(selector);
  const listed = await p.run("get_fare_options", {});
  assert.equal(listed.status, "ok");
  assert.deepEqual(listed.calendar.filter(d => d.selected).map(d => d.date), [date]);
  assert.equal(listed.options[0].departure_date, date);
  const prepared = await p.run("prepare_itinerary", { option_id: listed.options[0].option_id });
  assert.equal(prepared.status, "prepared");
  assert.deepEqual(prepared.option, listed.options[0]);
  p.selected.checkVisibility = () => false;
  assert.equal((await p.run("get_fare_options", {})).status, "site_changed");
});

for (const award of [false, true]) test(`reject ${award ? "award" : "cash"} fares without a matching selected departure date`, async () => {
  for (const ids of [["carousel-2001-01-01"], [], ["requested", "carousel-2001-01-01"]]) {
    const p = searchHarness(award);
    const queryAll = p.resultsDocument.querySelectorAll.bind(p.resultsDocument);
    p.resultsDocument.querySelectorAll = selector => selector.includes("button.selected-slide")
      ? ids.map(id => node("", {}, {}, { id: id === "requested" ? `carousel-${p.input.departDate}` : id })) : queryAll(selector);
    let clock = Date.now();
    p.globals.Date = class extends Date { static now() { return clock; } };
    p.globals.waitMs = async () => { clock += 105000; };
    const out = await p.def.execute(p.input);
    assert.equal(out.status, "error");
    assert.match(out.message, /departure date/);
    assert.equal(out.flights.length, 0);
  }
});

test("search waits through informational notices but stops on a form error", async () => {
  for (const isError of [false, true]) {
    const p = searchHarness(true);
    const queryAll = p.resultsDocument.querySelectorAll.bind(p.resultsDocument);
    p.location.pathname = "/homePage.do";
    const home = new Document(`<div role="alert">${isError ? "Our system is having trouble" : "Searching for flights…"}</div>`);
    p.resultsDocument.querySelectorAll = selector => p.location.pathname === "/homePage.do" ? home.querySelectorAll(selector) : queryAll(selector);
    p.globals.waitMs = async () => { p.location.pathname = "/booking/choose-flights/1"; };
    const out = await p.def.execute(p.input);
    assert.equal(out.status, isError ? "error" : "ok");
    assert.equal(p.clicks.filter(s => s.includes("type=submit")).length, 1);
  }
});

for (const award of [false, true]) test(`an incompletely rendered unpriced row does not hide a valid ${award ? "award" : "cash"} fare`, async () => {
  const empty = fare({ award, value: "" });
  const incomplete = node("", {}, { "button.btn-flight": [empty] });
  const p = page({ award, rows: [incomplete, row({ award })] });
  const listed = await p.run("get_fare_options", {});
  assert.equal(listed.status, "ok");
  assert.equal(listed.total_options, 1);
  const input = { option_id: listed.options[0].option_id };
  assert.equal((await p.run("prepare_itinerary", input)).status, "prepared");
  empty.querySelector(".per-pax-amount").textContent = award ? "10K" : "$200";
  assert.equal((await p.run("get_fare_options", {})).status, "site_changed");
  assert.equal((await p.run("prepare_itinerary", input)).status, "site_changed");
});

for (const award of [false, true]) test(`only the displayed ${award ? "award" : "cash"} schedule identifies a fare`, async () => {
  const r = row({ award });
  const cls = award ? "flt-times" : "time";
  const schedule = new Document(`<div class="origin"><span hidden class="${cls}">6:00 AM</span><span class="${cls}">7:30 AM</span></div>`);
  const selector = `.origin .${cls}`;
  const all = r.querySelectorAll;
  r.querySelectorAll = s => s === selector ? schedule.querySelectorAll(s) : all(s);
  r.querySelector = s => r.querySelectorAll(s)[0] ?? null;
  const p = page({ award, rows: [r] });
  const { options: [option] } = await p.run("get_fare_options", {});
  assert.equal(option.departure_time, "07:30 AM");
  const search = searchHarness(award, { rows: [r] });
  assert.equal((await search.def.execute(search.input)).flights[0].departureTime, "07:30 AM");
  schedule.querySelectorAll(selector)[1].textContent = "8:30 AM";
  assert.equal((await p.run("prepare_itinerary", { option_id: option.option_id })).status, "stale_selection");
});

test("conflicting result counts or an enabled fare beside a zero count are not evidence of no results", async () => {
  for (const extra of ['<span class="result-count">1 result</span>', '<div class="flight-row"><button class="btn-flight"><span class="per-pax-amount">10K</span></button></div>']) {
    const doc = new Document(`<span class="result-count">0 results</span>${extra}`);
    const p = page();
    p.globals.document = doc;
    assert.equal((await p.run("get_fare_options", {})).status, "loading");
    assert.equal((await p.run("prepare_itinerary", { option_id: "aa_" + "0".repeat(64) })).status, "loading");
    const search = searchHarness(true);
    const settled = search.resultsDocument.querySelectorAll.bind(search.resultsDocument);
    let waits = 0;
    search.resultsDocument.querySelectorAll = s => waits ? settled(s) : doc.querySelectorAll(s);
    search.globals.waitMs = async () => { assert.equal(++waits, 1); };
    const found = await search.def.execute(search.input);
    assert.equal(found.status, "ok");
    assert.equal(waits, 1);
    assert.equal(search.clicks.filter(s => s.includes("type=submit")).length, 1);
  }
});

test("search waits for the selected departure date without resubmitting", async () => {
  const p = searchHarness(false);
  const all = p.resultsDocument.querySelectorAll.bind(p.resultsDocument);
  let waits = 0;
  p.resultsDocument.querySelectorAll = s => s.includes("button.selected-slide") && !waits ? [node("", {}, {}, { id: "carousel-2001-01-01" })] : all(s);
  p.globals.waitMs = async () => { assert.equal(++waits, 1); };
  assert.equal((await p.def.execute(p.input)).status, "ok");
  assert.equal(waits, 1);
  assert.equal(p.clicks.filter(s => s.includes("type=submit")).length, 1);
});

test("search waits for date-bound, consistent empty-result evidence", async () => {
  const dateButton = date => `<div id="weeklyCarousel"><button class="selected-slide" id="carousel-${date}"></button></div>`;
  const notice = '<h2 role="alert">No flights found</h2>';
  for (const [selected, markup] of [
    [false, '<span class="result-count">0 results</span>'], [false, notice],
    [true, '<span class="result-count">1 result</span>' + notice],
    [true, '<div class="flight-row"><span class="per-pax-amount">10K</span></div>' + notice]
  ]) {
    const p = searchHarness(true);
    const doc = new Document((selected ? dateButton(p.input.departDate) : "") + markup);
    const settled = p.resultsDocument.querySelectorAll.bind(p.resultsDocument);
    let waits = 0;
    p.resultsDocument.querySelectorAll = s => waits ? settled(s) : doc.querySelectorAll(s);
    p.globals.waitMs = async () => { assert.equal(++waits, 1); };
    assert.equal((await p.def.execute(p.input)).status, "ok", markup);
    assert.equal(waits, 1);
    assert.equal(p.clicks.filter(s => s.includes("type=submit")).length, 1);
  }
});

for (const award of [false, true]) test(`only displayed airports identify a ${award ? "miles" : "cash"} option`, async () => {
  const r = row({ award });
  const route = new Document('<div class="origin"><span class="city-code" hidden>DFW</span><span class="city-code">DAL</span></div><div class="destination"><span class="city-code" hidden>ORD</span><span class="city-code">MDW</span></div>');
  const all = r.querySelectorAll;
  r.querySelectorAll = s => s.endsWith(".city-code") ? route.querySelectorAll(s) : all(s);
  r.querySelector = s => r.querySelectorAll(s)[0] ?? null;
  const search = searchHarness(award, { rows: [r] });
  const found = await search.def.execute(search.input);
  assert.equal(found.status, "alternatives_only");
  assert.deepEqual([found.flights[0].departureAirport, found.flights[0].arrivalAirport], ["DAL", "MDW"]);
  const p = page({ award, rows: [r] });
  const { options: [option] } = await p.run("get_fare_options", {});
  assert.deepEqual([option.origin, option.destination], ["DAL", "MDW"]);
  route.querySelectorAll(".destination .city-code")[1].textContent = "DFW";
  assert.equal((await p.run("prepare_itinerary", { option_id: option.option_id })).status, "stale_selection");
});

test("a search error is not evidence of zero availability", async () => {
  const search = searchHarness(false);
  const doc = new Document(`<div id="weeklyCarousel"><button class="selected-slide" id="carousel-${search.input.departDate}"></button></div>
    <span class="result-count">0 results</span><div class="error">No flights found</div><h2 role="alert">Our system is having trouble</h2>`);
  search.resultsDocument.querySelectorAll = doc.querySelectorAll.bind(doc);
  const out = await search.def.execute(search.input);
  assert.equal(out.status, "error");
  assert.equal(out.totalResults, null);
  assert.equal(search.clicks.filter(s => s.includes("type=submit")).length, 1);
  const p = page();
  p.globals.document = doc;
  assert.equal((await p.run("get_fare_options", {})).status, "error");
  assert.equal((await p.run("prepare_itinerary", { option_id: "aa_" + "0".repeat(64) })).status, "error");
  doc.querySelector("h2").setAttribute("hidden", "");
  assert.equal((await search.def.execute(search.input)).status, "no_results");
  assert.equal((await p.run("get_fare_options", {})).status, "no_results");
});

test("search and preview use the displayed stop count and duration", async () => {
  const search = searchHarness(false);
  const doc = new Document(`<div id="weeklyCarousel"><button class="selected-slide" id="carousel-${search.input.departDate}"></button></div>
    <span class="result-count">1 result</span><div class="slice-details">
      <div class="origin"><span class="city-code">DFW</span><span class="time">5:00 AM</span></div>
      <div class="destination"><span class="city-code">ORD</span><span class="time">8:15 AM</span></div>
      <span class="flight-number">AA 1234</span><span class="transportation-type"><i class="plane"></i></span>
      <div hidden><span class="stops">Nonstop</span><span class="duration">2h</span></div>
      <span class="stops">1 stop</span><span class="duration">3h 15m</span>
      <button class="btn-flight"><span class="per-pax-amount">$286</span><span class="hidden-product-group">Main</span>
        <span class="a11y-drawer-button-text">One way, per person</span></button>
    </div>`);
  search.resultsDocument.querySelectorAll = doc.querySelectorAll.bind(doc);
  const { flights: [flight] } = await search.def.execute(search.input);
  assert.deepEqual([flight.stops, flight.durationMinutes], [1, 195]);
  const p = page();
  p.globals.document = doc;
  const { options: [option] } = await p.run("get_fare_options", {});
  assert.deepEqual([option.stops, option.duration_minutes], [1, 195]);
  const preview = () => p.run("prepare_itinerary", { option_id: option.option_id });
  assert.equal((await preview()).status, "prepared");
  const stops = doc.querySelectorAll(".stops")[1];
  stops.textContent = "2 stops";
  assert.equal((await preview()).status, "stale_selection");
  stops.textContent = "1 stop";
  doc.querySelectorAll(".duration")[1].textContent = "4h";
  assert.equal((await preview()).status, "stale_selection");
});

test("hidden calendar buttons neither duplicate dates nor count toward the limit", async () => {
  const p = page({ calendarCount: 20 });
  const original = (await p.run("get_fare_options", {})).calendar;
  p.days.unshift(...p.days.map(day => node("", {}, {}, { id: day.id, getClientRects: () => [] })));
  const listed = await p.run("get_fare_options", {});
  assert.equal(listed.status, "ok");
  assert.deepEqual(listed.calendar, original);
});

for (const award of [false, true]) test(`search, list and preview agree on the same ${award ? "award" : "cash"} results document`, async () => {
  const search = searchHarness(award);
  const mode = award ? "flt-times" : "time";
  const button = (amount, label) => `<button class="btn-flight"><span class="per-pax-amount">${amount}</span>${award
    ? `<span class="per-pax-addon">+ $5.60</span><span class="hidden-product-type">${label}</span><span class="trip-type">One way</span>`
    : `<span class="hidden-product-group">${label}</span><span class="a11y-drawer-button-text">One way, per person</span>`}</button>`;
  const doc = new Document(`<div id="weeklyCarousel"><button class="selected-slide" id="carousel-${search.input.departDate}"></button></div>
    <span class="result-count">1 result</span><h2 role="alert" hidden>No flights found</h2>
    <div class="${award ? "flight-row" : "slice-details"}">
      <div class="origin"><span class="city-code">DFW</span><span class="${mode}">5:00 AM</span></div>
      <div class="destination"><span class="city-code">ORD</span><span class="${mode}">7:30 AM</span></div>
      <div hidden><span class="flight-number">AA 5678</span><span class="transportation-type"><i class="bus"></i></span></div>
      <span class="flight-number">AA 1234</span><span class="transportation-type"><i class="plane"></i></span>
      <span class="duration">2h 30m</span><span class="stops">Nonstop</span>
      ${button(award ? "30K" : "$500", "Business")}${button(award ? "10K" : "$200", "Main")}</div>`);
  search.resultsDocument.querySelectorAll = doc.querySelectorAll.bind(doc);
  const p = page();
  p.globals.document = doc;
  const listed = await p.run("get_fare_options", {});
  assert.equal(listed.total_options, 2);
  const option = listed.options[1];
  assert.deepEqual(option.flight_numbers, ["AA 1234"]);
  assert.deepEqual(option.transport_types, ["flight"]);
  const preview = () => p.run("prepare_itinerary", { option_id: option.option_id });
  assert.deepEqual((await preview()).option, option);

  const notice = doc.querySelector("h2");
  notice.removeAttribute("hidden");
  assert.equal((await p.run("get_fare_options", {})).status, "loading");
  assert.equal((await preview()).status, "loading");
  let waits = 0;
  search.globals.waitMs = async () => { assert.equal(++waits, 1); notice.setAttribute("hidden", ""); };
  const result = await search.def.execute(search.input);
  assert.equal(waits, 1);
  assert.equal(result.status, "ok");
  const [flight] = plain(result.flights);
  assert.deepEqual(flight.flightNumbers, option.flight_numbers);
  assert.deepEqual(flight.transportTypes, option.transport_types);
  assert.equal(flight.price.amount ?? flight.price.miles, option.amount);
  assert.equal(flight.price.fareLabel ?? flight.price.fare_label, option.fare_label);
  assert.equal(flight.price.tax_amount ?? null, option.tax_amount);
});

for (const award of [false, true]) for (const [duration, label, stops, minutes] of [
  ["3h 34m", '<span class="nonstop">Nonstop</span>', 0, 214],
  ["5h 13m", '<button class="btn-link btn-stops">1 stop<span class="show-for-sr">, LAS, Las Vegas Harry Reid Intl</span></button>', 1, 313],
  ["", '<span class="nonstop">Nonstop</span>', 0, null],
]) test(`${award ? "award" : "cash"} matrix card: ${minutes ?? "missing duration"}, ${stops} stops across search, listing and preview`, async () => {
  const search = searchHarness(award);
  const doc = new Document(`<div id="weeklyCarousel"><button class="selected-slide" id="carousel-${search.input.departDate}"></button></div>
    <button id="btn-miles" aria-pressed="${award}">Miles</button><span class="result-count">1 result</span><div class="slice-details"><div class="matrix-flight-card">
      <div class="departure-time"><span class="time">7:30 AM</span></div><div class="arrival-time"><span class="time">9:04 AM</span></div>
      <div class="departure-airport-code"><span class="airport-code">DFW</span></div>
      <div class="duration-stops">${duration}<span class="bullet"></span><app-stops-tooltip>${label}</app-stops-tooltip>
        <span class="show-for-sr">Opens flight details for DFW to LAX</span></div>
      <div class="arrival-airport-code"><span class="airport-code">LAX</span></div>
      <span class="transportation-type"><i class="plane"></i></span><span class="flight-number">AA 1508</span></div>
      <button class="btn-flight"><span class="hidden-product-group">Main</span><span class="trip-type">One way from</span><span class="per-pax-amount">${award ? "10.5K" : "$119"}</span>
        ${award ? '<span class="per-pax-addon">+ $5.60</span>' : ''}
        <span class="a11y-drawer-button-text">The lowest fare in the Main fare list starts at $119 One way, per person.</span></button></div>`);
  search.resultsDocument.querySelectorAll = doc.querySelectorAll.bind(doc);
  search.input.destination = "LAX";
  const result = await search.def.execute(search.input);
  assert.equal(result.status, "ok", result.message);
  assert.ok(conforms(search.def.tool.outputSchema, result));
  const [flight] = result.flights;
  assert.deepEqual([flight.departureAirport, flight.arrivalAirport, flight.departureTime, flight.arrivalTime,
    flight.stops, flight.durationMinutes, flight.flightNumbers[0], flight.price.amount ?? flight.price.miles], ["DFW", "LAX", "07:30 AM", "09:04 AM", stops, minutes, "AA 1508", award ? 10500 : 119]);
  const p = page(); p.globals.document = doc;
  const listed = await p.run("get_fare_options", {});
  assert.equal(listed.status, "ok");
  const [option] = listed.options;
  assert.deepEqual([option.amount, option.fare_label, option.stops, option.duration_minutes], [award ? 10500 : 119, "Main", stops, minutes]);
  assert.equal(option.tax_amount, award ? 5.6 : null);
  assert.equal(option.price_is_from, true);
  const preview = await p.run("prepare_itinerary", { option_id: option.option_id });
  assert.equal(preview.status, "prepared");
  assert.deepEqual(preview.option, option);
});
