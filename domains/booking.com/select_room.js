[{
  kind: "page",
  match: { url_patterns: ["https://www.booking.com/*"] },
  tool: {
    name: "select_room",
    description: "Reserve one unit of one rate on the dated Booking.com property page that is open in this tab, using the property_id, rate_id and price.total returned by get_property: selects 1 in that rate's room count and presses \"I'll reserve\", which takes the tab to Booking.com's \"Your details\" step on secure.booking.com. It acts on the property page for your dates and party (get_property's property.page_url): pass that URL as page_url and, from any other page (the same property for other dates or another party included), the tool opens it and returns opening_property_page, after which you list tools again and repeat the call; without page_url it returns wrong_page. Partner Offers can be selected too (partner_offer true); their checkout may show a different price or cancellation terms, or Booking.com may say the offer is no longer available and return to the property page. Refuses when the page shows a different party than page_url (wrong_page), when the rate's listed places hold fewer adults than the party the page shows (party_not_covered), a different total than expected_total (price_changed, with the current total), when another rate already has rooms selected, when the rate is a members-only preview, or when the rate cannot be selected. A rate with places for the adults but not for every child is selected and reported as fits_party false: Booking.com may accept a baby in a crib, and get_checkout_step's party_warning shows when it does not. The press is scheduled after the tool returns (status navigation_scheduled): list tools again and call get_checkout_step to read the step, the selection and the total including taxes. Does not enter guest details, does not book and never pays; nothing is reserved until the guest completes the later steps. English pages only.",
    inputSchema: {
      type: "object", additionalProperties: false,
      required: ["property_id", "rate_id", "expected_total"],
      properties: {
        property_id: { type: "string", pattern: "^[0-9]{1,20}$", description: "property_id from get_property." },
        rate_id: { type: "string", maxLength: 120, pattern: "^[A-Za-z0-9]+(?:_[A-Za-z0-9]+){0,9}$", description: "rate_id of one rate from get_property." },
        expected_total: { type: "number", minimum: 0, description: "That rate's price.total from get_property; the tool refuses if the page shows a different total." },
        page_url: { type: "string", maxLength: 400, description: "get_property's property.page_url. When the tab is not on that property page, the tool opens it instead of selecting (status opening_property_page); list tools again and call select_room with the same input." }
      }
    },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false,
          required: ["status", "property_id", "rate_id", "room_id", "room_name", "partner_offer", "check_in", "check_out", "adults", "children", "rooms", "currency", "displayed_total", "taxes_and_fees_excluded", "cancellation", "fits_party", "signed_in", "next_tool"],
          properties: {
            status: { const: "navigation_scheduled", description: "\"I'll reserve\" is pressed right after this result; the outcome is read with get_checkout_step." },
            property_id: { type: "string" }, rate_id: { type: "string" }, room_id: { type: ["string", "null"] }, room_name: { type: "string", maxLength: 300 },
            partner_offer: { type: "boolean", description: "A Partner Offer: checkout opens on Booking.com's partner page, and the price, cancellation terms and availability there can differ from the property page." },
            check_in: { type: ["string", "null"] }, check_out: { type: ["string", "null"] },
            adults: { type: ["integer", "null"] }, children: { type: ["integer", "null"] }, rooms: { type: ["integer", "null"] },
            currency: { type: ["string", "null"] }, displayed_total: { type: "number" },
            taxes_and_fees_excluded: { type: ["string", "null"], maxLength: 600, description: "Fees the property page lists as not included in displayed_total, or null." },
            cancellation: { type: ["string", "null"], maxLength: 600 },
            fits_party: { type: ["boolean", "null"], description: "Whether the rate's listed places hold every adult and child the page shows, as get_property's fits_party; null when the page lists no capacity for it." },
            signed_in: { type: ["boolean", "null"] },
            next_tool: { const: "get_checkout_step", description: "Call it after listing tools again, once the tab has left the property page; the press and its outcome are not confirmed by this result." }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "page_url", "next_tool"],
          properties: {
            status: { const: "opening_property_page", description: "The tab was not on the property page; it loads page_url right after this result. Nothing was selected." },
            page_url: { type: "string" }, next_tool: { const: "select_room" }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
          properties: {
            status: { const: "error" },
            error_kind: { enum: ["invalid_input", "wrong_page", "unsupported_language", "challenge", "rate_not_found", "party_not_covered", "price_changed", "selection_present", "login_required", "site_changed", "canceled"] },
            error_message: { type: "string", maxLength: 600 },
            current_total: { type: ["number", "null"] }
          }
        }
      ]
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  },
  execute: async (input, context = {}) => {
    const fail = (error_kind, error_message, extra) => ({
      status: "error",
      error_kind,
      error_message,
      ...extra
    });
    const allowedKeys = ["property_id", "rate_id", "expected_total", "page_url"];
    const isCanceled = () => !!context.signal?.aborted;
    const isDateString = value => {
      return typeof value === "string"
        && /^\d{4}-\d{2}-\d{2}$/.test(value)
        && Number.isFinite(Date.parse(value + "T00:00:00Z"))
        && new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
    };
    const isPropertyPath = pathname => /^\/hotel\/[a-z]{2}\/[A-Za-z0-9._-]+\.html$/.test(pathname);
    const readRawText = element => {
      return element ? (element.textContent || "").replace(/\s+/g, " ").trim() : "";
    };
    const readText = element => readRawText(element).slice(0, 600);
    const getByTestId = testId => document.querySelector('[data-testid="' + testId + '"]');
    const readScriptsText = () => {
      return [...document.querySelectorAll("script")]
        .map(script => script.textContent || "")
        .join("\n");
    };
    const readConfigValue = (scriptsText, pattern) => {
      return (pattern.exec(scriptsText) || [])[1] ?? null;
    };
    const readCount = (pattern, source) => {
      const match = pattern.exec(source);
      return match ? Number(match[1]) : null;
    };
    const readPartyKey = url => {
      return [
        url.searchParams.get("group_adults"),
        url.searchParams.get("group_children") ?? "0",
        url.searchParams.get("no_rooms") ?? "1",
        url.searchParams.getAll("age").sort().join(",")
      ].join("|");
    };
    const parsePageUrl = value => {
      let pageUrl = null;
      try {
        pageUrl = typeof value === "string" && value.length <= 400 ? new URL(value) : null;
      } catch {
        pageUrl = null;
      }
      const hasValidAdults = /^\d{1,2}$/.test(pageUrl?.searchParams.get("group_adults") || "");
      const hasValidDates = [
        pageUrl?.searchParams.get("checkin"),
        pageUrl?.searchParams.get("checkout")
      ].every(isDateString);
      const isValidPageUrl = !!pageUrl
        && pageUrl.origin === "https://www.booking.com"
        && !pageUrl.username
        && !pageUrl.password
        && isPropertyPath(pageUrl.pathname)
        && hasValidDates
        && hasValidAdults;
      return isValidPageUrl ? pageUrl : null;
    };
    const validateInput = rawInput => {
      const hasOnlyAllowedKeys = rawInput
        && typeof rawInput === "object"
        && !Array.isArray(rawInput)
        && !Object.keys(rawInput).some(key => !allowedKeys.includes(key));
      if (!hasOnlyAllowedKeys) {
        return fail(
          "invalid_input",
          "Input must contain only property_id, rate_id, expected_total and page_url."
        );
      }
      if (typeof rawInput.property_id !== "string" || !/^\d{1,20}$/.test(rawInput.property_id)) {
        return fail(
          "invalid_input",
          "property_id must be the numeric ID from get_property."
        );
      }
      if (
        typeof rawInput.rate_id !== "string"
        || rawInput.rate_id.length > 120
        || !/^[A-Za-z0-9]+(?:_[A-Za-z0-9]+){0,9}$/.test(rawInput.rate_id)
      ) {
        return fail("invalid_input", "rate_id must be a rate_id from get_property.");
      }
      if (
        typeof rawInput.expected_total !== "number"
        || !Number.isFinite(rawInput.expected_total)
        || rawInput.expected_total < 0
      ) {
        return fail(
          "invalid_input",
          "expected_total must be the rate's price.total from get_property."
        );
      }
      let pageUrl = null;
      if (rawInput.page_url !== undefined) {
        pageUrl = parsePageUrl(rawInput.page_url);
        if (!pageUrl) {
          return fail(
            "invalid_input",
            "page_url must be get_property's property.page_url, a dated www.booking.com property page."
          );
        }
      }
      return {
        property_id: rawInput.property_id,
        rate_id: rawInput.rate_id,
        expected_total: rawInput.expected_total,
        page_url: pageUrl
      };
    };
    const openTargetPageIfNeeded = pageUrl => {
      if (!pageUrl) return null;
      const currentUrl = new URL(window.location.href);
      const matchesPageUrl = currentUrl.origin === pageUrl.origin
        && currentUrl.pathname === pageUrl.pathname
        && ["checkin", "checkout"].every(name => {
          return currentUrl.searchParams.get(name) === pageUrl.searchParams.get(name);
        })
        && readPartyKey(currentUrl) === readPartyKey(pageUrl);
      if (matchesPageUrl) return null;
      setTimeout(() => window.location.assign(pageUrl.href), 100);
      return {
        status: "opening_property_page",
        page_url: pageUrl.href,
        next_tool: "select_room"
      };
    };
    const readPageCounts = occupancyText => ({
      adults: readCount(/(\d+)\s+adults?/i, occupancyText),
      children: readCount(/(\d+)\s+child(?:ren)?/i, occupancyText) ?? 0,
      rooms: readCount(/(\d+)\s+rooms?/i, occupancyText)
    });
    const validateAppliedParty = (pageUrl, occupancyText) => {
      if (!pageUrl || !occupancyText) return null;
      const [expectedAdults, expectedChildren, expectedRooms, expectedAges] = readPartyKey(pageUrl).split("|");
      const shownCounts = readPageCounts(occupancyText);
      const room1Value = document.querySelector('#hprt-form input[name="room1"]')?.getAttribute("value");
      const shownAges = room1Value
        ? room1Value
            .split(",")
            .filter(token => /^\d+$/.test(token))
            .sort()
            .join(",")
        : null;
      const adultsMismatch = shownCounts.adults !== Number(expectedAdults);
      const childrenMismatch = shownCounts.children !== Number(expectedChildren);
      const roomsMismatch = shownCounts.rooms !== null && shownCounts.rooms !== Number(expectedRooms);
      const agesMismatch = shownAges !== null && shownAges !== expectedAges;
      if (!adultsMismatch && !childrenMismatch && !roomsMismatch && !agesMismatch) return null;
      return fail(
        "wrong_page",
        "The property page shows "
          + occupancyText
          + (shownAges ? " (child ages " + shownAges + ")" : "")
          + ", not the party in page_url; read the property again with get_property. Nothing was selected."
      );
    };
    const findRateRow = (rateRows, rateId) => {
      const matches = rateRows.filter(row => row.getAttribute("data-block-id") === rateId);
      return matches.length === 1 ? matches[0] : null;
    };
    const findRoomHeader = (rateRows, targetRow) => {
      let roomHeader = null;
      for (const rateRow of rateRows) {
        const headerCell = rateRow.querySelector("th.hprt-table-cell-roomtype");
        if (headerCell) roomHeader = headerCell;
        if (rateRow === targetRow) return roomHeader;
      }
      return null;
    };
    const findOneRoomOption = selectElement => {
      if (!selectElement) return null;
      return [...selectElement.querySelectorAll("option")].find(option => {
        return option.getAttribute("value") === "1"
          && !option.disabled
          && !option.closest("optgroup[disabled]");
      }) || null;
    };
    const readRateCapacity = rateRow => {
      const occupancyCellText = readRawText(rateRow.querySelector(".hprt-table-cell-occupancy"));
      const sleepsText = readRawText(rateRow.querySelector(".hprt-conditions-sleeps"));
      const guestsLine = /^Guests?:/i.test(sleepsText) ? sleepsText : "";
      const maxAdults = readCount(/Max\.? adults?:\s*(\d+)/i, occupancyCellText)
        ?? readCount(/(\d+)\s+adults?\b/i, guestsLine);
      const maxChildren = maxAdults === null
        ? null
        : readCount(/Max\.? child(?:ren)?:\s*(\d+)/i, occupancyCellText)
          ?? readCount(/(\d+)\s+child(?:ren)?\b/i, guestsLine)
          ?? 0;
      const maxPeople = readCount(/Max\.? people:\s*(\d+)/i, occupancyCellText)
        ?? readCount(/(\d+)\s+(?:people|guests)\b/i, guestsLine)
        ?? (/Only for 1 guest/i.test(occupancyCellText) ? 1 : null);
      return {
        occupancyCellText,
        maxAdults,
        maxChildren,
        maxPeople
      };
    };
    const formatPlural = (count, singular, plural) => {
      return count + " " + (count === 1 ? singular : plural);
    };
    const readRateTotal = priceBlock => {
      const totalElement = priceBlock?.querySelector(".bui-price-display__value");
      const priceText = readText(totalElement?.querySelector("span") || totalElement);
      const numericToken = /[\d][\d,.']*/.exec(priceText)?.[0];
      const displayedTotal = numericToken && /^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(numericToken)
        ? Number(numericToken.replace(/,/g, ""))
        : null;
      return { priceText, displayedTotal };
    };
    const readReserveButton = () => {
      const visibleButtons = [...document.querySelectorAll("#hprt-form button.js-reservation-button")]
        .filter(button => button.getClientRects().length);
      if (visibleButtons.length !== 1 || visibleButtons[0].disabled) return null;
      return visibleButtons[0];
    };

    const validatedInput = validateInput(input);
    if (validatedInput.status === "error") return validatedInput;
    if (isCanceled()) return fail("canceled", "Canceled; nothing was selected.");

    const pageRedirect = openTargetPageIfNeeded(validatedInput.page_url);
    if (pageRedirect) return pageRedirect;

    const onBookingPropertyPage = window.location.origin === "https://www.booking.com"
      && isPropertyPath(window.location.pathname);
    if (!onBookingPropertyPage) {
      return fail(
        "wrong_page",
        "Open the property page for your dates (get_property's property.page_url) in this tab first. Nothing was selected."
      );
    }
    if (!/^en(-|$)/i.test(document.documentElement.getAttribute("lang") || "")) {
      return fail(
        "unsupported_language",
        "This tool reads English labels; switch the Booking.com page language to English first."
      );
    }

    const scriptsText = readScriptsText();
    const ratesTable = document.querySelector("#hprt-table");
    const bodyText = readRawText(document.body);
    const looksLikeChallenge = !ratesTable
      && /awswaf|AwsWafIntegration/i.test(scriptsText)
      && /JavaScript is disabled|verify you are human/i.test(bodyText);
    if (looksLikeChallenge) {
      return fail("challenge", "The page is a bot check, not a property page.");
    }

    const pagePropertyId = readConfigValue(scriptsText, /\bb_hotel_id\s*:\s*'(\d+)'/);
    if (pagePropertyId !== validatedInput.property_id) {
      return fail(
        "wrong_page",
        "The open property page is not property " + validatedInput.property_id + ". Nothing was selected."
      );
    }

    const occupancyText = readText(getByTestId("occupancy-config"));
    const appliedPartyError = validateAppliedParty(validatedInput.page_url, occupancyText);
    if (appliedPartyError) return appliedPartyError;

    if (!ratesTable) {
      return fail(
        "wrong_page",
        "The property page shows no rates; open it with check-in and check-out dates. Nothing was selected."
      );
    }

    const rateRows = [...ratesTable.querySelectorAll("tr.js-rt-block-row")];
    const roomSelects = [...ratesTable.querySelectorAll('select[name^="nr_rooms_"]')];
    const hasOtherSelection = roomSelects.some(selectElement => {
      return selectElement.value !== "0"
        && selectElement.getAttribute("name") !== "nr_rooms_" + validatedInput.rate_id;
    });
    if (hasOtherSelection) {
      return fail(
        "selection_present",
        "Another rate already has rooms selected on this page; reload the page to clear it. Nothing was selected."
      );
    }

    const rateRow = findRateRow(rateRows, validatedInput.rate_id);
    if (!rateRow) {
      return fail(
        "rate_not_found",
        "The page has no rate " + validatedInput.rate_id + "; read the property again with get_property."
      );
    }

    const roomHeader = findRoomHeader(rateRows, rateRow);
    const roomLink = roomHeader?.querySelector("a[data-room-id], a.hprt-roomtype-link");
    if (!roomLink || !readText(roomLink)) {
      return fail("site_changed", "The rate cannot be matched to a room on the page.");
    }

    const roomIdValue = roomLink.getAttribute("data-room-id") || "";
    const roomId = /^\d{1,20}$/.test(roomIdValue) ? roomIdValue : null;
    const isPartnerOffer = rateRow.classList.contains("tpi_table__row")
      || /\bPartner Offer\b/.test(
        readRawText(rateRow.querySelector(".hprt-table-cell-conditions"))
      );

    const roomSelect = rateRow.querySelector('select[name="nr_rooms_' + validatedInput.rate_id + '"]');
    const oneRoomOption = findOneRoomOption(roomSelect);
    const selectUnavailable = !roomSelect
      || roomSelect.disabled
      || roomSelect.matches(":disabled")
      || !oneRoomOption;
    if (selectUnavailable) {
      return fail("rate_not_found", "The page does not offer one room of this rate.");
    }

    const pageCounts = readPageCounts(occupancyText);
    const rateCapacity = readRateCapacity(rateRow);
    const partyAdults = pageCounts.adults;
    const partyChildren = pageCounts.children;
    const lacksAdultCapacity = partyAdults !== null && (
      (rateCapacity.maxPeople !== null && rateCapacity.maxPeople < partyAdults)
      || (rateCapacity.maxAdults !== null && rateCapacity.maxAdults < partyAdults)
    );
    if (lacksAdultCapacity) {
      const capacityText = rateCapacity.maxAdults !== null
        ? formatPlural(rateCapacity.maxAdults, "adult", "adults")
        : formatPlural(rateCapacity.maxPeople, "guest", "guests");
      return fail(
        "party_not_covered",
        "This rate has places for "
          + capacityText
          + ", fewer than the "
          + formatPlural(partyAdults, "adult", "adults")
          + " the page shows ("
          + occupancyText
          + "); choose a rate get_property lists for this party. Nothing was selected."
      );
    }

    const fitsParty = partyAdults === null || (
      rateCapacity.maxPeople === null && rateCapacity.maxAdults === null
    )
      ? null
      : !(
          (rateCapacity.maxPeople !== null
            && rateCapacity.maxPeople < partyAdults + partyChildren)
          || (rateCapacity.maxAdults !== null
            && rateCapacity.maxAdults + rateCapacity.maxChildren < partyAdults + partyChildren)
        );

    const priceBlock = rateRow.querySelector(".hprt-price-block");
    const isMembersOnlyPreview = priceBlock?.querySelector(".prd-genius-preview-rate-inline")
      || /members-only price/i.test(readRawText(priceBlock));
    if (isMembersOnlyPreview) {
      return fail(
        "login_required",
        "This rate is a members-only preview; it needs a signed-in Booking.com account. Nothing was selected."
      );
    }

    const { priceText, displayedTotal } = readRateTotal(priceBlock);
    if (displayedTotal === null) {
      return fail("site_changed", "The rate's total cannot be read.");
    }
    if (displayedTotal !== validatedInput.expected_total) {
      return fail(
        "price_changed",
        "The page shows "
          + priceText
          + " for this rate, not "
          + validatedInput.expected_total
          + ". Nothing was selected.",
        { current_total: displayedTotal }
      );
    }

    const reserveButton = readReserveButton();
    if (!reserveButton) {
      return fail(
        "site_changed",
        "The page has no single \"I'll reserve\" button. Nothing was selected."
      );
    }
    if (isCanceled()) return fail("canceled", "Canceled; nothing was selected.");

    const conditionsCell = rateRow.querySelector(".hprt-table-cell-conditions");
    const excludedFees = rateRow.querySelector(".js-us-excluded-fees");
    const underPriceText = readText(rateRow.querySelector(".prd-taxes-and-fees-under-price"));
    const profileVisible = !!getByTestId("header-profile");
    const signInVisible = !!getByTestId("header-sign-in-button");
    const currencyLabel = readText(getByTestId("header-currency-picker-trigger"));

    roomSelect.value = "1";
    roomSelect.dispatchEvent(new Event("change", { bubbles: true }));
    setTimeout(() => reserveButton.click(), 100);

    return {
      status: "navigation_scheduled",
      property_id: validatedInput.property_id,
      rate_id: validatedInput.rate_id,
      room_id: roomId,
      room_name: readText(roomLink).slice(0, 300),
      partner_offer: isPartnerOffer,
      check_in: readConfigValue(
        scriptsText,
        /"b_checkin_date"\s*:\s*'(\d{4}-\d{2}-\d{2})'/
      ),
      check_out: readConfigValue(
        scriptsText,
        /"b_checkout_date"\s*:\s*'(\d{4}-\d{2}-\d{2})'/
      ),
      adults: pageCounts.adults,
      children: occupancyText ? pageCounts.children : null,
      rooms: pageCounts.rooms,
      currency: /^[A-Z]{3}$/.test(currencyLabel) ? currencyLabel : null,
      displayed_total: displayedTotal,
      taxes_and_fees_excluded: excludedFees
        ? readText(excludedFees).replace(/^Excluded:\s*/i, "")
        : /^\+/.test(underPriceText)
          ? underPriceText.replace(/^\+\s*/, "")
          : null,
      cancellation: readText(
        conditionsCell?.querySelector(
          '[data-testid="cancellation-policy"] [data-testid="policy-title"]'
        )
      ) || null,
      fits_party: fitsParty,
      signed_in: profileVisible === signInVisible ? null : profileVisible,
      next_tool: "get_checkout_step"
    };
  }
}]
