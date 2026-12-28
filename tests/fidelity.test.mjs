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
    window, document, location, crypto, getComputedStyle: () => ({ visibility: "visible" }),
    setTimeout
  };
  async function run(name, input = {}) {
    const source = readFileSync(new URL(name + ".js", folder), "utf8");
    const [definition] = runInNewContext(source);
    const defer = name === "login" || name === "navigate_to_page";
    const execute = runInNewContext(`(${definition.execute})`, { ...context, setTimeout: defer ? fn => scheduled.push(fn) : setTimeout });
    const result = plain(await execute(input));
    assert.ok(conforms(definition.tool.outputSchema, result), `${name}: ${JSON.stringify(result)}`);
    assert.doesNotMatch(JSON.stringify(result), /TEST000[12]|fake-secret|hidden-nickname/);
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

async function accountPage(tab, label) {
  const p = page(portfolio + tab + "#TEST0001");
  const { ui } = p;
  ui["nav.post-login .logout a"] = node();
  ui[".new-tab-root.selected .tab-label"] = node(label);
  ui["h1.portfolio-dashboard__container-content--title span:not(.sr-only)"] = node("hidden-nickname");
  const accounts = ui[".acct-selector__acct-wrapper"] = ["TEST0001", "TEST0002"].map((number, i) => {
    const row = node("", {
      ".acct-selector__acct-num": node(number), ".acct-selector__acct-name": node("hidden-nickname"),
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

test("paging checks the expected current page before clicking Next Page", async () => {
  const { run, input, table } = await activityPage();
  const page = table.children['[data-ref="lbCurrent"]'] = node("1");
  const next = table.children['.ag-paging-button[aria-label="Next Page"]'] = node();
  next.click = () => { next.clicks++; page.innerText = "2"; };
  const args = { ...input, page: "1" };
  assert.equal((await run("show_more_activity", args)).page, "2");
  assert.equal((await run("show_more_activity", args)).error_kind, "stale_reference");
  assert.equal(next.clicks, 1);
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
