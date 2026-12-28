(() => {
  // @xwebmcp-inline lib/fidelity-schema.js
  const string = { type: "string" };
  const optionalText = { type: ["string", "null"] };
  const boolean = { type: "boolean" };
  const accountRef = { type: "string", format: "uuid", description: "Opaque account_ref from list_accounts in this document. Not an account number." };
  const object = (properties, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, properties, required });
  const array = items => ({ type: "array", items });
  const result = (fields, status = "ok") => ({
    type: "object", oneOf: [
      object({ status: { const: status }, ...fields }),
      object({ status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "not_ready", "wrong_account", "unavailable", "stale_reference", "outcome_unknown"] }, next_step: string })
    ]
  });
  // @xwebmcp-end

  return [{
    kind: "page",
    match: { url_patterns: ["https://digital.fidelity.com/prgw/digital/*"] },
    tool: {
      name: "login",
      title: "Submit the prefilled retail login once and leave authenticator entry to the user",
      description: "Only after approval and secure browser fill of username and password, pass confirm: true. Never supply secrets to this tool. Schedules one click, not proof of sign-in. Never retries, changes trust settings, or enters codes. Rediscover tools and call get_page_context; if verification is required, ask the user to complete it in the browser.",
      inputSchema: object({ confirm: { const: true } }),
      outputSchema: result({ next_step: string }, "submission_scheduled"),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
    },
    execute: async input => {
      // @xwebmcp-inline lib/fidelity-page.js
      const fail = (error_kind, next_step) => ({ status: "error", error_kind, next_step });
      const invalid = () => fail("invalid_input", "Check the tool's input schema and use references from this document.");
      const valid = (...keys) => input && typeof input === "object" && !Array.isArray(input) && Object.keys(input).every(k => keys.includes(k));
      if (window !== window.top || location.origin !== "https://digital.fidelity.com") return fail("wrong_page", "Open the Fidelity retail login or portfolio page.");
      const visible = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility === "visible";
      const all = (selector, root = document) => [...root.querySelectorAll(selector)].filter(visible);
      const first = (selector, root) => all(selector, root)[0];
      const text = e => e?.innerText.trim() || null;
      const read = (selector, root) => text(first(selector, root));
      const enabled = e => visible(e) && !e.disabled && e.getAttribute("aria-disabled") !== "true";
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const portfolio = "/ftgw/digital/portfolio/";
      const tabNames = { summary: "Summary", balances: "Balances", positions: "Positions", activity: "Activity & Orders" };
      const onPortfolio = () => location.pathname.startsWith(portfolio) && !!first("nav.post-login .logout a");
      const isLoading = () => document.readyState === "loading" || !!first("new-tab-group-ui [aria-busy=true], new-tab-group-ui [class*=spinner], accounts-selector [aria-busy=true]");
      // @xwebmcp-end
      // @xwebmcp-inline lib/fidelity-signin.js
      function signInState() {
        if (first("#dom-totp-security-code-input")) return "authenticator_required";
        if (first("#dom-username-input") && first("#dom-pswd-input") && first("#dom-login-button")) {
          return /incorrect username or password/i.test(document.body.innerText) ? "credentials_rejected" : "login";
        }
        return onPortfolio() ? "signed_in" : "unknown";
      }
      // @xwebmcp-end

      if (!valid("confirm") || input.confirm !== true) return invalid();
      if (signInState() !== "login" || location.pathname !== "/prgw/digital/signin/retail") {
        return fail("wrong_page", "Check get_page_context. Complete any verification in the browser. After rejection, verify credentials and reload manually.");
      }
      const submit = first("#dom-login-button");
      const ready = () => enabled(submit) && !!first("#dom-username-input")?.value && !!first("#dom-pswd-input")?.value;
      if (!ready()) return fail("not_ready", "Securely fill both fields in the browser first.");
      if (window.__xwebmcpFidelityLogin) return fail("outcome_unknown", "Already scheduled in this document. Check the page; do not resubmit.");
      window.__xwebmcpFidelityLogin = true;
      setTimeout(() => {
        if (location.pathname === "/prgw/digital/signin/retail" && ready() && signInState() === "login" && first("#dom-login-button") === submit) submit.click();
      }, 100);
      return { status: "submission_scheduled", next_step: "Rediscover tools and call get_page_context. Check for rejection or user verification before continuing." };
    }
  }];
})()
