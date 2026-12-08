const aaText = (e) => (e?.textContent ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
const aaValidDate = (date) => /^20\d{2}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
// "$286" -> 286 with symbol "$"; award "16.1K" -> 16100 and "12,500" -> 12500 miles, computed from the digits so
// that no floating-point product decides whether a mileage is whole.
const aaAmount = (raw, miles, invalid = "Invalid fare amount") => {
  const m = miles ? raw.match(/^((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,3})?)\s*(K)?$/i) : raw.match(/^([\p{Sc}A-Z]{1,5})\s*((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?)$/u);
  if (!m) throw Error(invalid);
  let value;
  if (miles) {
    const [whole, fraction = ""] = m[1].replaceAll(",", "").split(".");
    if (fraction && !m[2]) throw Error(invalid);
    value = m[2] ? Number(whole) * 1000 + Number(fraction.padEnd(3, "0")) : Number(whole);
  } else value = Number(m[2].replaceAll(",", ""));
  if (!Number.isFinite(value) || value <= 0 || value > 100000000) throw Error(invalid);
  return { value, symbol: miles ? null : m[1].trim() };
};
const aaVisible = (e) => e.getClientRects().length > 0 && (e.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? true);
const aaSearchNotice = () => {
  let empty = false;
  for (const el of document.querySelectorAll("[role=alert],.error,.error-message,.message,.no-results h2")) {
    if (!aaVisible(el)) continue;
    const text = el.textContent.trim();
    if (!text) continue;
    if (/our system is having trouble|something went wrong|unable to process|invalid (?:airport|date)/i.test(text)) return "error";
    if (/no flights (are |were )?(available|found)|could(n.t| not) find (any )?flights|no results/i.test(text)) empty = true;
    else if (el.matches(".error,.error-message")) return "error";
  }
  return empty ? "empty" : null;
};
const aaReadResults = (expected) => {
  const notice = aaSearchNotice();
  if (notice === "error") return { kind: "error" };
  const loading = (root) => {
    const markers = root.querySelectorAll('agc-loading, app-loader-overlay, [aria-busy="true"], .loading-spinner, .busy-overlay');
    for (const marker of markers) {
      if (!aaVisible(marker)) continue;
      const { width, height } = marker.getBoundingClientRect();
      if (width > 0 && height > 0) return true;
    }
    return [...root.querySelectorAll("*")].some(e => e.shadowRoot && loading(e.shadowRoot));
  };
  if (document.readyState !== "complete" || loading(document)) return { kind: "loading" };
  const counts = [...document.querySelectorAll(".result-count")].filter(aaVisible).map(e => {
    const match = e.textContent.trim().match(/^(\d+|\d{1,3}(?:,\d{3})+)\s+results?$/i);
    return match ? Number(match[1].replaceAll(",", "")) : null;
  });
  const total = counts[0] ?? null;
  if (counts.some(n => n !== total)) return { kind: "loading" };
  const empty = total === 0 || notice === "empty";
  if (empty) {
    const prices = document.querySelectorAll(".flight-row .per-pax-amount, .slice-details .per-pax-amount");
    if (total > 0 || [...prices].some(e => aaVisible(e) && aaText(e) && !e.closest?.('button[disabled], button[aria-disabled="true"]'))) return { kind: "loading" };
  } else if (total === null) return { kind: "unknown_count" };
  const dates = [...document.querySelectorAll('#weeklyCarousel button.selected-slide[id^="carousel-"]')].filter(aaVisible);
  const selected = dates.length === 1 ? dates[0] : null;
  const departure_date = selected?.id.slice(9);
  if (!departure_date || !aaValidDate(departure_date) || (expected && departure_date !== expected.departDate)) return { kind: "unconfirmed_date" };
  if (empty) return { kind: "no_results" };
  const awardRows = [...document.querySelectorAll(".flight-row")].filter(aaVisible);
  const award = awardRows.length > 0 || [...document.querySelectorAll('#btn-miles[aria-pressed="true"]')].some(aaVisible);
  if (expected && award !== (expected.pay_with === "miles")) return { kind: "loading" };
  const rows = awardRows.length ? awardRows : [...document.querySelectorAll(".slice-details")].filter(aaVisible);
  if (!rows.length) return { kind: "missing_rows" };
  return { kind: "results", total, departure_date, award, selected, ...aaReadRows(rows, award, departure_date) };
};
const aaReadRows = (rows, award, departure_date) => {
  const flights = [];
  let remaining_rows = 0;
  for (const [row_index, row] of rows.entries()) {
    if (flights.length === 100) {
      remaining_rows = rows.length - row_index;
      break;
    }
    const displayed = (root, selector) => aaText([...root.querySelectorAll(selector)].find(aaVisible));
    const buttons = [...row.querySelectorAll("button.btn-flight").entries()]
      .filter(([, b]) => aaVisible(b) && !b.disabled && b.getAttribute("aria-disabled") !== "true")
      .map(([fare_index, button]) => ({ fare_index, button, raw: displayed(button, ".per-pax-amount") }))
      .filter(({ raw }) => raw);
    if (!buttons.length) continue;
    if (buttons.length > 6) throw Error("Unexpected number of fare tiers");
    const matrix = [...row.querySelectorAll(".matrix-flight-card")].some(aaVisible);
    const origin = displayed(row, matrix ? ".departure-airport-code .airport-code" : ".origin .city-code");
    const destination = displayed(row, matrix ? ".arrival-airport-code .airport-code" : ".destination .city-code");
    const flight_numbers = [...row.querySelectorAll(".flight-number")].filter(aaVisible).map(aaText);
    const time = (selector) => {
      const raw = displayed(row, selector), m = raw.match(/\b(\d{1,2}):([0-5]\d)\s*([AP]M)\b/);
      if (!m || +m[1] < 1 || +m[1] > 12) throw Error(`Row ${row_index + 1}: missing time`);
      const offset = Number(raw.match(/[+-]\d+/)?.[0] ?? 0);
      if (!Number.isInteger(offset) || offset < -1 || offset > 3) throw Error("Invalid day offset");
      return { value: `${m[1].padStart(2, "0")}:${m[2]} ${m[3]}`, offset };
    };
    const departure = time(matrix ? ".departure-time" : award ? ".origin .flt-times" : ".origin .time");
    const arrival = time(matrix ? ".arrival-time" : award ? ".destination .flt-times" : ".destination .time");
    const summary = matrix && [...row.querySelectorAll(".duration-stops")].find(aaVisible);
    const duration = summary ? [...summary.childNodes].filter(n => n.nodeType === 3).map(aaText).join(" ").trim() : displayed(row, ".duration");
    const hours = duration.match(/(\d+)h/), minutes = duration.match(/(\d+)m/);
    const duration_minutes = matrix && !duration ? null : Number(hours?.[1] ?? 0) * 60 + Number(minutes?.[1] ?? 0);
    const stopsText = summary ? displayed(summary, "app-stops-tooltip .nonstop, app-stops-tooltip .btn-stops") : displayed(row, ".stops");
    const stops = /^Nonstop\b/i.test(stopsText) ? 0 : Number(stopsText.match(/^(\d+)\s+stops?\b/i)?.[1] ?? NaN);
    const modes = [...row.querySelectorAll(".transportation-type")].filter(aaVisible).map(e => e.querySelector(".plane") ? "flight" : e.querySelector(".bus") ? "bus" : e.querySelector(".train") ? "train" : "unknown");
    const transport_types = award && !modes.length ? flight_numbers.map(() => "unknown") : modes;
    if (!/^[A-Z]{3}$/.test(origin) || !/^[A-Z]{3}$/.test(destination) || !flight_numbers.length || flight_numbers.length > 6 || flight_numbers.some(n => !/^[A-Z0-9]{2} [0-9]{1,4}[A-Z]?$/.test(n)) || transport_types.length !== flight_numbers.length || !Number.isInteger(stops) || stops < 0 || stops > 5 || (duration_minutes !== null && (duration_minutes < 1 || duration_minutes > 10000))) throw Error(`Row ${row_index + 1}: incomplete flight data`);
    const fares = [];
    for (const { fare_index, button, raw } of buttons) {
      const fare_label = aaText(button.querySelector(award && !matrix ? ".hidden-product-type" : ".hidden-product-group"));
      const basisText = aaText(button.querySelector(award ? ".trip-type" : ".a11y-drawer-button-text"));
      const trip_type = /Round trip/i.test(basisText) ? "round_trip" : /One way/i.test(basisText) ? "one_way" : null;
      if (!fare_label || fare_label.length > 80 || !trip_type || (!award && !/per person/i.test(basisText))) throw Error("Unrecognized fare basis");
      const parsed = aaAmount(raw, award, `Row ${row_index + 1}: unrecognized ${award ? "award" : "fare"} format`);
      const addon = award ? displayed(button, ".per-pax-addon").match(/^\+\s*([\p{Sc}A-Z]{1,5})\s*((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?)$/u) : null;
      if (award && !addon) throw Error("Missing award taxes");
      const tax_amount = addon ? Number(addon[2].replaceAll(",", "")) : null;
      if (tax_amount !== null && (!Number.isFinite(tax_amount) || tax_amount > 100000000)) throw Error("Invalid award taxes");
      const option = {
        departure_date, origin, destination, flight_numbers, transport_types,
        departure_time: departure.value, arrival_time: arrival.value, arrival_day_offset: arrival.offset,
        duration_minutes, stops, fare_label, trip_type, payment: award ? "miles" : "cash",
        amount: parsed.value, currency_symbol: award ? addon[1].trim() : parsed.symbol, tax_amount,
        per_person: true, price_is_from: !award || /\bfrom\b/i.test(basisText)
      };
      fares.push({ fare_index, option });
    }
    const operating_airlines = [...row.querySelectorAll(".operated-by")].filter(aaVisible).map(e => aaText(e).slice(0, 100)).filter(Boolean).slice(0, 6);
    flights.push({ row_index, fares, operating_airlines });
  }
  return { flights, remaining_rows };
};
