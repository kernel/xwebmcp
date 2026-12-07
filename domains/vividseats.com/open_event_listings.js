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
      name: "open_event_listings",
      description: "Open a Vivid Seats event page and return its listings panel as list_listings reads it, in one call. Pass the event url from search_events and, for a price for N tickets together, quantity: the tool opens the page's own address for that quantity (…?quantity=N, the URL the page uses itself once a quantity is chosen), so the page lists only rows sold together in that quantity and shows no 'How many tickets?' prompt. Reopening the current event keeps its listing filters and sort. If the page does not apply the requested quantity, returns not_ready without quoting rows. Navigates the tab; changes no site or account state. Afterwards use list_listings, set_ticket_quantity, set_listing_sort, set_listing_filters and show_more_listings on the opened page. Vivid Seats' bot protection holds listings back until the page has had mouse input; the tool moves the mouse over the page after it loads and, if the panel still shows 'Sorry, there was an error', may retry an unfiltered page before returning not_ready. A filtered page keeps its settings and reports the error. After it returns, list the page's tools again: the new page's tools have new tool_refs.",
      inputSchema: {
        type: "object", additionalProperties: false, required: ["event"],
        properties: {
          event: { type: "string", minLength: 1, maxLength: 400, description: "An event url from search_events: https://www.vividseats.com/<slug>/production/<id>." },
          quantity: { type: "integer", minimum: 1, maximum: 8, description: "Tickets wanted together; 8 is the page's '8+'. Omit to leave the choice to the page: it reuses a quantity picked earlier in the session, or shows Any Quantity and asks 'How many tickets?'." },
          limit: { type: "integer", minimum: 1, maximum: 50, default: 20, description: "Most listing rows to return." }
        }
      },
      outputSchema: vslEnvelopeSchema({ statuses: ["ok", "no_listings", "not_ready", "not_found", "wrong_page", "invalid_input", "canceled"] }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }
    },
    execute: async (input, context) => {
      const signal = context?.signal;
      const args = input && typeof input === "object" && !Array.isArray(input) ? input : {};
      const limit = args.limit ?? 20;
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
      let target = null;
      try {
        const url = new URL(String(args.event));
        if (url.protocol === "https:" && url.hostname === "www.vividseats.com" && !url.username && !url.password && !url.port && vsPageId(url.pathname, "production")) target = url;
      } catch { /* not a URL */ }
      const valid = input === args && Object.keys(args).every(k => ["event", "quantity", "limit"].includes(k)) && target
        && (args.quantity === undefined || (Number.isInteger(args.quantity) && args.quantity >= 1 && args.quantity <= 8))
        && Number.isInteger(limit) && limit >= 1 && limit <= 50;
      // @xwebmcp-inline lib/vividseats-listings-empty.js
      const vslEmptyEnvelope = (status, message, { offset = 0, limit = 0, next_steps = [] } = {}) => ({
        status, message, page: null, view: null,
        results: { state: "loading", announced_listings: null, rendered_rows: 0, skipped_rows: 0, offset, limit, returned_rows: 0, next_offset: null, more_on_page: false },
        listings: [], price_group_id: null, warnings: [], registered_tools: { known: false, names: [] }, available_actions: [], next_steps
      });
      // @xwebmcp-end
      const emptyEnvelope = (status, message, next_steps = []) => vslEmptyEnvelope(status, message, { limit: valid ? limit : 0, next_steps });
      // Reads the page the tab shows, as list_listings does.
      const readOnce = settle => js(async (arg) => {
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
        const vslVisible = e => !!e && e.getClientRects().length > 0;
        const vslText = e => (e?.textContent || "").replace(/\s+/g, " ").trim();
        const vslQ = selector => document.querySelector(selector);
        const vslAll = (selector, root = document) => [...root.querySelectorAll(selector)];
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
          const label = vslText(node.querySelector('[data-testid="listing-price"]')).replace(/Original Price/i, "").trim();
          const text = (node.getAttribute("data-price") || label).trim();
          return { text, amount: label && vslDollars(label) === null ? null : vslDollars(text) };
        };
        const vslParams = () => new URLSearchParams(location.search);
        const vslSelectedZones = () => (vslParams().get("selectedGroups") || "").split(/[,|]/).filter(Boolean);
        const vslProductionId = () => location.origin === "https://www.vividseats.com" ? vsPageId(location.pathname, "production") : null;

        const vslQuantityPrompt = () => vslAll('[role="dialog"]').find(d => vslVisible(d) && /How many tickets/i.test(vslText(d))) || null;
        const vslControls = () => ({
          quantity: vslQ('[data-testid="show-quantity-filter-button"]'),
          price: vslQ('[data-testid="show-price-filter-button"]'),
          perks: vslQ('[data-testid="show-type-filter-button"]'),
          sort: vslQ('[data-testid="listing-sort-label"]'),
          clear: vslQ('[data-testid="clear-filters-button"]'),
          // The page renders each zone button more than once; keep one visible copy per zone.
          zones: [...vslAll('[data-testid^="group-button-"]').reduce((seen, b) => {
            const id = b.getAttribute("data-testid");
            if (/^group-button-\d+$/.test(id) && vslVisible(b) && !seen.has(id)) seen.set(id, b);
            return seen;
          }, new Map()).values()]
        });
        const vslCountText = () => vslAll('[data-testid="listings-header"] span').map(vslText).find(t => /^\d[\d,]* listings?$/.test(t)) ?? null;
        const vslRowNodes = () => { const panel = vslQ('[data-testid="listings-container"]'); return panel ? vslAll("[data-listingid]", panel) : []; };
        const vslRowsKey = () => vslRowNodes().map(n => n.getAttribute("data-listingid") + ":" + n.getAttribute("data-price")).join(",");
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

        // A row as the panel shows it, or the fields it lacks.
        const vslRow = (node, index) => {
          const id = node.getAttribute("data-listingid");
          const section = vslAll("[data-testid]", node).map(e => [e.getAttribute("data-testid"), vslText(e)]).find(([t, x]) => x && t === x)?.[1] ?? null;
          const rowText = vslText(node.querySelector('[data-testid="row"]')).replace(/^Row\s*/i, "") || node.getAttribute("data-rowid") || null;
          const tickets = /([1-9]\d*)(?:\s*[–-]\s*([1-9]\d*))?\s+tickets?\b/i.exec(vslText(node.querySelector('[id^="section-"]')) || vslText(node));
          const { text: priceText, amount: price } = vslRowPrice(node);
          const scoreText = vslText(node.querySelector('[data-testid="deal-score-value"]')) || node.getAttribute("data-dealscore");
          const score = scoreText ? Number(scoreText) : NaN;
          const missing = [!id || !VSL_ID.test(id) ? "listing_id" : null, section ? null : "section", price > 0 ? null : "price"].filter(Boolean);
          if (missing.length) return { missing };
          return {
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

        const vslPanelState = () => {
          if (vslPanelError()) return "error";
          const count = vslCountText();
          if (count === null) return "loading";
          const announced = Number(count.replace(/[^\d]/g, ""));
          if (announced === 0) return "empty";
          return vslRowNodes().length ? "ready" : "loading";
        };

        // Waits until the panel shows listings, none, or its error, and its rows have stayed the same for quiet_ms.
        const vslSettle = async ({ ms = 8000, quiet_ms = 600, onEvent, signal } = {}) => {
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
              else if (Date.now() - since >= quiet_ms) return true;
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
          const quantityOffered = prompt || !!c.quantity;
          add("set_ticket_quantity", quantityOffered && ready, true, { quantity: s.view.quantity === 2 ? 1 : 2 },
            !quantityOffered ? "The page shows no quantity control." : !ready ? (s.state === "error" ? VSL_PANEL_ERROR : "The panel has no listings yet.") : prompt ? "Answers the page's 'How many tickets?' prompt; the panel then lists only rows that can be bought in that quantity." : "Chooses a quantity in the page's quantity menu; the panel then lists only rows that can be bought in that quantity.",
            { quantity: [1, 2, 3, 4, 5, 6, 7, 8] });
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
        const vslRead = async ({ self, offset = 0, limit = 20, settle_ms = 8000, require_settled = false, expected_path = location.pathname, signal } = {}) => {
          const onEvent = () => vslProductionId() !== null && location.pathname.replace(/\/$/, "") === expected_path.replace(/\/$/, "");
          const wrongPage = () => ({ snapshot: null, envelope: vslEmptyEnvelope("wrong_page", VSL_WRONG_PAGE, { offset, limit, next_steps: [VSL_WRONG_PAGE] }) });
          if (!onEvent()) return wrongPage();
          signal?.throwIfAborted();
          const registered = await vslRegisteredTools(self);
          const settled = await vslSettle({ ms: settle_ms, onEvent, signal });
          signal?.throwIfAborted();
          if (!onEvent()) return wrongPage();
          const currency = vslParams().get("currency");
          if (currency !== null && currency.toUpperCase() !== "USD") {
            const message = "Switch the event page to USD before reading listings or changing USD filters.";
            return { snapshot: null, envelope: vslEmptyEnvelope("not_ready", message, { offset, limit, next_steps: [message] }) };
          }
          const observedState = vslPanelState();
          const changing = !settled && (observedState === "ready" || observedState === "empty");
          const state = require_settled && changing ? "loading" : observedState;
          const nodes = vslRowNodes();
          const parsed = nodes.map(vslRow);
          const rows = parsed.filter(r => !r.missing);
          const countText = vslCountText();
          const announced = countText === null ? null : Number(countText.replace(/[^\d]/g, ""));
          const page = vslPage();
          const view = vslView();
          const pg = (/(?:^|;\s*)pgid=(\d{1,6})(?:;|$)/.exec(document.cookie) || [])[1] ?? null;
          const more = announced !== null && nodes.length < announced && !!vslQ('[data-testid="intersection-observer-ref"]');
          const s = { state, page, view, selectedZones: vslSelectedZones(), controls: vslControls(), price_group_id: pg, announced, rendered: nodes.length, more_on_page: more };
          const listed = state === "ready" ? rows : [];
          const slice = listed.slice(offset, offset + limit);
          const win = { offset, limit, returned_rows: slice.length, next_offset: limit > 0 && offset + limit < listed.length ? offset + limit : null };
          const actions = vslActions(s, slice, registered, win);
          const warnings = [];
          if (changing && settle_ms > 0) warnings.push("The listings panel was still changing when read.");
          if (parsed.length !== rows.length) warnings.push((parsed.length - rows.length) + " loaded row(s) without a listing id, section or supported USD price were skipped.");
          if (!pg) warnings.push("The page has no price-group cookie; prepare_ticket_selection then uses the site's default price group.");
          if (view.sort === "unknown") warnings.push("The page's URL names a sort this tool does not know: " + vslParams().get("sort") + ".");
          const message = state === "error" ? VSL_PANEL_ERROR
            : state === "loading" ? "The listings panel has not finished loading."
            : page.quantity_prompt ? "The page asks 'How many tickets?' over the listings; until it is answered the panel lists every quantity."
            : state === "empty" ? "The listings panel shows 0 listings for the page's current filters."
            : "The listings panel shows " + announced + " listing(s) " + (view.quantity ? "for " + view.quantity + (view.quantity === 8 ? "+" : "") + " ticket(s) together" : "for any quantity") + ", sorted by " + (VSL_SORTS[view.sort]?.label ?? "an unknown order") + "; it has loaded " + nodes.length + ".";
          const envelope = {
            status: state === "ready" ? "ok" : state === "empty" ? "no_listings" : "not_ready", message,
            page, view,
            results: { state, announced_listings: announced, rendered_rows: nodes.length, skipped_rows: parsed.length - rows.length, offset, limit, returned_rows: win.returned_rows, next_offset: win.next_offset, more_on_page: more },
            listings: slice, price_group_id: pg, warnings,
            registered_tools: registered, available_actions: actions, next_steps: vslNextSteps(s, win, actions)
          };
          return { snapshot: s, envelope };
        };
        // @xwebmcp-end
        return (await vslRead({ self: "open_event_listings", limit: arg.limit, settle_ms: arg.settle, expected_path: arg.path, require_settled: true })).envelope;
      }, { arg: { limit, settle, path: targetPath } });
      const read = async settle => {
        try { return await readOnce(settle); } catch {
          if (signal?.aborted) return emptyEnvelope("canceled", "Opening the event page was canceled.");
          await waitMs(300);
          try { return await readOnce(settle); } catch { return emptyEnvelope("not_ready", "The page navigated or reloaded while being read."); }
        }
      };
      if (signal?.aborted) return emptyEnvelope("canceled", "Opening the event page was canceled before navigating.");
      if (!valid) return emptyEnvelope("invalid_input", "Pass an event URL from search_events, optionally with quantity 1–8 and limit 1–50.");
      const targetPath = target.pathname.replace(/\/$/, "");
      const currentUrl = async () => {
        try { return new URL((await pageInfo()).url); } catch { return null; }
      };
      const current = await currentUrl();
      if (!current) return emptyEnvelope("not_ready", "The current marketplace page could not be confirmed.");
      if (current.origin !== target.origin) return emptyEnvelope("wrong_page", "Open a Vivid Seats marketplace page first.");
      const address = new URL(targetPath, target.origin);
      if (current.pathname.replace(/\/$/, "") === targetPath) {
        for (const name of ["sort", "selectedGroups", "minPrice", "maxPrice", "dealScore", "currency", "adaAccessible", "discount", "superSeller", "frontOfSection", "clubSeats", "vip"]) {
          if (current.searchParams.has(name)) address.searchParams.set(name, current.searchParams.get(name));
        }
      }
      const filtered = address.search !== "";
      if (args.quantity) address.searchParams.set("quantity", String(args.quantity));
      else if (filtered && /^[1-8]$/.test(current.searchParams.get("quantity") || "")) address.searchParams.set("quantity", current.searchParams.get("quantity"));
      const deadline = Date.now() + 52000;
      const REDISCOVER = "The tab now shows a new page: list its WebMCP tools again before calling another tool; earlier tool_refs no longer work.";
      // Vivid Seats' bot protection answers the panel's listings request with an error until the browser has had user
      // input, and the panel does not ask again; a person moves the mouse and reloads, sometimes more than once. The tool
      // does the same through the browser's input pipeline. Its script reports the input in the background and updates
      // the bm_s cookie, and a reload before that is still refused, so each reload waits for the cookie to settle and at
      // least settle_ms, which grows with each attempt.
      const sensorCookie = () => js(path => location.origin === "https://www.vividseats.com" && location.pathname.replace(/\/$/, "") === path ? (/(?:^|;\s*)bm_s=([^;]*)/.exec(document.cookie) || [])[1] ?? null : null, { arg: targetPath }).catch(() => null);
      const moveMouse = async (settle_ms = 0) => {
        if (signal?.aborted) return;
        const before = await sensorCookie(), start = Date.now();
        for (const [x, y] of [[420, 360], [560, 430], [700, 520], [820, 600], [640, 480], [500, 400], [600, 450]]) {
          if (signal?.aborted) return;
          await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }).catch(() => {});
          await waitMs(150);
        }
        if (!settle_ms || signal?.aborted) return;
        const until = Math.min(start + settle_ms + 6000, deadline - 12000);
        let last = await sensorCookie(), since = Date.now();
        while (!signal?.aborted && Date.now() < until) {
          await waitMs(250);
          if (signal?.aborted) return;
          const now = await sensorCookie();
          if (now !== last) { last = now; since = Date.now(); }
          else if (last !== before && Date.now() - since >= 1000 && Date.now() - start >= settle_ms) break;
        }
      };
      // A marker in the current document tells the new document apart from it, even when the tab already shows the event.
      const open = async () => {
        if (signal?.aborted) return false;
        const marker = "vsl-" + Date.now() + "-" + Math.random().toString(36).slice(2);
        const mark = () => js(m => location.origin === "https://www.vividseats.com" ? (window.__vslOpened ??= m) : null, { arg: marker });
        const previous = await mark().catch(mark).catch(() => null);
        if (!previous || signal?.aborted) return false;
        try { await gotoUrl(address.href); } catch { return false; }
        const until = Math.min(Date.now() + 20000, deadline - 8000);
        let loaded = false;
        while (!loaded && !signal?.aborted && Date.now() < until) {
          await waitMs(300);
          if (signal?.aborted) return false;
          loaded = await js(m => window.__vslOpened !== m && document.readyState !== "loading", { arg: previous }).catch(() => false);
        }
        if (loaded && await js(path => location.origin === "https://www.vividseats.com" && location.pathname.replace(/\/$/, "") === path, { arg: targetPath }).catch(() => false)) await moveMouse();
        return loaded;
      };
      if (signal?.aborted) return emptyEnvelope("canceled", "Opening the event page was canceled before navigating.");
      let loaded = await open();
      if (signal?.aborted) return emptyEnvelope("canceled", "Opening the event page was canceled.", [REDISCOVER]);
      let out = loaded ? await read(Math.max(1000, Math.min(12000, deadline - Date.now()))) : emptyEnvelope("not_ready", "The event navigation has not completed.");
      let reloads = 0;
      while (!filtered && !signal?.aborted && out.results.state === "error" && Date.now() + 15000 < deadline) {
        reloads++;
        await moveMouse(1000 + 2000 * reloads);
        if (signal?.aborted) break;
        loaded = await open();
        if (signal?.aborted) break;
        out = loaded ? await read(Math.max(1000, Math.min(10000, deadline - Date.now()))) : emptyEnvelope("not_ready", "The event navigation has not completed.");
      }
      if (signal?.aborted) return emptyEnvelope("canceled", "Opening the event page was canceled.", [REDISCOVER]);
      if (!loaded) return emptyEnvelope("not_ready", "The event navigation has not completed.", ["Check the current page and rediscover its tools."]);
      const shown = await currentUrl();
      if (!shown) return emptyEnvelope("not_ready", "The destination could not be confirmed.", [REDISCOVER]);
      const shownPath = shown.pathname.replace(/\/$/, "");
      if (shown.origin !== target.origin || shownPath !== targetPath || out.status === "wrong_page") {
        const detail = shown.origin === target.origin && shownPath === "/404" ? " (the site redirected to /404)" : "";
        return emptyEnvelope("not_found", "The requested event page did not open" + detail + ". Find the event again with search_events.", [REDISCOVER]);
      }
      out.next_steps = [REDISCOVER, ...out.next_steps];
      if (reloads) out.warnings.push("The listings panel returned an error; the tool reloaded it " + reloads + " time(s).");
      if ((out.status === "ok" || out.status === "no_listings") && args.quantity && (out.view.quantity !== args.quantity || out.page.quantity_prompt)) {
        const message = "The page has not applied the requested quantity of " + args.quantity + ". Use set_ticket_quantity before reading prices.";
        return { ...emptyEnvelope("not_ready", message, [REDISCOVER, message]), page: out.page, view: out.view };
      }
      return out;
    }
  }];
})()
