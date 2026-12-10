[{
  kind: "cdp",
  match: { url_patterns: ["https://www.google.com/travel/flights/booking*"] },
  tool: {
    name: "continue_to_airline",
    description: "On Google Flights' booking page, press \"Continue\" for one booking option: seller, and fare_name when the seller lists several fares, exactly as get_booking_options returned them (omit fare_name or pass null for sellers without per-fare cards, such as most travel agencies). Options collapsed behind \"N more booking options\" are expanded first. For an option sold as separate tickets, Google first shows one Continue per ticket: the tool then returns status separate_tickets with each ticket's seller, and each ticket is opened by calling it again with that seller. Google opens the seller's site in a NEW TAB of the same browser with the chosen flights and fare already in the seller's cart (for United: its Traveler Info checkout page); new_tab_target_id and new_tab_url identify that tab when it appears within 10 s, and are null otherwise. The Google Flights tab stays on the booking page and keeps its tools: every tool runs in the tab it is listed for, so no tab needs to be focused or closed before calling this tool again for another seller or starting a new search_flights. The seller's tab has no Google Flights tools; read it with the browser's own page or tab controls. If it stays on google.com/travel/clk for more than about 20 s, close it and call this tool again. This tool books and pays nothing; the purchase happens on the seller's site and is the user's decision. Needs a trusted click, so it runs as a cdp tool.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["seller"],
      properties: {
        seller: { type: "string", minLength: 1, maxLength: 80, description: "e.g. \"United\"" },
        fare_name: { type: ["string", "null"], minLength: 1, maxLength: 80, description: "e.g. \"Economy\"; omit or null for a seller without per-fare cards." },
        expected_price: { type: "number", minimum: 0, description: "Refuse if the fare's displayed price differs (from get_booking_options)." }
      }
    },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false, required: ["status", "seller", "fare_name", "price", "new_tab_url", "new_tab_target_id", "next_step"],
          properties: {
            status: { enum: ["opened", "clicked"], description: "opened: the seller's tab was seen; clicked: Continue was pressed but no new tab appeared within 10 s." },
            seller: { type: "string" }, fare_name: { type: ["string", "null"] }, price: { type: ["number", "null"] },
            new_tab_url: { type: ["string", "null"] },
            new_tab_target_id: { type: ["string", "null"] },
            next_step: { type: "string" }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "tickets", "next_step"],
          description: "The option is sold as separate tickets: Google opened a dialog with one Continue per ticket instead of a seller tab. Nothing is in any cart yet.",
          properties: {
            status: { const: "separate_tickets" },
            tickets: {
              type: "array",
              items: {
                type: "object", additionalProperties: false, required: ["leg", "seller", "price", "currency_label"],
                properties: { leg: { type: ["string", "null"], description: "e.g. \"Departing flight\"" }, seller: { type: "string" }, price: { type: "number" }, currency_label: { type: "string" } }
              }
            },
            next_step: { type: "string" }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_message"],
          properties: {
            status: { enum: ["not_found", "price_changed", "error"] },
            error_message: { type: "string" },
            available: { type: "array", items: { type: "string" } }
          }
        }
      ]
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  },
  execute: async (input, context = {}) => {
    const seller = String(input?.seller || "").trim();
    const fare = String(input?.fare_name || "").trim() || null;
    if (!seller) return { status: "error", error_message: "seller is required." };

    const focusInvokingTab = async () => {
      // Act on the tab the tool was invoked for, in the foreground: a seller tab opened by an earlier call takes focus,
      // and clicks in a background tab never settle.
      const target = context.matches?.[0]?.top_target_id;
      if (target && (await currentTab()).targetId !== target) await switchTab(target);
      await cdp("Page.bringToFront");
    };
    const findBookingOption = async () => {
      return js(({ seller, fare }) => {
        const buttons = [...document.querySelectorAll('button[aria-label^="Continue to book with"]')];
        const labels = [...new Set(buttons.map(button => button.getAttribute("aria-label")))];
        const sameText = (left, right) => (left || "").toLowerCase() === (right || "").toLowerCase();
        const parseContinueLabel = aria => {
          const normalized = aria.replace(/\s+/g, " ");
          const match = /^Continue to book with (.+?) for ([\d,]+(?:\.\d+)?) /.exec(normalized);
          if (!match) return null;

          const head = match[1];
          const individually = /booked individually/i.test(aria);
          const direct = / airline$/.exec(head);
          const comma = head.indexOf(", ");
          const sellerName = direct
            ? head.slice(0, direct.index)
            : individually || comma < 0 ? head : head.slice(0, comma);
          const fareName = direct || individually || comma < 0 ? null : head.slice(comma + 2);
          const inDialog = buttons.some(button => {
            return button.getAttribute("aria-label") === aria && button.closest('[role="dialog"]');
          });

          return {
            label: aria,
            inDialog,
            seller: sellerName,
            fare: fareName,
            price: Number(match[2].replace(/,/g, ""))
          };
        };

        const options = labels.map(parseContinueLabel).filter(Boolean);
        const bySeller = options.filter(option => sameText(option.seller, seller));
        const noFareOptions = bySeller.filter(option => option.fare === null);
        const matches = fare
          ? bySeller.filter(option => sameText(option.fare, fare))
          : noFareOptions.length ? noFareOptions : bySeller;
        const dialogOpen = [...document.querySelectorAll('[role="dialog"]')].some(dialog => {
          return dialog.getClientRects().length > 0 && dialog.querySelector('button[aria-label^="Continue to book with"]');
        });

        return {
          match: matches.length === 1 ? matches[0] : null,
          ambiguous: matches.length > 1,
          labels,
          dialogOpen,
          onBooking: /\/travel\/flights\/booking/.test(location.pathname)
        };
      }, { arg: { seller, fare } });
    };
    const visibleOptionSelector = label => {
      return 'button[aria-label="' + label.replace(/"/g, '\\"') + '"]';
    };
    const ensureOptionVisible = async selector => {
      if (await waitForElement(selector, { state: "visible", timeoutSec: 1 })) return true;
      await click('button[aria-label$="more booking options"]', { timeoutSec: 10 });
      return waitForElement(selector, { state: "visible", timeoutSec: 10 });
    };
    const closeSeparateTicketsDialog = async () => {
      const ticketButtons = '[role="dialog"] button[aria-label^="Continue to book with"]';
      await click('[role="dialog"] button[aria-label="Close dialog"]', { timeoutSec: 5 }).catch(() => {});
      return waitForElement(ticketButtons, { state: "hidden", timeoutSec: 5 });
    };
    const listTargetIds = async () => {
      try {
        return ((await cdp("Target.getTargets")).targetInfos || []).map(target => target.targetId);
      } catch {
        return [];
      }
    };
    const findNewSellerTab = async before => {
      const targets = ((await cdp("Target.getTargets")).targetInfos || []).filter(target => {
        return target.type === "page"
          && !before.includes(target.targetId)
          && /^https?:/.test(target.url)
          && !/google\.com/.test(new URL(target.url).hostname);
      });
      return targets[0] || null;
    };
    const readSeparateTicketsDialog = async () => {
      return js(() => {
        const dialog = [...document.querySelectorAll('[role="dialog"]')].find(node => {
          return node.getClientRects().length > 0 && node.querySelector('button[aria-label^="Continue to book with"]');
        });
        if (!dialog) return null;

        // Walk the dialog in document order; each ticket's Continue follows its "Departing flight" / "Returning flight" heading.
        const tickets = [];
        let leg = null;
        for (const element of dialog.querySelectorAll("div, span, h2, h3, h4, p, button")) {
          const own = [...element.childNodes]
            .filter(node => node.nodeType === 3)
            .map(node => node.textContent)
            .join("")
            .trim();
          leg = (/^(Departing|Returning) flight|^Flight \d+/i.exec(own) || [])[0] || leg;
          if (!element.matches('button[aria-label^="Continue to book with"]')) continue;

          const match = /^Continue to book with (.+?)(?: airline)? for ([\d,]+(?:\.\d+)?) ([^.(]+?)(?: \(|\.|$)/.exec(
            element.getAttribute("aria-label").replace(/\s+/g, " ")
          );
          if (!match) continue;

          tickets.push({
            leg,
            seller: match[1],
            price: Number(match[2].replace(/,/g, "")),
            currency_label: match[3].trim()
          });
        }
        return tickets;
      });
    };

    await focusInvokingTab();
    const found = await findBookingOption();
    if (!found.onBooking) {
      return { status: "error", error_message: "Not on Google Flights' booking page; choose flights with select_flight first." };
    }

    const available = found.labels.map(label => label.replace(/^Continue to book with /, ""));
    if (found.ambiguous) {
      return {
        status: "not_found",
        error_message: seller + " lists several fares; pass fare_name exactly as get_booking_options returned it.",
        available
      };
    }
    if (!found.match) {
      return {
        status: "not_found",
        error_message: "No " + (fare ? "\"" + fare + "\" fare from " : "option from ") + seller + " on this booking page.",
        available
      };
    }

    const price = found.match.price;
    if (typeof input.expected_price === "number" && Math.abs(price - input.expected_price) > 0.5) {
      return {
        status: "price_changed",
        error_message: "The " + (fare || seller) + " option now shows " + price + ", not " + input.expected_price + ". Nothing was pressed; call get_booking_options again."
      };
    }

    const selector = visibleOptionSelector(found.match.label);
    if (!await ensureOptionVisible(selector)) {
      return {
        status: "error",
        error_message: "The option is collapsed and did not appear after expanding \"more booking options\". Nothing was pressed."
      };
    }

    // A separate-tickets dialog left open by an earlier call covers every option on the page behind it.
    if (found.dialogOpen && !found.match.inDialog) {
      if (!await closeSeparateTicketsDialog()) {
        return {
          status: "error",
          error_message: "Google's \"Purchase separate tickets\" dialog is open and could not be closed. Nothing was pressed."
        };
      }
    }

    const before = await listTargetIds();
    try {
      await click(selector, { timeoutSec: 10 });
    } catch (error) {
      return {
        status: "error",
        error_message: "Could not press Continue for " + seller + ": " + String(error?.message || error).split("\n")[0].slice(0, 200)
      };
    }

    let opened = null;
    let tickets = null;
    for (let i = 0; i < 20 && !opened && !tickets; i++) {
      await waitMs(500);
      try {
        opened = await findNewSellerTab(before);
      } catch {
        break;
      }
      // Separate-ticket options open a "Purchase separate tickets" dialog with one Continue per ticket instead of a tab.
      if (!opened && !found.match.inDialog) tickets = await readSeparateTicketsDialog();
    }

    if (tickets?.length) {
      return {
        status: "separate_tickets",
        tickets,
        next_step: "Google opened its \"Purchase separate tickets\" dialog on this page. Call continue_to_airline once per ticket with that ticket's seller (" + tickets.map(ticket => ticket.seller).join(", ") + "), one right after the other; each opens that seller's site in a new tab."
      };
    }

    return {
      status: opened ? "opened" : "clicked",
      seller: found.match.seller,
      fare_name: found.match.fare,
      price,
      new_tab_url: opened ? opened.url : null,
      new_tab_target_id: opened ? opened.targetId : null,
      next_step: (opened
        ? "The seller's site opened in tab " + opened.targetId + " with the chosen flights in its cart."
        : "Continue was pressed but no seller tab appeared within 10 s; check the browser's tabs before pressing again.")
        + (opened ? " That tab has no Google Flights tools." : "")
        + " This Google Flights tab and its tools are unchanged, so another seller or a new search needs no tab switch. Do not purchase without the user's explicit confirmation of the itinerary and total."
    };
  }
}]
