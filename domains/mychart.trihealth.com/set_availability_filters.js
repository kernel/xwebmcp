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
      name: "set_availability_filters",
      description: "Change exactly one time search filter. Pass start_date as YYYY-MM-DD, periods as an array like [\"Tuesday AM\", \"Friday PM\"] (empty restores all times), or include_team to explicitly broaden or narrow the provider search. Recheck filters and list_available_slots before selecting.",
      inputSchema: {
        type: "object", additionalProperties: false, minProperties: 1, maxProperties: 1,
        properties: {
          start_date: { type: "string", format: "date" }, include_team: boolean,
          periods: { type: "array", uniqueItems: true, maxItems: 10, items: { type: "string", pattern: "^(Monday|Tuesday|Wednesday|Thursday|Friday) (AM|PM)$" } }
        }
      },
      outputSchema: result({
        status: { const: "ok" },
        next_step: string
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false }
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
      if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length !== 1) return invalid();
      const { start_date, include_team } = input;
      if (Object.hasOwn(input, "start_date")) {
        if (typeof start_date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(start_date) || !Number.isFinite(Date.parse(start_date)) ||
            new Date(start_date).toISOString().slice(0, 10) !== start_date) return invalid();
      } else if (Object.hasOwn(input, "periods")) {
        if (!Array.isArray(input.periods) || new Set(input.periods).size !== input.periods.length ||
            !input.periods.every(name => typeof name === "string" && /^(Monday|Tuesday|Wednesday|Thursday|Friday) (AM|PM)$/.test(name))) return invalid();
      } else if (typeof include_team !== "boolean") return invalid();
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
      if (step !== "time" || !dateField) return unavailable();
      const changed = () => fail("not_ready", "Check get_scheduling_context for the actual filter state. Do not assume the search changed.");
      if (input.start_date !== undefined) {
        const iso = input.start_date;
        const [year, month, day] = iso.split("-");
        const value = `${month}/${day}/${year}`;
        const settings = JSON.parse(dateField.getAttribute("data-validation-settings") || "{}");
        if (iso < settings.minDate || iso > settings.maxDate) return invalid();
        if (dateField.disabled || dateField.readOnly) return unavailable();
        if (dateField.value !== value) {
          dateField.focus();
          dateField.value = value;
          dateField.dispatchEvent(new Event("input", { bubbles: true }));
          dateField.dispatchEvent(new Event("change", { bubbles: true }));
          dateField.blur();
        }
        if (dateField.value !== value || dateField.getAttribute("data-invalid") === "true") return changed();
      } else if (input.include_team !== undefined) {
        if (!enabled(team)) return unavailable();
        if (team.checked !== input.include_team) team.click();
        if (team.checked !== input.include_team) return changed();
      } else {
        const wanted = new Set(input.periods);
        const radio = timeModes.find(node => label(node) === (wanted.size ? "Filter times" : "All available times"));
        if (!enabled(radio)) return unavailable();
        if (!radio.checked) radio.click();
        if (!radio.checked) return changed();
        if (wanted.size) {
          const options = periods();
          if (!input.periods.every(name => options.some(item => item.name === name && enabled(item.field)))) return changed();
          for (const { field, name } of options) {
            if (field.checked !== wanted.has(name)) field.click();
          }
          const active = filters().periods;
          if (active.length !== wanted.size || !active.every(name => wanted.has(name))) return changed();
        }
      }
      return { status: "ok", next_step: "Filter control updated. Wait for refreshed times and call list_available_slots. Check each returned provider and date." };
    }
  }];
})()
