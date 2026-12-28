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
      "https://mychart.trihealth.com/MyChart/app/test-results",
      "https://mychart.trihealth.com/MyChart/app/test-results?*",
      "https://mychart.trihealth.com/MyChart/app/test-results/",
      "https://mychart.trihealth.com/MyChart/app/test-results/?*"
    ] },
    tool: {
      name: "list_test_results",
      description: "List loaded test results in the current view. Use test_result_ref with open_test_result on this page. If more_available, load older rows in the browser and list again.",
      inputSchema: object({}),
      outputSchema: result({
        status: { const: "ok" },
        more_available: boolean,
        test_results: array(object({ test_result_ref: string, name: string, subtitle: string, provider: string }))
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
      const error = requirePage("/mychart/app/test-results", ".ResultList");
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
      const test_results = all("a.ResultDetailsLink").map(link => ({
        test_result_ref: reference(link), name: text(link, ".CardTitle"),
        subtitle: text(link, ".Subtitle"), provider: text(link, ".providerName")
      }));
      const finished = !!first(".ResultListStructured ._LoadMoreCommand.finished");
      if (!test_results.length && !finished) return pending();
      return { status: "ok", more_available: !finished, test_results };
    }
  }];
})()
