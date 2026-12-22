[{
  kind: "page",
  match: { url_patterns: ["https://secure.booking.com/*"] },
  tool: {
    name: "get_checkout_step",
    description: "Read Booking.com's checkout page open in this tab, reached with select_room: secure.booking.com/book.html, or tpi_book for a Partner Offer (partner_offer true): the current step (your_details or finish_booking), the property, check-in and check-out dates and times, what is selected (nights, rooms, party and room names), Booking.com's warning when the selection cannot hold the party (party_warning), the total including taxes and fees with its currency, the taxes note, the cancellation policy and whether the browser is signed in. Read-only: never types, clicks or navigates. Elsewhere it returns wrong_page. English pages only.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false,
          required: ["status", "step", "partner_offer", "seller", "payment_timing", "property_id", "property_name", "check_in", "check_out", "check_in_time", "check_out_time", "selection", "units", "party_warning", "total", "currency", "total_text", "price_notes", "cancellation", "signed_in"],
          properties: {
            status: { const: "ok" },
            step: { enum: ["your_details", "finish_booking", "other"], description: "your_details asks for the guest's name and contact details; finish_booking asks for payment." },
            seller: { type: ["string", "null"], maxLength: 200, description: "On a partner checkout's finish_booking step, the travel company the booking is with, as the page names it; null otherwise." },
            payment_timing: { type: ["string", "null"], maxLength: 300, description: "On the finish_booking step, when and how Booking.com says the stay is paid, for example \"Pay online. You'll pay when you complete this booking.\"; null on other steps." },
            partner_offer: { type: "boolean", description: "True on the partner checkout (tpi_book) a Partner Offer opens. Its price and cancellation terms are the partner's and can differ from the property page." },
            property_id: { type: ["string", "null"] }, property_name: { type: ["string", "null"], maxLength: 300 },
            check_in: { type: ["string", "null"], description: "YYYY-MM-DD" }, check_out: { type: ["string", "null"], description: "YYYY-MM-DD" },
            check_in_time: { type: ["string", "null"], maxLength: 100 }, check_out_time: { type: ["string", "null"], maxLength: 100 },
            selection: { type: ["string", "null"], maxLength: 300, description: "For example \"2 nights, 1 room for 2 adults\"; null on the final step, which does not show it." },
            units: { type: "array", maxItems: 20, items: { type: "string", maxLength: 300 }, description: "Selected rooms, for example \"1 x Double or Twin Room\", or the room name alone where a partner checkout shows no count; empty on the final step." },
            party_warning: { type: ["string", "null"], maxLength: 300, description: "Booking.com's alert that the selection cannot hold the party, for example \"Your selection accommodates fewer than 3 guests. You need to fit 1 child (5 years old).\"; the stay is then for fewer people than searched. Null when the page shows none." },
            total: { type: ["number", "null"], description: "The price summary's total, which Booking.com says includes taxes and fees unless price_notes says otherwise." },
            currency: { type: ["string", "null"] }, total_text: { type: ["string", "null"], maxLength: 100 },
            price_notes: { type: "array", maxItems: 10, items: { type: "string", maxLength: 300 }, description: "Lines under the total, such as \"Includes taxes and fees\" or the amount in the property's currency." },
            cancellation: { type: ["string", "null"], maxLength: 300 },
            signed_in: { type: ["boolean", "null"] }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
          properties: {
            status: { const: "error" },
            error_kind: { enum: ["invalid_input", "wrong_page", "unsupported_language", "site_changed"] },
            error_message: { type: "string", maxLength: 600 }
          }
        }
      ]
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  execute: async (input) => {
    const fail = (error_kind, error_message) => ({ status: "error", error_kind, error_message });
    const partnerPage = /^\/tpi_book(?:\.[a-z]{2}(?:-[a-z]{2})?)?\.html$/.test(window.location.pathname);

    const hasNoInput =
      input === undefined ||
      input === null ||
      (typeof input === "object" && !Array.isArray(input) && !Object.keys(input).length);
    if (!hasNoInput) return fail("invalid_input", "This tool takes no input.");

    const onSecureBookingOrigin = window.location.origin === "https://secure.booking.com";
    const onSupportedPath = window.location.pathname === "/book.html" || partnerPage;
    if (!onSecureBookingOrigin || !onSupportedPath) {
      return fail("wrong_page", "This is not Booking.com's checkout page; use select_room on a property page to get there.");
    }
    if (!/^en(-|$)/i.test(document.documentElement.getAttribute("lang") || "")) {
      return fail("unsupported_language", "This tool reads English labels; switch the Booking.com page language to English first.");
    }

    const INLINE = new Set(["SPAN", "STRONG", "B", "EM", "I", "A", "SMALL", "LABEL", "TIME", "SUP", "SUB"]);
    const text = (element, max = 300) => {
      if (!element) return null;
      const value = (element.textContent || "").replace(/\s+/g, " ").trim().slice(0, max);
      return value || null;
    };
    const isDisplayContents = node => getComputedStyle(node).display === "contents";
    const isSkippedNode = node => {
      if (node.nodeType !== 1) return true;
      if (["SCRIPT", "STYLE", "TEMPLATE", "BR"].includes(node.tagName)) return true;
      if (node.hasAttribute("hidden")) return true;
      if (node.getAttribute("data-testid") === "payment-timing-header") return true;
      if (isDisplayContents(node)) return false;
      return !node.getClientRects().length || getComputedStyle(node).visibility === "hidden";
    };
    const blocks = element => {
      const output = [];
      let line = "";
      const walk = node => {
        for (const child of node.childNodes) {
          if (child.nodeType === 3) {
            line += child.textContent || "";
            continue;
          }
          if (child.tagName === "BR") {
            output.push(line);
            line = "";
            continue;
          }
          if (isSkippedNode(child)) continue;
          if (INLINE.has(child.tagName) || isDisplayContents(child)) {
            line += " ";
            walk(child);
            line += " ";
            continue;
          }
          output.push(line);
          line = "";
          walk(child);
          output.push(line);
          line = "";
        }
      };
      if (element && !(element.nodeType === 1 && isSkippedNode(element))) {
        if (element.nodeType === 3) line = element.textContent || "";
        else walk(element);
      }
      output.push(line);
      return output
        .map(value => value.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim())
        .filter(Boolean);
    };
    const visible = (element, max = 300) => {
      if (!element) return null;
      const value = blocks(element).join(" ").slice(0, max);
      return value || null;
    };
    const lines = (element, includeHidden = false) => {
      const output = [];
      const walk = node => {
        for (const child of node.children) {
          if (["SCRIPT", "STYLE", "TEMPLATE"].includes(child.tagName)) continue;
          if (!includeHidden && isSkippedNode(child)) continue;
          const hasOwnText = [...child.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
          if (!child.children.length || hasOwnText) {
            const childLines = includeHidden ? [text(child, 1000)] : blocks(child);
            output.push(...childLines.filter(Boolean));
            continue;
          }
          walk(child);
        }
      };
      if (element) walk(element);
      return output;
    };
    const getByTestId = testId => document.querySelector('[data-testid="' + testId + '"]');
    const scripts = [...document.querySelectorAll("script")].map(script => script.textContent || "").join("\n");
    const isoDate = value => {
      const time = Date.parse(value || "");
      if (!Number.isFinite(time)) return null;
      const date = new Date(time);
      return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
    };
    const amount = value => {
      const match = /[\d][\d,]*(?:\.\d+)?/.exec(value || "");
      return match ? Number(match[0].replace(/,/g, "")) : null;
    };
    const findHeading = pattern => [...document.querySelectorAll("h1, h2, h3, div")]
      .find(element => !element.children.length && pattern.test(element.textContent || ""));
    const expandContainer = (heading, minimumLines) => {
      let current = heading;
      while (current && current.parentElement && lines(current).length < minimumLines) {
        current = current.parentElement;
      }
      return current;
    };
    const findVisibleLabel = pattern => [...document.body.querySelectorAll("div, span, strong, h3, li")]
      .find(element => !element.children.length && pattern.test(text(element) || "") && element.getClientRects().length);
    const normalizeSentences = lineList => lineList
      .map((line, index) => {
        const needsPeriod = index < lineList.length - 1 && /[\p{L}\p{N})"'”’]$/u.test(line);
        return needsPeriod ? line + "." : line;
      })
      .join(" ");
    const nextNonEmptyBlock = node => {
      for (let current = node?.nextSibling; current; current = current.nextSibling) {
        const found = blocks(current);
        if (found.length) return found;
      }
      return [];
    };
    const findAnnouncement = lineList => lineList.find(line => /\. Step \d of 3\.$/.test(line));
    const readDateWithLabel = pattern => {
      const match = /^(?:[A-Za-z]+, )?([A-Za-z]+ \d{1,2}, \d{4})\s*(.*)$/.exec(
        text(findVisibleLabel(pattern)?.nextElementSibling) || ""
      );
      return {
        date: match ? isoDate(match[1]) : null,
        time: match && match[2] ? match[2].slice(0, 100) : null
      };
    };
    const readDates = () => {
      const dateSummary = getByTestId("booking-details-date-summary");
      const timeElements = dateSummary ? [...dateSummary.querySelectorAll("time")] : [];
      if (timeElements.length === 2) {
        const [checkIn, checkOut] = timeElements.map(timeElement => {
          const timeLines = lines(timeElement);
          return {
            date: isoDate(timeElement.getAttribute("datetime")),
            time: timeLines[2] ? timeLines[2].slice(0, 100) : null
          };
        });
        return { checkIn, checkOut };
      }
      return {
        checkIn: readDateWithLabel(/^Check-in:$/),
        checkOut: readDateWithLabel(/^Check-out:$/)
      };
    };
    const readStep = (allLines, stepperText) => {
      const hasUserDetailsContainer = !!getByTestId("user-details-container");
      const onPartnerDetailsStep = partnerPage && /Step 2 of 3\.$/.test(stepperText);
      if (hasUserDetailsContainer || onPartnerDetailsStep) return "your_details";

      const onFinishStep =
        /Step 3 of 3\.$/.test(stepperText) ||
        !!document.querySelector('[data-testid*="payment"], iframe[src*="payment"]');
      return onFinishStep ? "finish_booking" : "other";
    };
    const readPartnerSelection = () => {
      const params = new URL(window.location.href).searchParams;
      const readCount = name => /^\d{1,2}$/.test(params.get(name) || "") ? Number(params.get(name)) : null;
      const rooms = readCount("num_rooms");
      const adults = readCount("num_adults");
      const children = readCount("num_children");
      const party = rooms && adults
        ? rooms +
          (rooms === 1 ? " room" : " rooms") +
          " for " + adults +
          (adults === 1 ? " adult" : " adults") +
          (children ? ", " + children + (children === 1 ? " child" : " children") : "")
        : null;
      const stayLength = text(findVisibleLabel(/^Total length of stay:$/)?.nextElementSibling);
      const selection = [stayLength, party].filter(Boolean).join(", ").slice(0, 300) || null;
      const units = [...document.body.querySelectorAll("strong")]
        .filter(element => text(element) === "Guests:" && blocks(element).length)
        .map(element => {
          let current = element;
          while (current && !current.querySelector("h2")) current = current.parentElement;
          return visible(current?.querySelector("h2"));
        })
        .filter(Boolean)
        .slice(0, 20);
      return { selection, units };
    };
    const readPriceNotes = (priceHeading, totalElement, totalLabel, totalText) => {
      let summary = totalElement || totalLabel;
      while (summary.parentElement && !summary.contains(priceHeading)) summary = summary.parentElement;
      const summaryLines = lines(summary);
      const stopLine = line => line === "Price information" || line === "How much will it cost to cancel?";
      if (totalElement) {
        const totalAt = summaryLines.indexOf("Total");
        const afterTotal = totalAt >= 0 ? summaryLines.slice(totalAt + 1) : [];
        const end = afterTotal.findIndex(stopLine);
        return afterTotal.slice(0, end < 0 ? undefined : end).filter(line => line !== totalText);
      }

      const priceHeadingText = text(priceHeading);
      const from = summaryLines.indexOf(priceHeadingText);
      const rest = summaryLines.slice(from + 1);
      const end = rest.findIndex(stopLine);
      return rest
        .slice(0, end < 0 ? undefined : end)
        .filter(line => line !== text(totalLabel) && line !== totalText);
    };
    const readPaymentTiming = step => {
      if (step !== "finish_booking") return null;
      const timingInput = [...document.querySelectorAll('input[name="payment-timing"]')]
        .find(element => element.checked);
      const findStandaloneOption = element => {
        if (!element) return null;
        return element.querySelectorAll('input[name="payment-timing"]').length <= 1 ? element : null;
      };
      const option = timingInput && (
        findStandaloneOption(timingInput.closest("label")) ||
        (timingInput.id && document.querySelector('label[for="' + timingInput.id + '"]')) ||
        findStandaloneOption(timingInput.parentElement)
      );
      const fallbackLines = [getByTestId("payment-timing-header"), getByTestId("payment-timing-description")]
        .filter(element => element && element.getClientRects().length && getComputedStyle(element).visibility !== "hidden")
        .map(element => text(element));
      const paymentLines = option ? blocks(option) : fallbackLines;
      return normalizeSentences(paymentLines).slice(0, 300) || null;
    };
    const readCancellation = () => {
      const policyText = visible(getByTestId("cancellation-policy"));
      if (policyText) return policyText;

      const timelineText = lines(getByTestId("cancellation-timeline"))
        .filter(line => line !== "*")
        .join(" ")
        .slice(0, 300);
      if (timelineText) return timelineText;

      const cancelHeading = [...document.body.querySelectorAll("*")].find(element => {
        const headingText = text(element, 100);
        const childRepeatsHeading = [...element.children].some(child => text(child, 100) === "How much will it cost to cancel?");
        return headingText === "How much will it cost to cancel?" && !childRepeatsHeading && element.getClientRects().length;
      });
      const wrapper = cancelHeading?.parentElement;
      const climbed = wrapper && !/^(?:SECTION|FORM|MAIN)$/.test(wrapper.tagName) ? nextNonEmptyBlock(wrapper) : [];
      const immediate = nextNonEmptyBlock(cancelHeading);
      const cancelLines = immediate.length
        ? immediate
        : /cancel|refund|charge|pay/i.test(climbed.join(" "))
          ? climbed
          : [];
      const cancelBlock = cancelLines.slice(0, 10).join(" ").slice(0, 300);
      return cancelBlock || text(findVisibleLabel(/^(?:Non-refundable|Free cancellation\b.*)$/));
    };
    const readPartyWarning = () => {
      const warningLead = [...document.body.querySelectorAll("p, div, span")].find(element => {
        const matches = /^Your selection accommodates fewer than \d+ guests?\.?$/i.test(text(element) || "");
        return !element.children.length && matches && element.getClientRects().length;
      });
      if (!warningLead) return null;
      const alertRoot = warningLead.closest('[role="alert"]') || warningLead.parentElement;
      return normalizeSentences(blocks(alertRoot)).slice(0, 300) || null;
    };

    const priceHeading = findHeading(/^\s*Your price summary\s*$/i);
    const detailsHeading = findHeading(/^\s*Your booking details\s*$/i);
    const totalElement = document.querySelector('[data-animate-price-group-name="bp_user_total_price"]');
    const totalLabel = totalElement ? null : findVisibleLabel(/^Total(?: price)?$/);
    const totalText = visible(totalElement || totalLabel?.nextElementSibling, 100);
    const rawTotalValue = totalElement?.getAttribute("data-value");
    const total = /^\d+(?:\.\d+)?$/.test(rawTotalValue || "") ? Number(rawTotalValue) : amount(totalText);
    const { checkIn, checkOut } = readDates();
    const invalidSummary =
      !priceHeading ||
      !checkIn.date ||
      !checkOut.date ||
      !Number.isFinite(total) ||
      total === null ||
      total < 0;
    if (invalidSummary) {
      return fail("site_changed", "The checkout page does not show the booking details and price summary this tool reads; Booking.com's page may have changed or still be loading.");
    }

    const details = detailsHeading ? expandContainer(detailsHeading, 6) : null;
    const detailLines = lines(details);
    const selectedAt = detailLines.indexOf("You selected");
    let selection = selectedAt >= 0 && detailLines[selectedAt + 1] ? detailLines[selectedAt + 1].slice(0, 300) : null;
    let units = selectedAt >= 0
      ? [...details.querySelectorAll("li")].map(element => visible(element)).filter(Boolean).slice(0, 20)
      : [];
    const allLines = lines(document.body);
    const stepperText = findAnnouncement(allLines) || findAnnouncement(lines(document.body, true)) || "";
    const step = readStep(allLines, stepperText);
    if (selectedAt < 0 && partnerPage && step !== "finish_booking") {
      const partnerSelection = readPartnerSelection();
      selection = partnerSelection.selection;
      units = partnerSelection.units;
    }

    const priceNotes = readPriceNotes(priceHeading, totalElement, totalLabel, totalText);
    const profileShown = !!getByTestId("header-profile");
    const signInShown = !!getByTestId("header-sign-in-button");
    const hotelId = (/\bb_hotel_id\s*[:=]\s*['"]?(\d+)/.exec(scripts) || [])[1] || null;
    const paymentTiming = readPaymentTiming(step);
    const sellerMatch = /Your booking is with (.+?)\. By completing/.exec(
      (document.body.innerText || "").replace(/\s+/g, " ")
    );
    const seller = partnerPage && step === "finish_booking" && sellerMatch && !/[{}]/.test(sellerMatch[1])
      ? sellerMatch[1].slice(0, 200)
      : null;
    const propertyNameElement =
      document.querySelector('[data-testid="property-details__metadata--property-type"]')
        ?.closest("div")
        ?.parentElement
        ?.querySelector("h1, h2") ||
      document.querySelector("h1, h2");
    const currency = totalElement ? totalElement.getAttribute("data-currency") : text(getByTestId("header-currency-picker-trigger"));
    const partnerOffer = partnerPage || allLines.includes("Partner Offer");

    return {
      status: "ok",
      step,
      seller,
      payment_timing: paymentTiming,
      partner_offer: partnerOffer,
      property_id: hotelId,
      property_name: visible(propertyNameElement),
      check_in: checkIn.date,
      check_out: checkOut.date,
      check_in_time: checkIn.time,
      check_out_time: checkOut.time,
      selection,
      units,
      party_warning: readPartyWarning(),
      total: Math.round(total * 100) / 100,
      currency: /^[A-Z]{3}$/.test(currency || "") ? currency : null,
      total_text: totalText,
      price_notes: priceNotes.slice(0, 10).map(line => line.slice(0, 300)),
      cancellation: readCancellation(),
      signed_in: profileShown === signInShown ? null : profileShown
    };
  }
}]
