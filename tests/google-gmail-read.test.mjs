import assert from "node:assert/strict";
import test from "node:test";
import { ACCOUNT, GMAIL_TOOLS, conforms, definition, filter, hex, mailbox, message, registry, run, thread } from "./google-gmail-page.mjs";

// The official Gmail MCP tools' annotations (readOnlyHint, destructiveHint, idempotentHint); openWorldHint is false for all.
const OFFICIAL = {
  search_threads: [true, false, true], get_thread: [true, false, true], get_message: [true, false, true], list_drafts: [true, false, true], get_draft: [true, false, true], list_labels: [true, false, true], list_filters: [true, false, true],
  label_message: [false, false, true], unlabel_message: [false, true, true], update_message_labels: [false, false, true], label_thread: [false, false, true], unlabel_thread: [false, true, true],
  trash_message: [false, true, true], untrash_message: [false, false, true], trash_thread: [false, true, true], untrash_thread: [false, false, true],
  mark_message_spam: [false, true, true], unmark_message_spam: [false, false, true], mark_thread_spam: [false, true, true], unmark_thread_spam: [false, false, true],
  apply_sensitive_message_label: [false, true, true], apply_sensitive_thread_label: [false, true, true], create_label: [false, false, false], update_label: [false, false, false]
};
const ok = (name, result) => { assert.equal(result.status, "ok", JSON.stringify(result)); assert.deepEqual(conforms(definition(name).tool.outputSchema, result), [], name); return result; };
const failed = (name, result, kind, pattern) => { assert.equal(result.status, "error", JSON.stringify(result)); assert.deepEqual(conforms(definition(name).tool.outputSchema, result), [], name); assert.equal(result.error_kind, kind, result.error_message); if (pattern) assert.match(result.error_message, pattern); return result; };

// A small fabricated mailbox: an inbox thread of three messages (one a reply draft), a browser-composed sent thread,
// a standalone draft, a trashed thread and a spam thread.
function seeded() {
  const box = mailbox();
  box.add(thread("1000", [
    message("1000", { subject: "Quarterly plan", snippet: "First message", html: "<p>First <b>body</b></p>", cc: [[1, "carol@example.com", "Carol C"]], labels: ["^all", "^i", "^x_2", "^smartlabel_personal"] }),
    message("1001", { subject: "Re: Quarterly plan", snippet: "Second message", from: [1, ACCOUNT, "Olive Owner"], to: [[1, "sender@example.com", "Sam Sender"]], labels: ["^all", "^f"], attachments: [{ part: "0.1", filename: "plan.pdf", mime: "application/pdf" }] }),
    message("1002", { sync_id: "msg-a:r-9000000000000000001", subject: "Re: Quarterly plan", snippet: "Unsent reply", from: [1, ACCOUNT, "Olive Owner"], to: [[1, "sender@example.com"]], labels: ["^all", "^r"], html: "<div>Unsent reply</div>" })
  ]));
  box.add(thread("2000", [message("2001", { sync_id: "msg-a:r-9000000000000000002", subject: "Sent from the compose window", from: [1, ACCOUNT, "Olive Owner"], to: [[1, "pat@example.com", "Pat P"]], labels: ["^all", "^f"] })], { sync_id: "thread-a:r-9000000000000000003" }));
  box.add(thread("3000", [message("3001", { sync_id: "msg-a:r-9000000000000000004", subject: "Standalone draft", snippet: "Draft body", from: [1, ACCOUNT, "Olive Owner"], to: [[1, "qa-to@example.com"]], bcc: [[1, "hidden@example.com"]], labels: ["^all", "^r", "^x_1"], html: "<div>Draft <i>body</i></div>", raw: "Subject: Standalone draft\r\n\r\nDraft body" })], { sync_id: "thread-a:r-9000000000000000005" }));
  box.add(thread("4000", [message("4000", { subject: "Trashed newsletter", labels: ["^all", "^k"] })]));
  box.add(thread("5000", [message("5000", { subject: "Spam newsletter", labels: ["^all", "^s"] })]));
  return box;
}

test("all 24 Gmail tools are registered as page tools on mail.google.com with the official annotations", () => {
  assert.deepEqual([...GMAIL_TOOLS].sort(), Object.keys(OFFICIAL).sort());
  for (const name of GMAIL_TOOLS) {
    const entry = registry.tools.find(candidate => candidate.domain === "mail.google.com" && candidate.tool === name);
    const { kind, match, tool, execute } = definition(name);
    assert.equal(kind, "page", name);
    assert.equal(entry.kind, "page", name);
    assert.deepEqual(match.url_patterns, ["https://mail.google.com/*"], name);
    assert.match(entry.url_patterns_reason, /mail\.google\.com/);
    assert.equal(entry.status, "draft", name);
    assert.equal(entry.last_verified, null, name);
    assert.equal(entry.provenance, undefined, `${name} must not claim independent QA`);
    const [readOnly, destructive, idempotent] = OFFICIAL[name];
    assert.deepEqual([tool.annotations.readOnlyHint, tool.annotations.destructiveHint, tool.annotations.idempotentHint, tool.annotations.openWorldHint], [readOnly, destructive, idempotent, false], name);
    assert.equal(typeof tool.annotations.untrustedContentHint, "boolean", name);
    assert.equal(tool.inputSchema.additionalProperties, false, name);
    assert.equal(tool.outputSchema.oneOf.length, 2, name);
    assert.ok(tool.description.length > 200 && tool.title, name);
    // A page tool's function is re-created from its own source: it must not lean on the file's outer scope.
    assert.doesNotMatch(execute.toString(), /\bGM_(PAGE|MESSAGE|DRAFT|ID|STRINGS|LABEL_IDS|MESSAGE_CHANGE|THREAD_CHANGE|READ_ERRORS|WRITE_ERRORS)\b|\bgm(Object|Result)\b/, name);
  }
  // Tools that return mail content say so.
  for (const name of ["search_threads", "get_thread", "get_message", "list_drafts", "get_draft"]) assert.equal(definition(name).tool.annotations.untrustedContentHint, true, name);
});

test("input schemas use the snake_case forms of the official parameters", () => {
  const properties = name => Object.keys(definition(name).tool.inputSchema.properties).sort();
  const required = name => definition(name).tool.inputSchema.required;
  assert.deepEqual(properties("search_threads"), ["include_trash", "page_size", "page_token", "query", "view"]);
  assert.deepEqual(definition("search_threads").tool.inputSchema.properties.view.enum, ["THREAD_VIEW_UNSPECIFIED", "THREAD_VIEW_METADATA_ONLY", "THREAD_VIEW_MINIMAL", "THREAD_VIEW_IDS_ONLY", "THREAD_VIEW_SUMMARY"]);
  assert.deepEqual([properties("get_thread"), required("get_thread")], [["message_format", "thread_id"], ["thread_id"]]);
  assert.deepEqual(definition("get_thread").tool.inputSchema.properties.message_format.enum, ["MESSAGE_FORMAT_UNSPECIFIED", "MINIMAL", "FULL_CONTENT", "METADATA_ONLY", "PLAIN_TEXT"]);
  assert.deepEqual([properties("get_message"), required("get_message")], [["message_format", "message_id"], ["message_id"]]);
  assert.deepEqual(definition("get_message").tool.inputSchema.properties.message_format.enum, ["MESSAGE_FORMAT_UNSPECIFIED", "MINIMAL", "FULL_CONTENT", "METADATA_ONLY", "PLAIN_TEXT", "RAW"]);
  assert.deepEqual(properties("list_drafts"), ["page_size", "page_token", "query", "view"]);
  assert.deepEqual(definition("list_drafts").tool.inputSchema.properties.view.enum, ["DRAFT_VIEW_UNSPECIFIED", "DRAFT_VIEW_METADATA_ONLY", "DRAFT_VIEW_FULL"]);
  assert.deepEqual([properties("get_draft"), required("get_draft")], [["draft_id", "message_format"], ["draft_id"]]);
  assert.deepEqual(properties("list_labels"), []);
  assert.deepEqual(properties("list_filters"), ["page_size", "page_token"]);
  for (const name of ["label_message", "unlabel_message"]) assert.deepEqual([properties(name), required(name)], [["label_ids", "message_id"], ["message_id", "label_ids"]]);
  for (const name of ["label_thread", "unlabel_thread"]) assert.deepEqual([properties(name), required(name)], [["label_ids", "thread_id"], ["thread_id", "label_ids"]]);
  assert.deepEqual([properties("update_message_labels"), required("update_message_labels")], [["add_label_ids", "message_id", "remove_label_ids"], ["message_id"]]);
  for (const name of ["trash_message", "untrash_message", "mark_message_spam", "unmark_message_spam"]) assert.deepEqual([properties(name), required(name)], [["message_id"], ["message_id"]]);
  for (const name of ["trash_thread", "untrash_thread", "mark_thread_spam", "unmark_thread_spam"]) assert.deepEqual([properties(name), required(name)], [["thread_id"], ["thread_id"]]);
  assert.deepEqual([properties("apply_sensitive_message_label"), required("apply_sensitive_message_label")], [["label_option", "message_id"], ["message_id", "label_option"]]);
  assert.deepEqual(definition("apply_sensitive_thread_label").tool.inputSchema.properties.label_option.enum, ["LABEL_OPTION_UNSPECIFIED", "TRASH", "SPAM"]);
  assert.deepEqual([properties("create_label"), required("create_label")], [["auto_create_parent_labels", "color", "color_preset", "display_name", "label_list_visibility", "message_list_visibility"], ["display_name"]]);
  assert.deepEqual([properties("update_label"), required("update_label")], [["color", "color_preset", "display_name", "label_id", "label_list_visibility", "message_list_visibility"], ["label_id"]]);
  assert.equal(definition("update_label").tool.inputSchema.properties.color_preset.enum.length, 22);
  assert.deepEqual(definition("update_label").tool.inputSchema.properties.label_list_visibility.enum, ["LABEL_LIST_VISIBILITY_UNSPECIFIED", "LABEL_SHOW", "LABEL_SHOW_IF_UNREAD", "LABEL_HIDE"]);
  assert.deepEqual(definition("create_label").tool.inputSchema.properties.message_list_visibility.enum, ["MESSAGE_LIST_VISIBILITY_UNSPECIFIED", "SHOW", "HIDE"]);
});

test("every tool refuses a wrong page, a signed-out tab and malformed input before any request", async () => {
  for (const name of GMAIL_TOOLS) {
    const required = definition(name).tool.inputSchema.required || [];
    const sample = Object.fromEntries(required.map(key => [key, key === "label_ids" ? ["STARRED"] : key === "label_option" ? "TRASH" : key === "display_name" ? "Fabricated" : key === "label_id" ? "Label_1" : key === "draft_id" ? "r-1" : "1000"]));
    if (name === "update_message_labels") sample.add_label_ids = ["STARRED"];
    for (const [options, kind] of [[{ origin: "https://www.google.com" }, "wrong_page"], [{ signedIn: false }, "not_authenticated"]]) {
      const box = seeded();
      failed(name, await run(name, sample, box, options), kind, /Nothing was (read or )?changed/);
      assert.equal(box.requests.length, 0, `${name} made a request on ${kind}`);
    }
    for (const bad of [null, "text", [], { ...sample, unexpected: true }]) {
      const box = seeded();
      failed(name, await run(name, bad, box), "invalid_input");
      assert.equal(box.requests.length, 0, `${name} made a request for invalid input`);
    }
    for (const key of required) {
      const box = seeded();
      const partial = { ...sample };
      delete partial[key];
      failed(name, await run(name, partial, box), "invalid_input", new RegExp(key));
      assert.equal(box.requests.length, 0);
    }
  }
});

test("requests carry the page's own session and never a guessed one", async () => {
  const box = seeded();
  box.userPath = "/u/2";
  ok("search_threads", await run("search_threads", { query: "plan" }, box));
  assert.ok(box.requests.length >= 2);
  for (const request of box.requests) {
    assert.match(request.path, /^\/sync\/u\/2\/i\/(bv|fd)$/);
    assert.equal(request.search, "?hl=en&c=0&rt=r&pt=ji");
    assert.equal(request.headers["X-Framework-Xsrf-Token"], box.xsrf);
    assert.equal(request.headers["X-Google-BTD"], "1");
    const context = JSON.parse(request.headers["X-Gmail-BTAI"]);
    assert.deepEqual([context[4], context[7], context[15], context.length], [box.ik, "gmail.fabricated_build", 424242, 21]);
    assert.match(context[12], /^[0-9a-f]{16}$/);
  }
  // Each request names itself as a new client.
  assert.equal(new Set(box.requests.map(request => JSON.parse(request.headers["X-Gmail-BTAI"])[12])).size, box.requests.length);
  const expired = seeded();
  expired.status = 401;
  failed("search_threads", await run("search_threads", {}, expired), "not_authenticated", /Sign in/);
  const broken = seeded();
  broken.status = 500;
  failed("list_labels", await run("list_labels", {}, broken), "site_error", /HTTP 500/);
});

test("search_threads returns threads without drafts, Spam or Trash, newest first", async () => {
  const box = seeded();
  const result = ok("search_threads", await run("search_threads", {}, box));
  assert.equal(result.account, ACCOUNT);
  assert.deepEqual(result.threads.map(t => t.id), [hex("2000"), hex("1000")]);
  assert.equal(result.next_page_token, undefined);
  const plan = result.threads[1];
  assert.equal(plan.message_count, 2, "the reply draft is not counted");
  assert.deepEqual(plan.messages.map(m => m.id), [hex("1000"), hex("1001")]);
  const first = plan.messages[0];
  assert.deepEqual([first.subject, first.snippet, first.sender, first.to_recipients, first.cc_recipients, first.label_ids], ["Quarterly plan", "First message", "sender@example.com", [ACCOUNT], ["carol@example.com"], ["INBOX", "Label_2", "CATEGORY_PERSONAL"]]);
  assert.deepEqual(first.address_display_names, [{ email_address: "sender@example.com", display_name: "Sam Sender" }, { email_address: ACCOUNT, display_name: "Olive Owner" }, { email_address: "carol@example.com", display_name: "Carol C" }]);
  assert.match(first.date, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  assert.equal(first.plaintext_body, undefined);
  assert.equal(first.attachments, undefined);
  assert.equal(first.thread_id, plan.id);
  assert.match(plan.view_url, /^https:\/\/mail\.google\.com\/mail\/u\/0\/#all\/[B-Zb-z]+$/);
  assert.equal(first.view_url, plan.view_url);
  // The search itself is Gmail's: an empty query asks for everything outside Spam and Trash.
  assert.equal(box.requests[0].body[0][3], "-in:spam -in:trash");
  assert.equal(box.requests[0].body[0][0], 123);
  assert.equal(box.requests[0].body[0][1], 20);
  assert.ok(box.requests.every(request => request.path.endsWith("/bv") || request.path.endsWith("/fd")), "a search only reads");
});

test("search_threads views control how much of each thread is read and returned", async () => {
  const box = seeded();
  const metadata = ok("search_threads", await run("search_threads", { query: "plan", view: "THREAD_VIEW_METADATA_ONLY" }, box)).threads[0].messages[0];
  assert.deepEqual([metadata.subject, metadata.snippet], [undefined, undefined]);
  assert.deepEqual(metadata.to_recipients, [ACCOUNT]);
  const summary = ok("search_threads", await run("search_threads", { query: "plan", view: "THREAD_VIEW_SUMMARY" }, box)).threads[0];
  assert.deepEqual([summary.message_count, summary.messages.length, summary.messages[0].id, summary.messages[0].subject], [2, 1, hex("1001"), "Re: Quarterly plan"]);
  const unspecified = ok("search_threads", await run("search_threads", { query: "plan", view: "THREAD_VIEW_UNSPECIFIED" }, box)).threads[0];
  assert.equal(unspecified.messages[0].subject, "Quarterly plan");
  const before = box.requests.length;
  const ids = ok("search_threads", await run("search_threads", { query: "draft", view: "THREAD_VIEW_IDS_ONLY" }, box));
  assert.deepEqual(ids.threads, [{ id: hex("3000") }], "ids-only can list a draft-only thread, as the official view can");
  assert.equal(box.requests.length - before, 1, "ids-only skips the per-thread read");
  assert.deepEqual(ok("search_threads", await run("search_threads", { query: "draft" }, box)).threads, [], "other views drop draft-only threads");
  // At most the five most recent messages of a thread are returned.
  const long = seeded();
  long.add(thread("6000", Array.from({ length: 8 }, (_, index) => message(String(6000 + index), { subject: "Long thread" }))));
  const many = ok("search_threads", await run("search_threads", { query: "Long" }, long)).threads[0];
  assert.deepEqual([many.message_count, many.messages.map(m => m.id)], [8, [6003, 6004, 6005, 6006, 6007].map(n => hex(String(n)))]);
});

test("search_threads reaches Trash only on request and never Spam", async () => {
  const box = seeded();
  assert.deepEqual(ok("search_threads", await run("search_threads", { query: "newsletter" }, box)).threads, []);
  assert.equal(box.requests[0].body[0][3], "(newsletter) -in:spam", "every search excludes Spam");
  const withTrash = ok("search_threads", await run("search_threads", { query: "newsletter", include_trash: true }, box));
  assert.deepEqual(withTrash.threads.map(t => t.id), [hex("4000")]);
  assert.deepEqual(withTrash.threads[0].messages[0].label_ids, ["TRASH"]);
  assert.equal(box.requests.find(request => request.path.endsWith("/bv") && request.body[0][3].startsWith("in:anywhere")).body[0][3], "in:anywhere -in:spam (newsletter)");
  const everything = ok("search_threads", await run("search_threads", { include_trash: true, view: "THREAD_VIEW_IDS_ONLY" }, box));
  assert.ok(everything.threads.some(t => t.id === hex("4000")) && !everything.threads.some(t => t.id === hex("5000")));
  // A query that names Spam or every folder still never returns Spam, in any view.
  for (const query of ["in:anywhere", "in:spam", "in:anywhere newsletter", "in:spam OR in:anywhere"]) {
    for (const view of ["THREAD_VIEW_IDS_ONLY", "THREAD_VIEW_MINIMAL"]) {
      const result = ok("search_threads", await run("search_threads", { query, view }, box));
      assert.ok(!result.threads.some(t => t.id === hex("5000")), `${query} ${view}`);
    }
  }
  // Gmail's own operators reach Trash, as they do in the official tool.
  assert.deepEqual(ok("search_threads", await run("search_threads", { query: "in:trash" }, box)).threads.map(t => t.id), [hex("4000")]);
  assert.ok(ok("search_threads", await run("search_threads", { query: "in:anywhere", view: "THREAD_VIEW_IDS_ONLY" }, box)).threads.some(t => t.id === hex("4000")));
});

test("search_threads leaves out Spam and Trash messages inside a matching conversation", async () => {
  const mixed = () => {
    const box = seeded();
    box.add(thread("8000", [
      message("8000", { subject: "Mixed folders", labels: ["^all", "^i"] }),
      message("8001", { subject: "Mixed folders", labels: ["^all", "^k"] }),
      message("8002", { subject: "Mixed folders", labels: ["^all", "^s"] }),
      message("8003", { subject: "Mixed folders", labels: ["^all", "^i"] })
    ]));
    return box;
  };
  const plain = ok("search_threads", await run("search_threads", { query: "Mixed" }, mixed())).threads[0];
  assert.deepEqual([plain.message_count, plain.messages.map(m => m.id)], [2, [hex("8000"), hex("8003")]]);
  const summary = ok("search_threads", await run("search_threads", { query: "Mixed", view: "THREAD_VIEW_SUMMARY" }, mixed())).threads[0];
  assert.deepEqual(summary.messages.map(m => m.id), [hex("8003")]);
  // Reaching Trash shows the trashed message; nothing shows the Spam one.
  for (const input of [{ query: "Mixed", include_trash: true }, { query: "in:anywhere Mixed" }, { query: "Mixed (in:trash)" }]) {
    const reached = ok("search_threads", await run("search_threads", input, mixed())).threads[0];
    assert.deepEqual([reached.message_count, reached.messages.map(m => m.id)], [3, [hex("8000"), hex("8001"), hex("8003")]], JSON.stringify(input));
  }
  // Only a positive operator of the query opens Trash: not a negated one, and not the words inside a quoted phrase.
  for (const query of ["Mixed -in:trash", "Mixed -(in:trash)", "Mixed \"notes in:trash\""]) {
    const box = mixed();
    box.message(hex("8000")).message.snippet = "notes in:trash";
    const closed = ok("search_threads", await run("search_threads", { query }, box)).threads[0];
    assert.deepEqual([closed.message_count, closed.messages.map(m => m.id)], [2, [hex("8000"), hex("8003")]], query);
  }
  // A conversation whose only matching mail is hidden is not returned in the views that show messages.
  const hidden = seeded();
  hidden.add(thread("8100", [message("8100", { subject: "Only spam and drafts", labels: ["^all", "^s"] }), message("8101", { sync_id: "msg-a:r-9000000000000000009", subject: "Only spam and drafts", labels: ["^all", "^r"] })]));
  assert.deepEqual(ok("search_threads", await run("search_threads", { query: "Only" }, hidden)).threads, []);
});

test("search_threads never shows mail whose folder it cannot tell", async () => {
  const mixed = () => {
    const box = seeded();
    box.add(thread("8000", [message("8000", { subject: "Mixed folders", labels: ["^all", "^i"] }), message("8001", { subject: "Mixed folders", labels: ["^all", "^s"] }), message("8002", { sync_id: "msg-a:r-9000000000000000008", subject: "Mixed folders", labels: ["^all", "^r"] })]));
    return box;
  };
  // The detail read came without labels: the list record of the same thread supplies them.
  const fromList = mixed();
  fromList.detailLabels = false;
  const listed = ok("search_threads", await run("search_threads", { query: "Mixed" }, fromList)).threads[0];
  assert.deepEqual([listed.message_count, listed.messages.map(m => [m.id, m.label_ids])], [1, [[hex("8000"), ["INBOX"]]]]);
  // Neither record states labels: nothing of the thread can be shown to be safe to return.
  const unknown = mixed();
  unknown.detailLabels = false;
  unknown.listLabels = false;
  assert.deepEqual(ok("search_threads", await run("search_threads", { query: "Mixed" }, unknown)).threads, []);
  // The single-item reads refuse instead of guessing.
  failed("get_thread", await run("get_thread", { thread_id: hex("8000") }, unknown), "site_error", /did not include this mail's labels/);
  failed("get_message", await run("get_message", { message_id: hex("8000") }, unknown), "site_error", /did not include this mail's labels/);
  failed("get_draft", await run("get_draft", { draft_id: "r-9000000000000000008" }, unknown), "site_error", /did not include this mail's labels/);
  assert.deepEqual(ok("list_drafts", await run("list_drafts", {}, unknown)).drafts, []);
});

test("search_threads keeps a large page within the output limit and says what it left out", async () => {
  const box = mailbox();
  const crowd = Array.from({ length: 120 }, (_, index) => [1, `recipient-${index}@example.com`, `Recipient "Number" ${index}\\`]);
  for (let index = 0; index < 50; index++) box.add(thread(String(20000 + index * 10), Array.from({ length: 5 }, (_, part) => message(String(20000 + index * 10 + part), { subject: "Crowded " + index, to: crowd, cc: crowd }))));
  const result = ok("search_threads", await run("search_threads", { query: "Crowded", page_size: 50 }, box));
  assert.equal(result.threads.length, 50);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 240 * 1024, "the serialized result stays under the runtime's output limit");
  const kept = result.threads.filter(t => t.messages), omitted = result.threads.filter(t => t.messages_omitted);
  assert.ok(kept.length > 0 && omitted.length > 0 && kept.length + omitted.length === 50);
  assert.deepEqual(Object.keys(omitted[0]).sort(), ["id", "message_count", "messages_omitted", "view_url"]);
  assert.deepEqual([kept[0].messages[0].to_recipients.length, kept[0].messages[0].recipients_truncated], [50, true]);
  // Every thread is still named, in order, so nothing is silently lost.
  assert.ok(result.threads.findIndex(t => t.messages_omitted) > 0);
  // A thread is weighed before it is accepted: one that does not fit what is left is left out whole, while a
  // smaller one after it still goes in.
  const uneven = mailbox();
  const heavy = Array.from({ length: 50 }, (_, index) => [1, `${"long-address-".repeat(7)}${index}@example.com`, "Display name ".repeat(7) + index]);
  uneven.add(thread("41000", [message("41000", { subject: "Uneven small" })]));
  uneven.add(thread("42000", Array.from({ length: 5 }, (_, part) => message(String(42000 + part), { subject: "Uneven heavy", to: heavy, cc: heavy }))));
  uneven.add(thread("43000", Array.from({ length: 5 }, (_, part) => message(String(43000 + part), { subject: "Uneven heavy", to: heavy, cc: heavy }))));
  uneven.add(thread("44000", [message("44000", { subject: "Uneven small" })]));
  const page = ok("search_threads", await run("search_threads", { query: "Uneven" }, uneven));
  assert.ok(Buffer.byteLength(JSON.stringify(page)) < 240 * 1024);
  assert.deepEqual(page.threads.map(t => [t.id, !!t.messages, t.messages_omitted === true]), [[hex("44000"), true, false], [hex("43000"), true, false], [hex("42000"), false, true], [hex("41000"), true, false]]);
});

test("search_threads pages with a token bound to its query", async () => {
  const box = mailbox();
  for (let index = 0; index < 7; index++) box.add(thread(String(100 + index), [message(String(100 + index), { subject: "Paged " + index })]));
  const first = ok("search_threads", await run("search_threads", { query: "Paged", page_size: 3, view: "THREAD_VIEW_IDS_ONLY" }, box));
  assert.equal(first.threads.length, 3);
  assert.match(first.next_page_token, /^1\./);
  const second = ok("search_threads", await run("search_threads", { query: "Paged", page_size: 3, page_token: first.next_page_token, view: "THREAD_VIEW_IDS_ONLY" }, box));
  const third = ok("search_threads", await run("search_threads", { query: "Paged", page_size: 3, page_token: second.next_page_token, view: "THREAD_VIEW_IDS_ONLY" }, box));
  assert.equal(third.next_page_token, undefined);
  assert.equal(new Set([...first.threads, ...second.threads, ...third.threads].map(t => t.id)).size, 7);
  const paged = box.requests.filter(request => request.path.endsWith("/bv"))[1].body[0];
  assert.deepEqual([paged[9], paged[15][13]], [1, "cursor-3"], "the next page sends Gmail's cursor and page number");
  failed("search_threads", await run("search_threads", { query: "Other", page_token: first.next_page_token }, box), "invalid_input", /different query/);
  failed("search_threads", await run("search_threads", { query: "Paged", include_trash: true, page_token: first.next_page_token }, box), "invalid_input", /different query/);
  failed("search_threads", await run("search_threads", { query: "Paged", page_token: "garbage" }, box), "invalid_input", /page_token/);
  for (const bad of [{ page_size: 0 }, { page_size: 51 }, { page_size: "3" }, { view: "FULL" }, { include_trash: "yes" }, { query: 5 }, { query: "x".repeat(2001) }]) failed("search_threads", await run("search_threads", bad, box), "invalid_input");
});

test("get_thread returns every non-draft message at the requested detail", async () => {
  const box = seeded();
  const result = ok("get_thread", await run("get_thread", { thread_id: hex("1000").toUpperCase() }, box));
  assert.deepEqual([result.id, result.message_count, result.messages.map(m => m.id)], [hex("1000"), 2, [hex("1000"), hex("1001")]]);
  const [first, second] = result.messages;
  assert.deepEqual([first.plaintext_body, first.html_body, first.subject, first.snippet], ["First body", undefined, "Quarterly plan", "First message"]);
  assert.deepEqual([second.attachment_ids, second.attachments], [["0.1"], [{ id: "0.1", part_id: "0.1", filename: "plan.pdf", mime_type: "application/pdf" }]]);
  assert.deepEqual(second.label_ids, ["SENT"]);
  const full = ok("get_thread", await run("get_thread", { thread_id: hex("1000"), message_format: "FULL_CONTENT" }, box));
  assert.equal(full.messages[0].html_body, "<p>First <b>body</b></p>");
  const minimal = ok("get_thread", await run("get_thread", { thread_id: hex("1000"), message_format: "MINIMAL" }, box)).messages[0];
  assert.deepEqual([minimal.subject, minimal.plaintext_body, minimal.attachments], ["Quarterly plan", undefined, undefined]);
  const metadata = ok("get_thread", await run("get_thread", { thread_id: hex("1000"), message_format: "METADATA_ONLY" }, box)).messages[0];
  assert.deepEqual([metadata.subject, metadata.snippet, metadata.plaintext_body], [undefined, undefined, undefined]);
  assert.equal(ok("get_thread", await run("get_thread", { thread_id: hex("1000"), message_format: "MESSAGE_FORMAT_UNSPECIFIED" }, box)).messages[0].plaintext_body, "First body");
  failed("get_thread", await run("get_thread", { thread_id: hex("1000"), message_format: "RAW" }, box), "invalid_input", /message_format/);
  assert.ok(box.requests.every(request => request.method === "GET" || !Array.isArray(request.body[1]) || request.path.endsWith("/fd")), "reading a thread writes nothing");
});

test("get_thread finds browser-composed threads through Gmail's conversation lookup", async () => {
  const box = seeded();
  const result = ok("get_thread", await run("get_thread", { thread_id: hex("2000") }, box));
  assert.deepEqual([result.id, result.messages.map(m => [m.id, m.thread_id])], [hex("2000"), [[hex("2001"), hex("2000")]]]);
  assert.deepEqual(box.requests.map(request => request.path + (request.method === "GET" ? request.search.replace(/ik=[^&]+/, "ik=") : "")), ["/sync/u/0/i/fd", "/mail/u/0/?ui=2&ik=&view=cv&th=" + hex("2000") + "&search=all&rt=j", "/sync/u/0/i/fd"]);
  assert.equal(box.requests[2].body[0][0][0], "thread-a:r-9000000000000000003");
  // The lookup also answers for message ids; a thread tool says so instead of acting on the wrong thing.
  failed("get_thread", await run("get_thread", { thread_id: hex("1001") }, box), "not_found", new RegExp("message of thread " + hex("1000")));
  failed("get_thread", await run("get_thread", { thread_id: "abcdef" }, box), "not_found", /no thread with id abcdef/);
  failed("get_thread", await run("get_thread", { thread_id: hex("3000") }, box), "not_found", /only drafts/);
  for (const bad of ["", "xyz", "0", "12345678901234567", 7]) failed("get_thread", await run("get_thread", { thread_id: bad }, box), "invalid_input", /thread_id/);
});

test("get_thread bounds long threads and says which bodies were cut", async () => {
  const box = mailbox();
  box.add(thread("7000", Array.from({ length: 4 }, (_, index) => message(String(7000 + index), { html: "<p>" + "é".repeat(40000) + "</p>" }))));
  const result = ok("get_thread", await run("get_thread", { thread_id: hex("7000") }, box));
  assert.deepEqual(result.messages.map(m => m.body_truncated), [undefined, undefined, true, true]);
  assert.equal(result.messages[3].plaintext_body, "");
  assert.equal(result.omitted_message_ids, undefined);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 240 * 1024, "the result stays under the runtime's output limit");
  // Text that grows when serialized (quotes, backslashes, line breaks) is bounded by its serialized size.
  const escaped = mailbox();
  escaped.add(thread("7100", Array.from({ length: 3 }, (_, index) => message(String(7100 + index), { html: "<pre>" + "\\\"".repeat(60000) + "</pre>" }))));
  for (const message_format of ["PLAIN_TEXT", "FULL_CONTENT"]) {
    const heavy = ok("get_thread", await run("get_thread", { thread_id: hex("7100"), message_format }, escaped));
    assert.ok(Buffer.byteLength(JSON.stringify(heavy)) < 240 * 1024, message_format);
    assert.equal(heavy.messages.at(-1).body_truncated, true);
  }
  // A thread too long even for its metadata names the messages it left out.
  const endless = mailbox();
  const crowd = Array.from({ length: 100 }, (_, index) => [1, `recipient-${index}@example.com`, "Recipient " + index]);
  endless.add(thread("30000", Array.from({ length: 60 }, (_, index) => message(String(30000 + index), { to: crowd, cc: crowd }))));
  const long = ok("get_thread", await run("get_thread", { thread_id: hex("30000"), message_format: "METADATA_ONLY" }, endless));
  assert.ok(Buffer.byteLength(JSON.stringify(long)) < 240 * 1024);
  assert.equal(long.message_count, 60);
  assert.ok(long.messages.length > 0 && long.messages.length < 60);
  assert.deepEqual(long.omitted_message_ids, Array.from({ length: 60 - long.messages.length }, (_, index) => hex(String(30000 + long.messages.length + index))));
  // The message that does not fit what is left is left out even though some budget remains, and so are all after it.
  const uneven = mailbox();
  const heavy = Array.from({ length: 50 }, (_, index) => [1, `${"long-address-".repeat(20)}${index}@example.com`, "Display name ".repeat(15) + index]);
  uneven.add(thread("45000", [...Array.from({ length: 4 }, (_, index) => message(String(45000 + index), { to: heavy, cc: heavy, bcc: heavy })), message("45004", {})]));
  const cut = ok("get_thread", await run("get_thread", { thread_id: hex("45000"), message_format: "METADATA_ONLY" }, uneven));
  assert.ok(Buffer.byteLength(JSON.stringify(cut)) < 240 * 1024);
  assert.deepEqual([cut.messages.map(m => m.id), cut.omitted_message_ids], [[45000, 45001].map(n => hex(String(n))), [45002, 45003, 45004].map(n => hex(String(n)))]);
});

test("get_message reads one message, including replies deep in a thread, and refuses drafts", async () => {
  const box = seeded();
  const first = ok("get_message", await run("get_message", { message_id: hex("1000") }, box));
  assert.deepEqual([first.id, first.thread_id, first.plaintext_body, first.cc_recipients], [hex("1000"), hex("1000"), "First body", ["carol@example.com"]]);
  assert.equal(box.requests.length, 1, "the first message of a thread needs one request");
  const reply = ok("get_message", await run("get_message", { message_id: hex("1001"), message_format: "FULL_CONTENT" }, box));
  assert.deepEqual([reply.id, reply.thread_id, reply.sender, reply.attachment_ids], [hex("1001"), hex("1000"), ACCOUNT, ["0.1"]]);
  assert.equal(typeof reply.html_body, "string");
  const sent = ok("get_message", await run("get_message", { message_id: hex("2001"), message_format: "METADATA_ONLY" }, box));
  assert.deepEqual([sent.thread_id, sent.subject, sent.label_ids], [hex("2000"), undefined, ["SENT"]]);
  failed("get_message", await run("get_message", { message_id: hex("1002") }, box), "invalid_input", /is a draft.*get_draft with draft_id r-9000000000000000001/);
  failed("get_message", await run("get_message", { message_id: "abcdef" }, box), "not_found", /no message with id abcdef/);
  failed("get_message", await run("get_message", { message_id: hex("1000"), message_format: "EVERYTHING" }, box), "invalid_input");
});

test("get_message RAW returns the message source Gmail offers for download, or nothing", async () => {
  const box = seeded();
  const raw = ok("get_message", await run("get_message", { message_id: hex("1001"), message_format: "RAW" }, box));
  assert.equal(raw.raw, "Message-ID: <1001@mail.example.com>\r\nSubject: Fabricated subject\r\n\r\nHello there");
  assert.deepEqual([raw.size_estimate, raw.raw_truncated, raw.plaintext_body, raw.subject], [raw.raw.length, undefined, undefined, undefined]);
  assert.deepEqual(raw.label_ids, ["SENT"]);
  const gets = box.requests.filter(request => request.method === "GET");
  assert.deepEqual(gets.map(request => new URLSearchParams(request.search)).map(params => [params.get("view"), params.get("permmsgid") || params.get("th")]), [["cv", hex("1001")], ["om", "msg-f:1001"], ["att", hex("1001")]]);
  // Only the download itself may follow Gmail's redirect to its download host; everything else stays put.
  assert.deepEqual(gets.map(request => [request.mode, request.redirect]), [["same-origin", "manual"], ["same-origin", "manual"], ["cors", "follow"]]);
  assert.ok(box.requests.filter(request => request.method === "POST").every(request => request.mode === "same-origin" && request.redirect === "manual"));
  const big = seeded();
  big.message(hex("1000")).message.raw = "X".repeat(400000);
  const cut = ok("get_message", await run("get_message", { message_id: hex("1000"), message_format: "RAW" }, big));
  assert.deepEqual([cut.raw_truncated, cut.size_estimate], [true, 400000]);
  assert.ok(cut.raw.length > 150000 && Buffer.byteLength(JSON.stringify(cut)) < 240 * 1024);
  // A source full of characters that double when serialized is cut by its serialized size.
  const escaped = seeded();
  escaped.message(hex("1000")).message.raw = "\\\r\n".repeat(130000);
  const heavy = ok("get_message", await run("get_message", { message_id: hex("1000"), message_format: "RAW" }, escaped));
  assert.ok(heavy.raw_truncated && Buffer.byteLength(JSON.stringify(heavy)) < 240 * 1024);
  // The Show original page only shows an abridged rendition: when the download is not served, RAW fails
  // instead of passing that rendition off as the source.
  for (const prepare of [candidate => { candidate.downloadStatus = 404; }, candidate => { candidate.downloadStatus = 500; }, candidate => { candidate.downloadUrl = "https://elsewhere.example.com/attachment"; }]) {
    const unavailable = seeded();
    prepare(unavailable);
    failed("get_message", await run("get_message", { message_id: hex("1001"), message_format: "RAW" }, unavailable), "site_error", /raw source is unavailable/);
    failed("get_draft", await run("get_draft", { draft_id: "r-9000000000000000004", message_format: "RAW" }, unavailable), "site_error", /raw source is unavailable/);
    assert.equal(ok("get_message", await run("get_message", { message_id: hex("1001") }, unavailable)).plaintext_body, "Hello there\nsecond line", "the other formats still work");
  }
});

test("list_drafts lists draft messages only, with full text on request", async () => {
  const box = seeded();
  const result = ok("list_drafts", await run("list_drafts", {}, box));
  assert.deepEqual(result.drafts.map(d => [d.id, d.message_id, d.thread_id]), [["r-9000000000000000004", hex("3001"), hex("3000")], ["r-9000000000000000001", hex("1002"), hex("1000")]]);
  const standalone = result.drafts[0];
  assert.deepEqual([standalone.to_recipients, standalone.bcc_recipients, standalone.label_ids, standalone.sender, standalone.subject, standalone.plaintext_body], [["qa-to@example.com"], ["hidden@example.com"], ["DRAFT", "Label_1"], ACCOUNT, undefined, undefined]);
  assert.match(standalone.view_url, /#all\/[B-Zb-z]+$/);
  assert.equal(box.requests[0].body[0][3], "in:^r -in:^f_clns -in:^cr", "the query of Gmail's own Drafts folder");
  const full = ok("list_drafts", await run("list_drafts", { query: "Standalone", view: "DRAFT_VIEW_FULL" }, box));
  assert.deepEqual(full.drafts.map(d => [d.subject, d.snippet, d.plaintext_body, d.html_body]), [["Standalone draft", "Draft body", "Draft body", undefined]]);
  assert.equal(box.requests.findLast(request => request.path.endsWith("/bv")).body[0][3], "in:^r -in:^f_clns -in:^cr (Standalone)");
  assert.deepEqual(ok("list_drafts", await run("list_drafts", { query: "nothing-matches", view: "DRAFT_VIEW_UNSPECIFIED" }, box)).drafts, []);
  const paged = ok("list_drafts", await run("list_drafts", { page_size: 1 }, box));
  assert.equal(paged.drafts.length, 1);
  const next = ok("list_drafts", await run("list_drafts", { page_size: 1, page_token: paged.next_page_token }, box));
  assert.deepEqual([next.drafts.map(d => d.id), next.next_page_token], [["r-9000000000000000001"], undefined]);
  failed("list_drafts", await run("list_drafts", { query: "x", page_token: paged.next_page_token }, box), "invalid_input", /different query/);
  failed("list_drafts", await run("list_drafts", { view: "DRAFT_VIEW_EVERYTHING" }, box), "invalid_input");
  failed("search_threads", await run("search_threads", { query: "x", page_token: "0.zz.3." }, box), "invalid_input", /page_token/);
});

test("list_drafts counts drafts, not conversations, and never passes a sibling draft off as a match", async () => {
  // One conversation holding three drafts, and one ordinary draft.
  const several = () => {
    const box = mailbox();
    box.add(thread("9000", [
      message("9000", { subject: "Thread with drafts", labels: ["^all", "^i"] }),
      message("9001", { sync_id: "msg-a:r-9100000000000000001", subject: "Reply about budget", snippet: "alpha", labels: ["^all", "^r"] }),
      message("9002", { sync_id: "msg-a:r-9100000000000000002", subject: "Reply about travel", snippet: "beta", labels: ["^all", "^r"] }),
      message("9003", { sync_id: "msg-a:r-9100000000000000003", subject: "Reply about budget again", snippet: "gamma", labels: ["^all", "^r"] })
    ]));
    box.add(thread("9500", [message("9501", { sync_id: "msg-a:r-9100000000000000009", subject: "Lone draft", labels: ["^all", "^r"] })], { sync_id: "thread-a:r-9100000000000000010" }));
    return box;
  };
  // Without a query every draft is a result: four drafts, two per page, even though Gmail pages by conversation.
  const box = several();
  const first = ok("list_drafts", await run("list_drafts", { page_size: 2 }, box));
  assert.deepEqual(first.drafts.map(d => d.id), ["r-9100000000000000009", "r-9100000000000000001"]);
  assert.equal(first.unverified_sibling_draft_ids, undefined);
  const second = ok("list_drafts", await run("list_drafts", { page_size: 2, page_token: first.next_page_token }, box));
  assert.deepEqual([second.drafts.map(d => d.id), second.next_page_token], [["r-9100000000000000002", "r-9100000000000000003"], undefined]);
  // page_size 1 walks all four, one at a time, with no duplicates.
  const seen = [];
  for (let token, guard = 0; guard < 10; guard++) {
    const page = ok("list_drafts", await run("list_drafts", { page_size: 1, ...(token ? { page_token: token } : {}) }, box));
    assert.ok(page.drafts.length <= 1);
    seen.push(...page.drafts.map(d => d.id));
    token = page.next_page_token;
    if (!token) break;
  }
  assert.deepEqual(seen, ["r-9100000000000000009", "r-9100000000000000001", "r-9100000000000000002", "r-9100000000000000003"]);
  // With a query, Gmail names one matching draft of the conversation; its siblings are reported apart, not as matches.
  const travel = ok("list_drafts", await run("list_drafts", { query: "travel", view: "DRAFT_VIEW_FULL" }, several()));
  assert.deepEqual(travel.drafts.map(d => [d.id, d.subject]), [["r-9100000000000000002", "Reply about travel"]]);
  assert.deepEqual(travel.unverified_sibling_draft_ids, ["r-9100000000000000001", "r-9100000000000000003"]);
  const budget = ok("list_drafts", await run("list_drafts", { query: "budget" }, several()));
  assert.deepEqual([budget.drafts.map(d => d.id), budget.unverified_sibling_draft_ids], [["r-9100000000000000003"], ["r-9100000000000000001", "r-9100000000000000002"]]);
  // A conversation's only draft needs no naming.
  const lone = ok("list_drafts", await run("list_drafts", { query: "Lone" }, several()));
  assert.deepEqual([lone.drafts.map(d => d.id), lone.unverified_sibling_draft_ids], [["r-9100000000000000009"], undefined]);
  // Drafts the Drafts folder itself would not list are not results: other kinds of draft, and drafts in Trash or Spam.
  const folder = several();
  folder.message("msg-a:r-9100000000000000002").message.labels.push("^cr");
  assert.deepEqual(ok("list_drafts", await run("list_drafts", {}, folder)).drafts.map(d => d.id), ["r-9100000000000000009", "r-9100000000000000001", "r-9100000000000000003"]);
  const binned = several();
  binned.message("msg-a:r-9100000000000000001").message.labels.push("^k");
  binned.message("msg-a:r-9100000000000000003").message.labels.push("^s");
  assert.deepEqual(ok("list_drafts", await run("list_drafts", {}, binned)).drafts.map(d => d.id), ["r-9100000000000000009", "r-9100000000000000002"]);
  const queried = ok("list_drafts", await run("list_drafts", { query: "travel" }, binned));
  assert.deepEqual([queried.drafts.map(d => d.id), queried.unverified_sibling_draft_ids], [["r-9100000000000000002"], undefined], "a binned draft is not even an unverified sibling");
  // The inverse: Gmail names the trashed draft as the match. The conversation's one listed draft is then not the
  // match, however alone it is among the listed ones.
  const inverse = ok("list_drafts", await run("list_drafts", { query: "in:trash budget" }, binned));
  assert.deepEqual([inverse.drafts, inverse.unverified_sibling_draft_ids], [[], ["r-9100000000000000002"]]);
  // When Gmail names no match, a draft is only inferred to be it if no other draft of the conversation, listed
  // or not, could have been.
  const unnamed = several();
  unnamed.nameMatches = false;
  unnamed.message("msg-a:r-9100000000000000001").message.labels.push("^k");
  unnamed.message("msg-a:r-9100000000000000003").message.labels.push("^k");
  const guess = ok("list_drafts", await run("list_drafts", { query: "Reply" }, unnamed));
  assert.deepEqual([guess.drafts, guess.unverified_sibling_draft_ids], [[], ["r-9100000000000000002"]]);
  const sure = ok("list_drafts", await run("list_drafts", { query: "Lone" }, unnamed));
  assert.deepEqual([sure.drafts.map(d => d.id), sure.unverified_sibling_draft_ids], [["r-9100000000000000009"], undefined]);
  // Without a query nothing needs naming: every listed draft is a result.
  assert.deepEqual(ok("list_drafts", await run("list_drafts", {}, unnamed)).drafts.map(d => d.id), ["r-9100000000000000009", "r-9100000000000000002"]);
  // A token that points inside a Gmail page only continues with the page size it was cut with.
  const sized = several();
  const cutAtTwo = ok("list_drafts", await run("list_drafts", { page_size: 2 }, sized));
  failed("list_drafts", await run("list_drafts", { page_size: 1, page_token: cutAtTwo.next_page_token }, sized), "invalid_input", /cut with page_size 2; pass the same page_size/);
  failed("list_drafts", await run("list_drafts", { page_token: cutAtTwo.next_page_token }, sized), "invalid_input", /page_size 2/);
  assert.equal(ok("list_drafts", await run("list_drafts", { page_size: 2, page_token: cutAtTwo.next_page_token }, sized)).drafts.length, 2);
  // An output budget too small for the next draft names it instead of returning it.
  const crowded = mailbox();
  const heavy = Array.from({ length: 50 }, (_, index) => [1, `${"long-address-".repeat(20)}${index}@example.com`]);
  for (let index = 0; index < 12; index++) crowded.add(thread(String(50000 + index * 10), [message(String(50001 + index * 10), { sync_id: `msg-a:r-92000000000000000${10 + index}`, subject: "Crowded draft", to: heavy, cc: heavy, bcc: heavy, labels: ["^all", "^r"] })], { sync_id: `thread-a:r-93000000000000000${10 + index}` }));
  const bounded = ok("list_drafts", await run("list_drafts", { page_size: 12 }, crowded));
  assert.ok(Buffer.byteLength(JSON.stringify(bounded)) < 240 * 1024);
  assert.ok(bounded.drafts.length > 0 && bounded.omitted_draft_ids.length > 0 && bounded.drafts.length + bounded.omitted_draft_ids.length === 12);
});

test("get_draft reads a draft by draft id or message id and refuses other mail", async () => {
  const box = seeded();
  const draft = ok("get_draft", await run("get_draft", { draft_id: "r-9000000000000000004" }, box));
  assert.deepEqual([draft.id, draft.message_id, draft.thread_id, draft.subject, draft.plaintext_body, draft.html_body], ["r-9000000000000000004", hex("3001"), hex("3000"), "Standalone draft", "Draft body", undefined]);
  assert.equal(new URLSearchParams(box.requests[0].search).get("permmsgid"), "msg-a:r-9000000000000000004");
  const byMessage = ok("get_draft", await run("get_draft", { draft_id: hex("1002").toUpperCase(), message_format: "FULL_CONTENT" }, box));
  assert.deepEqual([byMessage.id, byMessage.thread_id, byMessage.html_body], ["r-9000000000000000001", hex("1000"), "<div>Unsent reply</div>"]);
  const metadata = ok("get_draft", await run("get_draft", { draft_id: "r-9000000000000000004", message_format: "METADATA_ONLY" }, box));
  assert.deepEqual([metadata.subject, metadata.snippet, metadata.plaintext_body], [undefined, undefined, undefined]);
  assert.equal(ok("get_draft", await run("get_draft", { draft_id: "r-9000000000000000004", message_format: "MINIMAL" }, box)).snippet, "Draft body");
  const raw = ok("get_draft", await run("get_draft", { draft_id: "r-9000000000000000004", message_format: "RAW" }, box));
  assert.deepEqual([raw.raw, raw.size_estimate], ["Subject: Standalone draft\r\n\r\nDraft body", 39]);
  failed("get_draft", await run("get_draft", { draft_id: hex("1000") }, box), "not_found", /not a draft; use get_message/);
  failed("get_draft", await run("get_draft", { draft_id: "r-123" }, box), "not_found", /no draft with id r-123/);
  for (const bad of ["draft", "r", "", 5]) failed("get_draft", await run("get_draft", { draft_id: bad }, box), "invalid_input", /draft_id/);
});

test("list_labels returns every system label and the mailbox's user labels", async () => {
  const box = seeded();
  const result = ok("list_labels", await run("list_labels", {}, box));
  assert.deepEqual(result.labels.slice(0, 14).map(l => l.label_id), ["INBOX", "TRASH", "SPAM", "STARRED", "UNREAD", "IMPORTANT", "SENT", "DRAFT", "CHAT", "CATEGORY_PERSONAL", "CATEGORY_SOCIAL", "CATEGORY_PROMOTIONS", "CATEGORY_UPDATES", "CATEGORY_FORUMS"]);
  assert.ok(result.labels.slice(0, 14).every(l => l.label_type === "SYSTEM" && l.name === l.label_id));
  assert.deepEqual(result.labels[0], { label_id: "INBOX", name: "INBOX", label_type: "SYSTEM", message_list_visibility: "SHOW", label_list_visibility: "LABEL_SHOW", threads_total: 3, threads_unread: 2 });
  assert.equal(result.labels[1].label_list_visibility, "LABEL_HIDE");
  assert.deepEqual(result.labels.slice(14), [
    { label_id: "Label_2", name: "Projects", label_type: "USER", message_list_visibility: "SHOW", label_list_visibility: "LABEL_SHOW" },
    { label_id: "Label_3", name: "Projects/Alpha", label_type: "USER", message_list_visibility: "SHOW", label_list_visibility: "LABEL_SHOW_IF_UNREAD", color: { text_color: "#ffffff", background_color: "#fb4c2f" }, color_preset: "LABEL_COLOR_PRESET_RED" },
    { label_id: "Label_1", name: "Receipts", label_type: "USER", message_list_visibility: "HIDE", label_list_visibility: "LABEL_HIDE", threads_total: 4, threads_unread: 0 }
  ]);
  const snapshot = box.requests[0];
  assert.deepEqual(snapshot.body, [[1, null, null, 0], null, [1, null, null, null, [null, 1], null, 1], null, 2]);
  assert.deepEqual(JSON.parse(snapshot.headers["X-Gmail-BTAI"])[2].map((flag, index) => (flag ? index : null)).filter(index => index !== null), [12, 21, 25, 31, 46, 57]);
  assert.equal(box.requests.length, 1);
  failed("list_labels", await run("list_labels", { page_size: 5 }, box), "invalid_input", /Unknown input field/);
});

test("list_filters translates filters to label ids and pages through them", async () => {
  const box = seeded();
  box.filters.push(
    filter("1700000000001", "from:(news@example.com)", ["news@example.com", null, null, null, null, 0, null, 0], { 3: 1, 6: 1 }),
    filter("1700000000002", "subject:(Invoice)", [null, null, "Invoice", "has:attachment larger:1M", null, 1, null, 0], { 5: "^x_1" }),
    filter("1700000000003", "to:(list@example.com)", [null, "list@example.com", null, null, "unsubscribe", 0, null, 0], { 7: 1 }),
    filter("1700000000004", "from:(forward@example.com)", ["forward@example.com", null, null, null, null, 0, null, 0], { 8: "elsewhere@example.com" })
  );
  const result = ok("list_filters", await run("list_filters", {}, box));
  assert.deepEqual(result.filters, [
    { id: "1700000000001", criteria: { from: "news@example.com" }, action: { add_label_ids: [], remove_label_ids: ["UNREAD", "INBOX"] }, has_unmapped_fields: false },
    { id: "1700000000002", criteria: { subject: "Invoice", query: "has:attachment larger:1M", has_attachment: true }, action: { add_label_ids: ["Label_1"], remove_label_ids: [] }, has_unmapped_fields: false },
    { id: "1700000000003", criteria: { to: "list@example.com", does_not_contain_words: ["unsubscribe"] }, action: { add_label_ids: ["TRASH"], remove_label_ids: [] }, has_unmapped_fields: false },
    { id: "1700000000004", criteria: { from: "forward@example.com" }, action: { add_label_ids: [], remove_label_ids: [] }, has_unmapped_fields: true }
  ]);
  assert.equal(result.next_page_token, undefined);
  const first = ok("list_filters", await run("list_filters", { page_size: 3 }, box));
  assert.deepEqual([first.filters.length, first.next_page_token], [3, "f3"]);
  const second = ok("list_filters", await run("list_filters", { page_size: 3, page_token: "f3" }, box));
  assert.deepEqual([second.filters.map(f => f.id), second.next_page_token], [["1700000000004"], undefined]);
  assert.deepEqual(ok("list_filters", await run("list_filters", { page_token: "f99" }, box)).filters, []);
  assert.deepEqual(ok("list_filters", await run("list_filters", {}, seeded())).filters, []);
  for (const bad of [{ page_token: "3" }, { page_token: "f" }, { page_size: 0 }, { page_size: 51 }]) failed("list_filters", await run("list_filters", bad, box), "invalid_input");
});
