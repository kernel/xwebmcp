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
      name: "get_scheduling_context",
      description: "Inspect the active scheduling step, completed selections, direct provider or visit choices, search filters and relevant actions. Some steps advance automatically. Use only current option_ref values. Never selects a slot or submits a request.",
      inputSchema: object({}),
      outputSchema: result({
        status: { const: "ok" },
        step: string, selected: array(object({ label: string, value: string })),
        choices: array(object({ option_ref: string, label: string, details: string, selected: boolean })),
        filters: object({ start_date: string, include_team: { type: ["boolean", "null"] }, time_mode: string, periods: array(string) }),
        actions: array(string), next_step: string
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
      if (!valid()) return invalid();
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
      // @xwebmcp-inline lib/mychart-choices.js
      const selectors = {
        provider: ".ProviderList .SchedulingOption:not(.addItem) button.action",
        visit_type: ".reasonForVisitListContainer a.card",
        location: ".locationlist a.card"
      };
      const choiceRefs = document[Symbol.for("xwebmcp.mychart.choices")] ??= new WeakMap();
      const choiceRef = node => {
        const target = JSON.stringify([step, text(node), node.getAttribute("data-model-id"), selection()]);
        if (choiceRefs.get(node)?.target !== target) choiceRefs.set(node, { target, ref: crypto.randomUUID() });
        return choiceRefs.get(node).ref;
      };
      const choices = selectors[step] ? all(selectors[step]).filter(enabled).map(node => ({
        node, option_ref: choiceRef(node), label: text(node, step === "provider" ? ".optionTitle" : "h3.name"),
        details: text(node), selected: node.getAttribute("aria-pressed") === "true"
      })).filter(choice => choice.label) : [];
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
      // @xwebmcp-inline lib/mychart-hold.js
      // Only the selection that opened this review can be scheduled. Never persist a hold across documents.
      const holdKey = Symbol.for("xwebmcp.mychart.appointmentHold");
      const hold = document[holdKey];
      // @xwebmcp-end
      const actions = [];
      if (choices.length) actions.push("select_scheduling_option");
      if (step === "time" && dateField) {
        actions.push("set_availability_filters");
        if (first(".slotsData div.day a.slot")) actions.push("list_available_slots");
        if (first(".slotsData div.day") || enabled(first(".loadanotherbatchbutton"))) actions.push("load_more_slots");
      }
      if (step === "review" && hold && !hold.attempted && hold.panel === first("div.confirmationstep")) {
        actions.push("preview_appointment");
        const comments = first(".commentssection textarea", hold.panel);
        if (enabled(comments) && !comments.value && !comments.readOnly && Date.now() < hold.expires) actions.push("set_appointment_comments");
        if (first('a.edit-link-inline[aria-label="Edit time selection"]', hold.panel)) actions.push("release_slot");
      }
      const context = document.modelContext || navigator.modelContext;
      const registered = context?.getTools ? (await context.getTools()).map(tool => String(tool.name ?? tool).split(".").pop()) : null;
      const available = registered ? actions.filter(name => registered.includes(name)) : actions;
      return {
        status: "ok", step, selected: selection(), filters: filters(), actions: available,
        choices: choices.map(({ option_ref, label, details, selected }) => ({ option_ref, label, details, selected })),
        next_step: available.includes("select_scheduling_option") ? `Call select_scheduling_option with step ${step} and the desired option_ref.` :
          available.includes("preview_appointment") ? "Call preview_appointment with {}. Do not submit without approval." :
          available.length ? "Use the displayed actions. Only choose a time after verifying provider, location and visit type." :
          "Wait for loading or inspect the page for unsupported steps. Check Visits if you already submitted."
      };
    }
  }];
})()
