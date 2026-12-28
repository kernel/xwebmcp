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
      name: "list_positions",
      title: "Read the selected account\u2019s displayed holdings, quantities, values, gains and cost basis",
      description: "Read the open Positions grid for account_ref in site order without scrolling. Uses displayed strings, null for absent cells. Excludes the account header and totals. Returns up to 50 holdings per call; continue with next_offset on the unchanged grid.",
      inputSchema: object({ account_ref: accountRef, offset: { type: "integer", minimum: 0 } }, ["account_ref"]),
      outputSchema: result({
        account_ref: accountRef, visible_count: { type: "integer" }, next_offset: { type: ["integer", "null"] },
        positions: array(object({
          symbol: string, description: optionalText, last_price: optionalText, quantity: optionalText, current_value: optionalText,
          day_gain: optionalText, day_gain_percent: optionalText, total_gain: optionalText, total_gain_percent: optionalText,
          account_percent: optionalText, cost_basis: optionalText, average_cost: optionalText
        }))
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

      if (!valid("account_ref", "offset") || typeof input.account_ref !== "string" || !input.account_ref) return invalid();
      const error = checkAccount("positions");
      if (error) return error;

      const offset = input.offset === undefined ? 0 : input.offset;
      if (!Number.isSafeInteger(offset) || offset < 0) return invalid();
      const headers = all("positions-panel .posweb-cell-account_secondary");
      if (headers.length !== 1 || text(headers[0]) !== selectedAccount().number) return fail("not_ready", "Wait for a single matching account in Positions.");
      const grid = headers[0].closest("[role=grid]");
      if (!grid) return fail("unavailable", "Open the standard Positions grid.");
      const rows = all(".ag-pinned-left-cols-container .ag-row", grid).filter(row => {
        const name = read(".posweb-cell-symbol-name", row);
        return name && !/^(account total|grand total|pending activity)$/i.test(name);
      });
      if (offset > rows.length) return invalid();
      const values = new Map(all(".ag-center-cols-container .ag-row", grid).map(row => [row.getAttribute("row-index"), row]));
      const positions = [];
      for (const row of rows.slice(offset, offset + 50)) {
        const data = values.get(row.getAttribute("row-index"));
        const symbol = read(".posweb-cell-symbol-name span", row) || read(".posweb-cell-symbol-name", row);
        if (!symbol || !data || !row.hasAttribute("row-id") || data.getAttribute("row-id") !== row.getAttribute("row-id")) return fail("not_ready", "Wait for the Positions grid to finish rendering.");
        const cell = col => read(`[col-id="${col}"] .ag-cell-value`, data);
        positions.push({
          symbol, description: read(".posweb-cell-symbol-description", row), last_price: cell("lstPrc"), quantity: cell("qty"),
          current_value: cell("curVal"), day_gain: cell("todGL"), day_gain_percent: cell("todGLPct"), total_gain: cell("totGL"),
          total_gain_percent: cell("totGLPct"), account_percent: cell("actPer"), cost_basis: cell("cstBasTot"), average_cost: cell("cstBasShr")
        });
      }
      return { status: "ok", account_ref: input.account_ref, visible_count: rows.length, next_offset: offset + positions.length < rows.length ? offset + positions.length : null, positions };
    }
  }];
})()
