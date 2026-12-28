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
      name: "navigate_to_page",
      title: "Open sign-in, the portfolio, a listed account or a supported portfolio tab",
      description: "Site map: login opens retail sign-in; portfolio opens All accounts from a signed-out entry point or an existing session; account selects one list_accounts account_ref on the current tab. Then pass that account_ref and summary (overview), balances (cash and buying power), positions (holdings), or activity (Activity & Orders). No arbitrary URLs. Only schedules navigation; rediscover tools and call get_page_context with wait_for_settled_seconds: 10 to verify the destination. Relist if the document changed.",
      inputSchema: object({
        destination: { enum: ["login", "portfolio", "account", "summary", "balances", "positions", "activity"] }, account_ref: accountRef
      }, ["destination"]),
      outputSchema: result({ next_step: string }, "navigation_scheduled"),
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

      if (!valid("destination", "account_ref")) return invalid();
      const key = input.destination;
      const entry = key === "login" || key === "portfolio";
      if (typeof key !== "string" || !(entry || key === "account" || Object.hasOwn(tabNames, key))) return invalid();
      if (entry ? "account_ref" in input : typeof input.account_ref !== "string" || !input.account_ref) return invalid();
      if (signInState() === "authenticator_required") return fail("unavailable", "Complete verification in the browser first.");
      let navigate;
      if (entry && !onPortfolio()) {
        const url = key === "login" ? "/prgw/digital/login/full-page" : portfolio + "summary";
        navigate = () => location.assign(url);
      } else {
        if (!onPortfolio() || key === "login") return fail("wrong_page", "Check get_page_context; sign in before selecting an account.");
        if (isLoading() || Date.now() < window.__xwebmcpFidelityWaitUntil) return fail("not_ready", "Wait for the portfolio to settle.");
        const resolve = () => {
          if (key === "portfolio") return accountControl(first(".acct-selector__all-accounts-wrapper"));
          if (key === "account") {
            const matches = accounts().filter(a => a.ref === input.account_ref);
            return matches.length === 1 && accountControl(matches[0].row);
          }
          return tabControl(key);
        };
        if (Object.hasOwn(tabNames, key)) {
          const error = checkAccount();
          if (error) return error;
        }
        const control = resolve();
        if (!control) return fail("unavailable", "Use list_accounts for fresh references and get_page_context for the available tabs.");
        navigate = () => {
          if (onPortfolio() && resolve() === control && (!Object.hasOwn(tabNames, key) || selectedAccount()?.ref === input.account_ref)) control.click();
        };
      }
      window.__xwebmcpFidelityWaitUntil = Date.now() + 750;
      setTimeout(navigate, 100);
      return { status: "navigation_scheduled", next_step: "Rediscover tools and call get_page_context with wait_for_settled_seconds: 10. Verify account and tab; relist accounts after a reload." };
    }
  }];
})()
