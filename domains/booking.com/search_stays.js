(() => {
  const querySchema = {
    type: "object", additionalProperties: false,
    required: ["destination", "check_in", "check_out", "adults", "children_ages", "currency", "sort", "star_ratings", "min_review_score", "free_cancellation_only", "breakfast_included", "limit"],
    properties: {
      destination: { type: "string" }, check_in: { type: "string" }, check_out: { type: "string" }, adults: { type: "integer" }, children_ages: { type: "array", items: { type: "integer" } },
      currency: { type: "string" }, sort: { type: "string" }, star_ratings: { type: "array", items: { type: "integer" } }, min_review_score: { type: ["integer", "null"] },
      free_cancellation_only: { type: "boolean" }, breakfast_included: { type: "boolean" }, limit: { type: "integer" }
    },
    description: "The normalized search that was sent."
  };
  const effectiveSchema = {
    type: "object", additionalProperties: false,
    required: ["check_in", "check_out", "nights", "adults", "children", "rooms", "currency", "signed_in"],
    properties: {
      check_in: { type: "string" }, check_out: { type: "string" }, nights: { type: "integer", minimum: 1 },
      adults: { type: "integer" }, children: { type: "integer" }, rooms: { type: "integer" },
      currency: { type: "string", description: "Currency of every price in properties[]." },
      signed_in: { type: ["boolean", "null"], description: "Whether the browser session is signed in to Booking.com; null when the page shows neither state or conflicting state markers." }
    },
    description: "What the results page says it searched, read from the page, not echoed from the request."
  };
  const destinationSchema = {
    type: "object", additionalProperties: false, required: ["name", "dest_id", "dest_type", "country_code", "breadcrumb"],
    properties: {
      name: { type: "string", description: "Place the site searched, from its results heading." },
      dest_id: { type: ["string", "null"] }, dest_type: { type: ["string", "null"], description: "For example city, region, country or landmark." }, country_code: { type: ["string", "null"] },
      breadcrumb: { type: "array", items: { type: "string" }, description: "Site hierarchy above the results, such as country then city." }
    }
  };
  return [{
    kind: "page",
    match: { url_patterns: ["https://www.booking.com/*"] },
    tool: {
      name: "search_stays",
      description: "Search Booking.com stays (hotels, apartments and other properties) for a destination, dates and party, and read the first results page. Requires explicit check_in, check_out, adults and currency; runs the same search as the site's results page for one room and returns each property with its canonical URL, review score, the recommended unit and the site's displayed total for the whole stay. Use property_url with get_property for room-by-room rates. currency must be the currency the site is already showing (its header currency picker): the tool never changes the site's currency and fails with currency_mismatch, naming what the site shows, when they differ. The output echoes the effective dates, guests and currency the site applied and a price_basis; a search the site did not apply as asked is an error, not a result. Read-only: it never selects a room or rate, saves to a list, reserves or opens checkout, and changes no browser or account setting; Booking.com records the search like any search. Prices can differ by session (member discounts when signed in), and a result page does not prove availability at booking time. Run it on any https://www.booking.com page in an English-language session and do not navigate the tab while it runs. Returns at most one page of up to 25 properties; total_found is the site's full match count.",
      inputSchema: {
        type: "object", additionalProperties: false,
        required: ["destination", "check_in", "check_out", "adults", "currency"],
        properties: {
          destination: { type: "string", minLength: 2, maxLength: 100, description: "City, region, landmark or address as you would type it in the site's search box, for example 'Lisbon' or 'Springfield, Illinois'. The site picks the best match; check destination in the output, and add a region or country to disambiguate." },
          check_in: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Check-in date, YYYY-MM-DD. Not earlier than yesterday (UTC); the site only accepts dates within its bookable window (observed to end about 16 months ahead)." },
          check_out: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "Check-out date, YYYY-MM-DD, after check_in, at most 30 nights later." },
          adults: { type: "integer", minimum: 1, maximum: 30, description: "Number of adults in the single room searched." },
          children_ages: { type: "array", maxItems: 10, items: { type: "integer", minimum: 0, maximum: 17 }, description: "Age of each child at check-out, 0 to 17. Omit or leave empty for no children. The results page echoes only the number of children." },
          currency: { type: "string", pattern: "^[A-Z]{3}$", description: "ISO 4217 code of the currency the site is currently showing, for example USD. All prices in the output are in this currency. If the site shows another currency the call fails with currency_mismatch and says which." },
          sort: { type: "string", enum: ["recommended", "price_low_to_high", "review_score", "star_rating", "distance_from_center"], default: "recommended", description: "The site's ordering: 'Our top picks', 'Price (lowest first)', 'Best reviewed & lowest price', 'Property rating (high to low)' or 'Distance from downtown'." },
          star_ratings: { type: "array", maxItems: 5, uniqueItems: true, items: { type: "integer", minimum: 1, maximum: 5 }, description: "Keep only properties with these ratings (1 to 5 stars or squares)." },
          min_review_score: { type: "integer", enum: [6, 7, 8, 9], description: "Keep only properties scored at least this on the site's 10-point scale (6 Pleasant, 7 Good, 8 Very good, 9 Wonderful)." },
          free_cancellation_only: { type: "boolean", default: false, description: "Apply the site's 'Free cancellation' filter." },
          breakfast_included: { type: "boolean", default: false, description: "Apply the site's 'Breakfast included' filter." },
          limit: { type: "integer", minimum: 1, maximum: 25, default: 10, description: "Maximum properties to return from the first results page." }
        }
      },
      outputSchema: {
        type: "object",
        oneOf: [
          {
            type: "object", additionalProperties: false,
            required: ["status", "observed_at", "query", "effective", "price_basis", "destination", "total_found", "returned", "has_more", "results_url", "warnings", "properties"],
            properties: {
              status: { const: "ok" },
              observed_at: { type: "string", description: "ISO timestamp of the search; prices and availability change constantly." },
              query: querySchema,
              effective: effectiveSchema,
              price_basis: {
                type: "object", additionalProperties: false,
                required: ["scope", "nights", "adults", "children", "currency", "taxes_and_fees"],
                properties: {
                  scope: { const: "stay_total", description: "price.total covers every night, for the whole party, on the recommended unit." },
                  nights: { type: "integer" }, adults: { type: "integer" }, children: { type: "integer" }, currency: { type: "string" },
                  taxes_and_fees: { const: "not_itemized_on_results_card", description: "Results cards do not say what taxes and fees are excluded; get_property shows the excluded charges per rate." }
                }
              },
              destination: destinationSchema,
              total_found: { type: "integer", minimum: 1, description: "The site's 'N properties found' for the whole search, not just this page." },
              returned: { type: "integer", minimum: 1 },
              has_more: { type: "boolean", description: "True when more properties matched than were returned; later pages are not read." },
              results_url: { type: "string", format: "uri", description: "Booking.com results URL for this search without tracking parameters." },
              warnings: { type: "array", items: { type: "string" } },
              properties: {
                type: "array", minItems: 1,
                items: {
                  type: "object", additionalProperties: false,
                  required: ["rank", "name", "property_url", "area", "distance_from_center", "star_rating", "review", "unit", "price", "deal_labels", "preferred_plus"],
                  properties: {
                    rank: { type: "integer", minimum: 1, description: "Position on the results page." },
                    name: { type: "string" },
                    property_url: { type: "string", format: "uri", description: "Canonical https://www.booking.com/hotel/<country>/<slug>.html URL; pass it to get_property." },
                    area: { type: ["string", "null"] },
                    distance_from_center: { type: ["string", "null"], description: "The card's text, for example '0.6 miles from downtown'." },
                    star_rating: { type: ["number", "null"], description: "Stars or squares out of 5 when the card shows a rating." },
                    review: {
                      type: ["object", "null"], additionalProperties: false, required: ["score", "label", "count"],
                      properties: { score: { type: "number" }, label: { type: ["string", "null"] }, count: { type: ["integer", "null"] } },
                      description: "Guest review score out of 10 as the results card shows it; null when the card shows no score, either because the property has no reviews or because the site left it off the card (see warnings)."
                    },
                    unit: {
                      type: ["object", "null"], additionalProperties: false, required: ["name", "details", "beds", "free_cancellation", "breakfast_included", "units_left"],
                      properties: {
                        name: { type: "string" }, details: { type: ["string", "null"], description: "Type, size and facilities line." }, beds: { type: ["string", "null"] },
                        free_cancellation: { type: "boolean", description: "True when the card advertises free cancellation for this unit." },
                        breakfast_included: { type: "boolean" },
                        units_left: { type: ["integer", "null"], description: "The card's 'We have N left at this price'." }
                      },
                      description: "The unit the site recommends for the party; a stay is priced for this unit only."
                    },
                    price: {
                      type: ["object", "null"], additionalProperties: false, required: ["total", "original_total", "per_night_average", "total_text", "additional_charges_may_apply", "members_only"],
                      properties: {
                        total: { type: ["number", "null"], description: "Displayed price for the whole stay in effective.currency (the discounted price when original_total is set); null when the text could not be read as a number. When members_only is true this is the members-only price, which needs signing in." },
                        original_total: { type: ["number", "null"], description: "Struck-through price before a deal or discount. It is the pre-deal price, so when members_only is true it is not necessarily the price without the member discount." },
                        per_night_average: { type: ["number", "null"], description: "The card's per-night figure; the site rounds it." },
                        total_text: { type: "string", description: "The total exactly as the card shows it." },
                        additional_charges_may_apply: { type: "boolean" },
                        members_only: { type: "boolean", description: "True when the card marks the displayed price 'Sign in for this members-only price': it includes a member (Genius) discount that a signed-out visitor is not given, by an amount the card does not show (get_property lists member_discount.amount)." }
                      },
                      description: "Null when the card shows no price."
                    },
                    deal_labels: { type: "array", items: { type: "string" }, description: "Deal or perk labels on the card, such as 'Limited-time Deal'." },
                    preferred_plus: { type: "boolean", description: "The card carries the site's Preferred Plus Program badge, which the site says pays it a higher commission." }
                  }
                }
              }
            }
          },
          {
            type: "object", additionalProperties: false,
            required: ["status", "observed_at", "query", "effective", "destination", "total_found", "message"],
            properties: {
              status: { const: "no_results" }, observed_at: { type: "string" }, query: querySchema,
              effective: effectiveSchema, destination: destinationSchema, total_found: { const: 0 },
              message: { type: "string" }
            }
          },
          {
            type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
            properties: {
              status: { const: "error" },
              error_kind: { enum: ["invalid_input", "wrong_page", "unsupported_language", "challenge", "gated", "rate_limited", "search_not_accepted", "search_not_applied", "currency_mismatch", "site_changed", "site_error", "canceled"] },
              error_message: { type: "string", minLength: 1 }
            }
          }
        ]
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
    },
    execute: async (input, context = {}) => {
      const ORIGIN = "https://www.booking.com";
      const DAY_MS = 86400000;
      const allowedFields = [
        "destination",
        "check_in",
        "check_out",
        "adults",
        "children_ages",
        "currency",
        "sort",
        "star_ratings",
        "min_review_score",
        "free_cancellation_only",
        "breakfast_included",
        "limit"
      ];
      const sortModes = {
        recommended: null,
        price_low_to_high: "price",
        review_score: "review_score_and_price",
        star_rating: "class",
        distance_from_center: "distance_from_search"
      };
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
      const fail = (kind, message) => ({
        status: "error",
        error_kind: kind,
        error_message: message
      });
      const isPlainObject = value => value && typeof value === "object" && !Array.isArray(value);
      const isRealDate = value => {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
        const isoDate = value + "T00:00:00Z";
        return Number.isFinite(Date.parse(isoDate))
          && new Date(isoDate).toISOString().slice(0, 10) === value;
      };
      const normalizeText = value => (value || "").replace(/\s+/g, " ").trim();
      const rawText = element => element ? normalizeText(element.textContent) : "";
      const text = element => rawText(element).slice(0, 600);
      const getByTestId = (root, testId) => {
        return root.querySelector('[data-testid="' + testId + '"]');
      };
      const parseAmount = value => {
        const token = /[\d][\d,.']*/.exec(value || "");
        if (!token) return null;
        const normalizedToken = token[0];
        const isSimpleNumber = /^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(normalizedToken);
        const amount = isSimpleNumber ? Number(normalizedToken.replace(/,/g, "")) : NaN;
        return Number.isFinite(amount) ? amount : null;
      };
      const readConfigValue = (html, pattern) => (pattern.exec(html) || [])[1] ?? null;
      const parseIsoDate = value => {
        return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
      };
      const parseOccupancy = occupancyText => ({
        adults: Number((/(\d+)\s+adults?/i.exec(occupancyText) || [])[1]),
        children: Number((/(\d+)\s+child(?:ren)?/i.exec(occupancyText) || [])[1] || 0),
        rooms: Number((/(\d+)\s+rooms?/i.exec(occupancyText) || [])[1])
      });
      const hasDifferentCurrency = (value, expectedCurrency) => {
        const namedCurrencies = (value.match(/(?<![A-Z])[A-Z]{3}(?![A-Z])/g) || [])
          .some(code => currencyCodes.has(code) && code !== expectedCurrency);
        const symbolCurrency = currencyMarkers.some(([pattern, currencies]) => {
          return pattern.test(value) && !currencies.includes(expectedCurrency);
        });
        return namedCurrencies || symbolCurrency;
      };
      const parseJsonScript = (doc, selector) => {
        try {
          const script = doc.querySelector(selector);
          return script ? JSON.parse(script.textContent) : null;
        } catch {
          return null;
        }
      };
      const readCanonicalPropertyUrl = linkElement => {
        try {
          const parsed = new URL(linkElement && linkElement.getAttribute("href"), ORIGIN);
          const isCanonicalPath = /^\/hotel\/[a-z]{2}\/[A-Za-z0-9._-]+\.html$/.test(
            parsed.pathname
          );
          if (parsed.origin !== ORIGIN || !isCanonicalPath) return null;
          const canonicalUrl = ORIGIN + parsed.pathname;
          return canonicalUrl.length <= 300 ? canonicalUrl : null;
        } catch {
          return null;
        }
      };
      const readReview = card => {
        const reviewLink = getByTestId(card, "review-score-link");
        const ariaLabel = reviewLink ? reviewLink.getAttribute("aria-label") || "" : "";
        const reviewText = text(getByTestId(card, "review-score"));
        const scoreMatch =
          /Scored\s+([\d.]+),\s*([^,]+),\s*([\d,]+)\s+reviews?/i.exec(ariaLabel)
          || /Scored\s+([\d.]+)\s+[\d.]+\s+(.+?)\s+([\d,]+)\s+reviews?/i.exec(reviewText);
        return scoreMatch
          ? {
              score: Number(scoreMatch[1]),
              label: scoreMatch[2].trim().slice(0, 600) || null,
              count: Number(scoreMatch[3].replace(/,/g, ""))
            }
          : null;
      };
      const readUnit = card => {
        const units = getByTestId(card, "recommended-units");
        const unitHeading = units?.querySelector("h4");
        const unitName = text(unitHeading);
        if (!unitName) return null;

        const configuration = getByTestId(units, "property-card-unit-configuration");
        let beds = null;
        let unitsLeft = null;

        for (const listItem of units.querySelectorAll("li")) {
          const listLines = [...listItem.querySelectorAll("div")]
            .filter(div => !div.children.length && !(configuration && configuration.contains(div)))
            .map(text)
            .filter(Boolean);
          const leftMatch = /We have (\d+) left/i.exec(listLines.join(" "));
          if (leftMatch) {
            unitsLeft = Number(leftMatch[1]);
          } else if (configuration && listItem.contains(configuration) && listLines.length) {
            beds = listLines[0];
          }
        }

        const unitText = rawText(units);
        return {
          name: unitName,
          details: configuration ? text(configuration) : null,
          beds,
          free_cancellation: /free cancellation/i.test(unitText),
          breakfast_included: /breakfast included/i.test(unitText),
          units_left: unitsLeft
        };
      };
      const readPrice = (card, expectedCurrency) => {
        const rateInfo = getByTestId(card, "availability-rate-information");
        if (!rateInfo) return { error: null, price: null };

        const priceTexts = [...rateInfo.querySelectorAll('[data-testid="price-and-discounted-price"]')]
          .map(text);
        const rateText = rawText(rateInfo);
        const originalPriceMatch = /Original price\s+(.+?)\.?\s+Current price/i.exec(rateText);
        const totalText = priceTexts.length ? priceTexts[priceTexts.length - 1] : "";
        const currencyTexts = [...priceTexts, originalPriceMatch ? originalPriceMatch[1] : ""];

        if (currencyTexts.some(value => hasDifferentCurrency(value, expectedCurrency))) {
          return {
            error: fail(
              "currency_mismatch",
              "A result price explicitly names a different currency; no price was converted or setting changed."
            )
          };
        }
        if (!totalText) return { error: null, price: null };

        return {
          error: null,
          price: {
            total: parseAmount(totalText),
            original_total: originalPriceMatch ? parseAmount(originalPriceMatch[1]) : null,
            per_night_average: priceTexts.length > 1 ? parseAmount(priceTexts[0]) : null,
            total_text: totalText,
            additional_charges_may_apply: /additional charges may apply/i.test(rateText),
            members_only: !!getByTestId(rateInfo, "genius-rate-sharing-sign-in-prompt")
              || /members-only price/i.test(rateText)
          }
        };
      };
      const readPropertyCard = (card, rank, seenUrls, expectedCurrency) => {
        const propertyUrl = readCanonicalPropertyUrl(getByTestId(card, "title-link"));
        const propertyName = text(getByTestId(card, "title"));
        if (!propertyUrl || !propertyName || seenUrls.has(propertyUrl)) {
          return { skipped: true };
        }

        seenUrls.add(propertyUrl);
        const review = readReview(card);
        const ratingElement = getByTestId(card, "rating-stars")
          || getByTestId(card, "rating-squares");
        const starLabel = ratingElement
          ? (ratingElement.closest("[aria-label]") || ratingElement).getAttribute("aria-label") || ""
          : "";
        const starMatch = /(\d(?:\.\d)?)\s+out of 5/i.exec(starLabel);
        const priceResult = readPrice(card, expectedCurrency);
        if (priceResult.error) return { error: priceResult.error };

        return {
          skipped: false,
          property: {
            rank,
            name: propertyName,
            property_url: propertyUrl,
            area: text(getByTestId(card, "address-link")) || null,
            distance_from_center: text(getByTestId(card, "distance")) || null,
            star_rating: starMatch ? Number(starMatch[1]) : null,
            review,
            unit: readUnit(card),
            price: priceResult.price,
            deal_labels: [...card.querySelectorAll('[data-testid="property-card-deal"]')]
              .map(text)
              .filter(Boolean)
              .slice(0, 20),
            preferred_plus: !!getByTestId(card, "preferred-badge")
          }
        };
      };
      const validateInput = rawInput => {
        const hasValidShape = isPlainObject(rawInput)
          && !Object.keys(rawInput).some(key => !allowedFields.includes(key));
        if (!hasValidShape) {
          return fail(
            "invalid_input",
            "Unknown or missing input; allowed fields are " + allowedFields.join(", ") + "."
          );
        }

        const destination = typeof rawInput.destination === "string"
          ? rawInput.destination.trim().replace(/\s+/g, " ")
          : "";
        if (destination.length < 2 || destination.length > 100 || /[\u0000-\u001f\u007f]/.test(destination)) {
          return fail("invalid_input", "destination must be 2 to 100 characters of text.");
        }
        if (!isRealDate(rawInput.check_in)) {
          return fail("invalid_input", "check_in must be a real calendar date, YYYY-MM-DD.");
        }
        if (!isRealDate(rawInput.check_out)) {
          return fail("invalid_input", "check_out must be a real calendar date, YYYY-MM-DD.");
        }

        const checkInMs = Date.parse(rawInput.check_in);
        const checkOutMs = Date.parse(rawInput.check_out);
        const nights = Math.round((checkOutMs - checkInMs) / DAY_MS);
        const todayUtcStart = Math.floor(Date.now() / DAY_MS) * DAY_MS;
        if (checkInMs < todayUtcStart - DAY_MS) {
          return fail(
            "invalid_input",
            "check_in "
              + rawInput.check_in
              + " is in the past; today is "
              + new Date().toISOString().slice(0, 10)
              + " (UTC)."
          );
        }
        if (nights < 1) return fail("invalid_input", "check_out must be after check_in.");
        if (nights > 30) return fail("invalid_input", "The stay may be at most 30 nights.");
        if (!Number.isInteger(rawInput.adults) || rawInput.adults < 1 || rawInput.adults > 30) {
          return fail("invalid_input", "adults must be an integer from 1 to 30.");
        }

        const childrenAges = rawInput.children_ages === undefined ? [] : rawInput.children_ages;
        const invalidChildrenAges = !Array.isArray(childrenAges)
          || childrenAges.length > 10
          || childrenAges.some(age => !Number.isInteger(age) || age < 0 || age > 17);
        if (invalidChildrenAges) {
          return fail(
            "invalid_input",
            "children_ages must be at most 10 integers from 0 to 17."
          );
        }
        if (typeof rawInput.currency !== "string" || !/^[A-Z]{3}$/.test(rawInput.currency)) {
          return fail(
            "invalid_input",
            "currency must be a three-letter uppercase ISO 4217 code such as USD."
          );
        }

        const sort = rawInput.sort === undefined ? "recommended" : rawInput.sort;
        if (!Object.hasOwn(sortModes, sort)) {
          return fail(
            "invalid_input",
            "sort must be one of " + Object.keys(sortModes).join(", ") + "."
          );
        }

        const starRatings = rawInput.star_ratings === undefined ? [] : rawInput.star_ratings;
        const invalidStarRatings = !Array.isArray(starRatings)
          || starRatings.length > 5
          || new Set(starRatings).size !== starRatings.length
          || starRatings.some(star => !Number.isInteger(star) || star < 1 || star > 5);
        if (invalidStarRatings) {
          return fail("invalid_input", "star_ratings must be unique integers from 1 to 5.");
        }
        if (
          rawInput.min_review_score !== undefined
          && ![6, 7, 8, 9].includes(rawInput.min_review_score)
        ) {
          return fail("invalid_input", "min_review_score must be 6, 7, 8 or 9.");
        }

        for (const flag of ["free_cancellation_only", "breakfast_included"]) {
          if (rawInput[flag] !== undefined && typeof rawInput[flag] !== "boolean") {
            return fail("invalid_input", flag + " must be a boolean.");
          }
        }

        const limit = rawInput.limit === undefined ? 10 : rawInput.limit;
        if (!Number.isInteger(limit) || limit < 1 || limit > 25) {
          return fail("invalid_input", "limit must be an integer from 1 to 25.");
        }

        return {
          query: {
            destination,
            check_in: rawInput.check_in,
            check_out: rawInput.check_out,
            adults: rawInput.adults,
            children_ages: childrenAges,
            currency: rawInput.currency,
            sort,
            star_ratings: [...starRatings].sort(),
            min_review_score: rawInput.min_review_score ?? null,
            free_cancellation_only: rawInput.free_cancellation_only === true,
            breakfast_included: rawInput.breakfast_included === true,
            limit
          },
          nights
        };
      };
      const validateCurrentPage = () => {
        if (window.location.origin !== ORIGIN) {
          return fail(
            "wrong_page",
            "Open any https://www.booking.com page first; this tool runs the site's search from that page."
          );
        }
        if (!/^en(-|$)/i.test(document.documentElement.getAttribute("lang") || "")) {
          return fail(
            "unsupported_language",
            "This tool reads English labels; switch the Booking.com page language to English first."
          );
        }
        return null;
      };
      const buildSearchParams = currentQuery => {
        const params = new URLSearchParams({
          ss: currentQuery.destination,
          checkin: currentQuery.check_in,
          checkout: currentQuery.check_out,
          group_adults: String(currentQuery.adults),
          no_rooms: "1",
          group_children: String(currentQuery.children_ages.length)
        });

        for (const age of currentQuery.children_ages) {
          params.append("age", String(age));
        }
        if (sortModes[currentQuery.sort]) {
          params.set("order", sortModes[currentQuery.sort]);
        }

        const filters = [...currentQuery.star_ratings.map(star => "class=" + star)];
        if (currentQuery.min_review_score) {
          filters.push("review_score=" + currentQuery.min_review_score * 10);
        }
        if (currentQuery.free_cancellation_only) filters.push("fc=2");
        if (currentQuery.breakfast_included) filters.push("mealplan=1");
        if (filters.length) params.set("nflt", filters.join(";"));
        return params;
      };
      const fetchResultsPage = async params => {
        try {
          const fetchSignal = context.signal
            ? AbortSignal.any([context.signal, AbortSignal.timeout(25000)])
            : AbortSignal.timeout(25000);
          const response = await fetch(ORIGIN + "/searchresults.html?" + params.toString(), {
            credentials: "include",
            headers: { accept: "text/html" },
            signal: fetchSignal
          });
          const html = await response.text();
          return { response, html };
        } catch {
          return context.signal?.aborted
            ? fail("canceled", "The search was canceled.")
            : fail(
                "site_error",
                "The search request failed or timed out; no booking or setting was changed."
              );
        }
      };
      const readHeadingMatch = doc => {
        const headingText = text(doc.querySelector("h1"));
        return /^(.*?):\s*([\d,]+)\s+propert(?:y|ies)\s+found/i.exec(headingText);
      };
      const readCurrencyState = (doc, html, appContext) => {
        const shownCurrency = text(getByTestId(doc, "header-currency-picker-trigger"));
        const configCurrency = readConfigValue(
          html,
          /\bb_selected_currency\s*:\s*'([A-Za-z_]+)'/
        ) ?? (
          appContext && /^[A-Z]{3}$/.test(appContext.currency) ? appContext.currency : null
        );
        return { shownCurrency, configCurrency };
      };
      const readDatesState = (html, metaDates) => {
        const checkIn = readConfigValue(
          html,
          /"b_checkin_date"\s*:\s*'(\d{4}-\d{2}-\d{2})'/
        ) ?? parseIsoDate(metaDates.checkin);
        const checkOut = readConfigValue(
          html,
          /"b_checkout_date"\s*:\s*'(\d{4}-\d{2}-\d{2})'/
        ) ?? parseIsoDate(metaDates.checkout);
        const interval = Number(
          readConfigValue(html, /"b_checkin_checkout_interval"\s*:\s*(\d+)\s*,/)
            ?? metaDates.lengthOfStayInDays
        );
        return { checkIn, checkOut, interval };
      };
      const buildDestinationResult = (doc, html, meta, destinationLocation, headingMatch) => {
        const breadcrumb = [...doc.querySelectorAll('[data-testid="breadcrumbs"] li')]
          .map(text)
          .filter(label => label && label !== "Home" && label !== "Search results")
          .slice(0, 20);
        const configDestId = readConfigValue(html, /\bb_dest_id\s*:\s*'(-?\d{1,20})'/);
        const metaDestId = Number.isInteger(meta.destId) && meta.destId !== 0
          ? String(meta.destId)
          : null;
        const configDestType = readConfigValue(html, /\bb_dest_type\s*:\s*'([a-z_]{1,30})'/);
        const metaDestType = typeof meta.destType === "string"
          && /^[A-Z_]{1,30}$/.test(meta.destType)
          && meta.destType !== "NO_DEST_TYPE"
            ? meta.destType.toLowerCase()
            : null;
        const configCountryCode = readConfigValue(html, /"b_countrycode"\s*:\s*'([a-z]{2})'/);
        const locationCountryCode = typeof destinationLocation.countryCode === "string"
          && /^[a-z]{2}$/.test(destinationLocation.countryCode)
            ? destinationLocation.countryCode
            : null;
        return {
          name: headingMatch[1].trim(),
          dest_id: configDestId ?? metaDestId,
          dest_type: configDestType ?? metaDestType,
          country_code: configCountryCode ?? locationCountryCode,
          breadcrumb
        };
      };
      const buildEffectiveState = (datesState, occupancyCounts, shownCurrency, signedIn) => ({
        check_in: datesState.checkIn,
        check_out: datesState.checkOut,
        nights: datesState.interval,
        adults: occupancyCounts.adults,
        children: occupancyCounts.children,
        rooms: occupancyCounts.rooms,
        currency: shownCurrency,
        signed_in: signedIn
      });
      const collectProperties = (cards, limit, expectedCurrency) => {
        const properties = [];
        const seenUrls = new Set();
        let unpriced = 0;
        let unscored = 0;
        let skipped = 0;

        for (const card of cards) {
          if (properties.length >= limit) break;
          const propertyResult = readPropertyCard(
            card,
            properties.length + 1,
            seenUrls,
            expectedCurrency
          );
          if (propertyResult.error) return propertyResult;
          if (propertyResult.skipped) {
            skipped++;
            continue;
          }

          if (!propertyResult.property.price || propertyResult.property.price.total === null) {
            unpriced++;
          }
          if (!propertyResult.property.review) unscored++;
          properties.push(propertyResult.property);
        }

        return {
          properties,
          unpriced,
          unscored,
          skipped
        };
      };
      const collectWarnings = details => {
        const warnings = [];
        if (details.signedIn) {
          warnings.push(
            "The browser is signed in to Booking.com, so prices may include member (Genius) discounts."
          );
        }
        if (details.childrenCount) {
          warnings.push(
            "The results page echoes only the number of children, so the ages sent could not be confirmed."
          );
        }
        if (details.membersOnly) {
          warnings.push(
            details.membersOnly
              + " returned properties show a members-only price that needs signing in; for those, price.total includes a member discount a signed-out visitor is not given, by an amount the card does not show (see get_property)."
          );
        }
        if (details.properties.length > details.totalFound) {
          const extraProperties = details.properties.length - details.totalFound;
          const matchedLabel = details.totalFound === 1 ? "property" : "properties";
          const nearbyLabel = extraProperties === 1
            ? "is a nearby property"
            : "are nearby properties";
          warnings.push(
            "Booking.com counted "
              + details.totalFound
              + " matching "
              + matchedLabel
              + "; the remaining "
              + extraProperties
              + " returned "
              + nearbyLabel
              + " it added to the results."
          );
        }
        if (details.unscored) {
          warnings.push(
            details.unscored
              + " returned properties showed no review score on the results card; Booking.com sometimes serves cards without it, so this does not prove the property has no reviews (get_property reads its page)."
          );
        }
        if (details.unpriced) {
          warnings.push(
            details.unpriced + " returned properties showed no readable price on the results card."
          );
        }
        if (details.skipped) {
          warnings.push(
            details.skipped
              + " result cards were skipped because they had no name or a non-property URL, or repeated a property."
          );
        }
        return warnings;
      };
      const validateResultsResponse = (response, html) => {
        const botPage = /awswaf|AwsWafIntegration/i.test(html.slice(0, 20000));
        if (response.status === 429) {
          return {
            error: fail(
              "rate_limited",
              "Booking.com returned HTTP 429; wait a few minutes before searching again."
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
                  + " instead of results; complete the check in the browser or wait before retrying."
              )
            };
          }
          return {
            error: fail("site_error", "Booking.com returned HTTP " + response.status + ".")
          };
        }

        const finalUrl = new URL(response.url);
        if (/\/(sign-?in|login|consent)\b/i.test(finalUrl.pathname)) {
          return {
            error: fail(
              "gated",
              "Booking.com asked for sign-in or consent instead of showing results."
            )
          };
        }
        if (response.redirected && !finalUrl.pathname.includes("searchresults")) {
          return {
            error: fail(
              "search_not_accepted",
              "Booking.com redirected away from the results page. It does that for a destination it cannot resolve and for dates in the past or beyond its bookable window (observed to end about 16 months ahead), and it may also do it when it treats the request as automated; the tool cannot tell which applied."
            )
          };
        }
        return { error: null, botPage };
      };
      const parseSearchState = ({ doc, html, currentQuery, nights, botPage }) => {
        const appContext = parseJsonScript(doc, "script[data-capla-application-context]");
        const apollo = parseJsonScript(doc, 'script[data-capla-store-data="apollo"]');
        const searches = apollo?.ROOT_QUERY?.searchQueries || {};
        const searchEntry = Object.entries(searches).find(([key]) => key.startsWith("search("));
        const result = searchEntry ? searchEntry[1] || {} : {};
        const meta = result.searchMeta || {};
        const metaDates = meta.dates || {};
        const destinationLocation = result.destinationLocation || {};

        const headingMatch = readHeadingMatch(doc);
        if (!headingMatch && botPage) {
          return {
            error: fail(
              "challenge",
              "Booking.com served a bot-protection page instead of results; complete the check in the browser or wait before retrying."
            )
          };
        }
        const hasUndatedMetaSearch = result.searchMeta && !result.searchMeta.dates;
        if (!headingMatch && (result.__typename === "Redirect" || hasUndatedMetaSearch)) {
          return {
            error: fail(
              "search_not_accepted",
              "Booking.com did not run the search. It does that for a destination it cannot resolve and for dates in the past or beyond its bookable window (observed to end about 16 months ahead); the tool cannot tell which applied."
            )
          };
        }
        if (!headingMatch) {
          return {
            error: fail(
              "site_changed",
              "The results page has no 'N properties found' heading; Booking.com's markup may have changed."
            )
          };
        }

        const { shownCurrency, configCurrency } = readCurrencyState(doc, html, appContext);
        const datesState = readDatesState(html, metaDates);
        const occupancyText = text(getByTestId(doc, "occupancy-config"));
        const occupancyCounts = parseOccupancy(occupancyText);
        const missingSearchState = !configCurrency
          || !occupancyCounts.adults
          || !occupancyCounts.rooms;
        if (missingSearchState) {
          return {
            error: fail(
              "site_changed",
              "The results page does not expose the currency and guests it searched; Booking.com's markup may have changed."
            )
          };
        }

        const namesOneCurrency = /^[A-Z]{3}$/.test(shownCurrency)
          && shownCurrency === configCurrency;
        if (shownCurrency !== currentQuery.currency || configCurrency !== currentQuery.currency) {
          const shownCurrencyDescription = namesOneCurrency
            ? shownCurrency
            : "prices in a mix of currencies or one it does not label with a code";
          return {
            error: fail(
              "currency_mismatch",
              "Booking.com is showing "
                + shownCurrencyDescription
                + ", not "
                + currentQuery.currency
                + ". This tool never changes the site's currency: pass the currency the site shows, or change it in the site's currency picker first."
            )
          };
        }

        const hasCurrencyConfig = /\bb_selected_currency\s*:/.test(html);
        if (!hasCurrencyConfig && !result.searchMeta) {
          return {
            error: fail(
              "site_changed",
              "The results page does not expose the dates it searched; Booking.com's markup may have changed."
            )
          };
        }
        if (
          result.searchMeta
          && meta.dates
          && (!datesState.checkIn || !datesState.checkOut || !datesState.interval)
        ) {
          return {
            error: fail(
              "site_changed",
              "The results page's search data has dates in an unexpected form; Booking.com's markup may have changed."
            )
          };
        }
        if (!datesState.checkIn || !datesState.checkOut || !datesState.interval) {
          return {
            error: fail(
              "search_not_applied",
              "Booking.com did not apply the dates "
                + currentQuery.check_in
                + " to "
                + currentQuery.check_out
                + " (it ignores dates it cannot book, such as dates in the past) and returned an undated search."
            )
          };
        }

        const appliedDifferentRequest = datesState.checkIn !== currentQuery.check_in
          || datesState.checkOut !== currentQuery.check_out
          || datesState.interval !== nights
          || occupancyCounts.adults !== currentQuery.adults
          || occupancyCounts.children !== currentQuery.children_ages.length
          || occupancyCounts.rooms !== 1;
        if (appliedDifferentRequest) {
          return {
            error: fail(
              "search_not_applied",
              "Booking.com searched "
                + datesState.checkIn
                + " to "
                + datesState.checkOut
                + " for "
                + occupancyText
                + ", not the "
                + currentQuery.check_in
                + " to "
                + currentQuery.check_out
                + ", "
                + currentQuery.adults
                + " adults, "
                + currentQuery.children_ages.length
                + " children, 1 room requested."
            )
          };
        }

        const hasProfileMarker = !!getByTestId(doc, "header-profile");
        const hasSignInMarker = !!getByTestId(doc, "header-sign-in-button");
        const signedIn = hasProfileMarker === hasSignInMarker ? null : hasProfileMarker;
        return {
          error: null,
          result,
          meta,
          destinationLocation,
          headingMatch,
          shownCurrency,
          datesState,
          occupancyText,
          occupancyCounts,
          signedIn
        };
      };
      const buildSearchSuccessOutput = ({
        currentQuery,
        observedAt,
        params,
        destinationResult,
        effective,
        totalFound,
        propertyDetails,
        warnings,
        shownCurrency,
        datesState,
        occupancyCounts
      }) => ({
        status: "ok",
        observed_at: observedAt,
        query: currentQuery,
        effective,
        price_basis: {
          scope: "stay_total",
          nights: datesState.interval,
          adults: occupancyCounts.adults,
          children: occupancyCounts.children,
          currency: shownCurrency,
          taxes_and_fees: "not_itemized_on_results_card"
        },
        destination: destinationResult,
        total_found: totalFound,
        returned: propertyDetails.properties.length,
        has_more: totalFound > propertyDetails.properties.length,
        results_url: ORIGIN + "/searchresults.html?" + params.toString(),
        warnings,
        properties: propertyDetails.properties
      });
      const parseResultsPage = ({ response, html, currentQuery, nights, observedAt, params }) => {
        const responseState = validateResultsResponse(response, html);
        if (responseState.error) return responseState.error;

        try {
          const doc = new DOMParser().parseFromString(html, "text/html");
          const searchState = parseSearchState({
            doc,
            html,
            currentQuery,
            nights,
            botPage: responseState.botPage
          });
          if (searchState.error) return searchState.error;

          const destinationResult = buildDestinationResult(
            doc,
            html,
            searchState.meta,
            searchState.destinationLocation,
            searchState.headingMatch
          );
          const effective = buildEffectiveState(
            searchState.datesState,
            searchState.occupancyCounts,
            searchState.shownCurrency,
            searchState.signedIn
          );

          const totalFound = Number(searchState.headingMatch[2].replace(/,/g, ""));
          const cards = [...doc.querySelectorAll('[data-testid="property-card"]')];
          if (totalFound === 0 && cards.length) {
            return fail(
              "site_changed",
              "The heading reports 0 properties but the page lists property cards; Booking.com's markup may have changed."
            );
          }
          if (totalFound === 0) {
            return {
              status: "no_results",
              observed_at: observedAt,
              query: currentQuery,
              effective,
              destination: destinationResult,
              total_found: 0,
              message: "Booking.com found no properties for this destination, dates and filters."
            };
          }
          if (!cards.length) {
            return fail(
              "site_changed",
              "The heading reports "
                + totalFound
                + " properties but no property cards were readable; Booking.com's markup may have changed."
            );
          }

          const propertyDetails = collectProperties(
            cards,
            currentQuery.limit,
            currentQuery.currency
          );
          if (propertyDetails.error) return propertyDetails.error;
          if (!propertyDetails.properties.length) {
            return fail(
              "site_changed",
              "None of the "
                + cards.length
                + " property cards had a readable name and property URL; Booking.com's markup may have changed."
            );
          }

          const membersOnly = propertyDetails.properties.filter(property => {
            return property.price && property.price.members_only;
          }).length;
          const warnings = collectWarnings({
            signedIn: searchState.signedIn,
            childrenCount: currentQuery.children_ages.length,
            membersOnly,
            properties: propertyDetails.properties,
            totalFound,
            unscored: propertyDetails.unscored,
            unpriced: propertyDetails.unpriced,
            skipped: propertyDetails.skipped
          });

          const output = buildSearchSuccessOutput({
            currentQuery,
            observedAt,
            params,
            destinationResult,
            effective,
            totalFound,
            propertyDetails,
            warnings,
            shownCurrency: searchState.shownCurrency,
            datesState: searchState.datesState,
            occupancyCounts: searchState.occupancyCounts
          });
          const outputBytes = new TextEncoder().encode(JSON.stringify(output)).length;
          return outputBytes > 200000
            ? fail(
                "site_changed",
                "The readable result data exceeds the supported output size; request fewer properties."
              )
            : output;
        } catch {
          return context.signal?.aborted
            ? fail("canceled", "The search was canceled.")
            : fail(
                "site_error",
                "The search request failed or timed out; no booking or setting was changed."
              );
        }
      };

      const validation = validateInput(input);
      if (validation.status === "error") return validation;
      const query = validation.query;
      const nights = validation.nights;

      if (context.signal?.aborted) {
        return fail("canceled", "The search was canceled before any request.");
      }
      const pageError = validateCurrentPage();
      if (pageError) return pageError;

      const params = buildSearchParams(query);
      const observedAt = new Date().toISOString();
      const fetchResult = await fetchResultsPage(params);
      if (fetchResult.status === "error") return fetchResult;
      if (context.signal?.aborted) return fail("canceled", "The search was canceled.");

      return parseResultsPage({
        response: fetchResult.response,
        html: fetchResult.html,
        currentQuery: query,
        nights,
        observedAt,
        params
      });
    }
  }];
})()
