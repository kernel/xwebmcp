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
      "https://mychart.trihealth.com/MyChart/app/visits/past-details",
      "https://mychart.trihealth.com/MyChart/app/visits/past-details?*",
      "https://mychart.trihealth.com/MyChart/app/visits/past-details/",
      "https://mychart.trihealth.com/MyChart/app/visits/past-details/?*"
    ] },
    tool: {
      name: "get_visit_summary",
      description: "Read the visit heading, displayed date information and reason for visit from the open After Visit Summary. Open a past visit with navigate_to_page using page visit_summary and appointment_ref from list_appointments. Does not return the full report.",
      inputSchema: object({}),
      outputSchema: result({
        status: { const: "ok" },
        heading: string, subtitle: string, reason_for_visit: string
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
      const error = requirePage("/mychart/app/visits/past-details", ".AfterVisitSummary");
      if (error) return error;
      const report = first(".AfterVisitSummary .InternalReportViewerWrapper")?.shadowRoot;
      const reason = report && text(report, ".sectReasonForVisit");
      if (!reason) return fail("not_ready", "Wait for the After Visit Summary. Some reports omit the reason for visit.");
      return {
        status: "ok", heading: text(document, ".VisitDetailsPastAmbulatory h1"),
        subtitle: text(document, ".VisitDetailsPastAmbulatory .subtitle"), reason_for_visit: reason
      };
    }
  }];
})()
