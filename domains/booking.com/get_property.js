(() => {
  const querySchema = {
    type: "object", additionalProperties: false,
    required: ["property_url", "check_in", "check_out", "adults", "children_ages", "currency", "max_rates", "sort"],
    properties: {
      property_url: { type: "string" }, check_in: { type: "string" }, check_out: { type: "string" }, adults: { type: "integer" },
      children_ages: { type: "array", items: { type: "integer" } }, currency: { type: "string" }, max_rates: { type: "integer" }, sort: { type: "string" }
    },
    description: "The normalized request that was sent."
  };
  const effectiveSchema = {
    type: "object", additionalProperties: false,
    required: ["check_in", "check_out", "nights", "adults", "children", "children_ages_confirmed", "rooms", "currency", "signed_in"],
    properties: {
      check_in: { type: "string" }, check_out: { type: "string" }, nights: { type: "integer", minimum: 1 },
      adults: { type: "integer" }, children: { type: "integer" },
      children_ages_confirmed: { type: "boolean", description: "True when the page's own room form listed the requested child ages; false when there are no children or the page showed only their number." },
      rooms: { type: "integer" },
      currency: { type: "string", description: "Currency of every price in rooms[]." },
      signed_in: { type: ["boolean", "null"], description: "Whether the browser session is signed in to Booking.com; null when the page shows neither state or conflicting state markers." }
    },
    description: "What the property page says it priced, read from the page, not echoed from the request."
  };
  const ratesLeftOutSchema = {
    type: "object", additionalProperties: false, required: ["party_too_large", "unreadable"],
    properties: {
      party_too_large: { type: "integer", minimum: 0, description: "Rate rows the page limits to fewer adults than the party, or to fewer guests when the party has no children (for example per-bed rates); their prices do not cover everyone. The site may allow selecting several such units, which this tool does not price." },
      unreadable: { type: "integer", minimum: 0, description: "Rate rows in a room, or with a price, the tool could not read." }
    }
  };
  const propertySchema = {
    type: "object", additionalProperties: false, required: ["property_id", "name", "property_url", "page_url", "address", "review", "review_categories", "popular_facilities", "check_in_time", "check_out_time", "house_rules", "house_rules_truncated"],
    properties: {
      property_id: { type: ["string", "null"], description: "Booking.com's numeric property id." },
      name: { type: "string" },
      property_url: { type: "string", format: "uri", description: "Canonical https://www.booking.com/hotel/<country>/<slug>.html URL without tracking parameters." },
      page_url: { type: "string", format: "uri", description: "The property page for these dates and party; open it in the tab before select_room." },
      address: { type: ["string", "null"] },
      review: {
        type: ["object", "null"], additionalProperties: false, required: ["score", "label", "count"],
        properties: { score: { type: "number" }, label: { type: ["string", "null"] }, count: { type: ["integer", "null"] } },
        description: "Guest review score out of 10 from the page header; null when the property has no reviews."
      },
      review_categories: { type: "array", items: { type: "object", additionalProperties: false, required: ["category", "score"], properties: { category: { type: "string" }, score: { type: "number" } } } },
      popular_facilities: { type: "array", items: { type: "string" } },
      check_in_time: { type: ["string", "null"], description: "The house-rules text, for example 'From 2:00 PM'." },
      check_out_time: { type: ["string", "null"] },
      house_rules: {
        type: ["array", "null"], maxItems: 20,
        items: {
          type: "object", additionalProperties: false, required: ["title", "lines"],
          properties: { title: { type: "string" }, lines: { type: "array", maxItems: 30, items: { type: "string" } } }
        },
        description: "Every house-rules section in page order, with its title as the page shows it (for example 'Pets', 'Accepted payment methods' or 'Cards accepted at this property', 'Children & Beds', 'Age restriction', 'Smoking', 'Parties', 'Quiet hours') and its text lines: card logos by name, and each crib or extra-bed row as one line ('4 - 12 years: Extra bed upon request, € 12.50 per child, per night', with '; ' between offers for the same ages). A section the property did not fill in is absent, not 'allowed'. Empty when the page has no house rules; null when it has a house-rules section the tool could not read, which says nothing about any rule."
      },
      house_rules_truncated: { type: "boolean", description: "True when house_rules leaves out sections or lines the page lists (more than 20 sections, more than 30 lines in a section, or about 20 KB of text); read the rest on the property page." }
    }
  };
  return [{
    kind: "page",
    match: { url_patterns: ["https://www.booking.com/*"] },
    tool: {
      name: "get_property",
      description: "Read one Booking.com property page for given dates and party: name, address, review score, popular facilities, check-in and check-out times, the house rules (pets, accepted payment methods and cash, children and extra beds, age restriction, smoking, parties, quiet hours, as the property lists them), and every room with each rate the site lists for the requested party (displayed price for the whole stay, cancellation, prepayment and meal terms, taxes and fees excluded from the price). Get property_url from search_stays. Requires explicit check_in, check_out, adults and currency, for one room. currency must be the currency the site is already showing (its header currency picker): the tool never changes the site's currency and fails with currency_mismatch, naming what the site shows, when they differ. The output echoes the effective dates, guests and currency the page applied and a price_basis, and a page that did not apply them as asked is an error. Rates the page limits to fewer adults than the party are left out, because their prices do not cover the whole party (rates_left_out counts them); when every rate is like that the status is no_rate_for_party. With children, a rate with places for the adults but not for every child is kept, marked fits_party false and ranked after the rates that fit, before max_rates applies. A rate marked as a members-only price needs signing in: price.total then includes a member discount (member_discount) that a signed-out visitor is not given. Read-only: it never selects a room or rate, saves to a list, reserves or opens checkout, and changes no browser or account setting; Booking.com records the page view. Listing a rate is not a hold or a guarantee, and prices can differ by session (member discounts when signed in). Run it on any https://www.booking.com page in an English-language session and do not navigate the tab while it runs. Dates the property cannot offer give status no_availability, and so can dates beyond the site's bookable window; for such dates the page may also apply the party the session last searched, which is reported as search_not_applied.",
      inputSchema: {
        type: "object", additionalProperties: false,
        required: ["property_url", "check_in", "check_out", "adults", "currency"],
        properties: {
          property_url: { type: "string", maxLength: 300, description: "A Booking.com property page URL, https://www.booking.com/hotel/<country>/<slug>.html as returned by search_stays. Query parameters are ignored." },
          check_in: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Check-in date, YYYY-MM-DD. Not earlier than yesterday (UTC); the site only accepts dates within its bookable window (observed to end about 16 months ahead)." },
          check_out: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Check-out date, YYYY-MM-DD, after check_in, at most 30 nights later." },
          adults: { type: "integer", minimum: 1, maximum: 30, description: "Number of adults in the single room priced." },
          children_ages: { type: "array", maxItems: 10, items: { type: "integer", minimum: 0, maximum: 17 }, description: "Age of each child at check-out, 0 to 17. Omit or leave empty for no children." },
          currency: { type: "string", pattern: "^[A-Z]{3}$", description: "ISO 4217 code of the currency the site is currently showing, for example USD. All prices in the output are in this currency. If the site shows another currency the call fails with currency_mismatch and says which." },
          max_rates: { type: "integer", minimum: 1, maximum: 40, default: 20, description: "Maximum rate rows to return across all rooms, after sorting." },
          sort: { type: "string", enum: ["page_order", "price_low_to_high"], default: "page_order", description: "Choose the first rates or the lowest readable displayed totals; either way rates marked fits_party false come after the others. Rooms remain grouped; comparison_rank gives the global order. Excluded fees are not added, and member previews are not ordinary public prices." }
        }
      },
      outputSchema: {
        type: "object",
        oneOf: [
          {
            type: "object", additionalProperties: false,
            required: ["status", "observed_at", "query", "effective", "price_basis", "property", "rates_total", "rates_returned", "truncated", "rates_left_out", "warnings", "rooms"],
            properties: {
              status: { const: "ok" },
              observed_at: { type: "string", description: "ISO timestamp of the read; rates and availability change constantly." },
              query: querySchema,
              effective: effectiveSchema,
              price_basis: {
                type: "object", additionalProperties: false, required: ["scope", "nights", "adults", "children", "currency", "taxes_and_fees"],
                properties: {
                  scope: { const: "stay_total", description: "Displayed total for every night in the one room priced for the requested party; child charges are not independently confirmed. See excluded fees and warnings." },
                  nights: { type: "integer" }, adults: { type: "integer" }, children: { type: "integer" }, currency: { type: "string" },
                  taxes_and_fees: { const: "excluded_as_listed_per_rate", description: "The displayed total excludes the taxes and fees each rate lists in taxes_and_fees_excluded; those charges can be in another currency. A null there means the page listed none in a form the tool reads, not that none apply." }
                }
              },
              property: propertySchema,
              rates_total: { type: "integer", minimum: 1, description: "Readable rates the page lists for this party, before max_rates." },
              rates_returned: { type: "integer", minimum: 1 },
              truncated: { type: "boolean", description: "True when more rates existed than max_rates." },
              rates_left_out: ratesLeftOutSchema,
              warnings: { type: "array", items: { type: "string" } },
              rooms: {
                type: "array", minItems: 1,
                items: {
                  type: "object", additionalProperties: false, required: ["room_id", "name", "beds", "size", "highlights", "units_left", "rates"],
                  properties: {
                    room_id: { type: ["string", "null"] },
                    name: { type: "string" },
                    beds: { type: ["string", "null"] },
                    size: { type: ["string", "null"], description: "Floor area as the page states it, for example '441 feet²'." },
                    highlights: { type: "array", items: { type: "string" }, description: "The room's listed features, at most 12." },
                    units_left: { type: ["integer", "null"], description: "The page's 'We have N left'." },
                    rates: {
                      type: "array", minItems: 1,
                      items: {
                        type: "object", additionalProperties: false,
                        required: ["rate_id", "comparison_rank", "partner_offer", "max_guests", "max_adults", "max_children", "fits_party", "price", "cancellation", "free_cancellation", "non_refundable", "prepayment", "meal_plan", "member_discount"],
                        properties: {
                          rate_id: { type: ["string", "null"], description: "The row's data-block-id, for select_room on the same dated property page; null when the row has none." },
                          partner_offer: { type: "boolean", description: "A Partner Offer, sold through a partner company: its price, cancellation terms and availability can change at checkout (get_checkout_step shows the final ones)." },
                          comparison_rank: { type: "integer", minimum: 1, description: "Global rank across returned rooms, under query.sort, with fits_party false after the others; equal prices keep page order." },
                          max_guests: { type: ["integer", "null"], description: "The page's 'Max. people' for this rate (shown when the search has no children)." },
                          max_adults: { type: ["integer", "null"], description: "The adults this rate is for: the page's 'Max adults', or the adults in its 'Guests:' line." },
                          max_children: { type: ["integer", "null"], description: "The children this rate is for: the page's 'Max children', or the children in its 'Guests:' line; 0 when the page lists adults only; null when it lists no capacity or only a total ('Max. people')." },
                          fits_party: { type: ["boolean", "null"], description: "True when the rate's listed places hold every adult and child; false when they hold the adults but not every child (Booking.com may accept a baby in a crib, but for an older child its checkout says the selection cannot hold the party, which get_checkout_step reports as party_warning); null when the page lists no capacity." },
                          price: {
                            type: "object", additionalProperties: false, required: ["total", "original_total", "per_night_average", "total_before_taxes", "taxes_and_fees_excluded", "total_text"],
                            properties: {
                              total: { type: ["number", "null"], description: "Displayed price for the whole stay in effective.currency (the discounted price when original_total is set); null when the text could not be read as a number." },
                              original_total: { type: ["number", "null"], description: "Struck-through price before a deal or discount." },
                              per_night_average: { type: ["number", "null"], description: "The page's average per night; the site rounds it." },
                              total_before_taxes: { type: ["number", "null"], description: "The unrounded total the page's price breakdown shows." },
                              taxes_and_fees_excluded: { type: ["string", "null"], description: "The page's own text for the charges not in the price, for example '6 % VAT, € 4 City tax per person per night'; charges can be in another currency." },
                              total_text: { type: "string", description: "The total exactly as the page shows it." }
                            }
                          },
                          cancellation: { type: ["string", "null"], description: "The page's cancellation line, for example 'Free cancellation before October 27, 2026'." },
                          free_cancellation: { type: "boolean" },
                          non_refundable: { type: "boolean" },
                          prepayment: { type: ["string", "null"], description: "For example 'Pay the property before arrival'." },
                          meal_plan: { type: ["string", "null"], description: "The page's meal line, for example 'Wonderful breakfast included' or 'Wonderful breakfast $16'." },
                          member_discount: {
                            type: ["object", "null"], additionalProperties: false, required: ["amount", "requires_sign_in"],
                            properties: {
                              amount: { type: ["number", "null"], description: "The member (Genius) discount inside price.total, in effective.currency." },
                              requires_sign_in: { type: "boolean", description: "True when the page marks the price 'Sign in for this members-only price': price.total includes a discount a signed-out visitor is not given, so the price without it is higher by about amount." }
                            },
                            description: "Null when the rate's price has no member discount."
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          {
            type: "object", additionalProperties: false,
            required: ["status", "observed_at", "query", "effective", "property", "message"],
            properties: {
              status: { const: "no_availability" }, observed_at: { type: "string" }, query: querySchema, effective: effectiveSchema, property: propertySchema,
              message: { type: "string" }
            }
          },
          {
            type: "object", additionalProperties: false,
            required: ["status", "observed_at", "query", "effective", "property", "rates_left_out", "message"],
            properties: {
              status: { const: "no_rate_for_party" }, observed_at: { type: "string" }, query: querySchema, effective: effectiveSchema, property: propertySchema,
              rates_left_out: ratesLeftOutSchema, message: { type: "string" }
            }
          },
          {
            type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
            properties: {
              status: { const: "error" },
              error_kind: { enum: ["invalid_input", "wrong_page", "unsupported_language", "challenge", "gated", "rate_limited", "property_not_found", "search_not_accepted", "search_not_applied", "currency_mismatch", "site_changed", "site_error", "canceled"] },
              error_message: { type: "string", minLength: 1 }
            }
          }
        ]
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
    },
    execute: async (input, context = {}) => {
      const ORIGIN = "https://www.booking.com";
      const dayMs = 86400000;
      const fail = (kind, message) => ({ status: "error", error_kind: kind, error_message: message });
      const allowed = ["property_url", "check_in", "check_out", "adults", "children_ages", "currency", "max_rates", "sort"];

      const isPlainObject = value => value && typeof value === "object" && !Array.isArray(value);
      const isRealDate = value => {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const isoDate = value + "T00:00:00Z";
        return Number.isFinite(Date.parse(isoDate)) && new Date(isoDate).toISOString().slice(0, 10) === value;
      };
      const parsePropertyPath = propertyUrl => {
        try {
          if (typeof propertyUrl !== "string" || propertyUrl.length > 300) return null;
          const parsedUrl = new URL(propertyUrl);
          const match = /^\/hotel\/([a-z]{2})\/([A-Za-z0-9_-]+)(?:\.[a-z]{2}(?:-[a-z]{2})?)?\.html$/.exec(parsedUrl.pathname);
          const isCanonicalBookingUrl =
            parsedUrl.protocol === "https:" &&
            parsedUrl.hostname === "www.booking.com" &&
            !parsedUrl.port &&
            !parsedUrl.username &&
            !parsedUrl.password;
          if (!isCanonicalBookingUrl || !match) return null;
          return "/hotel/" + match[1] + "/" + match[2] + ".html";
        } catch {
          return null;
        }
      };
      const normalizeText = value => (value || "").replace(/\s+/g, " ").trim();
      const rawText = element => element ? normalizeText(element.textContent) : "";
      const text = element => rawText(element).slice(0, 300);
      const getByTestId = (root, testId) => root.querySelector("[data-testid=\"" + testId + "\"]");
      const parseAmount = value => {
        const token = /[\d][\d,.']*/.exec(value || "");
        if (!token) return null;
        const normalizedToken = token[0];
        const isSimpleNumber = /^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(normalizedToken);
        const amount = isSimpleNumber ? Number(normalizedToken.replace(/,/g, "")) : NaN;
        return Number.isFinite(amount) ? amount : null;
      };
      const readConfigValue = (html, pattern) => (pattern.exec(html) || [])[1] ?? null;
      const currencyCodes = new Set(Intl.supportedValuesOf("currency"));
      const currencyMarkers = [
        [/\bUS\$/, ["USD"]],
        [/\b(?:CA\$|C\$)/, ["CAD"]],
        [/\b(?:AU\$|A\$)/, ["AUD"]],
        [/\bNZ\$/, ["NZD"]],
        [/\bHK\$/, ["HKD"]],
        [/\b(?:SG\$|S\$)/, ["SGD"]],
        [/\bNT\$/, ["TWD"]],
        [/€/, ["EUR"]],
        [/£/, ["GBP"]],
        [/¥/, ["JPY", "CNY"]],
        [/₹/, ["INR"]]
      ];
      const hasDifferentCurrency = (value, expectedCurrency) => {
        const namedCurrencies = (value.match(/(?<![A-Z])[A-Z]{3}(?![A-Z])/g) || [])
          .some(code => currencyCodes.has(code) && code !== expectedCurrency);
        const symbolCurrency = currencyMarkers
          .some(([pattern, currencies]) => pattern.test(value) && !currencies.includes(expectedCurrency));
        return namedCurrencies || symbolCurrency;
      };
      const readOccupancyCounts = occupancyText => ({
        adults: Number((/(\d+)\s+adults?/i.exec(occupancyText) || [])[1]),
        children: Number((/(\d+)\s+child(?:ren)?/i.exec(occupancyText) || [])[1] || 0),
        rooms: Number((/(\d+)\s+rooms?/i.exec(occupancyText) || [])[1])
      });
      const parseInteger = (pattern, source) => {
        const match = pattern.exec(source);
        return match ? Number(match[1]) : null;
      };
      const truncateRuleLine = value => value.length > 600 ? value.slice(0, 599) + "…" : value;
      const getElementDepth = element => {
        let depth = 0;
        for (let current = element; current; current = current.parentNode) depth++;
        return depth;
      };
      const normalizeRateId = blockId => {
        if (!blockId) return null;
        const isExpectedShape = /^[A-Za-z0-9]+(?:_[A-Za-z0-9]+){0,9}$/.test(blockId);
        return isExpectedShape && blockId.length <= 120 ? blockId : null;
      };

      const validationError = !isPlainObject(input) || Object.keys(input).some(key => !allowed.includes(key));
      if (validationError) {
        return fail("invalid_input", "Unknown or missing input; allowed fields are " + allowed.join(", ") + ".");
      }

      const propertyPath = parsePropertyPath(input.property_url);
      if (!propertyPath) {
        return fail("invalid_input", "property_url must be a https://www.booking.com/hotel/<country>/<slug>.html URL of at most 300 characters, as returned by search_stays.");
      }
      if (!isRealDate(input.check_in)) return fail("invalid_input", "check_in must be a real calendar date, YYYY-MM-DD.");
      if (!isRealDate(input.check_out)) return fail("invalid_input", "check_out must be a real calendar date, YYYY-MM-DD.");

      const checkInMs = Date.parse(input.check_in);
      const checkOutMs = Date.parse(input.check_out);
      const nights = Math.round((checkOutMs - checkInMs) / dayMs);
      const todayUtcStart = Math.floor(Date.now() / dayMs) * dayMs;
      if (checkInMs < todayUtcStart - dayMs) {
        return fail(
          "invalid_input",
          "check_in " + input.check_in + " is in the past; today is " + new Date().toISOString().slice(0, 10) + " (UTC)."
        );
      }
      if (nights < 1) return fail("invalid_input", "check_out must be after check_in.");
      if (nights > 30) return fail("invalid_input", "The stay may be at most 30 nights.");
      if (!Number.isInteger(input.adults) || input.adults < 1 || input.adults > 30) {
        return fail("invalid_input", "adults must be an integer from 1 to 30.");
      }

      const ages = input.children_ages === undefined ? [] : input.children_ages;
      const invalidChildren = !Array.isArray(ages) || ages.length > 10 || ages.some(age => !Number.isInteger(age) || age < 0 || age > 17);
      if (invalidChildren) {
        return fail("invalid_input", "children_ages must be at most 10 integers from 0 to 17.");
      }
      if (typeof input.currency !== "string" || !/^[A-Z]{3}$/.test(input.currency)) {
        return fail("invalid_input", "currency must be a three-letter uppercase ISO 4217 code such as USD.");
      }

      const maxRates = input.max_rates === undefined ? 20 : input.max_rates;
      if (!Number.isInteger(maxRates) || maxRates < 1 || maxRates > 40) {
        return fail("invalid_input", "max_rates must be an integer from 1 to 40.");
      }

      const sort = input.sort === undefined ? "page_order" : input.sort;
      if (!["page_order", "price_low_to_high"].includes(sort)) {
        return fail("invalid_input", "sort must be page_order or price_low_to_high.");
      }
      if (context.signal?.aborted) return fail("canceled", "The read was canceled before any request.");
      if (window.location.origin !== ORIGIN) {
        return fail("wrong_page", "Open any https://www.booking.com page first; this tool reads the property page from that page.");
      }
      if (!/^en(-|$)/i.test(document.documentElement.getAttribute("lang") || "")) {
        return fail("unsupported_language", "This tool reads English labels; switch the Booking.com page language to English first.");
      }

      const query = {
        property_url: ORIGIN + propertyPath,
        check_in: input.check_in,
        check_out: input.check_out,
        adults: input.adults,
        children_ages: ages,
        currency: input.currency,
        max_rates: maxRates,
        sort
      };
      const params = new URLSearchParams({
        checkin: query.check_in,
        checkout: query.check_out,
        group_adults: String(query.adults),
        no_rooms: "1",
        group_children: String(ages.length)
      });
      for (const age of ages) params.append("age", String(age));
      const observedAt = new Date().toISOString();

      const findPropertyJsonLd = doc => {
        for (const script of doc.querySelectorAll("script[type=\"application/ld+json\"]")) {
          try {
            const parsed = JSON.parse(script.textContent);
            if (parsed && parsed.name) return parsed;
          } catch {
            // Ignore non-property JSON-LD blobs.
          }
        }
        return null;
      };
      const readVisibleTime = (rulesText, label) => {
        const pattern = new RegExp(
          label +
            "\\s*((?:From|Until|Between)\\s+\\d{1,2}(?::\\d{2})?\\s*(?:[AP]M)?(?:\\s*(?:-|to|\\u2013)\\s*\\d{1,2}(?::\\d{2})?\\s*(?:[AP]M)?)?)",
          "i"
        );
        return (pattern.exec(rulesText) || [])[1] ?? null;
      };
      const summarizeRuleOffers = children => children
        .slice(1)
        .map(offer => collectRuleLines(offer, []).join(", "))
        .join("; ");
      const collectRuleLines = (element, lines) => {
        if (lines.length > 30 || element.getAttribute("aria-hidden") === "true") return lines;
        if (element.tagName === "IMG") {
          const altText = normalizeText(element.getAttribute("alt") || "").slice(0, 300);
          if (altText) lines.push(altText);
          return lines;
        }

        const children = [...element.children];
        const looksLikeAgeBand =
          children.length >= 2 &&
          /^\d+\s*(?:[-\u2013]\s*\d+|\+)?\s*years?(?:\s+old)?$/i.test(text(children[0]));
        if (looksLikeAgeBand) {
          const offerSummary = summarizeRuleOffers(children);
          lines.push(truncateRuleLine(text(children[0]) + ": " + offerSummary));
          return lines;
        }

        const hasOwnTextNode = [...element.childNodes]
          .some(node => node.nodeType === 3 && node.textContent.trim());
        if (!children.length || hasOwnTextNode) {
          const line = truncateRuleLine(rawText(element));
          if (line) lines.push(line);
          return lines;
        }

        for (const child of children) collectRuleLines(child, lines);
        return lines;
      };
      const readHouseRules = doc => {
        const rulesWrapper = getByTestId(doc, "HouseRules-wrapper");
        if (!rulesWrapper) {
          return {
            rulesWrapper: null,
            houseRules: [],
            rulesRead: false,
            rulesTruncated: false,
            rulesText: ""
          };
        }

        const rulesText = rawText(rulesWrapper);
        const rulesContent = rulesWrapper.querySelector("[data-testid=\"property-section--content\"]");
        const separators = [...(rulesContent?.querySelectorAll("hr") || [])];
        const shallowestSeparator = separators.reduce((topmost, separator) => {
          if (!topmost || getElementDepth(separator) < getElementDepth(topmost)) return separator;
          return topmost;
        }, null);
        const ruleRows = [...(shallowestSeparator?.parentNode.children || [])]
          .filter(row => row.tagName === "DIV" && row.children.length >= 2 && text(row.children[0]));

        const houseRules = [];
        let rulesTruncated = false;
        let totalRuleBytes = 0;
        for (const row of ruleRows) {
          const lines = collectRuleLines(row.children[1], []);
          const rule = { title: text(row.children[0]), lines: lines.slice(0, 30) };
          totalRuleBytes += new TextEncoder().encode(JSON.stringify(rule)).length;
          if (houseRules.length === 20 || totalRuleBytes > 20000) {
            rulesTruncated = true;
            break;
          }
          if (lines.length > 30) rulesTruncated = true;
          houseRules.push(rule);
        }

        const rulesRead = houseRules.length > 0 && ruleRows.some(
          row => /^Check-(?:in|out)$/i.test(text(row.children[0]))
        );
        return { rulesWrapper, houseRules, rulesRead, rulesTruncated, rulesText };
      };
      const readCapacity = row => {
        const occupancyText = text(row.querySelector(".hprt-table-cell-occupancy"));
        const sleepsText = text(row.querySelector(".hprt-conditions-sleeps"));
        const guestsText = /^Guests?:/i.test(sleepsText) ? sleepsText : "";
        const adultsFromOccupancy = parseInteger(/Max\.? adults?:\s*(\d+)/i, occupancyText);
        const adultsFromGuests = parseInteger(/(\d+)\s+adults?\b/i, guestsText);
        const childrenFromOccupancy = parseInteger(/Max\.? child(?:ren)?:\s*(\d+)/i, occupancyText);
        const childrenFromGuests = parseInteger(/(\d+)\s+child(?:ren)?\b/i, guestsText);
        const peopleFromOccupancy = parseInteger(/Max\.? people:\s*(\d+)/i, occupancyText);
        const peopleFromGuests = parseInteger(/(\d+)\s+(?:people|guests)\b/i, guestsText);
        const people = peopleFromOccupancy ?? peopleFromGuests ?? (/Only for 1 guest/i.test(occupancyText) ? 1 : null);
        const adults = adultsFromOccupancy ?? adultsFromGuests;
        const children = adults === null ? (childrenFromOccupancy ?? childrenFromGuests) : (childrenFromOccupancy ?? childrenFromGuests ?? 0);
        return { people, adults, children };
      };
      const partySize = query.adults + ages.length;
      const holdsRequestedAdults = capacity => {
        const adultsTooMany = capacity.adults !== null && capacity.adults < query.adults;
        const peopleTooFew = capacity.people !== null && capacity.people < query.adults;
        return !(adultsTooMany || peopleTooFew);
      };
      const fitsRequestedParty = capacity => {
        const peopleTooFew = capacity.people !== null && capacity.people < partySize;
        const adultsAndChildrenTooFew =
          capacity.adults !== null &&
          capacity.adults + capacity.children < partySize;
        return !(peopleTooFew || adultsAndChildrenTooFew);
      };
      const readPolicyTitle = (conditionsCell, policyId) => {
        const selector = "[data-testid=\"" + policyId + "\"] [data-testid=\"policy-title\"]";
        return text(conditionsCell && conditionsCell.querySelector(selector)) || null;
      };
      const readMealPlan = conditionsCell => {
        if (!conditionsCell) return null;
        const mealItems = [...conditionsCell.querySelectorAll("ul.hprt-conditions-bui li")].map(text);
        return mealItems.find(line => {
          const isMealLine = /breakfast|lunch|dinner|meal|half board|full board|all-inclusive/i.test(line);
          return isMealLine && !/genius/i.test(line);
        }) || null;
      };
      const readExcludedFees = row => {
        const excludedFees = row.querySelector(".js-us-excluded-fees");
        const underPrice = row.querySelector(".prd-taxes-and-fees-under-price");
        const underPriceText = text(underPrice);
        if (excludedFees) return text(excludedFees).replace(/^Excluded:\s*/i, "");
        if (underPrice && /^\+/.test(underPriceText)) return underPriceText.replace(/^\+\s*/, "");
        return "";
      };
      const readRoomHeader = headerCell => {
        const roomLink = headerCell.querySelector("a[data-room-id], a.hprt-roomtype-link");
        if (!roomLink || !text(roomLink)) return null;

        const listItems = [...headerCell.querySelectorAll("[role=\"listitem\"]")]
          .map(text)
          .filter(Boolean);
        const roomId = roomLink.getAttribute("data-room-id") || "";
        return {
          room_id: /^\d{1,20}$/.test(roomId) ? roomId : null,
          name: text(roomLink),
          beds: [...headerCell.querySelectorAll("ul li")].map(text).filter(Boolean).join("; ") || null,
          size: listItems.find(item => /\d\s*(?:feet²|ft²|m²|sq)/i.test(item)) ?? null,
          highlights: listItems.slice(0, 12),
          units_left: Number((/We have (\d+) left/i.exec(text(headerCell)) || [])[1]) || null,
          rates: []
        };
      };
      const readRatePricing = (priceBlock, totalText, breakdownLines) => {
        const totalBeforeTaxesIndex = breakdownLines.indexOf("Total before taxes");
        const memberDiscountIndex = breakdownLines.indexOf("Genius discount");
        const monetaryTexts = [
          totalText,
          text(priceBlock.querySelector(".bui-price-display__original")),
          text(priceBlock.querySelector(".js-average-per-night-price")),
          totalBeforeTaxesIndex >= 0 ? breakdownLines[totalBeforeTaxesIndex + 1] || "" : "",
          memberDiscountIndex >= 0 ? breakdownLines[memberDiscountIndex + 1] || "" : ""
        ];
        if (monetaryTexts.some(value => hasDifferentCurrency(value, query.currency))) {
          return {
            error: fail(
              "currency_mismatch",
              "A rate explicitly names a currency different from the requested currency; no price was converted or setting changed."
            )
          };
        }

        return {
          error: null,
          totalBeforeTaxesIndex,
          memberDiscountIndex,
          total: parseAmount(totalText),
          originalTotal: parseAmount(text(priceBlock.querySelector(".bui-price-display__original"))),
          perNightAverage: parseAmount(text(priceBlock.querySelector(".js-average-per-night-price")))
        };
      };
      const readRate = row => {
        const priceBlock = row.querySelector(".hprt-price-block");
        if (!priceBlock) return { error: null, unreadableRow: true };

        const totalElement = priceBlock.querySelector(".bui-price-display__value");
        const totalValueElement = totalElement?.querySelector("span") || totalElement;
        const totalText = text(totalValueElement);
        if (!totalText) return { error: null, unreadableRow: true };

        const capacity = readCapacity(row);
        if (!holdsRequestedAdults(capacity)) return { capacity, skippedForPartyTooLarge: true };

        const breakdownLines = [...priceBlock.querySelectorAll(".prco-pop-breakdown-element")]
          .map(text)
          .filter(Boolean);
        const pricing = readRatePricing(priceBlock, totalText, breakdownLines);
        if (pricing.error) return { error: pricing.error };

        const requiresSignIn =
          !!priceBlock.querySelector(".prd-genius-preview-rate-inline") ||
          /members-only price/i.test(rawText(priceBlock));
        const excludedFees = readExcludedFees(row);
        const underPrice = row.querySelector(".prd-taxes-and-fees-under-price");
        const includesTaxText = underPrice && /^Includes\b.*\btax/i.test(text(underPrice));
        const conditionsCell = row.querySelector(".hprt-table-cell-conditions");
        const cancellation = readPolicyTitle(conditionsCell, "cancellation-policy");
        const partnerOffer = row.classList.contains("tpi_table__row") || /\bPartner Offer\b/.test(rawText(conditionsCell));
        const capacityKnown = capacity.people !== null || capacity.adults !== null;

        return {
          unreadableRow: false,
          skippedForPartyTooLarge: false,
          capacity,
          capacityKnown,
          requiresSignIn,
          missingTaxes: !excludedFees && !includesTaxText,
          unreadablePrice: pricing.total === null,
          partnerOffer,
          rate: {
            rate_id: normalizeRateId(row.getAttribute("data-block-id")),
            comparison_rank: 0,
            partner_offer: partnerOffer,
            max_guests: capacity.people,
            max_adults: capacity.adults,
            max_children: capacity.children,
            fits_party: capacityKnown ? fitsRequestedParty(capacity) : null,
            price: {
              total: pricing.total,
              original_total: pricing.originalTotal,
              per_night_average: pricing.perNightAverage,
              total_before_taxes: pricing.totalBeforeTaxesIndex >= 0
                ? parseAmount(breakdownLines[pricing.totalBeforeTaxesIndex + 1])
                : null,
              taxes_and_fees_excluded: excludedFees || null,
              total_text: totalText
            },
            cancellation,
            free_cancellation: /free cancellation/i.test(cancellation || ""),
            non_refundable: /non-refundable/i.test(cancellation || ""),
            prepayment: readPolicyTitle(conditionsCell, "prepayment-policy"),
            meal_plan: readMealPlan(conditionsCell),
            member_discount: pricing.memberDiscountIndex >= 0 || requiresSignIn
              ? {
                  amount: pricing.memberDiscountIndex >= 0
                    ? parseAmount(breakdownLines[pricing.memberDiscountIndex + 1])
                    : null,
                  requires_sign_in: requiresSignIn
                }
              : null
          }
        };
      };
      const rankAndTrimRates = rooms => {
        const rankedEntries = [];
        let pageIndex = 0;
        for (const room of rooms) {
          for (const rate of room.rates) {
            rankedEntries.push({ room, rate, pageIndex });
            pageIndex++;
          }
        }

        const orderedEntries = [...rankedEntries].sort((left, right) => {
          const fitPenalty = Number(left.rate.fits_party === false) - Number(right.rate.fits_party === false);
          if (fitPenalty) return fitPenalty;
          if (sort === "price_low_to_high") {
            const leftPrice = left.rate.price.total ?? Infinity;
            const rightPrice = right.rate.price.total ?? Infinity;
            const priceDifference = leftPrice - rightPrice;
            if (priceDifference) return priceDifference;
          }
          return left.pageIndex - right.pageIndex;
        });

        const selectedEntries = orderedEntries.slice(0, maxRates);
        for (let index = 0; index < selectedEntries.length; index++) {
          selectedEntries[index].rate.comparison_rank = index + 1;
        }

        const selectedRates = new Set(selectedEntries.map(entry => entry.rate));
        for (const room of rooms) {
          room.rates = room.rates
            .filter(rate => selectedRates.has(rate))
            .sort((left, right) => left.comparison_rank - right.comparison_rank);
        }

        const keptRooms = rooms
          .filter(room => room.rates.length)
          .sort((left, right) => left.rates[0].comparison_rank - right.rates[0].comparison_rank);
        const listedRates = keptRooms.reduce((count, room) => count + room.rates.length, 0);
        return { keptRooms, listedRates };
      };
      const validateAppliedState = (doc, html, propertyName, botPage) => {
        const shownCurrency = text(getByTestId(doc, "header-currency-picker-trigger"));
        const configCurrency = readConfigValue(html, /\bb_selected_currency\s*:\s*'([A-Za-z_]+)'/);
        const appliedCheckIn = readConfigValue(html, /"b_checkin_date"\s*:\s*'(\d{4}-\d{2}-\d{2})'/);
        const appliedCheckOut = readConfigValue(html, /"b_checkout_date"\s*:\s*'(\d{4}-\d{2}-\d{2})'/);
        const appliedInterval = Number(readConfigValue(html, /"b_checkin_checkout_interval"\s*:\s*(\d+)\s*,/));
        const occupancyText = text(getByTestId(doc, "occupancy-config"));
        const occupancyCounts = readOccupancyCounts(occupancyText);
        if (!propertyName) {
          return {
            error: botPage
              ? fail("challenge", "Booking.com served a bot-protection page instead of the property; complete the check in the browser or wait before retrying.")
              : fail("site_changed", "The property page has no readable property name; Booking.com's markup may have changed.")
          };
        }
        if (!configCurrency || !occupancyCounts.adults || !occupancyCounts.rooms) {
          return {
            error: fail("site_changed", "The property page does not expose the currency and guests it priced; Booking.com's markup may have changed.")
          };
        }

        const namesOneCurrency = /^[A-Z]{3}$/.test(shownCurrency) && shownCurrency === configCurrency;
        if (shownCurrency !== query.currency || configCurrency !== query.currency) {
          const shownCurrencyDescription = namesOneCurrency
            ? shownCurrency
            : "prices in a mix of currencies or one it does not label with a code";
          return {
            error: fail(
              "currency_mismatch",
              "Booking.com is showing " + shownCurrencyDescription + ", not " + query.currency + ". This tool never changes the site's currency: pass the currency the site shows, or change it in the site's currency picker first."
            )
          };
        }
        if (!appliedCheckIn || !appliedCheckOut || !appliedInterval) {
          return {
            error: fail(
              "search_not_applied",
              "Booking.com did not apply the dates " + query.check_in + " to " + query.check_out + " (it ignores dates it cannot book, such as dates in the past) and showed the property without dates."
            )
          };
        }

        const appliedDifferentRequest =
          appliedCheckIn !== query.check_in ||
          appliedCheckOut !== query.check_out ||
          appliedInterval !== nights ||
          occupancyCounts.adults !== query.adults ||
          occupancyCounts.children !== ages.length ||
          occupancyCounts.rooms !== 1;
        if (appliedDifferentRequest) {
          return {
            error: fail(
              "search_not_applied",
              "Booking.com priced " + appliedCheckIn + " to " + appliedCheckOut + " for " + occupancyText + ", not the " + query.check_in + " to " + query.check_out + ", " + query.adults + " adults, " + ages.length + " children, 1 room requested."
            )
          };
        }

        let childrenAgesConfirmed = false;
        const roomForm = doc.querySelector("#hprt-form input[name=\"room1\"]");
        if (roomForm && ages.length) {
          const shownAges = (roomForm.getAttribute("value") || "")
            .split(",")
            .filter(token => /^\d+$/.test(token))
            .map(Number)
            .sort((left, right) => left - right);
          const requestedAges = [...ages].sort((left, right) => left - right);
          const sameAges = shownAges.length === requestedAges.length && shownAges.every(
            (age, index) => age === requestedAges[index]
          );
          if (!sameAges) {
            return {
              error: fail(
                "search_not_applied",
                "Booking.com priced child ages " + shownAges.join(",") + ", not the " + requestedAges.join(",") + " requested."
              )
            };
          }
          childrenAgesConfirmed = true;
        }

        const hasProfileMarker = !!getByTestId(doc, "header-profile");
        const hasSignInMarker = !!getByTestId(doc, "header-sign-in-button");
        return {
          error: null,
          shownCurrency,
          appliedCheckIn,
          appliedCheckOut,
          appliedInterval,
          occupancyText,
          occupancyCounts,
          childrenAgesConfirmed,
          signedIn: hasProfileMarker === hasSignInMarker ? null : hasProfileMarker
        };
      };
      const buildProperty = (doc, html, jsonLd, pageState) => {
        const { rulesWrapper, houseRules, rulesRead, rulesTruncated, rulesText } = readHouseRules(doc);
        const reviewScoreBox = getByTestId(doc, "review-score-right-component");
        const reviewMatch = /^([\d.]+)\s*Rated:\s*(.+?)\s+[\d.]+\s+.\s+based on\s+([\d,]+)\s+reviews?/i.exec(text(reviewScoreBox));
        const facilitiesWrapper = getByTestId(doc, "property-most-popular-facilities-wrapper");
        return {
          property_id: readConfigValue(html, /\bb_hotel_id\s*:\s*'(\d{1,20})'/),
          name: pageState.propertyName.slice(0, 300),
          property_url: query.property_url,
          page_url: query.property_url + "?" + params.toString(),
          address: jsonLd && jsonLd.address && typeof jsonLd.address.streetAddress === "string"
            ? jsonLd.address.streetAddress.slice(0, 600)
            : null,
          review: reviewMatch
            ? {
                score: Number(reviewMatch[1]),
                label: reviewMatch[2].trim(),
                count: Number(reviewMatch[3].replace(/,/g, ""))
              }
            : null,
          review_categories: [...doc.querySelectorAll("[data-testid=\"review-subscore\"]")]
            .slice(0, 20)
            .map(element => /^(.*?),\s*([\d.]+),\s*Average rating/.exec(text(element)))
            .filter(Boolean)
            .map(match => ({ category: match[1], score: Number(match[2]) })),
          popular_facilities: facilitiesWrapper
            ? [...facilitiesWrapper.querySelectorAll("li")].map(text).filter(Boolean).slice(0, 20)
            : [],
          check_in_time: readVisibleTime(rulesText, "Check-in"),
          check_out_time: readVisibleTime(rulesText, "Check-out"),
          house_rules: rulesWrapper ? (rulesRead ? houseRules : null) : [],
          house_rules_truncated: rulesRead && rulesTruncated
        };
      };
      const collectRates = doc => {
        const rateRows = [...doc.querySelectorAll("#hprt-table tr.js-rt-block-row")];
        if (rateRows.length > 400) {
          return {
            error: fail("site_changed", "The property lists more than the supported 400 rate rows; narrow the party or inspect the site manually.")
          };
        }
        if (!rateRows.length) return { error: null, rateRows: [] };

        const rooms = [];
        let currentRoom = null;
        const summary = {
          readableRates: 0,
          partyTooLargeRates: 0,
          unknownCapacityRates: 0,
          childShortRates: 0,
          unreadableRows: 0,
          unreadablePrices: 0,
          noTaxesRates: 0,
          memberOnlyRates: 0,
          partnerRates: 0
        };

        for (const row of rateRows) {
          const roomHeader = row.querySelector("th.hprt-table-cell-roomtype");
          if (roomHeader) {
            currentRoom = readRoomHeader(roomHeader);
            if (currentRoom) rooms.push(currentRoom);
          }
          if (!currentRoom) {
            summary.unreadableRows++;
            continue;
          }

          const parsedRate = readRate(row);
          if (parsedRate.error) return { error: parsedRate.error };
          if (parsedRate.unreadableRow) {
            summary.unreadableRows++;
            continue;
          }
          if (parsedRate.skippedForPartyTooLarge) {
            summary.partyTooLargeRates++;
            continue;
          }

          summary.readableRates++;
          if (!parsedRate.capacityKnown) summary.unknownCapacityRates++;
          else if (!fitsRequestedParty(parsedRate.capacity)) summary.childShortRates++;
          if (parsedRate.requiresSignIn) summary.memberOnlyRates++;
          if (parsedRate.missingTaxes) summary.noTaxesRates++;
          if (parsedRate.unreadablePrice) summary.unreadablePrices++;
          if (parsedRate.partnerOffer) summary.partnerRates++;
          currentRoom.rates.push(parsedRate.rate);
        }

        const ranked = rankAndTrimRates(rooms);
        return { error: null, rateRows, rooms: ranked.keptRooms, listedRates: ranked.listedRates, summary };
      };
      const buildWarnings = (property, pageState, summary) => {
        const warnings = [];
        if (pageState.signedIn) {
          warnings.push("The browser is signed in to Booking.com, so prices may include member (Genius) discounts.");
        }
        if (ages.length && !pageState.childrenAgesConfirmed) {
          warnings.push("The page did not list the child ages, so the ages sent could not be confirmed.");
        }
        if (ages.length) {
          const childPolicyGuidance = property.house_rules?.length
            ? "see the property's child policies in property.house_rules."
            : "review the property's child policies on the property page.";
          warnings.push("Child charges and age limits are not checked against the rates; " + childPolicyGuidance);
        }
        if (summary.partyTooLargeRates) {
          warnings.push(
            summary.partyTooLargeRates +
              " rates that the page limits to fewer guests than this party were left out, because their prices do not cover everyone (several units of such a rate may be selectable on the site; this tool does not price that)."
          );
        }
        if (summary.childShortRates) {
          warnings.push(
            summary.childShortRates +
              " rates have places for the adults but not for every child (fits_party false). Booking.com may accept them for a baby in a crib; for an older child its checkout says the selection cannot hold the party. Prefer rates with fits_party true."
          );
        }
        if (summary.unknownCapacityRates && partySize > 1) {
          warnings.push(summary.unknownCapacityRates + " rates list no guest capacity, so the tool could not check that their price covers this party.");
        }
        if (summary.unreadableRows) {
          warnings.push(summary.unreadableRows + " rate rows in a room or with a price the tool could not read were left out.");
        }
        if (summary.memberOnlyRates) {
          warnings.push(
            summary.memberOnlyRates +
              " rates show a members-only price that needs signing in; for those, price.total includes the member discount, so the price without signing in is higher by about member_discount.amount when that amount is readable; otherwise the non-member price is unknown."
          );
        }
        if (summary.noTaxesRates) {
          warnings.push(summary.noTaxesRates + " rates listed no excluded taxes and fees in a form this tool reads; their displayed price may exclude taxes and fees.");
        }
        if (summary.partnerRates) {
          const partnerPrefix = summary.partnerRates === 1
            ? "1 rate is a Partner Offer"
            : summary.partnerRates + " rates are Partner Offers";
          warnings.push(partnerPrefix + " sold through a partner company; their price, cancellation terms and availability can change at checkout.");
        }
        if (summary.unreadablePrices) {
          warnings.push(summary.unreadablePrices + " rates showed a price that could not be read as a number; see total_text.");
        }
        return warnings;
      };

      const fetchPropertyPage = async () => {
        try {
          const fetchSignal = context.signal
            ? AbortSignal.any([context.signal, AbortSignal.timeout(25000)])
            : AbortSignal.timeout(25000);
          const response = await fetch(ORIGIN + propertyPath + "?" + params.toString(), {
            credentials: "include",
            headers: { accept: "text/html" },
            signal: fetchSignal
          });
          const html = await response.text();
          return { response, html };
        } catch {
          return context.signal?.aborted
            ? fail("canceled", "The read was canceled.")
            : fail(
                "site_error",
                "The property request failed or timed out; no rate was selected and nothing was reserved."
              );
        }
      };
      const validatePropertyResponse = (response, html) => {
        const botPage = /awswaf|AwsWafIntegration/i.test(html.slice(0, 20000));
        if (response.status === 404) {
          return {
            error: fail(
              "property_not_found",
              "Booking.com has no property page at " + propertyPath + "."
            )
          };
        }
        if (response.status === 429) {
          return {
            error: fail(
              "rate_limited",
              "Booking.com returned HTTP 429; wait a few minutes before reading again."
            )
          };
        }
        if (response.status !== 200) {
          if ([202, 403, 405].includes(response.status) || botPage) {
            return {
              error: fail(
                "challenge",
                "Booking.com's bot protection answered with HTTP "
                  + response.status
                  + " instead of the property page; complete the check in the browser or wait before retrying."
              )
            };
          }
          return {
            error: fail("site_error", "Booking.com returned HTTP " + response.status + ".")
          };
        }

        const finalUrl = new URL(response.url);
        if (
          finalUrl.pathname !== propertyPath
          && /\/(sign-?in|login|consent)\b/i.test(finalUrl.pathname)
        ) {
          return {
            error: fail(
              "gated",
              "Booking.com asked for sign-in or consent instead of showing the property."
            )
          };
        }
        if (finalUrl.pathname !== propertyPath) {
          return {
            error: fail(
              "search_not_accepted",
              "Booking.com redirected away from the property page. It does that for dates in the past or beyond its bookable window (observed to end about 16 months ahead), and it may also do it when it treats the request as automated; the tool cannot tell which applied."
            )
          };
        }
        return { error: null, botPage };
      };
      const buildEffectiveState = pageState => ({
        check_in: pageState.appliedCheckIn,
        check_out: pageState.appliedCheckOut,
        nights: pageState.appliedInterval,
        adults: pageState.occupancyCounts.adults,
        children: pageState.occupancyCounts.children,
        children_ages_confirmed: pageState.childrenAgesConfirmed,
        rooms: pageState.occupancyCounts.rooms,
        currency: pageState.shownCurrency,
        signed_in: pageState.signedIn
      });
      const buildNoAvailabilityResult = (effective, property, pageState) => ({
        status: "no_availability",
        observed_at: observedAt,
        query,
        effective,
        property,
        message: "Booking.com lists no availability at this property for "
          + pageState.appliedCheckIn
          + " to "
          + pageState.appliedCheckOut
          + " for this party."
      });
      const buildNoRateForPartyResult = (effective, property, rateData) => ({
        status: "no_rate_for_party",
        observed_at: observedAt,
        query,
        effective,
        property,
        rates_left_out: {
          party_too_large: rateData.summary.partyTooLargeRates,
          unreadable: 0
        },
        message: "Every rate the page lists ("
          + rateData.summary.partyTooLargeRates
          + ") is limited to fewer guests than this party, for example a per-bed rate. The site may let you select several units, which this tool does not price; that is not the same as no availability."
      });
      const buildSuccessOutput = (effective, property, pageState, rateData, warnings) => ({
        status: "ok",
        observed_at: observedAt,
        query,
        effective,
        price_basis: {
          scope: "stay_total",
          nights: pageState.appliedInterval,
          adults: pageState.occupancyCounts.adults,
          children: pageState.occupancyCounts.children,
          currency: pageState.shownCurrency,
          taxes_and_fees: "excluded_as_listed_per_rate"
        },
        property,
        rates_total: rateData.summary.readableRates,
        rates_returned: rateData.listedRates,
        truncated: rateData.summary.readableRates > rateData.listedRates,
        rates_left_out: {
          party_too_large: rateData.summary.partyTooLargeRates,
          unreadable: rateData.summary.unreadableRows
        },
        warnings,
        rooms: rateData.rooms
      });
      const parsePropertyPage = (html, botPage) => {
        try {
          const doc = new DOMParser().parseFromString(html, "text/html");
          const jsonLd = findPropertyJsonLd(doc);
          const propertyName =
            (jsonLd && typeof jsonLd.name === "string" && jsonLd.name.trim())
            || text(doc.querySelector("h2.pp-header__title"));
          const pageState = validateAppliedState(doc, html, propertyName, botPage);
          if (pageState.error) return pageState;
          pageState.propertyName = propertyName;

          const effective = buildEffectiveState(pageState);
          const property = buildProperty(doc, html, jsonLd, pageState);
          const rateData = collectRates(doc);
          if (rateData.error) return rateData;

          return {
            error: null,
            doc,
            pageState,
            effective,
            property,
            rateData
          };
        } catch {
          return context.signal?.aborted
            ? { error: fail("canceled", "The read was canceled.") }
            : {
                error: fail(
                  "site_changed",
                  "The property page could not be read because Booking.com's markup may have changed."
                )
              };
        }
      };

      const fetchResult = await fetchPropertyPage();
      if (fetchResult.status === "error") return fetchResult;
      if (context.signal?.aborted) return fail("canceled", "The read was canceled.");

      const responseState = validatePropertyResponse(
        fetchResult.response,
        fetchResult.html
      );
      if (responseState.error) return responseState.error;

      const parsedPage = parsePropertyPage(fetchResult.html, responseState.botPage);
      if (parsedPage.error) return parsedPage.error;

      const {
        doc,
        pageState,
        effective,
        property,
        rateData
      } = parsedPage;

      if (!rateData.rateRows.length) {
        if (/We have no availability here between/i.test(rawText(doc.body))) {
          return buildNoAvailabilityResult(effective, property, pageState);
        }
        return fail(
          "site_changed",
          "The property page has neither a rate table nor a no-availability notice; Booking.com's markup may have changed."
        );
      }

      const warnings = buildWarnings(property, pageState, rateData.summary);
      if (!rateData.rooms.length) {
        if (rateData.summary.partyTooLargeRates && !rateData.summary.unreadableRows) {
          return buildNoRateForPartyResult(effective, property, rateData);
        }
        return fail(
          "site_changed",
          "The property page has a rate table but no readable rate for this party; Booking.com's markup may have changed."
        );
      }

      const output = buildSuccessOutput(
        effective,
        property,
        pageState,
        rateData,
        warnings
      );
      const outputBytes = new TextEncoder().encode(JSON.stringify(output)).length;
      return outputBytes > 200000
        ? fail(
            "site_changed",
            "The readable rate data exceeds the supported output size; request fewer rates."
          )
        : output;
    }
  }];
})()
