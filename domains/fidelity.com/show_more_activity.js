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
      name: "show_more_activity",
      title: "Go to a History page",
      description: "Pass the current page string from list_activity. Omit target_page to advance one page, or pass a one-based integer to move forward or backward using the visible pager. Stops if the account, filters or row count change. Call list_activity after moving to get fresh row references.",
      inputSchema: object({
        account_ref: accountRef, page: { type: "string", minLength: 1 }, target_page: { type: "integer", minimum: 1 }
      }, ["account_ref", "page"]),
      outputSchema: result({ account_ref: accountRef, page: string, next_step: string }),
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

      if (!valid("account_ref", "page", "target_page") || typeof input.account_ref !== "string" || !input.account_ref ||
          typeof input.page !== "string" || !count(input.page)) return invalid();
      const jump = "target_page" in input;
      if (jump && (!Number.isSafeInteger(input.target_page) || input.target_page < 1)) return invalid();
      const error = checkAccount("activity");
      if (error) return error;
      const start = historyReady() && pageRange();
      if (!start || start.page !== input.page) return fail("stale_reference", "Use list_activity to check the current page.");
      let current = count(start.page);
      const last = count(start.pages);
      const target = jump ? input.target_page : current + 1;
      if (target > last) return fail("unavailable", "Choose a page within the range reported by list_activity.");

      const filters = () => JSON.stringify([timeLabel(), chips(), searchText()]);
      const initialFilters = filters();
      const deadline = Date.now() + 10000;
      const stopped = () => fail("outcome_unknown", "Paging stopped. Call list_activity to check the current page and filters before continuing.");
      while (current !== target) {
        if (Date.now() >= deadline) return stopped();
        // The pager has no page-number input. Use an endpoint when it saves clicks.
        let direction = current < target ? "Next" : "Previous";
        let expected = current < target ? current + 1 : current - 1;
        const distance = Math.abs(current - target);
        if (target < distance && enabled(pageButton("First"))) {
          direction = "First";
          expected = 1;
        } else if (last - target + 1 < distance && enabled(pageButton("Last"))) {
          direction = "Last";
          expected = last;
        }
        const button = pageButton(direction);
        if (!enabled(button)) return fail("unavailable", "The site does not offer this paging control. Check list_activity.");
        button.click();
        for (let i = 0; i < 25; i++) {
          await wait(100);
          if (Date.now() >= deadline || checkAccount("activity") || filters() !== initialFilters) return stopped();
          const state = historyReady() && pageRange();
          if (!state) continue;
          if (state.pages !== start.pages || state.total_count !== start.total_count) return stopped();
          if (count(state.page) === current) continue;
          if (count(state.page) !== expected) return stopped();
          current = expected;
          break;
        }
        if (current !== expected) return stopped();
      }
      return { status: "ok", account_ref: input.account_ref, page: pageNumber(), next_step: "Call list_activity for this page." };
    }
  }];
})()
