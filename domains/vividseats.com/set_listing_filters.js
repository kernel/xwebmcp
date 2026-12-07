(() => {
  // @xwebmcp-inline lib/vividseats-listings-schema.js
  // Output schema of the event-page listings envelope shared by the vividseats.com listings tools.
  const vslObject = (properties, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, required, properties });
  const vslNullable = schema => ({ ...schema, type: [schema.type, "null"] });
  const VSL_STRINGS = { type: "array", items: { type: "string" } };
  const VSL_SORT_NAMES = ["lowest_price", "highest_price", "deal_score", "row_number", "section_number"];
  const VSL_PERK_NAMES = ["ada_accessible", "discount", "super_seller", "front_of_section", "club_seats", "vip"];
  const VSL_DEAL_SCORE_MINIMUMS = [10, 9, 8, 7, 6];

  const VSL_LISTING_SCHEMA = vslObject({
    position: { type: "integer", minimum: 1, description: "1-based place of the row in the listings panel when read. Changes when the page re-sorts, filters or loads more rows; never an identity." },
    listing_id: { type: "string", pattern: "^[A-Za-z0-9_-]{1,40}$", description: "Vivid Seats' listing id; pass to prepare_ticket_selection." },
    section: { type: "string", description: "The row's section as shown, e.g. \"Section 417\"." },
    row: { type: ["string", "null"] },
    tickets_text: { type: ["string", "null"], description: "The ticket count as shown, e.g. \"2 tickets\" or \"2–4 tickets\". The page only lists rows that can be bought in its selected quantity." },
    min_tickets: { type: ["integer", "null"], minimum: 1 },
    max_tickets: { type: ["integer", "null"], minimum: 1 },
    price_per_ticket: { type: "number", exclusiveMinimum: 0, description: "Price per ticket in US dollars as the row shows it." },
    price_text: { type: "string", description: "The price as the row prints it, e.g. \"$177\"." },
    fees_included: { type: "boolean", description: "The row carries Vivid Seats' 'Fees Incl.' mark. Taxes and delivery may still be added at checkout." },
    deal_score: { type: ["number", "null"], description: "Vivid Seats' deal score, 0–10." },
    deal_label: { type: ["string", "null"], description: "The deal score's label, e.g. \"Great\"." },
    badges: { ...VSL_STRINGS, description: "Badges the row shows, e.g. \"Lowest Price in Section\"." }
  });

  const VSL_PAGE_SCHEMA = vslNullable(vslObject({
    url: { type: "string", description: "The event page without its query: the event URL prepare_ticket_selection takes." },
    production_id: { type: ["integer", "null"] },
    event_name: { type: ["string", "null"] },
    venue: { type: ["string", "null"] },
    date_text: { type: ["string", "null"], description: "The local date and time as the page heading shows it." },
    quantity_prompt: { type: "boolean", description: "The page's 'How many tickets?' prompt is open over the listings; answer it with set_ticket_quantity." }
  }));

  const VSL_VIEW_SCHEMA = vslNullable(vslObject({
    quantity: { type: ["integer", "null"], minimum: 1, maximum: 8, description: "Quantity shown by the page's control (8 means '8+'). Null for Any Quantity or an unreadable control." },
    quantity_label: { type: ["string", "null"], description: "The quantity control's text, e.g. \"2 Tickets\"." },
    min_price: { type: ["number", "null"], description: "The page's minimum-price filter in US dollars; null when unset." },
    max_price: { type: ["number", "null"], description: "The page's maximum-price filter in US dollars; null when unset." },
    price_label: { type: ["string", "null"], description: "The price control's text, e.g. \"$177 - $1,648+\"." },
    deal_score_min: { type: ["integer", "null"], enum: [...VSL_DEAL_SCORE_MINIMUMS, null], description: "The page's deal-score filter (10 is 'Fantastic', 9 means 9.0+ and so on); null for Any Score." },
    perks: { type: "array", items: { enum: VSL_PERK_NAMES }, description: "Perks filters the page has selected." },
    zones: { type: "array", description: "The page's 'Filter by Zone' choices in page order.", items: vslObject({ id: { type: "string" }, name: { type: "string" }, selected: { type: "boolean" } }) },
    sort: { enum: [...VSL_SORT_NAMES, "unknown"], description: "The page's listing order." },
    sort_label: { type: ["string", "null"], description: "The sort control's text." }
  }));

  const VSL_RESULTS_SCHEMA = vslObject({
    state: { enum: ["ready", "empty", "loading", "error"], description: "ready: the panel shows listings; empty: it shows none for the current filters; loading: it has not shown listings or a count yet; error: it shows Vivid Seats' 'Sorry, there was an error'." },
    announced_listings: { type: ["integer", "null"], minimum: 0, description: "The panel's own \"N listings\" count for the current filters." },
    rendered_rows: { type: "integer", minimum: 0, description: "Rows the panel has loaded so far. It loads more as it is scrolled (show_more_listings)." },
    skipped_rows: { type: "integer", minimum: 0, description: "Loaded rows without a listing id, section or price; never returned." },
    offset: { type: "integer", minimum: 0, description: "Readable rows skipped before the first returned one." },
    limit: { type: "integer", minimum: 0 },
    returned_rows: { type: "integer", minimum: 0 },
    next_offset: { type: ["integer", "null"], description: "Pass as offset to list_listings for loaded rows not returned here; null when every loaded row from offset on was returned." },
    more_on_page: { type: "boolean", description: "The panel announces more listings than it has loaded and can load more (show_more_listings)." }
  });

  const VSL_ACTION_SCHEMA = vslObject({
    tool: { type: "string" },
    enabled: { type: "boolean", description: "The page offers this action now and the tool supports it." },
    registered: { type: ["boolean", "null"], description: "Whether the tool is registered on this page; null when the page's tool registry could not be read." },
    changes_page: { type: "boolean", description: "Whether the action changes what the page shows. None of these tools changes site or account state." },
    input: { type: ["object", "null"], description: "A valid input for this exact state; null when the action is disabled or needs a choice from the caller (see requires)." },
    requires: { type: ["string", "null"] },
    choices: { type: ["object", "null"], description: "Accepted values per argument, as the page offers them now." },
    note: { type: "string" }
  });

  const VSL_ENVELOPE_PROPERTIES = {
    page: VSL_PAGE_SCHEMA, view: VSL_VIEW_SCHEMA, results: VSL_RESULTS_SCHEMA,
    listings: { type: "array", items: VSL_LISTING_SCHEMA, description: "Loaded rows in page order from results.offset." },
    price_group_id: { type: ["string", "null"], pattern: "^\\d{1,6}$", description: "The page's price group (its pgid cookie); pass as expected_price_group_id to prepare_ticket_selection." },
    warnings: VSL_STRINGS,
    registered_tools: vslObject({ known: { type: "boolean" }, names: VSL_STRINGS }),
    available_actions: { type: "array", items: VSL_ACTION_SCHEMA, description: "What can be done next on this page, including disabled actions with the reason." },
    next_steps: VSL_STRINGS
  };
  // The envelope every listings tool returns; extra adds tool-specific fields.
  const vslEnvelopeSchema = ({ statuses, extra = {} }) => vslObject({ status: { enum: statuses }, message: { type: "string" }, ...VSL_ENVELOPE_PROPERTIES, ...extra });
  // @xwebmcp-end
  return [{
    kind: "cdp",
    match: { url_patterns: ["https://www.vividseats.com/*"] },
    tool: {
      name: "set_listing_filters",
      description: "Set the current Vivid Seats event page's own listing filters through its controls, the way a person does: zones (the 'Filter by Zone' buttons), a minimum and maximum price per ticket (the price menu's boxes), a minimum deal score (the price menu's Deal Score buttons) and perks (the Perks menu's checkboxes); or press the page's Clear button, which also resets its quantity to Any Quantity. Only the given fields change; zones and perks are the exact sets to leave selected. Zone names must be ones the page offers (view.zones from list_listings) and are checked before anything is pressed. Confirms each change by the page's own settings and a re-rendered listings panel, and returns that panel as list_listings would. Changes only what the page shows. Works only on an event page (…/production/<id>) after any 'How many tickets?' prompt is answered.",
      inputSchema: {
        type: "object", additionalProperties: false,
        properties: {
          zones: { type: "array", maxItems: 30, items: { type: "string", minLength: 1, maxLength: 100 }, description: "Zone names to leave selected, exactly as view.zones names them; [] selects none (every zone)." },
          min_price: { type: "integer", minimum: 1, maximum: 100000, description: "Minimum price per ticket in US dollars, typed into the page's price menu." },
          max_price: { type: "integer", minimum: 1, maximum: 100000, description: "Maximum price per ticket in US dollars, typed into the page's price menu." },
          deal_score_min: { type: ["integer", "null"], enum: [...VSL_DEAL_SCORE_MINIMUMS, null], description: "The page's Deal Score button: 10 (Fantastic), 9 (9.0+), 8, 7 or 6; null for Any Score." },
          perks: { type: "array", maxItems: 6, items: { enum: VSL_PERK_NAMES }, description: "Perks to leave selected; [] selects none." },
          clear: { type: "boolean", description: "true presses the page's Clear button (every filter and the quantity reset); give no other filter with it." },
          limit: { type: "integer", minimum: 1, maximum: 50, default: 20, description: "Most listing rows to return after the change." }
        }
      },
      outputSchema: vslEnvelopeSchema({
        statuses: ["changed", "unchanged", "unconfirmed", "unavailable", "not_ready", "wrong_page", "invalid_input"],
        extra: {
          clicked: { type: "boolean", description: "Whether a page control was pressed." },
          applied: { type: "array", items: { type: "string" }, description: "Requested filters the final page shows as set." },
          not_applied: { type: "array", items: { type: "string" }, description: "Requested filters the final page does not show as set." }
        }
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
    },
    execute: async (input, { signal } = {}) => {
      // @xwebmcp-inline lib/vividseats-listings-cdp.js
      // A CDP signal stays in the runtime. The page yields before each control change so cancellation
      // during a DOM wait cannot leave a pending evaluation that goes on to press the next control.
      const vslRunSteps = async (start, input, signal) => {
        signal?.throwIfAborted();
        const key = "__vslSteps_" + Math.random().toString(36).slice(2);
        let step = await js(start, { arg: { input, key } });
        if (step.done) return step.value;
        try {
          while (!step.done) {
            signal?.throwIfAborted();
            step = await js(key => {
              const run = window[key];
              if (!run || location.pathname !== run.path) throw new Error("The event page changed during the action.");
              return run.steps.next();
            }, { arg: key });
          }
          return step.value;
        } finally {
          await js(async key => {
            const run = window[key];
            delete window[key];
            if (run && location.pathname === run.path) await run.steps.return();
          }, { arg: key }).catch(() => {});
        }
      };
      // @xwebmcp-end
      return vslRunSteps(async ({ input, key }) => {
        // @xwebmcp-inline lib/vividseats-page-path.js
        // Validate the encoded URL segment while keeping the site's original spelling for record lookups.
        const vsPageId = (pathname, kind) => {
          const match = /^\/([A-Za-z0-9._~%-]{1,300})\/(production|venue)\/([1-9]\d{0,11})\/?$/.exec(pathname);
          if (!match || match[2] !== kind) return null;
          try {
            const slug = decodeURIComponent(match[1]);
            if (slug === "." || slug === ".." || /[/\\?#%\u0000-\u001f\u007f]/.test(slug)) return null;
          } catch { return null; }
          return Number(match[3]);
        };
        // @xwebmcp-end
        // @xwebmcp-inline lib/vividseats-listings-empty.js
        const vslEmptyEnvelope = (status, message, { offset = 0, limit = 0, next_steps = [] } = {}) => ({
          status, message, page: null, view: null,
          results: { state: "loading", announced_listings: null, rendered_rows: 0, skipped_rows: 0, offset, limit, returned_rows: 0, next_offset: null, more_on_page: false },
          listings: [], price_group_id: null, warnings: [], registered_tools: { known: false, names: [] }, available_actions: [], next_steps
        });
        // @xwebmcp-end
        // @xwebmcp-inline lib/vividseats-listings-read.js
        // Vivid Seats event-page model shared by the vividseats.com listings tools. It reads the listings panel (rows and the
        // page's "N listings" count) and the state of the page's own quantity, price, deal score, perks, zone and sort controls,
        // and derives the actions the caller can take next. The page keeps its URL query in step with those controls, so the
        // query is the state and the controls' texts are reported as shown. Reading never clicks, hovers or scrolls.
        const VSL_SORTS = {
          lowest_price: { param: null, button: "lowest-price-sort-button", label: "Lowest Price" },
          highest_price: { param: "highest_price", button: "highest-price-sort-button", label: "Highest Price" },
          deal_score: { param: "deal_score", button: "deal-score-sort-button", label: "Deal Score" },
          row_number: { param: "row_number", button: "row-number-sort-button", label: "Row Number" },
          section_number: { param: "section_name", button: "section-number-sort-button", label: "Section Number" }
        };
        const VSL_PERKS = {
          ada_accessible: { param: "adaAccessible", testid: "ada-accessible" },
          discount: { param: "discount", testid: "discount" },
          super_seller: { param: "superSeller", testid: "super-seller" },
          front_of_section: { param: "frontOfSection", testid: "front-of-section" },
          club_seats: { param: "clubSeats", testid: "club-seats" },
          vip: { param: "vip", testid: "vip" }
        };
        const VSL_DEAL_SCORES = [10, 9, 8, 7, 6];
        const VSL_ID = /^[A-Za-z0-9_-]{1,40}$/;
        const VSL_PANEL_ERROR = "The listings panel shows 'Sorry, there was an error'. Reload the current page to preserve its sort and filters, then call list_listings.";

        const vslSleep = ms => new Promise(resolve => setTimeout(resolve, ms));
        const vslVisible = e => !!e && e.getClientRects().length > 0 && (e.checkVisibility?.({ visibilityProperty: true }) ?? true);
        const vslUsable = e => vslVisible(e) && !e.disabled && e.getAttribute("aria-disabled") !== "true";
        const vslText = e => (e?.textContent || "").replace(/\s+/g, " ").trim();
        const vslQ = selector => document.querySelector(selector);
        const vslAll = (selector, root = document) => [...root.querySelectorAll(selector)];
        const vslControl = (selector, root) => vslAll(selector, root).find(vslUsable);
        const vslWaitFor = async (test, ms) => {
          const until = Date.now() + ms;
          let value = test();
          while (!value && Date.now() < until) { await vslSleep(150); value = test(); }
          return value;
        };
        const vslDollars = text => {
          const match = /^(?:US\$|USD\s*\$?|\$)\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)(?:\s+USD)?$/i.exec(text);
          return match ? Number(match[1].replace(/,/g, "")) : null;
        };
        const vslRowPrice = node => {
          const label = node.querySelector('[data-testid="listing-price"]');
          const text = vslVisible(label) ? vslText(label).replace(/Original Price/i, "").trim() : "";
          const amount = vslDollars(text);
          const metadata = node.getAttribute("data-price");
          return { text, amount: metadata === null || vslDollars(metadata.trim()) === amount ? amount : null };
        };
        const vslParams = () => new URLSearchParams(location.search);
        const vslSelectedZones = () => (vslParams().get("selectedGroups") || "").split(/[,|]/).filter(Boolean);
        const vslProductionId = () => location.origin === "https://www.vividseats.com" ? vsPageId(location.pathname, "production") : null;

        const vslQuantityPrompt = () => vslAll('[role="dialog"]').find(d => vslVisible(d) && /How many tickets/i.test(vslText(d))) || null;
        const vslControls = () => ({
          quantity: vslControl('[data-testid="show-quantity-filter-button"]'),
          price: vslControl('[data-testid="show-price-filter-button"]'),
          perks: vslControl('[data-testid="show-type-filter-button"]'),
          sort: vslControl('[data-testid="listing-sort-label"]'),
          clear: vslControl('[data-testid="clear-filters-button"]'),
          // The page renders each zone button more than once; keep one visible copy per zone.
          zones: [...vslAll('[data-testid^="group-button-"]').reduce((seen, b) => {
            const id = b.getAttribute("data-testid");
            if (/^group-button-\d+$/.test(id) && vslUsable(b) && !seen.has(id)) seen.set(id, b);
            return seen;
          }, new Map()).values()]
        });
        const vslCountText = () => vslAll('[data-testid="listings-header"] span').map(vslText).find(t => /^\d[\d,]* listings?$/.test(t)) ?? null;
        const vslRowNodes = () => { const panel = vslQ('[data-testid="listings-container"]'); return panel ? vslAll("[data-listingid]", panel) : []; };
        const vslRowsKey = () => JSON.stringify(vslRowNodes().map(n => [
          n.getAttribute("data-listingid"), n.getAttribute("data-price"),
          vslText(n.querySelector('[id^="section-"]')), vslText(n.querySelector('[data-testid="listing-price"]')),
          vslText(n.querySelector('[data-testid="deal-score-value"]'))
        ]));
        const vslPanelError = () => vslVisible(vslQ('[data-testid="tickets-response-error"]'));

        const vslPage = () => {
          const heading = vslQ('[data-testid="production-detail-bar-text"]') || vslQ("h1");
          const link = id => vslText(heading?.querySelector('[data-testid="' + id + '"]')) || null;
          const date = heading?.querySelector('[data-testid="more-info-button"]')?.parentElement;
          return {
            url: location.origin + location.pathname.replace(/\/$/, ""), production_id: vslProductionId(),
            event_name: link("production-detail-bar-performer-link"), venue: link("production-detail-bar-venue-link"),
            date_text: date ? [...date.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(" ").replace(/\s+/g, " ").trim() || null : null,
            quantity_prompt: !!vslQuantityPrompt()
          };
        };

        const vslView = () => {
          const p = vslParams(), c = vslControls();
          // The quantity control is authoritative: the page can restore a remembered quantity without putting it in its URL.
          const label = vslText(c.quantity).replace(/^Quantity filter\s*/, "");
          const labeled = /^([1-8])\+? Tickets?$/i.exec(label);
          const quantity = labeled ? Number(labeled[1]) : null;
          const price = name => { const v = Number(p.get(name)); return p.has(name) && Number.isFinite(v) && v > 0 ? v : null; };
          const deal = Number(p.get("dealScore"));
          const selected = vslSelectedZones();
          const sortParam = p.get("sort") || null;
          return {
            quantity, quantity_label: label || null,
            min_price: price("minPrice"), max_price: price("maxPrice"), price_label: vslText(c.price).replace(/^Price Filter\s*/, "") || null,
            deal_score_min: VSL_DEAL_SCORES.includes(deal) ? deal : null,
            perks: Object.keys(VSL_PERKS).filter(k => p.get(VSL_PERKS[k].param) === "true"),
            zones: c.zones.map(b => { const id = b.getAttribute("data-testid").replace(/^group-button-/, ""); return { id, name: vslText(b), selected: selected.includes(id) }; }),
            sort: Object.keys(VSL_SORTS).find(k => VSL_SORTS[k].param === sortParam) ?? "unknown",
            sort_label: vslText(c.sort) || null
          };
        };

        // Mark unreadable rows so their visible fields can still be checked against the controls.
        const vslRow = (node, index) => {
          const id = node.getAttribute("data-listingid");
          const section = vslAll("[data-testid]", node).map(e => [e.getAttribute("data-testid"), vslText(e)]).find(([t, x]) => x && t === x)?.[1] ?? null;
          const rowText = vslText(node.querySelector('[data-testid="row"]')).replace(/^Row\s*/i, "") || node.getAttribute("data-rowid") || null;
          const tickets = /([1-9]\d*)(?:\s*[–-]\s*([1-9]\d*))?\s+tickets?\b/i.exec(vslText(node.querySelector('[id^="section-"]')) || vslText(node));
          const { text: priceText, amount: price } = vslRowPrice(node);
          const scoreNode = node.querySelector('[data-testid="deal-score-value"]');
          const scoreText = vslVisible(scoreNode) ? vslText(scoreNode) : "";
          const score = scoreText ? Number(scoreText) : NaN;
          const missing = [!id || !VSL_ID.test(id) ? "listing_id" : null, section ? null : "section", price > 0 ? null : "price"].filter(Boolean);
          return {
            ...(missing.length ? { missing } : {}),
            position: index + 1, listing_id: id, section, row: rowText,
            tickets_text: tickets ? tickets[0].replace(/\s+/g, " ") : null,
            min_tickets: tickets ? Number(tickets[1]) : null, max_tickets: tickets ? Number(tickets[2] || tickets[1]) : null,
            price_per_ticket: price, price_text: priceText,
            fees_included: !!node.querySelector('[data-testid="fees-included-text"]'),
            deal_score: Number.isFinite(score) && score >= 0 && score <= 10 ? score : null,
            deal_label: vslText(node.querySelector('[data-testid="deal-score-label"]')) || null,
            badges: vslAll('[data-testid^="badge-"]', node).map(vslText).filter(Boolean).slice(0, 10)
          };
        };

        // A row outside the response window (or missing its id) can still contradict the controls.
        const vslRowsMatchView = (rows, view) => {
          let previous = null;
          for (const row of rows) {
            if (view.quantity !== null && (row.max_tickets === null || row.max_tickets < view.quantity ||
                (view.quantity < 8 && row.min_tickets > view.quantity))) return false;
            const price = row.price_per_ticket;
            if (price !== null && ((view.min_price !== null && price < view.min_price) ||
                (view.max_price !== null && price > view.max_price))) return false;
            if (view.deal_score_min !== null && (row.deal_score === null || row.deal_score < view.deal_score_min)) return false;
            const value = view.sort === "deal_score" ? row.deal_score : price;
            if (value === null) continue;
            if (previous !== null && view.sort === "lowest_price" && value < previous) return false;
            if (previous !== null && (view.sort === "highest_price" || view.sort === "deal_score") && value > previous) return false;
            previous = value;
          }
          return true;
        };

        const vslPanelState = () => {
          if (vslPanelError()) return "error";
          const count = vslCountText();
          if (count === null) return "loading";
          const announced = Number(count.replace(/[^\d]/g, ""));
          if (announced === 0) return "empty";
          return vslRowNodes().length ? "ready" : "loading";
        };

        // Waits until the panel shows listings, none, or its error, and its rows have stayed the same for quiet_ms.
        const vslSettle = async ({ ms = 8000, quiet_ms = 600, onEvent, signal, confirm } = {}) => {
          const until = Date.now() + ms;
          let key = null, since = 0;
          while (Date.now() < until && onEvent()) {
            signal?.throwIfAborted();
            const state = vslPanelState();
            if (state === "error") return true;
            if (state === "loading") {
              key = null;
            } else {
              const now = vslRowsKey() + "|" + vslCountText();
              if (now !== key) { key = now; since = Date.now(); }
              else if (Date.now() - since >= quiet_ms) {
                if (!confirm || (confirm() && vslRowsMatchView(vslRowNodes().map(vslRow), vslView()))) return true;
              }
            }
            await vslSleep(150);
          }
          return false;
        };

        // Registered-tool knowledge comes from the page's WebMCP registry, and counts as known only when it lists the caller.
        const vslRegisteredTools = async self => {
          try {
            const mc = document.modelContext || navigator.modelContext;
            if (!mc?.getTools) return { known: false, names: [] };
            const names = [...new Set((await mc.getTools()).map(t => String(t?.name ?? t).split(".").pop()))].sort();
            return names.includes(self) ? { known: true, names } : { known: false, names: [] };
          } catch { return { known: false, names: [] }; }
        };

        // The actions the caller can take on this exact state, with inputs that are valid for each tool's schema right now.
        const vslActions = (s, rows, registered, win) => {
          const out = [];
          const add = (tool, enabled, changes_page, input, note, choices = null, requires = null) => out.push({ tool, enabled, registered: registered.known ? registered.names.includes(tool) : null, changes_page, input: enabled ? input : null, requires, choices, note });
          const ready = s.state === "ready" || s.state === "empty";
          const prompt = s.page.quantity_prompt;
          const c = s.controls;
          add("list_listings", ready, false, win && win.next_offset !== null ? { offset: win.next_offset } : { offset: 0 }, ready ? "Reads the loaded rows again; never changes the page." : "The panel has no listings to read yet.");
          const quantities = [1, 2, 3, 4, 5, 6, 7, 8];
          const dialog = vslQuantityPrompt();
          const choices = dialog ? vslAll("button", dialog).filter(vslUsable).map(vslText) : [];
          const offered = dialog ? quantities.filter(q => choices.includes(q === 8 ? "8+" : String(q))) : c.quantity ? quantities : [];
          const suggested = s.view.quantity === 2 ? 1 : 2;
          add("set_ticket_quantity", !!offered.length && ready, true, { quantity: offered.includes(suggested) ? suggested : offered[0] },
            !offered.length ? "The page offers no active quantity choice." : !ready ? (s.state === "error" ? VSL_PANEL_ERROR : "The panel has no listings yet.") : prompt ? "Answers the page's 'How many tickets?' prompt; the panel then lists only rows that can be bought in that quantity." : "Chooses a quantity in the page's quantity menu; the panel then lists only rows that can be bought in that quantity.",
            { quantity: offered });
          const actionable = ready && !prompt;
          const blocked = prompt ? "Answer the page's 'How many tickets?' prompt first (set_ticket_quantity)." : s.state === "error" ? VSL_PANEL_ERROR : "The panel has no listings yet.";
          add("set_listing_sort", actionable && !!c.sort, true, { sort: s.view.sort === "deal_score" ? "lowest_price" : "deal_score" },
            !c.sort ? "The page shows no sort control." : actionable ? "Chooses an entry in the page's sort menu." : blocked, { sort: Object.keys(VSL_SORTS) });
          const zoneNames = s.view.zones.map(z => z.name);
          const filterInput = c.price ? (s.view.deal_score_min === null ? { deal_score_min: 8 } : { deal_score_min: null })
            : s.view.zones.length ? { zones: s.view.zones[0].selected ? [] : [s.view.zones[0].name] }
            : c.perks ? { perks: s.view.perks.includes("super_seller") ? [] : ["super_seller"] }
            : null;
          add("set_listing_filters", actionable && !!(c.price || c.perks || c.zones.length), true,
            filterInput,
            actionable ? "Sets the page's price range, deal score, perks and zones through their own controls, or presses Clear." : blocked,
            { deal_score_min: c.price ? [...VSL_DEAL_SCORES, null] : [], perks: c.perks ? Object.keys(VSL_PERKS) : [], zones: zoneNames });
          const more = s.more_on_page;
          add("show_more_listings", actionable && more, true, {}, more ? "Scrolls the listings panel to its end once so the page loads its next rows." : "The panel has loaded every listing it announces.");
          // The 8+ control also shows larger lots. Only the stated endpoints prove an exact split.
          const row = rows.find(r => r.fees_included && r.price_per_ticket <= 100000 &&
            (s.view.quantity !== 8 || r.min_tickets === 8 || r.max_tickets === 8));
          const prepare = !!row && s.view.quantity !== null && !prompt;
          add("prepare_ticket_selection", prepare, false,
            row ? { event: s.page.url, listing_id: row.listing_id, quantity: s.view.quantity ?? 1, expected_all_in_price_per_ticket: row.price_per_ticket, expected_price_group_id: s.price_group_id } : null,
            prepare ? "Re-reads one listing and returns a quote and handoff; selects nothing on the site." : "Needs a returned listing with a Fees Incl. price and a selected quantity.", null,
            prepare ? null : !row ? "a returned listing with a supported Fees Incl. price for the exact quantity" : "a quantity chosen with set_ticket_quantity");
          return out;
        };

        const vslNextSteps = (s, win, actions) => {
          if (s.state === "error") return [VSL_PANEL_ERROR];
          if (s.page.quantity_prompt) return ["The page asks 'How many tickets?'. Call set_ticket_quantity with the number of tickets wanted; the panel then lists only rows that can be bought together in that quantity."];
          if (s.state === "loading") return ["The listings panel is still loading; call list_listings again in a few seconds."];
          const steps = [];
          if (s.view.quantity === null) steps.push("The panel shows no selected quantity. For a price for N tickets together, call set_ticket_quantity first.");
          if (win && win.next_offset !== null) steps.push("More loaded rows: call list_listings with offset " + win.next_offset + ".");
          if (s.more_on_page && actions.some(a => a.tool === "show_more_listings" && a.enabled)) steps.push("The panel announces " + s.announced + " listings and has loaded " + s.rendered + "; show_more_listings loads more.");
          if (s.state === "empty") steps.push("No listings match the page's current filters; widen them with set_listing_filters (clear: true resets them).");
          return steps;
        };

        // Reads the page after it settles and returns { snapshot, envelope }.
        const VSL_WRONG_PAGE = "This is not a Vivid Seats event page. Open one with open_event_listings (an event url from search_events, optionally with a quantity), or navigate to an event URL ending in /production/<id> and call this tool there.";
        const vslRead = async ({ self, offset = 0, limit = 20, settle_ms = 8000, require_settled = false, expected_path = location.pathname, signal, confirm } = {}) => {
          const onEvent = () => vslProductionId() !== null && location.pathname.replace(/\/$/, "") === expected_path.replace(/\/$/, "");
          const wrongPage = () => ({ snapshot: null, envelope: vslEmptyEnvelope("wrong_page", VSL_WRONG_PAGE, { offset, limit, next_steps: [VSL_WRONG_PAGE] }) });
          if (!onEvent()) return wrongPage();
          signal?.throwIfAborted();
          const registered = await vslRegisteredTools(self);
          const settled = await vslSettle({ ms: settle_ms, onEvent, signal, confirm });
          signal?.throwIfAborted();
          if (!onEvent()) return wrongPage();
          const currency = vslParams().get("currency");
          if (currency !== null && currency.toUpperCase() !== "USD") {
            const message = "Switch the event page to USD before reading listings or changing USD filters.";
            return { snapshot: null, envelope: vslEmptyEnvelope("not_ready", message, { offset, limit, next_steps: [message] }) };
          }
          const observedState = vslPanelState();
          const changing = !settled && (observedState === "ready" || observedState === "empty");
          const nodes = vslRowNodes();
          const parsed = nodes.map(vslRow);
          const rows = parsed.filter(r => !r.missing);
          const countText = vslCountText();
          const announced = countText === null ? null : Number(countText.replace(/[^\d]/g, ""));
          const page = vslPage();
          const view = vslView();
          const unconfirmed = (observedState === "ready" || observedState === "empty") &&
            ((confirm && !confirm()) || !vslRowsMatchView(parsed, view));
          const state = unconfirmed || (require_settled && changing) ? "loading" : observedState;
          const pg = (/(?:^|;\s*)pgid=(\d{1,6})(?:;|$)/.exec(document.cookie) || [])[1] ?? null;
          const more = announced !== null && nodes.length < announced && !!vslQ('[data-testid="intersection-observer-ref"]');
          const s = { state, page, view, selectedZones: vslSelectedZones(), controls: vslControls(), price_group_id: pg, announced, rendered: nodes.length, more_on_page: more };
          const listed = state === "ready" ? rows : [];
          const slice = listed.slice(offset, offset + limit);
          const win = { offset, limit, returned_rows: slice.length, next_offset: limit > 0 && offset + limit < listed.length ? offset + limit : null };
          const actions = vslActions(s, slice, registered, win);
          const warnings = [];
          if (changing && !unconfirmed && settle_ms > 0) warnings.push("The listings panel was still changing when read.");
          if (parsed.length !== rows.length) warnings.push((parsed.length - rows.length) + " loaded row(s) without a listing id, section or supported USD price were skipped.");
          if (!pg) warnings.push("The page has no price-group cookie; prepare_ticket_selection then uses the site's default price group.");
          if (view.sort === "unknown") warnings.push("The page's URL names a sort this tool does not know: " + vslParams().get("sort") + ".");
          const message = unconfirmed ? "The listings panel has not confirmed the current settings. Read it again before using a listing."
            : state === "error" ? VSL_PANEL_ERROR
            : state === "loading" ? "The listings panel has not finished loading."
            : page.quantity_prompt ? "The page asks 'How many tickets?' over the listings; until it is answered the panel lists every quantity."
            : state === "empty" ? "The listings panel shows 0 listings for the page's current filters."
            : "The listings panel shows " + announced + " listing(s) " + (view.quantity ? "for " + view.quantity + (view.quantity === 8 ? "+" : "") + " ticket(s) together" : "for any quantity") + ", sorted by " + (VSL_SORTS[view.sort]?.label ?? "an unknown order") + "; it has loaded " + nodes.length + ".";
          const envelope = {
            status: confirm && unconfirmed ? "unconfirmed" : state === "ready" ? "ok" : state === "empty" ? "no_listings" : "not_ready", message,
            page, view,
            results: { state, announced_listings: announced, rendered_rows: nodes.length, skipped_rows: parsed.length - rows.length, offset, limit, returned_rows: win.returned_rows, next_offset: win.next_offset, more_on_page: more },
            listings: slice, price_group_id: pg, warnings,
            registered_tools: registered, available_actions: actions, next_steps: vslNextSteps(s, win, actions)
          };
          return { snapshot: s, envelope };
        };
        // @xwebmcp-end
        // @xwebmcp-inline lib/vividseats-listings-ui.js
        // Vivid Seats event-page operations shared by the vividseats.com tools that press the page's own controls. The page opens
        // its quantity, price, perks and sort menus while the mouse is over their button and closes them when it leaves, so each
        // helper sends the events a person's mouse sends, presses one control once, and reports what the page shows afterwards.
        // Requires lib/vividseats-listings-read.js.
        const vslMouse = (node, types, init = {}) => {
          const r = node.getBoundingClientRect?.() || { x: 0, y: 0, width: 0, height: 0 };
          const base = { bubbles: true, cancelable: true, view: window, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0, pointerId: 1, isPrimary: true, pointerType: "mouse", ...init };
          for (const type of types) {
            const Event = type.startsWith("pointer") && typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
            node.dispatchEvent(new Event(type, { ...base, bubbles: base.bubbles && !/(enter|leave)$/.test(type) }));
          }
        };
        const vslHover = node => vslMouse(node, ["pointerover", "pointerenter", "mouseover", "mouseenter"]);
        const vslLeave = node => vslMouse(node, ["pointerout", "pointerleave", "mouseout", "mouseleave"], { relatedTarget: document.body });
        // A full press: some of the page's controls act on pointer events rather than click().
        const vslPress = node => vslMouse(node, ["pointerdown", "mousedown", "pointerup", "mouseup", "click"], { buttons: 1 });

        // Opens a hover menu and returns the node that appears (found by find()), or null when the page did not show it.
        const vslOpenMenu = async (button, find) => {
          if (!button) return null;
          vslHover(button);
          return await vslWaitFor(() => { const n = find(); return vslVisible(n) ? n : null; }, 3000);
        };
        const vslCloseMenu = async (button, find) => {
          if (!button) return true;
          vslLeave(button);
          if (!vslVisible(find())) return true;
          if (button.parentElement) vslLeave(button.parentElement);
          return !!await vslWaitFor(() => !vslVisible(find()), 2000);
        };

        // Types a dollar amount into one of the price menu's boxes and presses Enter, as the page applies it then.
        const vslTypeAmount = (input, amount) => {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
          input.focus();
          setter.call(input, String(amount));
          input.dispatchEvent(new Event("input", { bubbles: true }));
          for (const type of ["keydown", "keypress", "keyup"]) input.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, charCode: type === "keypress" ? 13 : 0, bubbles: true, cancelable: true }));
        };

        // Evidence that the panel showed a new list after a press: its rows or its count differ from before. A URL change alone
        // does not count; the page updates its query first.
        const vslWatch = () => {
          const before = vslRowsKey() + "|" + vslCountText();
          const path = location.pathname;
          return { path, changed: () => location.pathname === path && vslRowsKey() + "|" + vslCountText() !== before };
        };
        // A query change can temporarily remove every row while the replacement list loads.
        const vslReadAfter = (watch, reflected, read) => vslRead({
          ...read, expected_path: watch.path, require_settled: true, confirm: () => reflected() && watch.changed()
        });

        // Shared preamble of the page-changing tools: the panel must have settled before anything is pressed.
        const vslReadyForAction = async (self, read, { prompt_ok = false } = {}) => {
          const before = await vslRead({ self, ...read, require_settled: true });
          const s = before.snapshot;
          const refuse = (status, message) => ({ refusal: { ...before.envelope, status, clicked: false, message: message + " Nothing was pressed." }, before });
          if (!s) return { refusal: { ...before.envelope, clicked: false }, before };
          if (s.state === "error") return refuse("not_ready", VSL_PANEL_ERROR);
          if (s.state === "loading") return refuse("not_ready", "The listings panel has not finished loading; try again in a few seconds.");
          if (s.page.quantity_prompt && !prompt_ok) return refuse("unavailable", "The page asks 'How many tickets?' over the listings; answer it with set_ticket_quantity first.");
          return { refusal: null, before };
        };
        // @xwebmcp-end
        async function* changeSettings() {
          const args = input || {};
          const self = "set_listing_filters";
          const limit = args.limit ?? 20;
          const keys = ["zones", "min_price", "max_price", "deal_score_min", "perks", "clear"];
          const dollars = v => v === undefined || (Number.isInteger(v) && v >= 1 && v <= 100000);
          const names = v => v === undefined || (Array.isArray(v) && v.length <= 30 && v.every(z => typeof z === "string" && z.trim() && z.length <= 100));
          const given = keys.filter(k => args[k] !== undefined);
          const valid = typeof args === "object" && !Array.isArray(args) && Object.keys(args).every(k => [...keys, "limit"].includes(k)) && given.length > 0
            && names(args.zones) && dollars(args.min_price) && dollars(args.max_price)
            && (args.deal_score_min === undefined || args.deal_score_min === null || VSL_DEAL_SCORES.includes(args.deal_score_min))
            && (args.perks === undefined || (Array.isArray(args.perks) && args.perks.every(p => Object.hasOwn(VSL_PERKS, p))))
            && (args.clear === undefined || (args.clear === true && given.length === 1))
            && !(args.min_price !== undefined && args.max_price !== undefined && args.min_price > args.max_price)
            && Number.isInteger(limit) && limit >= 1 && limit <= 50;
          const done = (envelope, status, clicked, message, applied = [], not_applied = []) => ({ ...envelope, status, clicked, applied, not_applied, message });
          if (!valid) {
            return { ...vslEmptyEnvelope("invalid_input", "Pass at least one of zones (names), min_price and max_price (whole dollars, min not above max), deal_score_min (10, 9, 8, 7, 6 or null), perks (" + Object.keys(VSL_PERKS).join(", ") + "), or clear: true on its own; optionally limit 1–50. Nothing was pressed."), clicked: false, applied: [], not_applied: [] };
          }
          const { refusal, before } = await vslReadyForAction(self, { limit });
          if (refusal) return { ...refusal, applied: [], not_applied: [] };
          const view = before.snapshot.view, controls = before.snapshot.controls;
          const env = before.envelope;
          const p = () => vslParams();

          // Checks every requested value against what the page offers before anything is pressed.
          const zoneIds = {};
          if (args.zones) {
            const offered = view.zones.map(z => z.name);
            const unknown = args.zones.filter(z => !offered.includes(z));
            if (unknown.length) return done(env, "unavailable", false, "The page offers no zone named " + unknown.map(z => JSON.stringify(z)).join(", ") + "; its zones are " + (offered.join(", ") || "none") + ". Nothing was pressed.");
            for (const z of view.zones) zoneIds[z.name] = z.id;
          }
          const wantZones = args.zones ? [...new Set(args.zones)].map(n => zoneIds[n]) : null;
          const wantPerks = args.perks ? [...new Set(args.perks)] : null;
          const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
          const unmet = (current, selectedZones) => given.filter(key => {
            if (key === "zones") return !sameSet(selectedZones, wantZones);
            if (key === "perks") return !sameSet(current.perks, wantPerks);
            if (key === "clear") return !/^Any Quantity$/i.test(current.quantity_label || "") || current.min_price !== null || current.max_price !== null || current.deal_score_min !== null || current.perks.length > 0 || selectedZones.length > 0;
            return current[key] !== args[key];
          });
          const missing = unmet(view, before.snapshot.selectedZones);
          if (!missing.length) return done(env, "unchanged", false, "The page already shows these filters. Nothing was pressed.", given);
          const unavailable = message => done(env, "unavailable", false, message, given.filter(key => !missing.includes(key)), missing);
          if (args.clear && !controls.clear) return unavailable("The page offers no Clear button and does not show that every setting is reset.");
          const zoneToggles = wantZones ? view.zones.filter(z => z.selected !== wantZones.includes(z.id)) : [];
          const perkToggles = wantPerks ? Object.keys(VSL_PERKS).filter(k => view.perks.includes(k) !== wantPerks.includes(k)) : [];
          const priceSteps = [
            args.min_price !== undefined && view.min_price !== args.min_price ? ["min_price", args.min_price] : null,
            args.max_price !== undefined && view.max_price !== args.max_price ? ["max_price", args.max_price] : null,
            args.deal_score_min !== undefined && view.deal_score_min !== args.deal_score_min ? ["deal_score_min", args.deal_score_min] : null
          ].filter(Boolean);
          if (priceSteps.length && !controls.price) return unavailable("The page shows no price menu. Nothing was pressed.");
          if (perkToggles.length && !controls.perks) return unavailable("The page shows no Perks menu. Nothing was pressed.");

          const watch = vslWatch();
          let pressed = false;
          const read = { self, limit, expected_path: watch.path };
          const pressAndConfirm = async (press, reflected) => {
            const prior = vslWatch();
            const firstRow = vslRowNodes()[0];
            press();
            pressed = true;
            const refreshed = () => prior.changed() || vslRowNodes()[0] !== firstRow;
            const after = await vslReadAfter({ path: watch.path, changed: refreshed }, reflected, read);
            const { envelope, snapshot } = after;
            const missing = snapshot ? unmet(snapshot.view, snapshot.selectedZones) : given;
            const applied = given.filter(k => !missing.includes(k));
            if (envelope.status === "ok" || envelope.status === "no_listings") return null;
            return done(envelope, envelope.status, true, envelope.message, applied, missing);
          };
          if (args.clear) {
            yield;
            const clear = vslControls().clear;
            if (!clear) return unavailable("The page offers no active Clear button.");
            const failure = await pressAndConfirm(() => clear.click(), () => !unmet(vslView(), vslSelectedZones()).length);
            if (failure) return failure;
          }
          for (const zone of zoneToggles) {
            yield;
            const button = vslControl('[data-testid="group-button-' + zone.id + '"]');
            if (!button) continue;
            const failure = await pressAndConfirm(() => button.click(), () => vslSelectedZones().includes(zone.id) !== zone.selected);
            if (failure) return failure;
          }
          if (priceSteps.length) {
            const find = () => vslQ('[data-testid="price-filter-dropdown"]');
            yield;
            const control = vslControls().price;
            const wasOpen = vslVisible(find());
            try {
              await vslOpenMenu(control, find);
              for (const [name, value] of priceSteps) {
                yield;
                const menu = find();
                if (!vslVisible(menu)) break;
                let press;
                if (name === "deal_score_min") {
                  const button = vslControl('[data-testid^="deal-score-filter-' + (value ?? 0) + '-"]', menu);
                  if (!button) continue;
                  press = () => vslPress(button);
                } else {
                  const box = vslControl('[data-testid="' + (name === "min_price" ? "priceMin" : "priceMax") + '"]', menu);
                  if (!box) continue;
                  press = () => vslTypeAmount(box, value);
                }
                const failure = await pressAndConfirm(press, () => vslView()[name] === value);
                if (failure) return failure;
              }
            } finally {
              if (!wasOpen) await vslCloseMenu(control, find);
            }
          }
          if (perkToggles.length) {
            const find = () => vslQ('[data-testid="type-filter-dropdown"]');
            yield;
            const control = vslControls().perks;
            const wasOpen = vslVisible(find());
            try {
              await vslOpenMenu(control, find);
              for (const perk of perkToggles) {
                yield;
                const menu = find();
                const box = menu && vslControl('[data-testid="filter-types-' + VSL_PERKS[perk].testid + '-checkbox"] input', menu);
                if (!box) continue;
                const failure = await pressAndConfirm(() => box.click(), () => (p().get(VSL_PERKS[perk].param) === "true") === wantPerks.includes(perk));
                if (failure) return failure;
              }
            } finally {
              if (!wasOpen) await vslCloseMenu(control, find);
            }
          }
          const after = await vslRead({ ...read, settle_ms: pressed ? 8000 : 0, require_settled: pressed });
          if (!after.snapshot) return done(after.envelope, after.envelope.status, pressed, after.envelope.message, [], given);
          const notApplied = unmet(after.snapshot.view, after.snapshot.selectedZones);
          const applied = given.filter(key => !notApplied.includes(key));
          if (after.envelope.status === "not_ready") return done(after.envelope, "not_ready", pressed, after.envelope.message, applied, notApplied);
          if (notApplied.length) return done(after.envelope, pressed ? "unconfirmed" : "unavailable", pressed, "The page does not show the requested settings for " + notApplied.join(", ") + ".", applied, notApplied);
          const warnings = pressed && !watch.changed() ? [...after.envelope.warnings, "The page's filters updated, and the listings panel shows the same rows and count as before."] : after.envelope.warnings;
          return done({ ...after.envelope, warnings }, pressed ? "changed" : "unchanged", pressed, "The page now shows " + applied.join(", ") + " as requested. " + after.envelope.message, applied);
        }
        const path = location.pathname;
        const steps = changeSettings();
        const first = await steps.next();
        if (!first.done) window[key] = { path, steps };
        return first;
      }, input, signal);
    }
  }];
})()
