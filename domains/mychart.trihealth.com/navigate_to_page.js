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
      description: "Schedule navigation in a signed-in tab to dashboard, messages, appointments, scheduling, visit_summary, test_results, medications or billing. From the active time search, page scheduling starts over; do this before navigating away. For visit_summary, pass appointment_ref from list_appointments on Visits to open the past visit’s After Visit Summary. Opening it may mark it viewed. No arbitrary URLs. Rediscover tools after navigation and call get_page_context to confirm arrival.",
      inputSchema: {
        type: "object", oneOf: [
          object({ page: { enum: ["dashboard", "messages", "appointments", "scheduling", "test_results", "medications", "billing"] } }),
          object({ page: { const: "visit_summary" }, appointment_ref: string })
        ]
      },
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
      if (input?.page === "visit_summary") {
        if (!valid("page", "appointment_ref")) return invalid();
        const error = requirePage("/mychart/visits", ".Visits .pastvisits");
        if (error) return error;
        // @xwebmcp-inline lib/mychart-reference.js
        // Keep personalized links in the document. A replaced row or a reused node with a new target invalidates the reference.
        const key = Symbol.for("xwebmcp.mychart.references");
        const references = document[key] ??= new WeakMap();
        const reference = node => {
          const target = node.href || node.innerText;
          const old = references.get(node);
          if (old?.target === target) return old.id;
          const id = crypto.randomUUID();
          references.set(node, { target, id });
          return id;
        };
        // @xwebmcp-end
        const card = all(".pastvisits .pastvisit").find(node => reference(node) === input.appointment_ref);
        if (!card) return fail("stale_reference", "Use list_appointments for a current past visit reference.");
        const link = first('.avs[role="link"]', card);
        if (!link || link.getAttribute("aria-disabled") === "true") return pending();
        setTimeout(() => {
          if (link.isConnected && visible(link) && reference(card) === input.appointment_ref) link.click();
        }, 100);
        return { status: "scheduled", next_step: "Rediscover tools and call get_visit_summary when the report loads." };
      }
      if (!valid("page")) return invalid();
      // @xwebmcp-inline lib/mychart-navigation.js
      const destinations = {
        dashboard: "/MyChart/Home",
        messages: "/MyChart/Messaging",
        appointments: "/MyChart/Visits",
        scheduling: "/MyChart/Scheduling",
        test_results: "/MyChart/Clinical/TestResults",
        medications: "/MyChart/Clinical/Medications",
        billing: "/MyChart/Billing/Summary"
      };
      // @xwebmcp-end
      if (!Object.hasOwn(destinations, input.page)) return invalid();
      if (blocked) return pending();
      if (!signedIn) return fail("sign_in_required", "Call get_page_context and complete sign-in first.");
      if (path === "/mychart/scheduling" && first(".summaryActive")) {
        if (first(".summaryActive .summaryConfirmation")) {
          return fail("not_ready", "Check the review first. Use release_slot for an unsubmitted hold or verify the outcome of a booking attempt.");
        }
        const reset = first("input.startover.cancelworkflow");
        if (input.page !== "scheduling" || !reset || reset.disabled || reset.value !== "Start over") {
          return fail("not_ready", "Leaving this search can trigger a browser prompt. Navigate to scheduling to start over first.");
        }
        setTimeout(() => {
          if (reset.isConnected && visible(reset) && !first(".summaryActive .summaryConfirmation")) reset.click();
        }, 100);
        return { status: "scheduled", next_step: "Check get_scheduling_context for the provider step before leaving." };
      }
      const destination = destinations[input.page];
      setTimeout(() => location.assign(destination), 100);
      return { status: "scheduled", next_step: "Rediscover tools after navigation and call get_page_context to confirm arrival." };
    }
  }];
})()
