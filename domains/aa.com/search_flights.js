[
  {
    kind: "cdp",
    match: { url_patterns: ["https://aa.com/*", "https://*.aa.com/*"] },
    tool: {
      name: "search_flights",
      description:
        "Search American Airlines cash fares (default) or award miles plus displayed taxes (pay_with: miles) for 1–9 adults. Creates a search session but never selects a fare or reserves inventory. Returns up to 100 outbound options on the first results page, not a selected return itinerary. Prices are the lowest displayed per-person from-fares, with the website currency symbol and trip basis; never a guaranteed group total. Times are airport-local; transportTypes flags airline-marketed bus or train segments. American may include nearby airports: each row declares matchesRequestedAirports, and alternatives_only means no returned row matches both requested airports. May return blocked, timeout, or error rather than fabricate empty results. Invoke serially in a dedicated tab.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["origin", "destination", "departDate", "tripType"],
        properties: {
          origin: { type: "string", pattern: "^[A-Z]{3}$" },
          destination: { type: "string", pattern: "^[A-Z]{3}$" },
          departDate: {
            type: "string",
            format: "date",
            pattern: "^\\d{4}-\\d{2}-\\d{2}$",
          },
          returnDate: {
            type: "string",
            format: "date",
            pattern: "^\\d{4}-\\d{2}-\\d{2}$",
          },
          tripType: { type: "string", enum: ["roundTrip", "oneWay"] },
          passengers: { type: "integer", minimum: 1, maximum: 9, default: 1 },
          pay_with: { type: "string", enum: ["cash", "miles"], default: "cash" },
        },
        oneOf: [
          {
            properties: { tripType: { const: "roundTrip" } },
            required: ["returnDate"],
          },
          {
            properties: { tripType: { const: "oneWay" } },
            not: { required: ["returnDate"] },
          },
        ],
      },
      outputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "status",
          "resultsUrl",
          "resultCount",
          "totalResults",
          "exactMatchCount",
          "nearbyAirportCount",
          "flights",
          "message",
        ],
        properties: {
          status: {
            type: "string",
            enum: [
              "ok",
              "alternatives_only",
              "no_results",
              "blocked",
              "timeout",
              "error",
            ],
          },
          resultsUrl: { type: "string" },
          exactMatchCount: { type: "integer", minimum: 0 },
          nearbyAirportCount: { type: "integer", minimum: 0 },
          resultCount: {
            type: "integer",
            minimum: 0,
            description:
              "Number of flight objects returned; zero on failures does not mean no availability.",
          },
          totalResults: {
            type: ["integer", "null"],
            minimum: 0,
            description: "Website result count; null if not established.",
          },
          message: { type: "string" },
          flights: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "airline",
                "flightNumbers",
                "transportTypes",
                "operatingAirlines",
                "departureAirport",
                "arrivalAirport",
                "departureTime",
                "arrivalTime",
                "arrivalDayOffset",
                "durationMinutes",
                "stops",
                "matchesRequestedAirports",
                "price",
              ],
              properties: {
                transportTypes: {
                  type: "array",
                  minItems: 1,
                  items: {
                    type: "string",
                    enum: ["flight", "bus", "train", "unknown"],
                  },
                  description:
                    "Transport mode in flightNumbers order; bus and train are not aircraft flights.",
                },
                matchesRequestedAirports: {
                  type: "boolean",
                  description:
                    "True only when both row airports equal the requested IATA codes.",
                },
                airline: {
                  type: "string",
                  minLength: 1,
                  description:
                    "Marketing carrier IATA codes, joined with / for mixed carriers.",
                },
                flightNumbers: {
                  type: "array",
                  minItems: 1,
                  items: {
                    type: "string",
                    pattern: "^[A-Z0-9]{2} [0-9]{1,4}[A-Z]?$",
                  },
                },
                operatingAirlines: {
                  type: "array",
                  items: { type: "string", minLength: 1 },
                },
                departureAirport: { type: "string", pattern: "^[A-Z]{3}$" },
                arrivalAirport: { type: "string", pattern: "^[A-Z]{3}$" },
                departureTime: {
                  type: "string",
                  pattern: "^(0[1-9]|1[0-2]):[0-5][0-9] [AP]M$",
                },
                arrivalTime: {
                  type: "string",
                  pattern: "^(0[1-9]|1[0-2]):[0-5][0-9] [AP]M$",
                },
                arrivalDayOffset: { type: "integer", minimum: -1, maximum: 3 },
                durationMinutes: { type: ["integer", "null"], minimum: 1, description: "Null when American does not display a duration." },
                stops: { type: "integer", minimum: 0 },
                price: {
                  oneOf: [{
                    type: "object",
                    additionalProperties: false,
                    required: ["amount", "currencySymbol", "basis", "perPerson", "fareLabel"],
                    properties: {
                      amount: { type: "number", exclusiveMinimum: 0 },
                      currencySymbol: {
                        type: "string",
                        minLength: 1,
                        description: "Literal currency prefix shown by the site; $ is not asserted to be USD.",
                      },
                      basis: { type: "string", enum: ["roundTrip", "oneWay"] },
                      perPerson: { type: "boolean", const: true },
                      fareLabel: { type: "string", minLength: 1 },
                    },
                  }, {
                    type: "object", additionalProperties: false,
                    required: ["miles", "tax_amount", "currency_symbol", "basis", "per_person", "fare_label"],
                    properties: {
                      miles: { type: "integer", minimum: 1 },
                      tax_amount: { type: "number", minimum: 0 },
                      currency_symbol: { type: "string", minLength: 1 },
                      basis: { type: "string", enum: ["roundTrip", "oneWay"] },
                      per_person: { const: true, type: "boolean" },
                      fare_label: { type: "string", minLength: 1 }
                    }
                  }]
                },
              },
            },
          },
        },
      },
      annotations: { readOnlyHint: true },
    },
    execute: async (input, context) => {
      const started = Date.now(),
        deadline = started + 105000;
      const seconds = (cap) =>
        Math.max(0.1, Math.min(cap, (deadline - Date.now()) / 1000));
      const output = async (
        status,
        message,
        flights = [],
        totalResults = null,
        url,
      ) => ({
        status,
        resultsUrl: url ?? (await pageInfo()).url.split(/[?#]/)[0],
        resultCount: flights.length,
        totalResults,
        exactMatchCount: flights.filter((f) => f.matchesRequestedAirports)
          .length,
        nearbyAirportCount: flights.filter((f) => !f.matchesRequestedAirports)
          .length,
        flights,
        message,
      });
      const validDate = (s) =>
        typeof s === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(s) &&
        Number.isFinite(Date.parse(s)) &&
        new Date(s).toISOString().slice(0, 10) === s;
      const today = new Date().toISOString().slice(0, 10);
      const maxDate = new Date(Date.parse(today) + 331 * 86400000)
        .toISOString()
        .slice(0, 10);
      if (
        !input || typeof input !== "object" || Array.isArray(input) ||
        typeof input.origin !== "string" || typeof input.destination !== "string" ||
        Object.keys(input).some(
          (k) =>
            ![
              "origin",
              "destination",
              "departDate",
              "returnDate",
              "tripType",
              "passengers",
              "pay_with",
            ].includes(k),
        ) ||
        !/^[A-Z]{3}$/.test(input.origin) ||
        !/^[A-Z]{3}$/.test(input.destination) ||
        input.origin === input.destination ||
        !["oneWay", "roundTrip"].includes(input.tripType) ||
        (input.pay_with !== undefined && !["cash", "miles"].includes(input.pay_with)) ||
        !validDate(input.departDate) ||
        input.departDate < today ||
        input.departDate > maxDate ||
        !Number.isInteger(input.passengers ?? 1) ||
        (input.passengers ?? 1) < 1 ||
        (input.passengers ?? 1) > 9 ||
        (input.tripType === "roundTrip"
          ? !validDate(input.returnDate) ||
            input.returnDate < input.departDate ||
            input.returnDate > maxDate
          : input.returnDate !== undefined)
      )
        return output(
          "error",
          "Invalid input: distinct uppercase IATA airports, real dates from today through 331 days, ordered round-trip dates, no returnDate for one-way, and 1–9 adults required.",
        );
      if (context?.signal?.aborted) return output("error", "Cancelled before search interaction.");
      const date = (s) => `${s.slice(5, 7)}/${s.slice(8, 10)}/${s.slice(0, 4)}`;
      const state = (submitted = false) =>
        js(({ submitted, expected }) => {
          if (
            /Challenge Validation|Access Denied/i.test(document.title) ||
            document.querySelector('iframe[src*="challenge-assets"]')
          )
            return { kind: "blocked" };
          if (!submitted) return { kind: "waiting" };
          // @xwebmcp-inline lib/aa-results-state.js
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
          // @xwebmcp-end
          if (location.origin !== "https://www.aa.com" || location.pathname !== "/booking/choose-flights/1")
            return { kind: aaSearchNotice() === "error" ? "error" : "waiting" };
          const result = aaReadResults(expected);
          if (result.kind !== "results") return { kind: result.kind };
          if (!result.flights.length) return { kind: "waiting" };
          const basis = expected.tripType === "roundTrip" ? "round_trip" : "one_way";
          const flights = result.flights.map(({ fares, operating_airlines }) => {
            const options = fares.map(fare => fare.option);
            if (options.some(o => o.trip_type !== basis)) throw Error("Fare basis changed");
            const [best] = options.sort((a, b) => a.amount - b.amount || a.tax_amount - b.tax_amount);
            const price = result.award ? {
              miles: best.amount, tax_amount: best.tax_amount, currency_symbol: best.currency_symbol,
              basis: expected.tripType, per_person: true, fare_label: best.fare_label,
            } : {
              amount: best.amount, currencySymbol: best.currency_symbol,
              basis: expected.tripType, perPerson: true, fareLabel: best.fare_label,
            };
            return {
              airline: [...new Set(best.flight_numbers.map(n => n.split(" ")[0]))].join("/"),
              flightNumbers: best.flight_numbers, transportTypes: best.transport_types, operatingAirlines: operating_airlines,
              departureAirport: best.origin, arrivalAirport: best.destination,
              departureTime: best.departure_time, arrivalTime: best.arrival_time, arrivalDayOffset: best.arrival_day_offset,
              durationMinutes: best.duration_minutes, stops: best.stops, price,
              matchesRequestedAirports: best.origin === expected.origin && best.destination === expected.destination,
            };
          });
          return { kind: "results", total: result.total, flights, url: location.origin + location.pathname };
        }, { arg: { submitted, expected: input } });
      try {
        const searchReady = await js(() => {
          if (
            location.origin !== "https://www.aa.com" ||
            !["/", "/homePage.do"].includes(location.pathname)
          )
            return false;
          const form = document.querySelector("#reservationFlightSearchForm");
          if (
            !form ||
            form.action !== "https://www.aa.com/booking/find-flights"
          )
            return false;
          return [
            "[name=originAirport]",
            "[name=destinationAirport]",
            "[name=departDate]",
            "select[name=adultOrSeniorPassengerCount]",
            "input[type=submit][value=Search]",
          ].every((selector) =>
            [...form.querySelectorAll(selector)].some(
              (e) => e.getClientRects().length && !e.disabled,
            ),
          );
        });
        if (!searchReady) await gotoUrl("https://www.aa.com/homePage.do");
        if (
          !(await waitForElement(
            'input[name=originAirport], iframe[src*="challenge-assets"]',
            { timeoutSec: seconds(30) },
          ))
        ) {
          if ((await state()).kind === "blocked")
            return output(
              "blocked",
              "American denied access before the search form loaded. No availability conclusion was made.",
            );
          return output(
            "timeout",
            "Homepage flight form did not become available.",
          );
        }
        if ((await state()).kind === "blocked")
          return output(
            "blocked",
            "American requires human verification. No availability conclusion was made.",
          );
        if (!(await waitForLoad(seconds(20))))
          return output(
            "timeout",
            "Homepage did not finish loading before form interaction.",
          );
        const dismiss = (await accessibilitySnapshot()).nodes.find(
          (n) => n.role === "button" && n.name === "Dismiss",
        );
        if (dismiss)
          await click(
            { backendNodeId: dismiss.backendNodeId },
            { timeoutSec: seconds(5) },
          );
        // Signed-in members can get an expired-miles dialog ("Get your miles back") that covers
        // the form; "Remind me later" closes it without reactivating or buying anything.
        await js(() => {
          const later = [...document.querySelectorAll(".ui-dialog button")].find(
            (b) => b.getClientRects().length && b.textContent.trim() === "Remind me later",
          );
          if (later) later.click();
          return !!later;
        });
        await click(
          `label[for="flightSearchForm.tripType.${input.tripType}"]`,
          { timeoutSec: seconds(10) },
        );
        await fillInput("[name=originAirport]", input.origin, {
          timeoutSec: seconds(10),
        });
        await fillInput("[name=destinationAirport]", input.destination, {
          timeoutSec: seconds(10),
        });
        await fillInput("[name=departDate]", date(input.departDate), {
          timeoutSec: seconds(10),
        });
        if (input.tripType === "roundTrip")
          await fillInput("[name=returnDate]", date(input.returnDate), {
            timeoutSec: seconds(10),
          });
        await pressKey("Tab");
        await js(
          (p) => {
            const e = [
              ...document.querySelectorAll(
                "select[name=adultOrSeniorPassengerCount]",
              ),
            ].find((e) => e.getClientRects().length);
            if (!e) throw Error("Passenger selector missing");
            e.value = String(p);
            e.dispatchEvent(new Event("input", { bubbles: true }));
            e.dispatchEvent(new Event("change", { bubbles: true }));
            if (e.value !== String(p))
              throw Error("Passenger selection did not stick");
          },
          { arg: input.passengers ?? 1 },
        );
        const selectedTrip = await js(
          () => document.querySelector("[name=tripType]:checked")?.value,
        );
        if (selectedTrip !== input.tripType)
          await click(
            `label[for="flightSearchForm.tripType.${input.tripType}"]`,
            { timeoutSec: seconds(5) },
          );
        const values = await js(() => {
          const val = (n) =>
            [...document.querySelectorAll(`[name="${n}"]`)].find(
              (e) => e.getClientRects().length,
            )?.value;
          return {
            origin: val("originAirport"),
            destination: val("destinationAirport"),
            depart: val("departDate"),
            return: val("returnDate"),
            trip: document.querySelector("[name=tripType]:checked")?.value,
            miles: document.querySelector("[name=redeemMiles]")?.checked,
          };
        });
        if (
          values.origin !== input.origin ||
          values.destination !== input.destination ||
          values.depart !== date(input.departDate) ||
          values.trip !== input.tripType ||
          (input.tripType === "roundTrip" &&
            values.return !== date(input.returnDate))
        )
          return output(
            "error",
            "Form values did not match the requested search. Search was not submitted.",
          );
        const award = input.pay_with === "miles";
        if (award && values.miles == null)
          return output("error", "Award search is unavailable on this form. Search was not submitted.");
        if (Boolean(values.miles) !== award)
          await click('label[for="flightSearchForm.tripType.redeemMiles"]', {
            timeoutSec: seconds(5),
          });
        if (await js(() => document.querySelector('[name=redeemMiles]')?.checked === true) !== award)
          return output("error", "Payment mode did not match the requested search. Search was not submitted.");
        if (context?.signal?.aborted) return output("error", "Cancelled before search submission.");
        await click("input[type=submit][value=Search]", {
          timeoutSec: seconds(10),
        });
        let lastKind;
        while (Date.now() < deadline) {
          if (context?.signal?.aborted) return output("error", "Search observation cancelled; no flight was selected or reserved. Do not retry automatically.");
          const s = await state(true);
          lastKind = s.kind;
          if (s.kind === "blocked")
            return output(
              "blocked",
              "American requires human verification. No availability conclusion was made.",
            );
          if (s.kind === "no_results")
            return output(
              "no_results",
              "The website explicitly reported no flight results.",
              [],
              0,
            );
          if (s.kind === "results") {
            const parsed = s.flights;
            const exact = parsed.filter(
              (f) => f.matchesRequestedAirports,
            ).length;
            const scope =
              exact === 0
                ? `All ${parsed.length} returned options are nearby-airport alternatives for ${input.origin}–${input.destination}.`
                : exact < parsed.length
                  ? `${exact} exact ${input.origin}–${input.destination} options and ${parsed.length - exact} nearby-airport alternatives; inspect matchesRequestedAirports.`
                  : `All ${exact} rows match ${input.origin}–${input.destination}.`;
            const coverage = parsed.length < s.total ? ` Showing ${parsed.length} of ${s.total} results reported by American.` : "";
            return output(
              exact === 0 ? "alternatives_only" : "ok",
              `${scope}${coverage} Up to 100 first-page outbound options; airport-local times; lowest displayed per-person ${input.pay_with === "miles" ? "award miles plus taxes" : "from-fares"}. Round-trip fares do not specify a selected return flight. Currency symbol is preserved without guessing its ISO code.`,
              parsed,
              s.total,
              s.url,
            );
          }
          if (s.kind === "error")
            return output(
              "error",
              "The website reported a search error. Review the current page manually; no flight was selected or reserved.",
            );
          await waitMs(seconds(0.5) * 1000);
        }
        if (lastKind === "unconfirmed_date")
          return output("error", "Could not confirm the requested departure date on the results page; no fares were returned.");
        return output(
          "timeout",
          "Flight results did not become ready within 105 seconds; this is not a no-flights result.",
        );
      } catch (error) {
        // Only this tool's own failure reasons are passed on, never text from the site or the browser.
        const reason = String(error?.message ?? "").match(/^(?:Row [1-9]\d{0,5}: (?:missing time|unrecognized award format|unrecognized fare format|incomplete flight data)|Passenger (?:selector missing|selection did not stick))$/)?.[0];
        return output(
          Date.now() >= deadline ? "timeout" : "error",
          `The flight search could not be completed${reason ? ` (${reason})` : ""}. No flight was selected or reserved; the current page may require manual review.`,
        );
      }
    },
  },
]
