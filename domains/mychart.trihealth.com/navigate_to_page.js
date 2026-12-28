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
    match: { url_patterns: ["https://mychart.trihealth.com/*"] },
    tool: {
      name: "navigate_to_page",
      description: "Schedule navigation in a signed-in tab to dashboard, messages, appointments, test_results, medications or billing. No arbitrary URLs. Rediscover tools after navigation and call get_page_context to confirm arrival.",
      inputSchema: object({ page: { enum: ["dashboard", "messages", "appointments", "test_results", "medications", "billing"] } }),
      outputSchema: result({
        status: { const: "scheduled" },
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
      if (!valid("page")) return invalid();
      // @xwebmcp-inline lib/mychart-navigation.js
      const destinations = {
        dashboard: "/MyChart/Home",
        messages: "/MyChart/Messaging",
        appointments: "/MyChart/Visits",
        test_results: "/MyChart/Clinical/TestResults",
        medications: "/MyChart/Clinical/Medications",
        billing: "/MyChart/Billing/Summary"
      };
      // @xwebmcp-end
      if (!Object.hasOwn(destinations, input.page)) return invalid();
      if (blocked) return pending();
      if (!signedIn) return fail("sign_in_required", "Call get_page_context and complete sign-in first.");
      const destination = destinations[input.page];
      setTimeout(() => location.assign(destination), 100);
      return { status: "scheduled", next_step: "Rediscover tools after navigation and call get_page_context to confirm arrival." };
    }
  }];
})()
