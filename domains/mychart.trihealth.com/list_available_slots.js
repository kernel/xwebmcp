(() => {
  // @xwebmcp-inline lib/mychart-schema.js
  const string = { type: "string" };
  const boolean = { type: "boolean" };
  const array = items => ({ type: "array", items });
  const object = properties => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
  const result = fields => ({
    type: "object",
    oneOf: [
      object(fields),
      object({ status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "not_ready", "sign_in_required", "stale_reference"] }, next_step: string })
    ]
  });
  // @xwebmcp-end

  return [{
    kind: "page",
    match: { url_patterns: [
      "https://mychart.trihealth.com/MyChart/Scheduling",
      "https://mychart.trihealth.com/MyChart/Scheduling?*",
      "https://mychart.trihealth.com/MyChart/Scheduling/",
      "https://mychart.trihealth.com/MyChart/Scheduling/?*"
    ] },
    tool: {
      name: "list_available_slots",
      description: "Read a page of loaded times without loading more or selecting a time. Use next_offset to continue through the current results. Use slot_ref with select_slot only after checking the full details. More results may exist even without a visible button.",
      inputSchema: {
        type: "object", additionalProperties: false,
        properties: { offset: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 200 } }
      },
      outputSchema: result({
        status: { const: "ok" },
        slots: array(object({ slot_ref: string, date: string, time: string, provider: string, location: string })),
        loaded: { type: "integer" }, next_offset: { type: ["integer", "null"] }, more_button_visible: boolean, next_step: string
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true }
    },
    execute: async input => {
      // @xwebmcp-inline lib/mychart-page.js
      const fail = (error_kind, next_step) => ({ status: "error", error_kind, next_step });
      const invalid = () => fail("invalid_input", "Check the tool's input schema and use only its declared fields.");
      const pending = () => fail("not_ready", "Check for a dialog or loading indicator, then call get_page_context again.");
      const valid = (...keys) => input && typeof input === "object" && !Array.isArray(input) &&
        Object.keys(input).length === keys.length && keys.every(key => typeof input[key] === "string" && input[key].trim());
      if (location.origin !== "https://mychart.trihealth.com" || window.top !== window) {
        return fail("wrong_page", "Open TriHealth MyChart in the top-level tab.");
      }
      const visible = node => node.checkVisibility({ visibilityProperty: true }) && !node.closest(".visually-hidden, [hidden], .hidden");
      const all = (selector, root = document) => [...root.querySelectorAll(selector)].filter(visible);
      const first = (selector, root) => all(selector, root)[0];
      const text = (root, selector) => (selector ? first(selector, root) : root)?.innerText.trim() || "";
      const path = location.pathname.toLowerCase().replace(/\/$/, "");
      const blocked = !!first('[role="dialog"], [role="alertdialog"], dialog[open]');
      const signedIn = !!first('a.header_logo_link[href*="/Home"]');
      const requirePage = (route, selector) => {
        if (blocked) return pending();
        if (path.startsWith("/mychart/authentication/")) return fail("sign_in_required", "Call get_page_context to check the sign-in step.");
        if (path !== route) return fail("wrong_page", "Call get_page_context and navigate to the required page first.");
        if (!signedIn || !first(selector)) return pending();
      };
      // @xwebmcp-end
      if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => !["offset", "limit"].includes(key))) return invalid();
      const { offset = 0, limit = 100 } = input;
      if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 200) return invalid();
      // @xwebmcp-inline lib/mychart-scheduling.js
      const error = requirePage("/mychart/scheduling", "#scheduling-workflow");
      if (error) return error;
      const enabled = node => node && !node.disabled && node.getAttribute("aria-disabled") !== "true";
      const stepNow = () => {
        if (first(".LandingPageReact .ProviderList")) return "provider";
        if (first(".summaryActive .summaryRFV")) return "visit_type";
        if (first(".summaryActive .summaryLocation")) return "location";
        if (first(".summaryActive .summaryTime")) return "time";
        if (first(".summaryActive .summaryConfirmation")) return "review";
        return "other";
      };
      const step = stepNow();
      const selection = () => all(".summaryInfo.summaryComplete").map(node => ({
        label: text(node, ".summarySpan .subtle"), value: text(node, ".selectedItem")
      }));
      const unavailable = () => fail("not_ready", "Check get_scheduling_context for the active step. Wait for loading or handle unsupported questions in MyChart.");
      const stale = tool => fail("stale_reference", `The choice changed. Call ${tool} and use a fresh reference.`);
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-filters.js
      const dateField = first(".filtersContainer input.daterangeinput");
      const team = first(".filtersContainer input.toggleTeams");
      const timeModes = all(".filtersContainer input.preferencetype");
      const label = field => field?.labels?.[0]?.innerText.trim() || "";
      const periods = () => all(".daytimetable .dayofweek").flatMap(day =>
        all(".timerange input", day).map(field => ({ field, name: `${text(day, ".daystring")} ${label(field)}` })));
      const filters = () => ({
        start_date: dateField?.value || "", include_team: team ? team.checked : null,
        time_mode: label(timeModes.find(field => field.checked)),
        periods: periods().filter(item => item.field.checked).map(item => item.name)
      });
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-slots.js
      if (step !== "time" || !dateField || first(".slotsContainer .loadingmessage, .slotsContainer [aria-busy=true]")) return unavailable();
      const slotNodes = () => all(".slotsData div.day a.slot").filter(enabled);
      const loadButton = () => first(".loadanotherbatchbutton");
      const slots = slotNodes();
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-slot.js
      // Bind a slot to its displayed details, not an index that can be reused by a new search.
      const slotRefs = document[Symbol.for("xwebmcp.mychart.slots")] ??= new WeakMap();
      const ancestorText = (node, ancestor, selector) => {
        const root = node.closest(ancestor);
        return root ? text(root, selector) : "";
      };
      const details = node => ({
        date: ancestorText(node, "div.day", ".dayheader"),
        time: text(node).split("\n")[0].trim(),
        provider: ancestorText(node, ".providersection", ".providerBioLink"),
        location: ancestorText(node, ".departmentSlots", ".locationheader h5")
      });
      const search = JSON.stringify([selection(), filters()]);
      const slotKey = (node, slot) => JSON.stringify([search, slot, node.getAttribute("data-model-id")]);
      // @xwebmcp-end
      if (!slots.length) return unavailable();
      const rows = slots.slice(offset, offset + limit).map(node => {
        const slot = details(node);
        const key = slotKey(node, slot);
        if (slotRefs.get(node)?.key !== key) slotRefs.set(node, { key, id: crypto.randomUUID() });
        return { ...slot, slot_ref: slotRefs.get(node).id };
      });
      if (rows.some(slot => !slot.date || !slot.time || !slot.provider || !slot.location)) return unavailable();
      return {
        status: "ok", slots: rows, loaded: slots.length,
        next_offset: offset + rows.length < slots.length ? offset + rows.length : null,
        more_button_visible: !!enabled(loadButton()),
        next_step: offset + rows.length < slots.length ? "Pass next_offset as offset to continue through the loaded times." :
          "Use load_more_slots to request more times, or select_slot with a current slot_ref. Selecting may temporarily hold that time."
      };
    }
  }];
})()
