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
  return { call, queue, location, children, window, env };
}

test("rejects unexpected inputs, other origins and subframes across the namespace", async () => {
  assert.equal(tools.length, 20);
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

const inbox = "app/communication-center";
const drawerSelector = '.Drawer.expanded[role="dialog"]';
const dialogSelector = '[role="dialog"], [role="alertdialog"], dialog[open]';
const optionSelector = ".workflowStep .SelectionList button.Topic.selectionOption:not(.aiTopic)";

test("new message opens only the supported topic menu and stops at consent", async () => {
  const p = page(inbox, { ".ConversationFolder": node() });
  const launch = node();
  const medical = node("Medical", { ".displayName": node("Ask a medical question") });
  const other = node("Visit", { ".displayName": node("Start E-Visit") });
  const drawer = node("", {
    ".titleBar .title": node("New message"), [optionSelector]: [medical, other]
  });
  p.children[".CommunicationCenter button.sendNewMessage"] = launch;
  launch.click = () => {
    launch.clicks++;
    p.children[drawerSelector] = drawer;
    p.children[dialogSelector] = drawer;
  };
  assert.match((await p.call("get_page_context")).next_step, /start_message/);
  assert.equal((await p.call("start_message", { mode: "new" })).status, "ok");
  assert.equal(launch.clicks, 1);
  assert.match((await p.call("get_page_context")).next_step, /get_message_composer/);
  const menu = await p.call("get_message_composer");
  assert.equal(menu.options.length, 1);
  assert.equal(menu.options[0].label, "Ask a medical question");
  const option = { option_ref: menu.options[0].option_ref };
  const next = node("Next");
  medical.click = () => {
    medical.clicks++;
    medical.isConnected = false;
    drawer.children[".DisclaimerStep"] = node("", { ".disclaimerText": node("Sample terms"), button: next });
  };
  assert.equal((await p.call("choose_message_topic", option)).status, "ok");
  const terms = await p.call("get_message_composer");
  assert.equal(terms.step, "consent");
  assert.equal(terms.notice, "Sample terms");
  assert.equal(terms.options.length, 0);
  assert.equal(terms.draft_ref, null);
  assert.equal((await p.call("choose_message_topic", option)).error_kind, "stale_reference");
  assert.equal(medical.clicks, 1);
  assert.equal(other.clicks + next.clicks, 0);
});

class Field {
  #value = "";
  constructor() { Object.assign(this, node(), { maxLength: -1, events: [] }); }
  set value(value) { this.#value = value; }
  get value() { return this.#value; }
  dispatchEvent(event) { this.events.push(event.type); }
}

function composer(reply = false) {
  const p = page(reply ? `${inbox}/conversation` : inbox);
  Object.assign(p.env, { HTMLInputElement: Field, HTMLTextAreaElement: Field, Event, setTimeout: resolve => resolve() });
  const subject = new Field();
  const body = new Field();
  const send = node("Send");
  const target = node(reply ? "Example team" : "Website Issues");
  const editor = node("", {
    ".MessageBodyInput textarea": body, '.subjectContainer input[type="text"]': reply ? [] : subject,
    ".Actions button.sendMsg": send
  });
  const panel = node("", { ".MessageComposer": editor, ".titleBar .title": target });
  if (reply) {
    p.children[".ConversationDetails"] = node();
    p.children[".ConversationDetails .ParticipantList .displayName"] = target;
    p.children[".ConversationHeader .subject"] = node("Existing topic");
    const button = node("Reply");
    button.click = () => {
      p.children[".ConversationReply.open .ReplyComposer"] = panel;
      p.children[".ConversationDetails .ConversationReply.open .ReplyComposer"] = panel;
    };
    p.children[".ConversationReply button.replyButton"] = button;
  } else {
    p.children[dialogSelector] = panel;
    p.children[drawerSelector] = panel;
  }
  return { ...p, body, subject, target, send, panel, editor };
}

test("fills a new message once and returns a preview without pressing Send", async () => {
  const p = composer();
  const { draft_ref } = await p.call("get_message_composer");
  const draft = { draft_ref, subject: "Example", body: "First\nSecond" };
  assert.equal((await p.call("draft_message", draft)).status, "ok");
  const preview = await p.call("get_message_composer");
  assert.equal(preview.subject, draft.subject);
  assert.equal(preview.body, draft.body);
  assert.equal(preview.draft_ref, null);
  assert.equal(preview.send_enabled, true);
  assert.deepEqual(p.body.events, ["input"]);
  p.body.value = p.subject.value = "";
  assert.equal((await p.call("draft_message", draft)).error_kind, "stale_reference");
  assert.equal(p.send.clicks, 0);
});

test("replies are bound to the previewed conversation and do not change its subject", async () => {
  const p = composer(true);
  assert.equal((await p.call("start_message", { mode: "reply" })).status, "ok");
  const preview = await p.call("get_message_composer");
  assert.equal(preview.subject, "Existing topic");
  const draft = { draft_ref: preview.draft_ref, subject: "", body: "Example reply" };
  assert.equal((await p.call("draft_message", { ...draft, subject: "Changed" })).error_kind, "invalid_input");
  p.location.search = "?id=other";
  assert.equal((await p.call("draft_message", draft)).error_kind, "stale_reference");
  assert.equal(p.body.value, "");
  draft.draft_ref = (await p.call("get_message_composer")).draft_ref;
  assert.equal((await p.call("draft_message", draft)).mode, "reply");
  assert.equal(p.body.value, draft.body);
  assert.equal(p.send.clicks, 0);
});

test("rejects invalid drafts, changed targets, obscured forms and pre-existing text before typing", async () => {
  const p = composer();
  const { draft_ref } = await p.call("get_message_composer");
  const draft = { draft_ref, subject: "Example", body: "Example message" };
  for (const change of [{ subject: "" }, { subject: "a\nb" }, { body: " " }, { send: true }]) {
    assert.equal((await p.call("draft_message", { ...draft, ...change })).error_kind, "invalid_input");
  }
  p.body.maxLength = 3;
  assert.equal((await p.call("draft_message", draft)).error_kind, "invalid_input");
  p.body.maxLength = -1;
  p.target.innerText = "Other topic";
  assert.equal((await p.call("draft_message", draft)).error_kind, "stale_reference");
  p.target.innerText = "Website Issues";
  p.body.value = "Already here";
  assert.equal((await p.call("draft_message", draft)).error_kind, "stale_reference");
  p.children[dialogSelector] = [p.children[drawerSelector], node()];
  assert.equal((await p.call("get_message_composer")).error_kind, "not_ready");
  assert.equal(p.body.value, "Already here");
  assert.equal(p.subject.value, "");
  assert.equal(p.send.clicks, 0);
});

test("a form changing during input stops the fill and consumes the reference", async () => {
  const p = composer();
  const { draft_ref } = await p.call("get_message_composer");
  p.subject.dispatchEvent = () => { p.body.value = "Restored draft"; };
  const draft = { draft_ref, subject: "Example", body: "New text" };
  assert.equal((await p.call("draft_message", draft)).error_kind, "not_ready");
  assert.equal(p.body.value, "Restored draft");
  assert.equal(p.send.clicks, 0);
});

async function readyReply() {
  const p = composer(true);
  p.location.search = "?id=example";
  p.children[".ConversationMessages .Message"] = [node("First message")];
  await p.call("start_message", { mode: "reply" });
  p.body.value = "Sample reply";
  p.env.setTimeout = fn => p.queue.push(fn);
  return p;
}

test("sending a reply requires an explicit confirmation of the latest preview and consumes it before clicking", async () => {
  const p = await readyReply();
  const old = await p.call("preview_message");
  const review = await p.call("preview_message");
  assert.equal(review.target, "Example team");
  assert.equal(review.subject, "Existing topic");
  assert.equal(review.body, "Sample reply");
  const args = { review_ref: review.review_ref, confirm_send: true };
  for (const invalid of [{ review_ref: args.review_ref }, { ...args, confirm_send: false },
    { ...args, confirm_send: "true" }, { ...args, body: "Different" }]) {
    assert.equal((await p.call("send_message", invalid)).error_kind, "invalid_input");
  }
  assert.equal((await p.call("send_message", { ...args, review_ref: old.review_ref })).error_kind, "stale_reference");
  assert.equal(p.queue.length, 0);
  const result = await p.call("send_message", args);
  assert.equal(result.status, "scheduled");
  assert.equal(result.outcome, "unknown");
  assert.equal((await p.call("send_message", args)).error_kind, "stale_reference");
  assert.equal((await p.call("preview_message")).error_kind, "not_ready");
  assert.equal(p.queue.length, 1);
  assert.equal(p.send.clicks, 0);
  p.queue.shift()();
  assert.equal(p.send.clicks, 1);
});

test("changed content, routing, conversation or controls invalidate a send, even in the deferred click", async () => {
  for (const change of [
    p => { p.body.value = "Edited"; },
    p => { p.editor.children[".MessageBodyInput textarea"] = new Field(); },
    p => { p.target.innerText = "Different team"; },
    p => { p.location.search = "?id=different"; },
    p => { p.children[".ConversationHeader .subject"].innerText = "Updated"; },
    p => { p.children[".ConversationMessages .Message"].push(node("New message")); },
    p => { p.editor.children[".ComposeDisclaimer"] = node("Updated notice"); },
    p => { p.editor.children['input[type="file"]'] = { files: [{}] }; },
    p => { p.send.getAttribute = () => "true"; },
    p => { p.editor.children[".Actions button.sendMsg"] = node("Send"); },
    p => { p.children[dialogSelector] = node("Terms"); },
    p => { p.env.Date = { now: () => Date.now() + 301000 }; }
  ]) {
    for (const deferred of [false, true]) {
      const p = await readyReply();
      const { review_ref } = await p.call("preview_message");
      const args = { review_ref, confirm_send: true };
      if (deferred) assert.equal((await p.call("send_message", args)).status, "scheduled");
      change(p);
      if (deferred) p.queue.shift()();
      else assert.equal((await p.call("send_message", args)).status, "error");
      assert.equal(p.queue.length, 0);
      assert.equal(p.send.clicks, 0);
    }
  }
});

test("a new message needs a selected service topic, not just an editor with a plausible heading", async () => {
  const p = composer();
  p.body.value = "Example";
  p.subject.value = "Subject";
  assert.equal((await p.call("preview_message")).error_kind, "not_ready");
  delete p.panel.children[".MessageComposer"];
  p.target.innerText = "Customer service question";
  const button = node("Website Issues", { ".displayName": node("Website Issues") });
  p.panel.children[optionSelector] = button;
  button.click = () => {
    p.target.innerText = "Website Issues";
    p.panel.children[".MessageComposer"] = p.editor;
    p.panel.children[".MessageComposer .MessageBodyInput textarea"] = p.body;
  };
  const [option] = (await p.call("get_message_composer")).options;
  assert.equal((await p.call("choose_message_topic", { option_ref: option.option_ref })).status, "ok");
  const preview = await p.call("preview_message");
  assert.equal(preview.mode, "new");
  assert.equal(preview.target, "Website Issues");
  assert.equal((await p.call("send_message", { review_ref: preview.review_ref, confirm_send: true })).status, "scheduled");
  assert.equal(p.send.clicks, 1);
});
