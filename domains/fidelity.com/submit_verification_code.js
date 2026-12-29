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
    match: { url_patterns: ["https://digital.fidelity.com/prgw/digital/signin/retail", "https://digital.fidelity.com/prgw/digital/signin/retail?*"] },
    tool: {
      name: "submit_verification_code",
      title: "Submit a retail authenticator code once",
      description: "Only for an authorized authenticator prompt. Pass a fresh six-digit code as a string through secure input, never a seed. Requires Trust this device off. Schedules one Continue click; this does not confirm sign-in. Rediscover tools and check get_page_context. Never log the code or retry automatically.",
      inputSchema: object({ code: { type: "string", pattern: "^[0-9]{6}$" } }),
      outputSchema: result({ next_step: string }, "submission_scheduled"),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true, consequentialHint: true }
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
      if (!valid("code") || typeof input.code !== "string" || !/^[0-9]{6}$/.test(input.code)) return invalid();
      // @xwebmcp-inline lib/fidelity-verification.js
      const verificationSent = Symbol.for("xwebmcp.fidelity.verificationSent");
      const codeField = first("#dom-totp-security-code-input");
      const continueButton = first("#dom-totp-code-continue-button");
      const trustDevice = first("#dom-trust-device-checkbox");
      const form = codeField?.form;
      function verificationReady() {
        return location.pathname === "/prgw/digital/signin/retail" && form && form.action === location.href &&
          !form.hasAttribute("action") && !form.hasAttribute("method") &&
          first("#dom-totp-security-code-input") === codeField && first("#dom-totp-code-continue-button") === continueButton &&
          first("#dom-trust-device-checkbox") === trustDevice &&
          enabled(codeField) && codeField.type === "text" && !codeField.readOnly && codeField.form === form &&
          visible(trustDevice) && trustDevice.type === "checkbox" && trustDevice.form === form && !trustDevice.checked &&
          enabled(continueButton) && continueButton.type === "submit" && continueButton.form === form &&
          !continueButton.hasAttribute("formaction") && !continueButton.hasAttribute("formmethod");
      }
      // @xwebmcp-end
      if (!codeField || location.pathname !== "/prgw/digital/signin/retail") return fail("wrong_page", "Check get_page_context for the authenticator step.");
      if (document[verificationSent]) return fail("outcome_unknown", "Verification was already attempted. Check the page; do not resubmit.");
      if (!verificationReady() || codeField.value) return fail("not_ready", "Check for an empty authenticator field and leave Trust this device off.");

      // The site handles Continue in JavaScript. Prevent the form's default GET from putting the code in the URL.
      form.addEventListener("submit", event => event.preventDefault(), { capture: true, once: true });
      document[verificationSent] = true;
      codeField.focus();
      codeField.value = input.code;
      codeField.dispatchEvent(new Event("input", { bubbles: true }));
      codeField.dispatchEvent(new Event("change", { bubbles: true }));
      const ready = () => verificationReady() && codeField.value === input.code;
      if (!ready()) return fail("outcome_unknown", "The verification form changed. Check the page; do not retry automatically.");
      setTimeout(() => {
        if (ready()) continueButton.click();
      }, 100);
      return { status: "submission_scheduled", next_step: "Rediscover tools and check get_page_context for sign-in. Do not resubmit automatically." };
    }
  }];
})()
