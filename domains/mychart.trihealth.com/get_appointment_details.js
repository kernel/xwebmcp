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
      "https://mychart.trihealth.com/MyChart/Visits",
      "https://mychart.trihealth.com/MyChart/Visits?*",
      "https://mychart.trihealth.com/MyChart/Visits/",
      "https://mychart.trihealth.com/MyChart/Visits/?*"
    ] },
    tool: {
      name: "get_appointment_details",
      description: "Read all displayed lines on one visit card from list_appointments, including location, instructions and check-in status when shown. Does not open documents or start check-in.",
      inputSchema: object({ appointment_ref: string }),
      outputSchema: result({
        status: { const: "ok" },
        appointment: object({ appointment_ref: string, section: { enum: ["upcoming", "past"] }, date: string, visit_type: string, summary: string, display: string })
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
      if (!valid("appointment_ref")) return invalid();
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
      // @xwebmcp-inline lib/mychart-visits.js
      const cards = all(".upcomingvisits .card, .pastvisits .pastvisit");
      const visit = card => ({
        appointment_ref: reference(card),
        section: card.closest(".upcomingvisits") ? "upcoming" : "past",
        date: text(card, ".date"),
        visit_type: text(card, ".visit-type"),
        summary: text(card, ".info") || text(card)
      });
      // @xwebmcp-end
      const card = cards.find(node => reference(node) === input.appointment_ref);
      if (!card) return fail("stale_reference", "Call list_appointments again and choose a current reference.");
      return { status: "ok", appointment: { ...visit(card), display: text(card) } };
    }
  }];
})()
