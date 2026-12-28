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
      name: "open_activity_details",
      title: "Expand one collapsed History transaction and read its details",
      description: "Click Expand once for the current account_ref and activity_ref from list_activity. Returns visible detail fields including the symbol and symbol description when displayed. Refresh list_activity if the row reference changed.",
      inputSchema: object({ account_ref: accountRef, activity_ref: { type: "string", format: "uuid", description: "From list_activity on this page." } }),
      outputSchema: result({ account_ref: accountRef, activity_ref: string, fields: array(object({ label: string, value: string })) }),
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
      // @xwebmcp-inline lib/fidelity-history.js
      const tables = all("activity-orders-app history-table");
      const history = tables.length === 1 ? tables[0] : null;
      const timeLabel = () => read("filter-by-time button")?.replace(/\s*▾$/, "") || null;
      const chips = () => all("filter-by-type fds-activity-chip").filter(e => e.querySelector("input")?.checked).map(text);
      const rows = () => all(".ag-center-cols-container .ag-row", history);
      const more = () => first('.ag-paging-button[aria-label="Next Page"]', history);
      const pageNumber = () => read('[data-ref="lbCurrent"]', history);
      const historyReady = () => history && visible(history) && !isLoading() && (rows().length || first(".ag-overlay-no-rows-wrapper", history));
      // @xwebmcp-end
      // @xwebmcp-inline lib/fidelity-activity.js
      // The grid may reuse a DOM row after paging or filtering. Bind its reference to the rendered transaction too.
      const activities = window.__xwebmcpFidelityActivity ??= new WeakMap();
      function activity(row) {
        const cell = key => read(`[col-id="${key}"] .ag-cell-value`, row);
        const fields = { date: cell("date"), description: read(".description", row) || cell("description"), amount: cell("amount"), cash_balance: cell("cashBalance") };
        const key = JSON.stringify([input.account_ref, row.getAttribute("row-id"), fields]);
        if (activities.get(row)?.key !== key) activities.set(row, { key, ref: crypto.randomUUID() });
        return { activity_ref: activities.get(row).ref, ...fields };
      }
      const toggle = row => first('button[aria-label^="Expand"], button[aria-label^="Collapse"]', row);
      const expanded = row => !!toggle(row)?.getAttribute("aria-label").startsWith("Collapse");

      function detailFields(row) {
        if (!expanded(row)) return [];
        const grid = row.closest("[role=grid]");
        if (!grid || !row.hasAttribute("row-index")) return [];
        // The detail is a full-width grid row immediately after its parent, not a child of it.
        const index = Number(row.getAttribute("row-index")) + 1;
        const details = all(".ag-full-width-container .ag-row", grid).find(e => e.getAttribute("row-index") === String(index));
        if (!details) return [];
        const allowed = [
          "date", "trade date", "settlement date", "amount", "net amount", "price", "price per share", "quantity",
          "symbol", "symbol description", "type", "commission", "fees", "transaction fee", "status", "action",
          "security type", "principal", "interest", "dividend", "reinvestment price"
        ];
        const fields = [];
        for (const term of all("detail-cell .description-list__term", details)) {
          const label = text(term);
          if (!allowed.includes(label?.toLowerCase())) continue;
          const value = read(".description-list__description", term.parentElement);
          if (!value) return [];
          fields.push({ label, value });
        }
        return fields;
      }
      // @xwebmcp-end

      if (!valid("account_ref", "activity_ref") || typeof input.account_ref !== "string" || !input.account_ref) return invalid();
      const error = checkAccount("activity");
      if (error) return error;

      if (typeof input.activity_ref !== "string" || !input.activity_ref) return invalid();
      if (!historyReady()) return fail("not_ready", "Wait for transaction history.");
      const row = rows().find(r => activity(r).activity_ref === input.activity_ref);
      if (!row) return fail("stale_reference", "Call list_activity again on the current page.");

      const button = toggle(row);
      if (!enabled(button) || expanded(row)) return fail("unavailable", "Use list_activity to find a collapsed, expandable transaction.");
      button.click();
      for (let i = 0; i < 40; i++) {
        await wait(100);
        if (checkAccount("activity") || !visible(row) || activity(row).activity_ref !== input.activity_ref) break;
        const fields = detailFields(row);
        if (fields.length) return { status: "ok", account_ref: input.account_ref, activity_ref: input.activity_ref, fields };
      }
      return fail("outcome_unknown", "Check list_activity. If expanded, use get_activity_details without clicking again.");
    }
  }];
})()
