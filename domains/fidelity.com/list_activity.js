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
      name: "list_activity",
      title: "Read one page of transaction history and its active filters",
      description: "Read History on Activity & Orders for account_ref, in displayed order, including the date filter, selected types, search state, inclusive one-based first_row and last_row, and total_count for the current filters. Null counts mean unverified coverage; empty history has zero total and null bounds. Not the open orders or transfers panels. Pass page to show_more_activity to advance, optionally with target_page to jump. Expanded rows include detail fields inline. For a collapsed transaction call open_activity_details once to expand and read it.",
      inputSchema: object({ account_ref: accountRef }),
      outputSchema: result({
        account_ref: accountRef, period: optionalText, filters: array(string), page: optionalText, pages: optionalText,
        first_row: { type: ["integer", "null"] }, last_row: { type: ["integer", "null"] }, total_count: { type: ["integer", "null"] },
        search_active: { type: ["boolean", "null"] }, has_next_page: boolean, transactions: array(object({
          activity_ref: string, date: optionalText, description: optionalText, amount: optionalText, cash_balance: optionalText,
          can_expand: boolean, expanded: boolean, fields: array(object({ label: string, value: string }))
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

      // @xwebmcp-inline lib/fidelity-pager.js
      const pageButton = direction => first(`.ag-paging-button[aria-label="${direction} Page"]`, history);
      const searchText = () => first("activity-orders-app filter-by-search input")?.value.trim();
      function count(label) {
        if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(label)) return null;
        const n = Number(label.replaceAll(",", ""));
        return Number.isSafeInteger(n) ? n : null;
      }
      function pageRange() {
        const size = rows().length;
        const page = pageNumber();
        const pages = read('[data-ref="lbTotal"]', history);
        if (!page && !pages && !first(".ag-paging-panel", history) && !more()) {
          // Small results have no pager. Don't infer completeness from rendered rows alone.
          const grid = first("[role=grid]", history);
          const rowCount = count(grid?.getAttribute("aria-rowcount"));
          const details = all(".ag-full-width-container .ag-row", history).length;
          const complete = !size || rowCount === size + 1 + details;
          return { page, pages, first_row: size && complete ? 1 : null, last_row: size && complete ? size : null, total_count: complete ? size : null };
        }
        const firstRow = count(read('[data-ref="lbFirstRowOnPage"]', history));
        const lastRow = count(read('[data-ref="lbLastRowOnPage"]', history));
        const total = count(read('[data-ref="lbRecordCount"]', history));
        const current = count(page);
        const last = count(pages);
        if (!current || !last || current > last || !firstRow || !lastRow || !total) return null;
        if (lastRow > total || lastRow - firstRow + 1 !== size) return null;
        if ((current === 1) !== (firstRow === 1) || (current === last) !== (lastRow === total)) return null;
        return { page, pages, first_row: firstRow, last_row: lastRow, total_count: total };
      }
      // @xwebmcp-end

      if (!valid("account_ref") || typeof input.account_ref !== "string" || !input.account_ref) return invalid();
      const error = checkAccount("activity");
      if (error) return error;

      if (!historyReady()) return fail("not_ready", "Wait for History on Activity & Orders or enable History in the site filters.");

      const range = pageRange();
      if (!range) return fail("not_ready", "The History pager and transaction rows disagree. Wait and call list_activity again.");
      const transactions = rows().map(row => ({
        ...activity(row), can_expand: enabled(toggle(row)) && !expanded(row), expanded: expanded(row), fields: detailFields(row)
      }));
      if (transactions.some(t => !t.date || !t.description)) return fail("not_ready", "Wait for the transaction rows to finish rendering.");
      const search = searchText();
      return {
        status: "ok", account_ref: input.account_ref, period: timeLabel(), filters: chips(),
        search_active: search === undefined ? null : !!search, ...range, has_next_page: enabled(more()), transactions
      };
    }
  }];
})()
