import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { conforms, plain } from "./fixtures/purelymail/server.mjs";

const folder = new URL("../domains/fidelity.com/", import.meta.url);
const names = readdirSync(folder).filter(f => f.endsWith(".js")).map(f => f.slice(0, -3));
const origin = "https://digital.fidelity.com";
const portfolio = "/ftgw/digital/portfolio/";

function node(innerText = "", children = {}, attrs = {}) {
  return {
    innerText, children, attrs, parents: {}, clicks: 0,
    click() { this.clicks++; },
    getClientRects() { return this.hidden ? [] : [1]; },
    getAttribute(key) { return attrs[key] ?? null; },
    hasAttribute(key) { return key in attrs; },
    closest(selector) { return this.parents[selector] || null; },
    querySelectorAll(selector) { return [children[selector] ?? []].flat(); },
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  };
}

function page(path) {
  const document = node();
  document.body = node();
  const scheduled = [];
  const location = new URL(origin + path);
  const window = {};
  window.top = window;
  const context = {
    window, document, location, crypto, Event, getComputedStyle: () => ({ visibility: "visible" }),
    setTimeout
  };
  async function run(name, input = {}) {
    const source = readFileSync(new URL(name + ".js", folder), "utf8");
    const [definition] = runInNewContext(source);
    const defer = ["login", "navigate_to_page", "submit_verification_code"].includes(name);
    const execute = runInNewContext(`(${definition.execute})`, { ...context, setTimeout: defer ? fn => scheduled.push(fn) : setTimeout });
    const result = plain(await execute(input));
    assert.ok(conforms(definition.tool.outputSchema, result), `${name}: ${JSON.stringify(result)}`);
    assert.doesNotMatch(JSON.stringify(result), /TEST000[12]|fake-secret/);
    return result;
  }
  return { document, ui: document.children, run, scheduled, location, window };
}

test("all tools reject malformed inputs, unrelated origins and subframes", async () => {
  const p = page(portfolio + "summary");
  for (const name of names) {
    assert.equal((await p.run(name, { unexpected: true })).error_kind, "invalid_input");
    p.location.host = "example.org";
    assert.equal((await p.run(name)).error_kind, "wrong_page");
    p.location.host = "digital.fidelity.com";
    p.window.top = {};
    assert.equal((await p.run(name)).error_kind, "wrong_page");
    p.window.top = p.window;
  }
});

test("login requires approval and both prefilled fields; submission is deferred and single-shot", async () => {
  const { ui, run, scheduled } = page("/prgw/digital/signin/retail");
  const button = ui["#dom-login-button"] = node();
  ui["#dom-username-input"] = Object.assign(node(), { value: "fixture" });
  const password = ui["#dom-pswd-input"] = node();
  assert.equal((await run("get_page_context")).auth_state, "login");
  assert.equal((await run("login", { confirm: true })).error_kind, "not_ready");
  password.value = "fake-secret";
  assert.equal((await run("login", { confirm: false })).error_kind, "invalid_input");
  assert.equal((await run("login", { confirm: true })).status, "submission_scheduled");
  assert.equal(button.clicks, 0);
  assert.equal((await run("login", { confirm: true })).error_kind, "outcome_unknown");
  assert.equal(scheduled.length, 1);
  scheduled[0]();
  assert.equal(button.clicks, 1);
});

test("rejection and authenticator screens stop sign-in without leaking or changing inputs", async () => {
  const { ui, run, document, scheduled } = page("/prgw/digital/signin/retail");
  for (const id of ["username-input", "pswd-input", "login-button"]) ui["#dom-" + id] = node();
  document.body.innerText = "Incorrect username or password";
  assert.equal((await run("get_page_context")).auth_state, "credentials_rejected");
  assert.equal((await run("login", { confirm: true })).status, "error");
  ui["#dom-totp-security-code-input"] = node("fake-secret");
  assert.equal((await run("get_page_context")).auth_state, "authenticator_required");
  assert.equal((await run("login", { confirm: true })).status, "error");
  assert.equal((await run("navigate_to_page", { destination: "portfolio" })).status, "error");
  assert.equal(scheduled.length, 0);
});

function verificationPage() {
  const p = page("/prgw/digital/signin/retail?test");
  const form = node();
  form.action = p.location.href;
  form.addEventListener = (type, handler) => { form[type] = handler; };
  const control = (id, type) => p.ui["#dom-" + id] = Object.assign(node(), { type, form });
  const field = control("totp-security-code-input", "text");
  const trust = control("trust-device-checkbox", "checkbox");
  const button = control("totp-code-continue-button", "submit");
  const events = [];
  field.value = "";
  field.focus = () => {};
  field.dispatchEvent = event => events.push(event.type);
  trust.checked = false;
  p.document.modelContext = { getTools: () => [{ name: "submit_verification_code" }] };
  return { ...p, form, field, trust, button, events };
}

const sampleCode = "0".repeat(6);

test("authenticator preserves leading zeros, blocks default GET and schedules one click without echoing the code", async () => {
  const { run, form, field, button, trust, events, scheduled } = verificationPage();
  assert.match((await run("get_page_context")).next_step, /submit_verification_code/);
  const result = await run("submit_verification_code", { code: sampleCode });
  assert.equal(result.status, "submission_scheduled");
  assert.equal(JSON.stringify(result).includes(sampleCode), false);
  assert.equal(field.value, sampleCode);
  assert.deepEqual(events, ["input", "change"]);
  const submit = new Event("submit", { cancelable: true });
  form.submit(submit);
  assert.equal(submit.defaultPrevented, true);
  assert.equal(button.clicks, 0);
  assert.equal(scheduled.length, 1);
  scheduled[0]();
  assert.equal(button.clicks, 1);
  assert.equal(trust.clicks, 0);
  field.value = "";
  assert.equal((await run("submit_verification_code", { code: sampleCode })).error_kind, "outcome_unknown");
  assert.match((await run("get_page_context")).next_step, /do not resubmit/);
  assert.equal(scheduled.length, 1);
});

test("invalid codes, unrelated routes and unsafe forms do not receive input", async () => {
  for (const args of [{}, { code: 123 }, { code: "12345" }, { code: "12345a" }, { code: sampleCode, trust: true }]) {
    const { run, field, scheduled } = verificationPage();
    assert.equal((await run("submit_verification_code", args)).error_kind, "invalid_input");
    assert.equal(field.value, "");
    assert.equal(scheduled.length, 0);
  }
  for (const change of [
    p => { p.location.pathname = "/other"; p.form.action = p.location.href; },
    p => { p.form.action = "https://example.org/"; },
    p => { p.button.attrs.formaction = "/other"; },
    p => { p.trust.checked = true; },
    p => { p.trust.hidden = true; },
    p => { p.button.form = node(); },
    p => { p.field.readOnly = true; },
    p => { p.field.value = "partial"; }
  ]) {
    const p = verificationPage();
    change(p);
    const before = p.field.value;
    assert.doesNotMatch((await p.run("get_page_context")).next_step, /submit_verification_code/);
    assert.equal((await p.run("submit_verification_code", { code: sampleCode })).status, "error");
    assert.equal(p.field.value, before);
    assert.equal(p.scheduled.length, 0);
  }
});

test("deferred authenticator click stops if the page, trust setting or input changes", async () => {
  for (const change of [
    p => { p.trust.checked = true; },
    p => { p.field.value = ""; },
    p => { p.ui["#dom-totp-code-continue-button"] = node(); },
    p => { p.location.pathname = "/other"; }
  ]) {
    const p = verificationPage();
    await p.run("submit_verification_code", { code: sampleCode });
    change(p);
    p.scheduled[0]();
    assert.equal(p.button.clicks, 0);
  }
});

async function accountPage(tab, label) {
  const p = page(portfolio + tab + "#TEST0001");
  const { ui } = p;
  ui["nav.post-login .logout a"] = node();
  ui[".new-tab-root.selected .tab-label"] = node(label);
  ui["h1.portfolio-dashboard__container-content--title span:not(.sr-only)"] = node("Example savings");
  const accounts = ui[".acct-selector__acct-wrapper"] = ["TEST0001", "TEST0002"].map((number, i) => {
    const row = node("", {
      ".acct-selector__acct-num": node(number), ".acct-selector__acct-name": node(i ? "Example reserve" : "Example savings"),
      ".acct-selector__acct-balance span:not(.sr-only)": node("$123.00")
    });
    row.classList = new Set(i ? [] : ["selected-hint"]);
    row.classList.contains = row.classList.has;
    row.parents.a = Object.assign(node(), { origin, pathname: portfolio + "summary" });
    return row;
  });
  const list = await p.run("list_accounts");
  assert.equal(list.accounts[0].masked_number, "••••0001");
  const input = { account_ref: list.accounts[0].account_ref };
  return { ...p, accounts, input, other: list.accounts[1].account_ref };
}

test("account lists and summaries include displayed names without exposing an embedded account number", async () => {
  const { run, input, accounts } = await accountPage("summary", "Summary");
  const list = await run("list_accounts");
  assert.deepEqual(list.accounts.map(a => a.display_name), ["Example savings", "Example reserve"]);
  assert.equal((await run("get_account_summary", input)).account.display_name, "Example savings");
  assert.doesNotMatch(JSON.stringify(await run("get_page_context")), /Example savings/);
  accounts[1].children[".acct-selector__acct-name"].innerText = "Example TEST0002";
  assert.equal((await run("list_accounts")).accounts[1].display_name, "Example ••••0002");
});

test("selection survives reorder, not a changed account, ambiguous sidebar, or mismatched header", async () => {
  const { accounts, input, other, run, location, ui } = await accountPage("summary", "Summary");
  accounts.reverse();
  assert.equal((await run("get_page_context")).account_ref, input.account_ref);
  assert.equal((await run("get_account_summary", input)).account.value, "$123.00");
  assert.equal((await run("get_account_summary", { account_ref: other })).error_kind, "wrong_account");
  location.hash = "#TEST0002";
  assert.equal((await run("get_account_summary", input)).error_kind, "wrong_account");
  location.hash = "#TEST0001";
  ui["h1.portfolio-dashboard__container-content--title span:not(.sr-only)"].innerText = "unrelated";
  assert.equal((await run("get_account_summary", input)).error_kind, "wrong_account");
  accounts[0].children[".acct-selector__acct-num"].innerText = "TEST0001";
  assert.equal((await run("list_accounts")).error_kind, "not_ready");
});

test("navigation accepts a listed account, not raw URLs, changed controls or wrong-account tabs", async () => {
  const { accounts, run, scheduled, other } = await accountPage("summary", "Summary");
  const link = accounts[1].parents.a;
  assert.equal((await run("navigate_to_page", { destination: "https://example.org" })).error_kind, "invalid_input");
  assert.equal((await run("navigate_to_page", { destination: "positions", account_ref: other })).error_kind, "wrong_account");
  assert.equal((await run("navigate_to_page", { destination: "account", account_ref: other })).status, "navigation_scheduled");
  assert.equal(link.clicks, 0);
  link.pathname = "/unrelated";
  scheduled[0]();
  assert.equal(link.clicks, 0);
});

test("balance details require a matching account and distinguish missing amounts from zero", async () => {
  const { run, ui, input } = await accountPage("balances", "Balances");
  const id = node("TEST0002");
  const header = ui[".balances-all-accounts .expand-header-section"] = node("", {
    ".expand-header-section__sectiontitle-description": id, ".balance-cell": node("$0.00")
  });
  const cash = node("", { ".group__account > span": node("Settled cash") });
  header.parents[".balances-all-accounts"] = node("", { "balance-expand-item": cash });
  assert.equal((await run("get_balances", input)).error_kind, "not_ready");
  id.innerText = "TEST0001";
  const balances = await run("get_balances", input);
  assert.equal(balances.value, "$0.00");
  assert.deepEqual(balances.lines, [{ label: "Settled cash", amount: null, change: null }]);
});

test("positions join the pinned symbol and its value row by grid identity", async () => {
  const { run, ui, input } = await accountPage("positions", "Positions");
  const account = ui["positions-panel .posweb-cell-account_secondary"] = node("TEST0001");
  const attrs = { "row-id": "mock", "row-index": "3" };
  const symbol = node("", { ".posweb-cell-symbol-name": node("EXAMPLE") }, attrs);
  const data = node("", { '[col-id="curVal"] .ag-cell-value': node("$50.00") }, { ...attrs });
  account.parents["[role=grid]"] = node("", { ".ag-pinned-left-cols-container .ag-row": symbol, ".ag-center-cols-container .ag-row": data });
  assert.equal((await run("list_positions", input)).positions[0].current_value, "$50.00");
  data.attrs["row-id"] = "different";
  assert.equal((await run("list_positions", input)).error_kind, "not_ready");
});

async function activityPage() {
  const p = await accountPage("activity", "Activity & Orders");
  const button = node("", {}, { "aria-label": "Expand" });
  const row = node("", {
    '[col-id="date"] .ag-cell-value': node("Jan 1, 2000"), ".description": node("Example dividend"),
    'button[aria-label^="Expand"], button[aria-label^="Collapse"]': button
  }, { "row-index": "0", "row-id": "fixture" });
  const table = p.ui["activity-orders-app history-table"] = node("", { ".ag-center-cols-container .ag-row": row });
  row.parents["[role=grid]"] = table;
  return { ...p, button, row, table };
}

test("reading history never expands rows, and a recycled grid row invalidates its reference", async () => {
  const { run, input, row, button } = await activityPage();
  const [transaction] = (await run("list_activity", input)).transactions;
  const args = { ...input, activity_ref: transaction.activity_ref };
  assert.equal((await run("get_activity_details", args)).error_kind, "unavailable");
  row.children[".description"].innerText = "Changed";
  assert.equal((await run("open_activity_details", args)).error_kind, "stale_reference");
  assert.equal(button.clicks, 0);
});

test("only the requested expanded row contributes allowlisted details", async () => {
  const { run, input, table, button } = await activityPage();
  const [transaction] = (await run("list_activity", input)).transactions;
  const args = { ...input, activity_ref: transaction.activity_ref };
  button.click = () => { button.attrs["aria-label"] = "Collapse"; };
  const expected = [
    { label: "Date", value: "Jan 1, 2000" }, { label: "Symbol", value: "EXAMPLE" },
    { label: "Symbol description", value: "Example Fund" }, { label: "Type", value: "Cash" }, { label: "Amount", value: "$4.00" }
  ];
  const terms = [...expected, { label: "Account number", value: "TEST0001" }].map(({ label, value }) => {
    const term = node(label);
    term.parentElement = node("", { ".description-list__description": node(value) });
    return term;
  });
  table.children[".ag-full-width-container .ag-row"] = [
    node("", { "detail-cell .description-list__term": terms.slice(0, 1) }, { "row-index": "3" }),
    node("", { "detail-cell .description-list__term": terms }, { "row-index": "1" })
  ];
  assert.deepEqual(transaction.fields, []);
  assert.deepEqual((await run("open_activity_details", args)).fields, expected);
  assert.deepEqual((await run("list_activity", input)).transactions[0].fields, expected);
  assert.deepEqual((await run("get_activity_details", args)).fields, expected);
  assert.equal((await run("open_activity_details", args)).error_kind, "unavailable");
});

async function pagedHistory() {
  const p = await activityPage();
  const controls = p.table.children;
  const clicks = [];
  function render(page) {
    const labels = { lbCurrent: page, lbTotal: 7, lbFirstRowOnPage: page, lbLastRowOnPage: page, lbRecordCount: 7 };
    for (const [key, n] of Object.entries(labels)) controls[`[data-ref="${key}"]`] = node(String(n));
    for (const [label, to] of Object.entries({ First: 1, Previous: page - 1, Next: page + 1, Last: 7 })) {
      const button = controls[`.ag-paging-button[aria-label="${label} Page"]`] = node();
      button.disabled = page === to || to < 1 || to > 7;
      button.click = () => { clicks.push(label); render(to); };
    }
  }
  render(1);
  return { ...p, controls, clicks };
}

test("History reads the displayed range, detects a search and refuses partial renders", async () => {
  const { run, input, ui, controls, clicks } = await pagedHistory();
  ui["activity-orders-app filter-by-search input"] = Object.assign(node(), { value: "fake-secret" });
  controls['[data-ref="lbRecordCount"]'].innerText = "1,234";
  controls['[data-ref="lbTotal"]'].innerText = "1,234";
  const v = await run("list_activity", input);
  assert.deepEqual([v.first_row, v.last_row, v.total_count, v.search_active], [1, 1, 1234, true]);
  controls['[data-ref="lbLastRowOnPage"]'].innerText = "2";
  assert.equal((await run("list_activity", input)).error_kind, "not_ready");
  assert.deepEqual(clicks, []);
});

test("unpaged History distinguishes incomplete, complete and empty results", async () => {
  const { run, input, table } = await activityPage();
  const grid = table.children["[role=grid]"] = node("", {}, { "aria-rowcount": "4" });
  assert.equal((await run("list_activity", input)).total_count, null);
  grid.attrs["aria-rowcount"] = "2";
  const single = await run("list_activity", input);
  assert.deepEqual([single.first_row, single.last_row, single.total_count], [1, 1, 1]);
  table.children[".ag-center-cols-container .ag-row"] = [];
  table.children[".ag-overlay-no-rows-wrapper"] = node();
  const empty = await run("list_activity", input);
  assert.deepEqual([empty.first_row, empty.last_row, empty.total_count], [null, null, 0]);
});

test("paging defaults to next and rejects stale, invalid and out-of-range requests without moving", async () => {
  const { run, input, clicks } = await pagedHistory();
  const args = { ...input, page: "1" };
  assert.equal((await run("show_more_activity", args)).page, "2");
  assert.equal((await run("show_more_activity", args)).error_kind, "stale_reference");
  for (const target_page of [0, 1.5, "3", null]) {
    assert.equal((await run("show_more_activity", { ...input, page: "2", target_page })).error_kind, "invalid_input");
  }
  assert.equal((await run("show_more_activity", { ...input, page: "2", target_page: 8 })).error_kind, "unavailable");
  assert.deepEqual(clicks, ["Next"]);
});

test("target pages use native controls in either direction and stop when already there", async () => {
  const { run, input, clicks } = await pagedHistory();
  for (const [page, target_page] of [["1", 6], ["6", 2], ["2", 2], ["2", 4]]) {
    assert.equal((await run("show_more_activity", { ...input, page, target_page })).page, String(target_page));
  }
  assert.deepEqual(clicks, ["Last", "Previous", "First", "Next", "Next", "Next"]);
});

test("a filter change interrupts multi-step paging before a second click", async () => {
  const { run, input, controls, ui, clicks } = await pagedHistory();
  const next = controls['.ag-paging-button[aria-label="Next Page"]'];
  const advance = next.click;
  next.click = () => { advance(); ui["filter-by-time button"] = node("Past 90 days"); };
  assert.equal((await run("show_more_activity", { ...input, page: "1", target_page: 3 })).error_kind, "outcome_unknown");
  assert.deepEqual(clicks, ["Next"]);
});

test("malformed filters do not open controls, and period changes verify the applied label", async () => {
  const { run, input, ui } = await activityPage();
  const trigger = node("Past 30 days ▾", {}, { "aria-expanded": "false" });
  const apply = node("Apply");
  ui["filter-by-time button"] = [trigger, apply];
  for (const filters of [{ types: ["other"] }, { from_date: "2000-01-01" }, { period: "Past 10 days", types: [] }, { from_date: "2000-02-31", to_date: "2000-03-01" }]) {
    assert.equal((await run("set_activity_filters", { ...input, ...filters })).error_kind, "invalid_input");
  }
  assert.equal(trigger.clicks, 0);
  const option = ui["filter-by-time label"] = node("Year to date");
  option.control = node();
  apply.click = () => { trigger.innerText = option.innerText; };
  assert.equal((await run("set_activity_filters", { ...input, period: "Year to date" })).period, option.innerText);
  assert.equal(option.clicks, 1);
});
