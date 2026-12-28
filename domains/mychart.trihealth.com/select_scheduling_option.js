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
      name: "select_scheduling_option",
      description: "Choose one provider, visit type or location from the current get_scheduling_context step. Use its step and option_ref. Steps can advance automatically. Does not choose a time or book.",
      inputSchema: object({ step: { enum: ["provider", "visit_type", "location"] }, option_ref: string }),
      outputSchema: result({
        status: { const: "ok" },
        step: string, next_step: string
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
      if (!valid("step", "option_ref") || !["provider", "visit_type", "location"].includes(input.step)) return invalid();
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
      // @xwebmcp-inline lib/mychart-wait.js
      const waitFor = async predicate => {
        for (let i = 0; i < 40; i++) {
          if (predicate()) return true;
          await new Promise(resolve => setTimeout(resolve, 150));
        }
        return false;
      };
      // @xwebmcp-end
      if (step !== input.step) return unavailable();
      const choice = choices.find(item => item.option_ref === input.option_ref);
      if (!choice) return stale("get_scheduling_context");
      let control = choice.node;
      if (step === "location") {
        if (choices.some(item => item !== choice && item.selected)) {
          return fail("not_ready", "Other locations are selected. Review the location selection in MyChart first.");
        }
        if (choice.selected) {
          const buttons = all("#scheduling-workflow input.nextstep").filter(enabled);
          if (buttons.length !== 1 || buttons[0].value !== "Continue") return unavailable();
          control = buttons[0];
        }
      }
      control.click();
      const advanced = await waitFor(() => stepNow() !== step && stepNow() !== "other");
      if (!advanced) return fail("not_ready", "Clicked once. Inspect get_scheduling_context before taking another action.");
      return { status: "ok", step: stepNow(), next_step: "Call get_scheduling_context with {}." };
    }
  }];
})()
