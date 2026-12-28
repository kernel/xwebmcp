import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { conforms } from "./amctheatres-schema.mjs";

const domain = "mychart.trihealth.com";
const origin = `https://${domain}`;
const tools = JSON.parse(readFileSync(new URL("../registry.json", import.meta.url))).tools
  .filter(entry => entry.domain === domain);

function node(innerText = "", children = {}) {
  return {
    innerText, children, isConnected: true, clicks: 0,
    checkVisibility() { return !this.hidden; },
    querySelectorAll(selector) { return [this.children[selector] ?? []].flat(); },
    closest() { return null; },
    getAttribute() { return null; },
    click() { this.clicks++; }
  };
}

function page(path, children = {}, signedIn = true) {
  const document = node("", children);
  if (signedIn) children['a.header_logo_link[href*="/Home"]'] = node();
  const location = new URL(`/MyChart/${path}`, origin);
  location.assign = path => { location.href = new URL(path, location).href; };
  const window = {};
  window.top = window;
  const queue = [];
  const env = { document, window, location, navigator: {}, crypto, URL, setTimeout: fn => queue.push(fn) };
  const call = async (name, input = {}) => {
    const source = readFileSync(new URL(`../domains/${domain}/${name}.js`, import.meta.url), "utf8");
    const [definition] = runInNewContext(source, env);
    const result = await definition.execute(input);
    assert.ok(conforms(definition.tool.outputSchema, result), name);
    return result;
  };
  return { call, queue, location, children, window };
}

test("rejects unexpected inputs, other origins and subframes across the namespace", async () => {
  assert.equal(tools.length, 14);
  for (const { tool } of tools) {
    const p = page("Home");
    assert.equal((await p.call(tool, { url: "https://example.org" })).error_kind, "invalid_input");
    p.window.top = {};
    assert.equal((await p.call(tool)).error_kind, "wrong_page");
    p.window.top = p.window;
    p.location.hostname = "example.org";
    assert.equal((await p.call(tool)).error_kind, "wrong_page");
    assert.equal(p.queue.length, 0);
  }
});

test("only advances a prefilled login step; leaves verification to the user", async () => {
  const submit = Object.assign(node(), { value: "Continue", form: { method: "post", action: origin } });
  const username = node();
  const password = Object.assign(node(), { hidden: true });
  const p = page("Authentication/Login", {
    "#loginForm #submit": submit, "#loginForm #Login": username, "#loginForm #Password": password
  }, false);
  assert.equal((await p.call("get_page_context")).login_step, "username");
  assert.equal((await p.call("login")).error_kind, "not_ready");
  username.value = "synthetic";
  assert.equal((await p.call("login")).step, "username");
  assert.equal(submit.clicks, 0);
  p.queue.shift()();
  submit.value = "Log in";
  password.hidden = false;
  assert.equal((await p.call("login")).error_kind, "not_ready");
  password.value = "synthetic";
  const login = await p.call("login");
  assert.equal(login.step, "password");
  assert.ok(!JSON.stringify(login).includes("synthetic"));
  p.queue.shift()();
  assert.equal(submit.clicks, 2);
  submit.form.action = "https://example.org";
  assert.equal((await p.call("login")).error_kind, "not_ready");
  p.location.pathname = "/MyChart/Authentication/SecondaryValidation";
  assert.equal((await p.call("get_page_context")).page, "verification");
  assert.equal((await p.call("login")).error_kind, "wrong_page");
  assert.equal((await p.call("list_messages")).error_kind, "sign_in_required");
  assert.equal(p.queue.length, 0);
});

test("dashboard reads do not navigate; allowlisted navigation is deferred and blocked by dialogs", async () => {
  const card = node("", { ".displayText": node("Reminder"), ".actions a, .actions button": node("View") });
  const p = page("Home", { "main .shortcutButtonList": node(), "main .feedItem:not(.slide)": card });
  assert.equal((await p.call("get_dashboard")).items[0].notice, "Reminder");
  assert.equal((await p.call("get_page_context")).ready, true);
  assert.equal((await p.call("get_message_thread")).error_kind, "wrong_page");
  assert.equal((await p.call("navigate_to_page", { page: "constructor" })).error_kind, "invalid_input");
  assert.equal(p.queue.length, 0);
  assert.equal((await p.call("navigate_to_page", { page: "messages" })).status, "scheduled");
  assert.equal(p.location.pathname, "/MyChart/Home");
  p.queue.shift()();
  assert.equal(p.location.pathname, "/MyChart/Messaging");
  p.children['[role="dialog"], [role="alertdialog"], dialog[open]'] = node();
  assert.equal((await p.call("navigate_to_page", { page: "billing" })).error_kind, "not_ready");
  assert.equal(p.queue.length, 0);
});

function link(path, children) {
  return Object.assign(node("", children), { origin, pathname: path, href: `${origin}${path}?id=private` });
}

test("conversation references are document-local and invalidated when a row changes", async () => {
  const a = link("/MyChart/app/communication-center/conversation", {
    ".subject": node("Example subject"), ".senderName": node("Example sender"), ".previewText": node("Hello")
  });
  a.closest = selector => selector === ".ConversationPreview" ? { classList: { contains: name => name === "unread" } } : null;
  const p = page("app/communication-center", { ".ConversationFolder": node(), ".ConversationPreview a.main": a });
  const list = await p.call("list_messages");
  assert.equal(list.messages[0].preview, "Hello");
  assert.equal(list.messages[0].unread, true);
  assert.ok(!JSON.stringify(list).includes("private"));
  assert.equal(p.queue.length, 0);
  const ref = { message_ref: list.messages[0].message_ref };
  const other = page("app/communication-center", { ...p.children });
  assert.equal((await other.call("open_message", ref)).error_kind, "stale_reference");
  assert.equal((await p.call("open_message", ref)).status, "scheduled");
  assert.equal(a.clicks, 0);
  p.queue.shift()();
  assert.equal(a.clicks, 1);
  a.href += "-changed";
  assert.equal((await p.call("open_message", ref)).error_kind, "stale_reference");
  a.hidden = true;
  assert.equal((await p.call("list_messages")).error_kind, "not_ready");
  p.children[".ConversationList ._LoadMoreCommand.finished"] = node();
  assert.equal((await p.call("list_messages")).messages.length, 0);
});

test("reads the open thread in order without opening attachments", async () => {
  const file = node("example.pdf");
  const p = page("app/communication-center/conversation", {
    ".ConversationDetails": node(), ".ConversationHeader .subject": node("Question"),
    ".ConversationMessages .Message": [node("", { ".msgText": node("First") }),
      node("", { ".msgText": node("Second"), ".Attachment, .attachment, a[download]": file })]
  });
  const thread = await p.call("get_message_thread");
  assert.equal(thread.messages[0].body, "First");
  assert.equal(thread.messages[1].attachments[0], "example.pdf");
  assert.equal(file.clicks, 0);
  assert.equal(p.queue.length, 0);
});

test("test results preserve displayed text and recheck detail links before clicking", async () => {
  const a = link("/MyChart/app/test-results/details", { ".CardTitle": node("Panel") });
  const p = page("app/test-results", { ".ResultList": node(), "a.ResultDetailsLink": a });
  const [row] = (await p.call("list_test_results")).test_results;
  const ref = { test_result_ref: row.test_result_ref };
  assert.equal((await p.call("open_test_result", ref)).status, "scheduled");
  a.origin = "https://example.org";
  p.queue.shift()();
  assert.equal(a.clicks, 0);
  assert.equal((await p.call("open_test_result", ref)).error_kind, "stale_reference");
  const display = "Example: < 2 units";
  const detail = page("app/test-results/details", {
    ".ResultDetails": node(), ".ResultDetails .ResultComponent": node(display),
    ".ResultDetails .ResultDetailsMainContentSection": node(display), ".ProviderComments .msgText": node("Comment")
  });
  const result = await detail.call("get_test_result");
  assert.equal(result.components[0].display, display);
  assert.equal(result.provider_comments[0], "Comment");
});

test("visit details use only the selected card and do not start check-in", async () => {
  const card = node("Example clinic", { ".visit-type": node("Visit") });
  card.closest = selector => selector === ".upcomingvisits" ? node() : null;
  const p = page("Visits", {
    ".Visits .pastvisits": node(), ".upcomingvisits .card, .pastvisits .pastvisit": card, ".pastvisits .nodata": node()
  });
  const [visit] = (await p.call("list_appointments")).appointments;
  assert.equal(visit.section, "upcoming");
  const ref = { appointment_ref: visit.appointment_ref };
  assert.equal((await p.call("get_appointment_details", ref)).appointment.display, "Example clinic");
  card.innerText = "Other clinic";
  assert.equal((await p.call("get_appointment_details", ref)).error_kind, "stale_reference");
  assert.equal(card.clicks, 0);
});

test("medication and billing reads wait for rendered cards", async () => {
  const meds = page("Clinical/Medications", { ".medicationcontainer": node() });
  assert.equal((await meds.call("list_medications")).error_kind, "not_ready");
  meds.children[".medicationcontainer .medcard"] = node("", { ".medtitle": node("Example medication") });
  assert.equal((await meds.call("list_medications")).medications[0].name, "Example medication");
  const bills = page("Billing/Summary", { "main .cardlist": node() });
  assert.equal((await bills.call("get_billing_summary")).error_kind, "not_ready");
  bills.children["main .ba_card .ba_card_status"] = node("Due $15", { ".ba_card_status_due_amount": node("$15") });
  assert.equal((await bills.call("get_billing_summary")).balances[0].amount, "$15");
});
