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
      name: "set_activity_filters",
      title: "Change the displayed History period or transaction filters",
      description: "On Activity & Orders, change one filter at a time: period, both from_date and to_date (YYYY-MM-DD), or types (exact additional filter labels; [] clears additional types). Does not change Orders, History or Transfers selection. The site may restrict dates. Confirms the visible filter controls only; read list_activity after results settle. Dividends/Interest is a combined filter, not a dividend total.",
      inputSchema: object({
        account_ref: accountRef, period: { enum: ["Past 10 days", "Past 30 days", "Past 60 days", "Past 90 days", "Year to date"] },
        from_date: { type: "string", format: "date" }, to_date: { type: "string", format: "date" },
        types: { type: "array", uniqueItems: true, items: { enum: ["Deposits", "Withdrawals", "Fees", "Bill Payments", "ATM-Debit Card Activity", "Dividends/Interest", "Checks", "Stocks/ETFs", "Options", "Mutual Funds", "Bonds/CDs"] } }
      }, ["account_ref"]),
      outputSchema: result({ account_ref: accountRef, period: optionalText, filters: array(string), next_step: string }),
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

      if (!valid("account_ref", "period", "from_date", "to_date", "types") || typeof input.account_ref !== "string" || !input.account_ref) return invalid();
      const error = checkAccount("activity");
      if (error) return error;

      const periods = ["Past 10 days", "Past 30 days", "Past 60 days", "Past 90 days", "Year to date"];
      const types = ["Deposits", "Withdrawals", "Fees", "Bill Payments", "ATM-Debit Card Activity", "Dividends/Interest", "Checks", "Stocks/ETFs", "Options", "Mutual Funds", "Bonds/CDs"];
      const date = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
      const custom = "from_date" in input || "to_date" in input;
      if ([custom, "period" in input, "types" in input].filter(Boolean).length !== 1) return invalid();
      if (custom && (!date(input.from_date) || !date(input.to_date) || input.from_date > input.to_date)) return invalid();
      if ("period" in input && !periods.includes(input.period)) return invalid();
      if ("types" in input && (!Array.isArray(input.types) || !input.types.every(t => types.includes(t)) || new Set(input.types).size !== input.types.length)) return invalid();
      const unavailable = () => fail("unavailable", "Check the filter controls and any open dialog on the page. No filter application was confirmed.");
      const byText = (selector, label) => all(selector).find(e => text(e) === label);
      const trigger = first("filter-by-time button");
      if (!enabled(trigger) || trigger.getAttribute("aria-expanded") === "true" || first("filter-by-type .fds-checkbox__label")) return unavailable();
      let matches;
      if (input.types) {
        const button = byText("filter-by-type button", "More filters");
        if (!enabled(button)) return unavailable();
        button.click();
        await wait(250);
        const labels = all("filter-by-type .fds-checkbox__label").filter(e => types.includes(text(e)));
        if (!labels.length || input.types.some(t => !labels.some(e => text(e) === t))) return unavailable();
        for (const label of labels) {
          if (!label.control || !enabled(label.control)) return unavailable();
          if (label.control.checked !== input.types.includes(text(label))) label.click();
        }
        if (labels.some(e => e.control.checked !== input.types.includes(text(e)))) return unavailable();
        matches = () => !first("filter-by-type .fds-checkbox__label") && types.every(t => chips().includes(t) === input.types.includes(t));
      } else {
        trigger.click();
        await wait(200);
        if (!custom && !byText("filter-by-time label", input.period)) {
          const recent = byText("filter-by-time label", "Recent");
          if (!enabled(recent?.control)) return unavailable();
          recent.click();
          await wait(150);
        }
        const option = byText("filter-by-time label", custom ? "Custom" : input.period);
        if (!enabled(option?.control)) return unavailable();
        option.click();
        if (custom) {
          await wait(150);
          const dates = all('filter-by-time input[type="date"]');
          if (dates.length !== 2 || !dates.every(enabled)) return unavailable();
          for (const [i, value] of [input.from_date, input.to_date].entries()) {
            const field = dates[i];
            field.value = value;
            for (const type of ["input", "change", "blur"]) field.dispatchEvent(new Event(type, { bubbles: true }));
          }
        }
        const displayDate = s => s.slice(5, 7) + "/" + s.slice(8) + "/" + s.slice(0, 4);
        const expected = custom ? displayDate(input.from_date) + " - " + displayDate(input.to_date) : input.period;
        matches = () => first("filter-by-time button")?.getAttribute("aria-expanded") === "false" && timeLabel() === expected;
      }
      const apply = input.types ? byText("filter-by-type button", "Apply filters") : byText("filter-by-time button", "Apply");
      if (checkAccount("activity") || !enabled(apply)) return unavailable();
      apply.click();
      for (let i = 0; i < 30; i++) {
        await wait(150);
        if (selectedAccount()?.ref !== input.account_ref || currentTab() !== "activity") break;
        if (!isLoading() && matches()) {
          return { status: "ok", account_ref: input.account_ref, period: timeLabel(), filters: chips(), next_step: "Check list_activity after results load." };
        }
      }
      return fail("outcome_unknown", "Check list_activity and the site's filter controls before changing another filter.");
    }
  }];
})()
