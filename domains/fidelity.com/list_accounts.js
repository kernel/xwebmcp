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
      name: "list_accounts",
      title: "List visible portfolio accounts with masked numbers and displayed values",
      description: "Read the open account selector, including the displayed all-accounts value (not a sum of rows), group, display_name (the visible name or nickname, not necessarily unique), last four, day change and opaque account_ref. Only visible rows, never expands groups. Use navigate_to_page with destination account and one reference; relist after a reload.",
      inputSchema: object({}),
      outputSchema: result({ total_value: optionalText, accounts: array(object({
        account_ref: accountRef, selected: boolean, group: optionalText, display_name: optionalText, masked_number: optionalText,
        value: optionalText, day_change: optionalText, day_change_percent: optionalText
      })) }),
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
      // @xwebmcp-inline lib/fidelity-summary.js
      function summary({ row, number, ref, selected }) {
        const name = read(".acct-selector__acct-name", row);
        const masked = number.length > 4 ? "••••" + number.slice(-4) : null;
        const group = row.closest(".acct-selector__group");
        const changes = all(".acct-selector__acct-gain-loss span:not(.sr-only)", row);
        return {
          account_ref: ref, selected, group: group && read(".acct-selector__group-name", group),
          display_name: name && name.replaceAll(number, masked || "••••"), masked_number: masked,
          value: read(".acct-selector__acct-balance span:not(.sr-only)", row),
          day_change: text(changes[0]), day_change_percent: text(changes[1])
        };
      }
      // @xwebmcp-end

      if (!valid()) return invalid();
      if (!onPortfolio()) return fail("wrong_page", "Sign in and open the portfolio.");
      const list = accounts();
      if (isLoading() || !list.length || list.some(a => !a.ref) || new Set(list.map(a => a.ref)).size !== list.length) {
        return fail("not_ready", "Wait for the account selector or expand it on the page. Account numbers must be distinct.");
      }
      return { status: "ok", total_value: read(".acct-selector__all-accounts-balance"), accounts: list.map(summary) };
    }
  }];
})()
