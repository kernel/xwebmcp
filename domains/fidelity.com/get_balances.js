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
    match: { url_patterns: ["https://digital.fidelity.com/ftgw/digital/portfolio/*"] },
    tool: {
      name: "get_balances",
      title: "Read the selected account\u2019s displayed balance breakdown",
      description: "Read the open Balances tab for account_ref, including cash, available funds and buying power where displayed. Only currently visible lines; does not expand anything or equate buying power with cash. Missing amounts are null, not zero.",
      inputSchema: object({ account_ref: accountRef }),
      outputSchema: result({
        account_ref: accountRef, value: optionalText, day_change: optionalText,
        lines: array(object({ label: string, amount: optionalText, change: optionalText }))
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

      if (!valid("account_ref") || typeof input.account_ref !== "string" || !input.account_ref) return invalid();
      const error = checkAccount("balances");
      if (error) return error;

      const headers = all(".balances-all-accounts .expand-header-section");
      if (headers.length !== 1 || read(".expand-header-section__sectiontitle-description", headers[0]) !== selectedAccount().number) {
        return fail("not_ready", "Wait for a single matching account in Balances.");
      }
      const header = headers[0];
      const lines = [];
      for (const item of all("balance-expand-item", header.closest(".balances-all-accounts"))) {
        const label = read(".group__account > span", item);
        if (!label) return fail("not_ready", "Inspect the unrecognized balance line on the page.");
        lines.push({ label, amount: read(".group__amount span:not(.sr-only)", item), change: read(".group__change span:not(.sr-only)", item) });
      }
      return { status: "ok", account_ref: input.account_ref, value: read(".balance-cell", header), day_change: read(".change-cell", header), lines };
    }
  }];
})()
