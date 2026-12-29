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
    match: { url_patterns: ["https://digital.fidelity.com/prgw/digital/*", "https://digital.fidelity.com/ftgw/digital/portfolio/*"] },
    tool: {
      name: "get_page_context",
      title: "Describe retail sign-in, verification, selected account and available portfolio tabs",
      description: "Read current authentication and loading state without returning credentials, codes, URLs, account numbers or balances. After each navigation, rediscover tools and use wait_for_settled_seconds to allow rendering. A selected account_ref is valid only in this document.",
      inputSchema: object({ wait_for_settled_seconds: { type: "integer", minimum: 0, maximum: 20 } }, []),
      outputSchema: result({
        auth_state: { enum: ["unknown", "login", "credentials_rejected", "authenticator_required", "signed_in"] },
        page: string, account_ref: optionalText, available_tabs: array(string), unsettled: boolean,
        available_tools: { type: ["array", "null"], items: string }, next_step: string
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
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
      // @xwebmcp-inline lib/fidelity-accounts.js
      // Keep references in the document, not in URLs, cookies or storage. A reordered list must not change their meaning.
      const refs = window.__xwebmcpFidelityAccounts ??= new Map();
      function accounts() {
        return all(".acct-selector__acct-wrapper").map(row => {
          const number = read(".acct-selector__acct-num", row);
          if (number && !refs.has(number)) refs.set(number, crypto.randomUUID());
          return { row, number, ref: refs.get(number), selected: row.classList.contains("selected-hint") };
        });
      }
      function selectedAccount() {
        const list = accounts();
        const selected = list.filter(a => a.selected);
        if (selected.length !== 1) return null;
        const account = selected[0];
        const title = read("h1.portfolio-dashboard__container-content--title span:not(.sr-only)");
        if (!account.number || location.hash !== "#" + account.number || !title || title !== read(".acct-selector__acct-name", account.row)) return null;
        return list.filter(a => a.ref === account.ref).length === 1 ? account : null;
      }
      function currentTab() {
        const selected = read(".new-tab-root.selected .tab-label");
        return Object.keys(tabNames).find(key => selected === tabNames[key] && location.pathname === portfolio + key) || null;
      }
      function checkAccount(tab) {
        if (!onPortfolio() || (tab && currentTab() !== tab)) return fail("wrong_page", "Use navigate_to_page to open " + (tab || "the portfolio") + " and check get_page_context.");
        if (isLoading() || Date.now() < window.__xwebmcpFidelityWaitUntil) return fail("not_ready", "Wait for get_page_context to settle.");
        if (selectedAccount()?.ref !== input.account_ref) return fail("wrong_account", "Call list_accounts and select one account with navigate_to_page before reading it.");
      }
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
      // @xwebmcp-inline lib/fidelity-navigation.js
      function tabControl(key) {
        return all("a.new-tab__tab").find(a => enabled(a) && read(".tab-label", a) === tabNames[key] &&
          a.origin === location.origin && a.pathname === portfolio + key);
      }
      function accountControl(row) {
        const a = row?.closest("a");
        return enabled(a) && a.origin === location.origin && a.pathname === portfolio + "summary" ? a : null;
      }
      // @xwebmcp-end

      if (!valid("wait_for_settled_seconds")) return invalid();
      const seconds = input.wait_for_settled_seconds === undefined ? 0 : input.wait_for_settled_seconds;
      if (!Number.isInteger(seconds) || seconds < 0 || seconds > 20) return invalid();
      const end = Date.now() + seconds * 1000;
      const unsettled = () => isLoading() || Date.now() < window.__xwebmcpFidelityWaitUntil ||
        (onPortfolio() && (!currentTab() || !accounts().length));
      while (unsettled() && Date.now() < end) await wait(150);
      let tools = null;
      if (document.modelContext?.getTools) {
        try {
          const registered = await document.modelContext.getTools();
          tools = registered.map(t => String(t.name ?? t).split(".").pop());
        } catch {
          tools = null;
        }
      }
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
      const auth = signInState();
      const busy = unsettled();
      const account = onPortfolio() && !busy ? selectedAccount()?.ref || null : null;
      const tabs = onPortfolio() && !busy ? Object.keys(tabNames).filter(tabControl) : [];
      let next = "Check the open page in the browser.";
      if (auth === "authenticator_required") {
        if (document[verificationSent]) next = "Verification was already attempted. Check the page; do not resubmit.";
        else if (tools?.includes("submit_verification_code") && verificationReady() && !codeField.value) {
          next = "Use submit_verification_code with a fresh code via secure input, or have the user continue in the browser.";
        } else next = "Have the user complete verification in the browser, not in chat.";
      } else if (auth === "credentials_rejected") next = "Stop. Have the user verify the login before reloading; do not retry automatically.";
      else if (busy) next = "Wait for the page to finish loading and check again.";
      else if (auth === "login") next = "Securely fill username and password in the browser before submitting once.";
      else if (onPortfolio()) next = account ? "Use the selected account_ref for the open tab or choose an available tab." : "List accounts and select one account before reading its details.";
      return {
        status: "ok", auth_state: auth, page: onPortfolio() ? currentTab() || "portfolio" : auth,
        account_ref: account, available_tabs: tabs, unsettled: busy, available_tools: tools, next_step: next
      };
    }
  }];
})()
