import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ACCOUNT, GMAIL_UI_TOOLS, conforms, definition, hex, mailbox, message, registry, run, thread, uiLibrarySource } from "./google-gmail-page.mjs";
import { FakeGmail, Text, h, storedDraft, token } from "./google-gmail-ui-page.mjs";

const ok = (name, result) => { assert.equal(result.status, "ok", JSON.stringify(result)); assert.deepEqual(conforms(definition(name).tool.outputSchema, result), [], name); return result; };
const failed = (name, result, kind, pattern) => { assert.equal(result.status, "error", JSON.stringify(result)); assert.deepEqual(conforms(definition(name).tool.outputSchema, result), [], name); assert.equal(result.error_kind, kind, result.error_message); if (pattern) assert.match(result.error_message, pattern); return result; };
const COMPOSE_TOOLS = ["create_draft", "update_draft", "send_message", "reply", "forward"];
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const base64Of = bytes => Buffer.alloc(bytes, 7).toString("base64");

// An inbox conversation of two received messages (the first with a copy recipient and an attachment) and one sent
// reply, a trashed message, a spam message and a message nobody else is on.
function seeded(knobs) {
  const box = mailbox();
  box.add(thread("1000", [
    message("1000", { subject: "Quarterly plan", snippet: "First", html: "<p>First <b>body</b></p>", cc: [[1, "carol@example.com", "Carol C"]], attachments: [{ part: "0.1", filename: "plan.pdf", mime: "application/pdf" }], labels: ["^all", "^i", "^u"] }),
    message("1001", { subject: "Re: Quarterly plan", snippet: "Mine", from: [1, ACCOUNT, "Olive Owner"], to: [[1, "sender@example.com", "Sam Sender"]], labels: ["^all", "^f"], html: "<p>Mine</p>" }),
    message("1002", { subject: "Re: Quarterly plan", snippet: "Latest", html: "<p>Latest</p>", labels: ["^all", "^i", "^u"] })
  ]));
  box.add(thread("4000", [message("4000", { subject: "Trashed", labels: ["^all", "^k"] })]));
  box.add(thread("5000", [message("5000", { subject: "Spam", labels: ["^all", "^s"] })]));
  box.add(thread("6000", [message("6000", { subject: "Just us", html: "<p>Just us</p>" })]));
  const gmail = new FakeGmail(box, knobs);
  return { box, gmail, call: (name, input, options) => run(name, input, box, { tab: gmail, ...options }) };
}
const draftsOf = box => [...box.threads.values()].flatMap(t => t.messages).filter(m => m.labels.includes("^r"));
const sentBy = (box, gmail) => gmail.composes.filter(compose => compose.stored && compose.stored.labels.includes("^f")).map(compose => compose.stored);
const emails = people => (people || []).map(person => person[1]);
const untouched = (gmail, box) => { assert.equal(gmail.composes.length, 0, "no compose box was opened"); assert.deepEqual(gmail.log, []); assert.equal(box.requests.length, 0, "no request was made"); };

test("the five compose tools are page tools on mail.google.com with the official annotations and snake_case inputs", () => {
  assert.deepEqual([...GMAIL_UI_TOOLS].sort(), [...COMPOSE_TOOLS, "create_filter"].sort());
  const properties = name => Object.keys(definition(name).tool.inputSchema.properties).sort();
  for (const name of GMAIL_UI_TOOLS) {
    const entry = registry.tools.find(candidate => candidate.domain === "mail.google.com" && candidate.tool === name);
    const { kind, match, tool, execute } = definition(name);
    assert.deepEqual([kind, entry.kind, match.url_patterns, entry.url_patterns], ["page", "page", ["https://mail.google.com/*"], ["https://mail.google.com/*"]], name);
    assert.match(entry.url_patterns_reason, /mail\.google\.com/);
    assert.deepEqual([entry.status, entry.last_verified, entry.provenance], ["draft", null, undefined], `${name} must not claim independent QA`);
    const sends = ["send_message", "reply", "forward"].includes(name);
    // The official tools: none read-only, destructive or idempotent (create_filter is idempotent there, not here); only sending is open-world.
    assert.deepEqual(tool.annotations, { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: sends, untrustedContentHint: false }, name);
    if (sends) assert.match(tool.description, /Sending is irreversible.*pressed exactly once and never retried.*outcome_unknown/s, name);
    assert.equal(tool.inputSchema.additionalProperties, false, name);
    assert.equal(tool.outputSchema.oneOf.length, 2, name);
    assert.ok(["outcome_unknown", "canceled"].every(kind => tool.outputSchema.oneOf[1].properties.error_kind.enum.includes(kind)), name);
    assert.match(tool.description, /timeout of at least 60 seconds/, name);
    // A page tool's function is re-created from its own source: it must not lean on the file's outer scope.
    assert.doesNotMatch(execute.toString(), /\bGMC_[A-Z_]+\b|\bGM_(PAGE|MESSAGE|DRAFT|ID|STRINGS|WRITE_ERRORS|MESSAGE_ID_INPUT|THREAD_ID_INPUT)\b|\bgm(Object|Result|cPick)\b/, name);
  }
  assert.deepEqual(properties("create_draft"), ["attachments", "bcc", "body", "cc", "html_body", "reply_to_message_id", "subject", "to"]);
  assert.deepEqual(definition("create_draft").tool.inputSchema.required, []);
  assert.deepEqual([properties("update_draft"), definition("update_draft").tool.inputSchema.required], [["attachments", "bcc", "body", "cc", "draft_id", "html_body", "subject", "to"], ["draft_id"]]);
  assert.deepEqual(properties("send_message"), ["attachments", "bcc", "body", "cc", "draft_id", "html_body", "include_signature", "reply_thread_id", "reply_to_message_id", "subject", "to"]);
  assert.deepEqual([properties("reply"), definition("reply").tool.inputSchema.required], [["attachments", "bcc", "body", "cc", "html_body", "include_signature", "message_id", "reply_all", "to"], ["message_id"]]);
  assert.deepEqual([properties("forward"), definition("forward").tool.inputSchema.required], [["attachments", "bcc", "cc", "forward_text", "html_body", "include_signature", "message_id", "to"], ["message_id"]]);
  for (const name of COMPOSE_TOOLS) {
    const attachments = definition(name).tool.inputSchema.properties.attachments;
    assert.deepEqual([Object.keys(attachments.items.properties).sort(), attachments.items.required], [["content", "filename", "inline", "mime_type"], ["content"]], name);
    assert.match(attachments.description, /700,000 bytes.*1 MiB.*Google Drive/, name);
  }
  assert.equal(definition("send_message").tool.inputSchema.properties.include_signature.default, false);
  assert.deepEqual(["to", "cc", "bcc"].map(kind => definition("reply").tool.inputSchema.properties[kind].minItems), [1, 1, 0]);
  assert.ok(Object.hasOwn(definition("forward").tool.outputSchema.oneOf[0].properties, "original_message_id"));
  for (const name of ["send_message", "reply", "forward"]) assert.ok(Object.hasOwn(definition(name).tool.outputSchema.oneOf[0].properties, "view_url") && Object.hasOwn(definition(name).tool.outputSchema.oneOf[0].properties, "label_ids"), name);
});

test("the compose library never hands HTML to a Trusted Types sink and each tool inlines the committed snippets", () => {
  assert.doesNotMatch(uiLibrarySource.replace(/^\s*\/\/.*$/gm, ""), /innerHTML|outerHTML|insertAdjacentHTML|DOMParser|execCommand|document\.write/);
  for (const name of GMAIL_UI_TOOLS) {
    const source = readFileSync(new URL(`../domains/mail.google.com/${name}.js`, import.meta.url), "utf8");
    for (const snippet of ["lib/google-gmail-schema.js", "lib/google-gmail-ui-schema.js", "lib/google-gmail.js", "lib/google-gmail-ui.js"]) assert.ok(source.includes("// @xwebmcp-inline " + snippet), `${name} inlines ${snippet}`);
    assert.ok(source.indexOf("// @xwebmcp-inline lib/google-gmail.js") < source.indexOf("// @xwebmcp-inline lib/google-gmail-ui.js"), name);
  }
});

test("every compose tool refuses a wrong page, a signed-out tab and malformed input before touching Gmail", async () => {
  const samples = { create_draft: { subject: "Hello" }, update_draft: { draft_id: "r-1", subject: "Hello" }, send_message: { to: ["a@example.com"], subject: "Hello" }, reply: { message_id: hex("1002"), body: "Hello" }, forward: { message_id: hex("1002"), to: ["a@example.com"] } };
  for (const name of COMPOSE_TOOLS) {
    for (const [options, kind] of [[{ origin: "https://www.google.com" }, "wrong_page"], [{ signedIn: false }, "not_authenticated"]]) {
      const { box, gmail, call } = seeded();
      failed(name, await call(name, samples[name], options), kind);
      untouched(gmail, box);
    }
    const bad = [null, "text", [], { ...samples[name], unexpected: true }, { ...samples[name], to: "a@example.com" }, { ...samples[name], to: ["Ann Example <ann@example.com>"] }, { ...samples[name], cc: ["not-an-address"] }, { ...samples[name], bcc: [7] },
      { ...samples[name], attachments: {} }, { ...samples[name], attachments: [{ filename: "a.txt" }] }, { ...samples[name], attachments: [{ content: "not base64!" }] }, { ...samples[name], attachments: [{ content: "QUJD", extra: 1 }] },
      { ...samples[name], attachments: [{ content: "QUJD", filename: "../etc/passwd" }] }, { ...samples[name], attachments: [{ content: "QUJD", mime_type: "pdf" }] }, { ...samples[name], attachments: [{ content: "QUJD", inline: "yes" }] },
      { ...samples[name], attachments: [{ content: "QUJD", inline: true, mime_type: "application/pdf" }] }, { ...samples[name], attachments: [{ content: "QUJDR" }] }];
    for (const input of bad) {
      const { box, gmail, call } = seeded();
      failed(name, await call(name, input), "invalid_input");
      untouched(gmail, box);
    }
  }
  for (const [name, input, pattern] of [
    ["create_draft", {}, /at least one of/], ["create_draft", { subject: "", body: "", to: [] }, /at least one of/], ["update_draft", { subject: "x" }, /draft_id is required/], ["update_draft", { draft_id: "Label_1" }, /draft id/],
    ["send_message", { subject: "Hello", body: "text" }, /to is required/], ["send_message", { to: ["a@example.com"] }, /subject or some text/], ["send_message", { to: ["a@example.com"], include_signature: "yes", subject: "x" }, /true or false/],
    ["reply", { body: "text" }, /message_id is required/], ["reply", { message_id: hex("1002") }, /needs text/], ["reply", { message_id: hex("1002"), body: "x", reply_all: true, cc: [] }, /cc must not be an empty list: omit it to keep.*Nothing was sent/s], ["reply", { message_id: hex("1002"), body: "x", to: [] }, /to must not be an empty list/], ["reply", { message_id: hex("1002"), body: "", html_body: "  " }, /needs text/], ["reply", { message_id: "r-12", body: "x" }, /Gmail id/],
    ["forward", { message_id: hex("1002") }, /at least one recipient/], ["forward", { to: ["a@example.com"] }, /message_id is required/]
  ]) {
    const { box, gmail, call } = seeded();
    failed(name, await call(name, input), "invalid_input", pattern);
    untouched(gmail, box);
  }
});

test("attachments are capped at 700,000 decoded bytes in total, before the page is touched, with the Drive advice", async () => {
  for (const name of COMPOSE_TOOLS) {
    const { box, gmail, call } = seeded();
    const input = { create_draft: {}, update_draft: { draft_id: "r-1" }, send_message: { to: ["a@example.com"], subject: "Hello" }, reply: { message_id: hex("1002"), body: "Hello" }, forward: { message_id: hex("1002"), to: ["a@example.com"] } }[name];
    const result = failed(name, await call(name, { ...input, attachments: [{ filename: "a.bin", content: base64Of(400000) }, { filename: "b.bin", content: base64Of(300001) }] }), "invalid_input", /700001 bytes in total.*700000 bytes.*1 MiB.*Google Drive.*Drive link/s);
    assert.doesNotMatch(result.error_message, /AAAA/);
    untouched(gmail, box);
  }
  // Exactly at the cap is taken: both files reach Gmail's own file field with their names, types and sizes.
  const { box, gmail, call } = seeded();
  ok("create_draft", await call("create_draft", { subject: "Big", attachments: [{ filename: "a.bin", content: base64Of(400000) }, { filename: "b.pdf", mime_type: "application/pdf", content: base64Of(300000).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") }] }));
  assert.deepEqual(gmail.composes[0].uploaded, [{ name: "a.bin", type: "application/octet-stream", size: 400000 }, { name: "b.pdf", type: "application/pdf", size: 300000 }]);
  assert.deepEqual(draftsOf(box)[0].attachments.map(file => file.filename), ["a.bin", "b.pdf"]);
});

test("create_draft writes a new compose window, waits for Gmail's save and returns the stored draft", async () => {
  const { box, gmail, call } = seeded({ signatures: ["Olive, Example Corp"], signatureInserted: true });
  const bystander = gmail.openCompose({});
  const result = ok("create_draft", await call("create_draft", { to: ["Ann@Example.com", "ann@example.com", "bob@example.com"], cc: ["carol@example.com"], bcc: ["dave@example.com"], subject: "Hello there", body: "Line one\nLine <two> & more" }));
  const compose = gmail.composes[1];
  const [stored] = draftsOf(box);
  assert.deepEqual([emails(stored.to), emails(stored.cc), emails(stored.bcc), stored.subject], [["Ann@Example.com", "bob@example.com"], ["carol@example.com"], ["dave@example.com"], "Hello there"]);
  // Plain text is pasted as text, never as markup, and the signature Gmail inserted by itself is left out.
  assert.deepEqual(compose.pasted, [{ html: "", plain: "Line one\nLine <two> & more" }]);
  assert.equal(stored.html, "<div dir=\"ltr\"><div>Line one<br>Line &lt;two&gt; &amp; more</div></div>");
  assert.deepEqual({ id: result.id, message_id: result.message_id, thread_id: result.thread_id, to: result.to_recipients, cc: result.cc_recipients, bcc: result.bcc_recipients, subject: result.subject, labels: result.label_ids },
    { id: compose.draftRef.replace("msg-a:", ""), message_id: hex(stored.decimal), thread_id: hex(box.threads.get(compose.threadRef).decimal), to: ["Ann@Example.com", "bob@example.com"], cc: ["carol@example.com"], bcc: ["dave@example.com"], subject: "Hello there", labels: ["DRAFT"] });
  assert.match(result.view_url, /^https:\/\/mail\.google\.com\/mail\/u\/0\/#all\/[A-Za-z]+$/);
  // Gmail saved it by itself before the window was closed with "Save & close"; nothing was sent or discarded.
  assert.deepEqual(gmail.log.filter(entry => !entry.startsWith("save:")), ["save-close:" + compose.id]);
  assert.ok(gmail.log.indexOf("save:" + compose.id) < gmail.log.indexOf("save-close:" + compose.id));
  assert.equal(compose.sendClicks, 0);
  assert.equal(compose.closed, true);
  // The window the user already had open was not written into and is still open; the view is as it was.
  assert.deepEqual([bystander.closed, bystander.pasted.length, bystander.subject.value, gmail.view()], [false, 0, "", "#inbox"]);
});

test("a compose window that Gmail has not saved by itself is closed only after its changes had time to register", async () => {
  // When Gmail does not save a change by itself, "Save & close" does, but only once Gmail has noticed the change:
  // the fake page, like Gmail, keeps nothing of a new window that is closed at once.
  const { box, gmail, call } = seeded({ autosave: false });
  const result = ok("create_draft", await call("create_draft", { subject: "Subject only" }));
  assert.equal(draftsOf(box)[0].subject, "Subject only");
  assert.deepEqual(gmail.log, ["save-close:1", "save:1"]);
  assert.equal(result.subject, "Subject only");
});

test("html_body is pasted into Gmail's editor with inline images as data: URIs and every other image removed", async () => {
  const { box, gmail, call } = seeded();
  const html = "<p>Rich <b>text</b> <img alt='dot' src=\"cid:att1\"> and <img src=\"https://tracker.example.com/p.gif\"><IMG SRC=cid:att0><img src=\"cid:att9\"></p>";
  ok("create_draft", await call("create_draft", { subject: "Rich", html_body: html, body: "Plain alternative", attachments: [
    { filename: "notes.txt", mime_type: "text/plain", content: "QUJD" }, { filename: "dot.png", mime_type: "image/png", inline: true, content: PNG }, { filename: "unused.png", mime_type: "IMAGE/PNG", inline: true, content: PNG }] }));
  const compose = gmail.composes[0];
  // cid:att1 names the inline image; att0 is not inline, att9 does not exist and the tracker is not an attachment.
  assert.deepEqual(compose.pasted, [{ html: `<p>Rich <b>text</b> <img alt='dot' src="data:image/png;base64,${PNG}"> and </p>`, plain: "Plain alternative" }]);
  // The inline image went through the editor; the file and the inline image the HTML does not show are attached as files.
  assert.deepEqual(compose.uploaded, [{ name: "notes.txt", type: "text/plain", size: 3 }, { name: "unused.png", type: "image/png", size: 70 }]);
  const [image] = compose.editor.querySelectorAll("img");
  assert.match(image.getAttribute("data-surl"), /^cid:ii_/);
  // Gmail lists the inline image as an attachment of its own, next to the two files.
  assert.deepEqual(draftsOf(box)[0].attachments.map(file => file.filename), ["image.png", "notes.txt", "unused.png"]);
});

test("a draft is not reported while its inline images, uploads or the editor's paste did not go through", async () => {
  let { box, gmail, call } = seeded({ inlineUploads: false });
  failed("create_draft", await call("create_draft", { html_body: "<img src=\"cid:att0\">", attachments: [{ inline: true, mime_type: "image/png", content: PNG }] }), "site_error", /inline images.*discarded/s);
  assert.deepEqual([draftsOf(box).length, gmail.log.at(-1), gmail.view()], [0, "discard:1", "#inbox"]);
  ({ box, gmail, call } = seeded({ pasteHandled: false }));
  failed("create_draft", await call("create_draft", { to: ["a@example.com"], body: "text" }), "site_error", /did not take the message text.*discarded/s);
  assert.deepEqual([draftsOf(box).length, gmail.log.at(-1)], [0, "discard:1"]);
  ({ box, gmail, call } = seeded({ uploadStalls: true }));
  failed("create_draft", await call("create_draft", { subject: "x", attachments: [{ content: "QUJD" }] }), "site_error", /did not finish uploading/);
  assert.equal(draftsOf(box).length, 0);
  ({ box, gmail, call } = seeded({ uploadRefused: "Blocked for security reasons!" }));
  failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "x", attachments: [{ filename: "tool.exe", content: "QUJD" }] }), "site_error", /refused an attachment: Blocked for security reasons/);
  assert.deepEqual([gmail.composes[0].sendClicks, sentBy(box, gmail).length], [0, 0]);
});

test("recipients are read back: a different contact, a chip without an address or left-over text stops the call unsent", async () => {
  for (const [knobs, tool] of [[{ completesTo: { "ann@example.com": "ann@example.com.evil.example" } }, "send_message"], [{ completesTo: { "ann@example.com": "ann@example.com.evil.example" } }, "create_draft"], [{ strayRecipientText: true }, "send_message"]]) {
    const { box, gmail, call } = seeded(knobs);
    failed(tool, await call(tool, { to: ["bob@example.com", "ann@example.com"], subject: "Hello", body: "text" }), "site_error", /does not show exactly the requested recipients.*discarded/s);
    assert.deepEqual([gmail.composes[0].sendClicks, sentBy(box, gmail).length, draftsOf(box).length, gmail.log.at(-1)], [0, 0, 0, "discard:1"]);
  }
  // A draft whose To row holds a chip that states no address (a contact group) is not sent: who gets it cannot be told.
  const { box, gmail, call } = seeded();
  const { stored } = storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"], subject: "Group" });
  gmail.knobs.completesTo["a@example.com"] = null;
  const original = gmail.openCompose;
  gmail.openCompose = function (options) { const compose = original.call(this, options); compose.rows.to.row.querySelector("div[role=\"option\"]").removeAttribute("data-hovercard-id"); return compose; };
  failed("send_message", await call("send_message", { draft_id: "r7000000000000000001" }), "site_error", /recipient text that is not a plain address chip/);
  assert.deepEqual([gmail.composes[0].sendClicks, stored.labels], [0, ["^all", "^r"]]);
});

test("create_draft with reply_to_message_id drafts a reply in Gmail's own reply box", async () => {
  const { box, gmail, call } = seeded();
  const result = ok("create_draft", await call("create_draft", { reply_to_message_id: hex("1002"), html_body: "<p>Thanks, <i>noted</i></p>" }));
  const compose = gmail.composes[0];
  assert.deepEqual(gmail.log.filter(entry => entry.startsWith("menu:")), ["menu:Reply"]);
  assert.deepEqual([compose.mode, compose.answers.sync_id, compose.root.closest("[role=\"dialog\"]")], ["reply", "msg-f:1002", null]);
  const [stored] = draftsOf(box);
  // Gmail's subject, recipient and quoted original are kept; the hint Gmail draws into the empty box is not text.
  assert.deepEqual([stored.subject, emails(stored.to), result.thread_id, result.subject], ["Re: Quarterly plan", ["sender@example.com"], hex("1000"), "Re: Quarterly plan"]);
  assert.match(stored.html, /^<div dir="ltr"><div>Thanks, noted<\/div><\/div><br><div class="gmail_quote">.*<blockquote class="gmail_quote"><p>Latest<\/p><\/blockquote><\/div>$/);
  assert.equal(compose.sendClicks, 0);
  // Opening the conversation marked it read, as it does for a person, and the tab is back on the Inbox.
  assert.ok(box.message(hex("1002")).message.labels.every(label => label !== "^u"));
  assert.equal(gmail.view(), "#inbox");
  assert.ok(gmail.hashes.some(hash => hash.startsWith("#all/")));
});

test("mail that cannot be answered is refused before the page is touched", async () => {
  const { box, gmail, call } = seeded();
  const { stored } = storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"] });
  const requests = () => box.requests.splice(0).length;
  for (const [name, input] of [["reply", { body: "x" }], ["forward", { to: ["a@example.com"] }], ["create_draft", { body: "x" }], ["send_message", { to: ["a@example.com"], body: "x" }]]) {
    const key = name === "create_draft" || name === "send_message" ? "reply_to_message_id" : "message_id";
    failed(name, await call(name, { ...input, [key]: hex("4000") }), "not_found", /Trash or Spam.*untrash_message/s);
    failed(name, await call(name, { ...input, [key]: hex("5000") }), "not_found", /Trash or Spam/);
    failed(name, await call(name, { ...input, [key]: hex(stored.decimal) }), "invalid_input", /names a draft.*send_message with its draft_id/s);
    failed(name, await call(name, { ...input, [key]: "abcdef" }), "not_found", /no message with id abcdef/);
    assert.ok(requests() > 0);
    assert.deepEqual([gmail.composes.length, gmail.log, gmail.hashes], [0, [], []], name);
  }
  failed("send_message", await call("send_message", { to: ["a@example.com"], body: "x", reply_thread_id: hex("4000") }), "not_found", /no message that can be answered/);
  failed("send_message", await call("send_message", { to: ["a@example.com"], body: "x", reply_thread_id: hex("1000"), reply_to_message_id: hex("6000") }), "invalid_input", /belongs to thread/);
  assert.deepEqual([gmail.composes.length, gmail.hashes], [0, []]);
});

test("update_draft merges recipients, subject and text, and replaces the draft's uploaded attachments", async () => {
  const fresh = () => {
    const state = seeded();
    const quote = () => h("div", { class: "gmail_quote" }, "On a day, somebody wrote: quoted words");
    state.draft = storedDraft(state.box, { decimal: 7000, reference: "r-7000000000000000001", to: ["old-to@example.com"], cc: ["old-cc@example.com"], subject: "Old subject", text: "Old text", attachments: ["old.txt", "older.pdf"],
      nodes: () => [new Text("Old text"), h("div", { class: "gmail_signature" }, "Old signature"), quote()] });
    return state;
  };
  const current = box => draftsOf(box).find(m => m.sync_id === "msg-a:r-7000000000000000001");
  // Only a subject: recipients and text stay, and the files the draft had are removed (attachments are not merged).
  let { box, gmail, call } = fresh();
  let result = ok("update_draft", await call("update_draft", { draft_id: "r-7000000000000000001", subject: "New subject", to: [], cc: [], bcc: [], body: "", html_body: "" }));
  let now = current(box);
  assert.deepEqual([now.subject, emails(now.to), emails(now.cc), emails(now.bcc), now.attachments], ["New subject", ["old-to@example.com"], ["old-cc@example.com"], [], []]);
  assert.match(now.html, /Old text.*Old signature.*quoted words/);
  assert.deepEqual([result.id, result.subject, result.to_recipients, gmail.composes[0].pasted.length], ["r-7000000000000000001", "New subject", ["old-to@example.com"], 0]);
  assert.notEqual(result.message_id, hex("7000"), "Gmail gives a saved draft a new message id");
  assert.deepEqual([gmail.composes.length, gmail.composes[0].closed, gmail.composes[0].sendClicks, gmail.view()], [1, true, 0, "#inbox"]);
  // New text replaces everything but the quoted mail; given recipients replace the row, the others are kept.
  ({ box, gmail, call } = fresh());
  result = ok("update_draft", await call("update_draft", { draft_id: "r-7000000000000000001", body: "New text", to: ["new-to@example.com", "second@example.com"], bcc: ["new-bcc@example.com"], attachments: [{ filename: "new.txt", content: "QUJD" }] }));
  now = current(box);
  assert.deepEqual([now.subject, emails(now.to), emails(now.cc), emails(now.bcc), now.attachments.map(file => file.filename)], ["Old subject", ["new-to@example.com", "second@example.com"], ["old-cc@example.com"], ["new-bcc@example.com"], ["new.txt"]]);
  assert.equal(now.html, "<div dir=\"ltr\"><div>New text</div><br><div dir=\"ltr\"><div class=\"gmail_quote\">On a day, somebody wrote: quoted words</div></div></div>");
  // html_body alone replaces the text too; the draft's message id is accepted in place of its draft id.
  ({ box, gmail, call } = fresh());
  ok("update_draft", await call("update_draft", { draft_id: hex("7000"), html_body: "<h1>Title</h1>" }));
  assert.deepEqual([gmail.composes[0].pasted[0].html, current(box).attachments], ["<h1>Title</h1>", []]);
  assert.match(current(box).html, /^<div dir="ltr"><div>Title<\/div><br><div dir="ltr"><div class="gmail_quote">/);
});

test("update_draft reports the draft only as saved after its changes, never the version from before", async () => {
  // Only the files are taken away: the version from before still has the same recipients, subject and text.
  let { box, gmail, call } = seeded({ saveDelay: 1500 });
  storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"], subject: "Same", text: "Same text", attachments: ["old.txt"] });
  let result = ok("update_draft", await call("update_draft", { draft_id: "r7000000000000000001" }));
  let [now] = draftsOf(box);
  assert.deepEqual([now.attachments, result.message_id, result.message_id === hex("7000")], [[], hex(now.decimal), false]);
  assert.ok(gmail.log.indexOf("save:1") >= 0 && gmail.log.indexOf("save:1") < gmail.log.indexOf("save-close:1"));
  // A file replaced by one of the same name, and text replaced by its own beginning, look the same or less: only
  // the newer version counts.
  ({ box, gmail, call } = seeded({ saveDelay: 1500 }));
  storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"], subject: "Same", text: "Old text that goes on", attachments: ["same.txt"] });
  result = ok("update_draft", await call("update_draft", { draft_id: "r7000000000000000001", body: "Old text", attachments: [{ filename: "same.txt", content: "QUJD" }] }));
  [now] = draftsOf(box);
  assert.deepEqual([now.html, now.attachments.map(file => file.filename), result.message_id, gmail.composes[0].uploaded], ["<div dir=\"ltr\"><div>Old text</div></div>", ["same.txt"], hex(now.decimal), [{ name: "same.txt", type: "application/octet-stream", size: 3 }]]);
  assert.notEqual(result.message_id, hex("7000"));
  // When Gmail never stores the change, the old version is not passed off as the result.
  ({ box, gmail, call } = seeded({ saves: false }));
  storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"], subject: "Same", text: "Same text", attachments: ["old.txt"] });
  failed("update_draft", await call("update_draft", { draft_id: "r7000000000000000001" }), "outcome_unknown", /did not show it with this content/);
  // An update that changes nothing has nothing to wait for.
  ({ box, gmail, call } = seeded());
  storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"], subject: "Same", text: "Same text" });
  result = ok("update_draft", await call("update_draft", { draft_id: "r7000000000000000001" }));
  assert.equal(result.message_id, hex("7000"));
});

test("update_draft takes the inline images out of text that is kept, as it takes out the draft's files", async () => {
  const { box, gmail, call } = seeded();
  storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"], subject: "Pictures", text: "Before  after", attachments: ["image.png", "image.png", "old.txt"],
    nodes: () => [new Text("Before "), h("img", { src: "blob:https://mail.google.com/1", "data-surl": "cid:ii_old" }), new Text(" after"), h("div", { class: "gmail_quote" }, "quoted ", h("img", { src: "blob:https://mail.google.com/2", "data-surl": "cid:ii_quoted" }))] });
  ok("update_draft", await call("update_draft", { draft_id: "r7000000000000000001", subject: "No pictures" }));
  const [now] = draftsOf(box);
  // The text and the quoted mail (with its own picture) stay; the draft's own inline image and file are gone.
  assert.equal(now.html, "<div dir=\"ltr\"><div dir=\"ltr\">Before  after<div class=\"gmail_quote\">quoted <img src=\"blob:https://mail.google.com/2\" data-surl=\"cid:ii_quoted\"></div></div></div>");
  assert.deepEqual([now.subject, gmail.composes[0].pasted], ["No pictures", []]);
});

test("update_draft uses a window the tab already has open on the draft, and refuses what is not an editable draft", async () => {
  const { box, gmail, call } = seeded();
  const { stored, thread: home } = storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"], subject: "Open already" });
  const open = gmail.openCompose({ draft: stored, thread: home });
  ok("update_draft", await call("update_draft", { draft_id: "r7000000000000000001", subject: "Changed" }));
  assert.deepEqual([gmail.composes.length, open.closed, draftsOf(box).find(m => m.sync_id === stored.sync_id).subject, gmail.hashes], [1, true, "Changed", []]);
  const trashed = storedDraft(box, { decimal: 7100, reference: "r7100000000000000001", labels: ["^all", "^r", "^k"] });
  failed("update_draft", await call("update_draft", { draft_id: "r7100000000000000001", subject: "x" }), "not_found", /is in Trash/);
  failed("update_draft", await call("update_draft", { draft_id: hex("1002"), subject: "x" }), "not_found", /not a draft/);
  failed("update_draft", await call("update_draft", { draft_id: "r-555", subject: "x" }), "not_found", /no draft with id r-555/);
  failed("send_message", await call("send_message", { draft_id: hex("1001") }), "not_found", /not a draft/);
  failed("send_message", await call("send_message", { draft_id: "r7100000000000000001" }), "not_found", /is in Trash/);
  assert.equal(gmail.composes.length, 1);
  assert.deepEqual(trashed.stored.labels, ["^all", "^r", "^k"]);
});

test("a save that Gmail's servers never show is reported as outcome_unknown, and a failed edit says the draft may be partly changed", async () => {
  let { box, gmail, call } = seeded({ saves: false });
  failed("create_draft", await call("create_draft", { to: ["a@example.com"], subject: "Hello", body: "text" }), "outcome_unknown", /did not show it with this content.*get_draft/s);
  assert.deepEqual(gmail.log, ["save-close:1"], "the window is closed once and nothing is discarded or retried");
  ({ box, gmail, call } = seeded({ pasteHandled: false }));
  storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"], subject: "Old" });
  failed("update_draft", await call("update_draft", { draft_id: "r7000000000000000001", subject: "New", body: "text" }), "site_error", /did not take the message text.*may have been left partly changed.*get_draft/s);
  // The existing draft is never discarded: its window is closed as it is.
  assert.deepEqual([gmail.log.filter(entry => entry.startsWith("discard")), gmail.composes[0].closed, draftsOf(box).length], [[], true, 1]);
});

test("send_message writes a new message, presses Send once and returns the message Gmail's servers show as sent", async () => {
  const { box, gmail, call } = seeded({ signatures: ["Olive, Example Corp"], signatureInserted: true });
  const result = ok("send_message", await call("send_message", { to: ["ann@example.com"], cc: ["bob@example.com"], subject: "Hello", body: "Message text", attachments: [{ filename: "a.txt", mime_type: "text/plain", content: "QUJD" }] }));
  const compose = gmail.composes[0];
  const [sent] = sentBy(box, gmail);
  assert.deepEqual([compose.sendClicks, compose.closed, emails(sent.to), emails(sent.cc), sent.subject, sent.attachments.map(file => file.filename)], [1, true, ["ann@example.com"], ["bob@example.com"], "Hello", ["a.txt"]]);
  // include_signature defaults to false: the signature Gmail put into the new window is taken out before sending.
  assert.equal(sent.html, "<div dir=\"ltr\"><div>Message text</div></div>");
  assert.deepEqual({ id: result.id, thread_id: result.thread_id, to: result.to_recipients, cc: result.cc_recipients, labels: result.label_ids, subject: result.subject }, { id: hex(sent.decimal), thread_id: hex(box.threads.get(compose.threadRef).decimal), to: ["ann@example.com"], cc: ["bob@example.com"], labels: ["SENT"], subject: "Hello" });
  assert.match(result.view_url, /#all\//);
  assert.equal(Object.hasOwn(result, "signature_included"), false);
  assert.deepEqual([draftsOf(box).length, gmail.view(), gmail.nativeConfirms], [0, "#inbox", []]);
});

test("include_signature keeps the signature Gmail inserted, inserts one from Gmail's menu, or reports that there is none", async () => {
  let { box, gmail, call } = seeded({ signatures: ["Olive, Example Corp"], signatureInserted: true });
  let result = ok("send_message", await call("send_message", { to: ["ann@example.com"], subject: "Hello", body: "Message text", include_signature: true }));
  assert.equal(result.signature_included, true);
  assert.match(sentBy(box, gmail)[0].html, /<div>Message text<\/div><br><span class="gmail_signature_prefix">-- <\/span><div class="gmail_signature" data-smartmail="gmail_signature">Olive, Example Corp<\/div>/);
  ({ box, gmail, call } = seeded({ signatures: ["First signature", "Second signature"] }));
  result = ok("reply", await call("reply", { message_id: hex("1002"), body: "Reply text", include_signature: true }));
  assert.equal(result.signature_included, true);
  assert.match(sentBy(box, gmail)[0].html, /<div>Reply text<\/div><br>.*<div class="gmail_signature" data-smartmail="gmail_signature">First signature<\/div>/);
  ({ box, gmail, call } = seeded());
  result = ok("forward", await call("forward", { message_id: hex("1002"), to: ["ann@example.com"], include_signature: true }));
  assert.equal(result.signature_included, false);
  assert.doesNotMatch(sentBy(box, gmail)[0].html, /gmail_signature/);
  assert.equal(gmail.popups.querySelectorAll("[role=\"menu\"]").length, 0, "the signature menu is closed again");
});

test("send_message with draft_id sends that draft as it is and ignores every other field", async () => {
  const { box, gmail, call } = seeded({ signatures: ["Sig"] });
  storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["kept@example.com"], bcc: ["hidden@example.com"], subject: "Stored subject", text: "Stored text", attachments: ["kept.pdf"] });
  const result = ok("send_message", await call("send_message", { draft_id: "r7000000000000000001", to: ["ignored@example.com"], subject: "Ignored", body: "Ignored", include_signature: true, attachments: [{ content: "QUJD" }] }));
  const compose = gmail.composes[0];
  const [sent] = sentBy(box, gmail);
  assert.deepEqual([compose.sendClicks, compose.pasted, compose.uploaded, emails(sent.to), emails(sent.bcc), sent.subject, sent.attachments.map(file => file.filename)], [1, [], undefined, ["kept@example.com"], ["hidden@example.com"], "Stored subject", ["kept.pdf"]]);
  assert.match(sent.html, /Stored text/);
  assert.deepEqual([result.to_recipients, result.bcc_recipients, result.subject, result.label_ids, Object.hasOwn(result, "signature_included")], [["kept@example.com"], ["hidden@example.com"], "Stored subject", ["SENT"], false]);
  // A draft Gmail would only send after a question, or that nobody would receive, is not sent at all.
  storedDraft(box, { decimal: 7100, reference: "r7100000000000000001", to: ["a@example.com"], subject: "", text: "" });
  failed("send_message", await call("send_message", { draft_id: "r7100000000000000001" }), "invalid_input", /neither a subject nor text.*Nothing was sent/s);
  storedDraft(box, { decimal: 7200, reference: "r7200000000000000001", subject: "Nobody" });
  failed("send_message", await call("send_message", { draft_id: "r7200000000000000001" }), "invalid_input", /no recipient.*Nothing was sent/s);
  assert.deepEqual([gmail.composes[1].sendClicks, gmail.composes[2].sendClicks, sentBy(box, gmail).length, draftsOf(box).length], [0, 0, 1, 2]);
  assert.deepEqual(gmail.log.filter(entry => entry.startsWith("discard")), [], "an existing draft is never discarded");
});

test("a question Gmail asks when Send is pressed is answered Cancel; nothing is sent, and that is said only when it is certain", async () => {
  // Gmail asks through window.confirm, which would hold the page: the tools answer it themselves, with Cancel.
  const asking = function (compose) { compose.sendClicks++; this.log.push("send:" + compose.id); if (this.window.confirm("It seems like you have forgotten to attach a file. Send anyway?")) this.deliver(compose); };
  let { box, gmail, call } = seeded();
  gmail.send = asking;
  failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "see attached" }), "site_error", /did not send.*When Send was pressed it asked.*forgotten to attach a file.*answered Cancel; the message is still a draft\. Nothing was sent.*discarded/s);
  assert.deepEqual([gmail.composes[0].sendClicks, sentBy(box, gmail).length, draftsOf(box).length, gmail.nativeConfirms], [1, 0, 0, []]);
  // The page's own confirm and alert are back in place afterwards.
  assert.equal(gmail.window.confirm("still Gmail's"), true);
  gmail.window.alert("still Gmail's");
  assert.deepEqual(gmail.nativeConfirms, ["still Gmail's", "still Gmail's"]);
  // Without that certainty the outcome is unknown and the box is left alone. A dialog that comes up after the press
  // is not known to belong to this send: none of its buttons is pressed, whether it offers a Cancel ...
  ({ box, gmail, call } = seeded({ sendDialog: { text: "Some recipients are outside your organization. Send anyway?", buttons: ["Cancel", "Send anyway"] } }));
  storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["a@example.com"], subject: "Stored" });
  let result = failed("send_message", await call("send_message", { draft_id: "r7000000000000000001" }), "outcome_unknown", /Send was pressed once and Gmail then said: "Some recipients are outside your organization.*could not be established.*Do not send it again blindly/s);
  assert.doesNotMatch(result.error_message, /Nothing was sent|discarded/);
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.composes[0].closed, gmail.log.filter(entry => /^(dialog|discard|save-close)/.test(entry)), sentBy(box, gmail).length, draftsOf(box).length], [1, false, [], 0, 1]);
  // ... or not, ...
  ({ box, gmail, call } = seeded({ sendDialog: { text: "Error: an address was not recognized.", buttons: ["OK"] } }));
  result = failed("reply", await call("reply", { message_id: hex("1002"), body: "Hello" }), "outcome_unknown", /Gmail then said: "Error: an address was not recognized\.OK"/);
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.composes[0].closed, gmail.log.filter(entry => /^(dialog|discard)/.test(entry)), sentBy(box, gmail).length], [1, false, [], 0]);
  // ... a question asked later than the press itself (answered Cancel all the same, but whose question was it?), ...
  ({ box, gmail, call } = seeded());
  gmail.send = function (compose) { compose.sendClicks++; this.later(300, () => { if (this.window.confirm("Leave this page?")) this.deliver(compose); }); };
  result = failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }), "outcome_unknown", /Gmail then said: "Leave this page\?"/);
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.composes[0].closed, gmail.log.filter(entry => entry.startsWith("discard")), gmail.nativeConfirms], [1, false, [], []]);
  // ... a notice that asked nothing, ...
  ({ box, gmail, call } = seeded());
  gmail.send = function (compose) { compose.sendClicks++; this.window.alert("Your message is being checked."); };
  result = failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }), "outcome_unknown", /Gmail then said: "Your message is being checked\."/);
  assert.deepEqual([gmail.composes[0].closed, gmail.log.filter(entry => entry.startsWith("discard")), gmail.nativeConfirms], [false, [], []]);
  // ... the press's own question answered Cancel while Gmail's servers cannot be read, ...
  ({ box, gmail, call } = seeded({ on: (event, compose) => { if (event === "send") gmail.knobs.hangsReads = true; } }));
  gmail.send = function (compose) { this.knobs.on("send", compose); asking.call(this, compose); };
  failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "see attached" }), "outcome_unknown", /forgotten to attach a file.*could not be established/s);
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.composes[0].closed], [1, false]);
  // ... and a dialog that came up although Gmail's servers already show the message as sent, which is then a success.
  ({ box, gmail, call } = seeded());
  gmail.send = function (compose) { compose.sendClicks++; this.save(compose); compose.stored.labels = ["^all", "^f"]; this.dialog("Add these people to your contacts?", ["Cancel", "OK"]); };
  ok("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }));
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.log.filter(entry => entry.startsWith("discard"))], [1, []]);
});

test("Send is pressed exactly once: an unconfirmed send is outcome_unknown and nothing is discarded or retried", async () => {
  for (const knobs of [{ sendWorks: false }, { sendIgnored: true }]) {
    const { box, gmail, call } = seeded(knobs);
    for (const [name, input] of [["send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }], ["reply", { message_id: hex("1002"), body: "text" }], ["forward", { message_id: hex("1002"), to: ["a@example.com"] }]]) {
      gmail.log.length = 0;
      const result = failed(name, await call(name, input), "outcome_unknown", /Send was pressed once.*Do not send it again blindly.*in:sent.*get_draft r/s);
      assert.doesNotMatch(result.error_message, /discarded|Nothing was sent/);
      const compose = gmail.composes.at(-1);
      assert.deepEqual([compose.sendClicks, gmail.log.filter(entry => entry.startsWith("send:")).length, gmail.log.filter(entry => entry.startsWith("discard")).length], [1, 1, 0], name);
    }
    assert.equal(sentBy(box, gmail).length, 0);
  }
  // A send that Gmail's servers show a little later is confirmed by waiting, still with a single press.
  const { box, gmail, call } = seeded({ sendDelay: 6000 });
  ok("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }));
  assert.deepEqual([gmail.composes[0].sendClicks, sentBy(box, gmail).length], [1, 1]);
});

test("Send is not pressed with a dialog in the way or too little time left, and a failure after the press is outcome_unknown", async () => {
  // A dialog Gmail already shows would be taken for its answer to the send.
  let { box, gmail, call } = seeded();
  gmail.dialog("Your storage is almost full.", ["OK"]);
  failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }), "site_error", /showing a dialog \("Your storage is almost full\.OK"\).*Nothing was sent.*discarded/s);
  assert.deepEqual([gmail.composes[0].sendClicks, sentBy(box, gmail).length, draftsOf(box).length], [0, 0, 0]);
  // Slow uploads used up the call's time: with less than 8 seconds left to see the result, Send is not pressed.
  ({ box, gmail, call } = seeded({ uploadDelay: 22000 }));
  failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", html_body: "<img src=\"cid:att0\">", attachments: [{ inline: true, mime_type: "image/png", content: PNG }, { filename: "big.bin", content: "QUJD" }] }), "site_error", /too little of the call's time was left.*Nothing was sent.*Call again.*discarded/s);
  assert.deepEqual([gmail.composes[0].sendClicks, sentBy(box, gmail).length, draftsOf(box).length], [0, 0, 0]);
  // The page breaking while Send is pressed says nothing about whether the message went.
  ({ box, gmail, call } = seeded());
  gmail.send = function (compose) { compose.sendClicks++; throw new TypeError("page script failed"); };
  const result = failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }), "outcome_unknown", /failed unexpectedly after Gmail had been asked to go ahead \(page script failed\).*Do not repeat the call blindly/s);
  assert.doesNotMatch(result.error_message, /discarded|Nothing was sent/);
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.composes[0].closed, gmail.log.filter(entry => entry.startsWith("discard"))], [1, false, []]);
  // Before the press the same kind of failure is an ordinary error and the box is discarded.
  ({ box, gmail, call } = seeded());
  const install = gmail.install;
  gmail.install = function (context) { install.call(this, context); context.DataTransfer = class { constructor() { throw new TypeError("no clipboard here"); } }; };
  failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }), "site_error", /Unexpected failure: no clipboard here/);
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.composes[0].closed, gmail.log], [0, true, ["discard:1"]]);
});

test("reply answers one message through Gmail's own Reply or Reply to all and keeps Gmail's recipients unless told otherwise", async () => {
  let { box, gmail, call } = seeded();
  let result = ok("reply", await call("reply", { message_id: hex("1000"), body: "Plain reply\nsecond line" }));
  let [sent] = sentBy(box, gmail);
  // The first message was folded in the conversation: "Expand all" brought it up, and its own menu was used.
  assert.deepEqual([gmail.log.filter(entry => entry.startsWith("menu:")), gmail.composes[0].answers.sync_id, emails(sent.to), emails(sent.cc), sent.subject], [["menu:Reply"], "msg-f:1000", ["sender@example.com"], [], "Re: Quarterly plan"]);
  assert.match(sent.html, /^<div dir="ltr"><div>Plain reply<br>second line<\/div><\/div><br><div class="gmail_quote">.*First <b>body<\/b>/);
  assert.deepEqual([result.thread_id, result.to_recipients, result.label_ids, result.subject, gmail.composes[0].sendClicks, gmail.view()], [hex("1000"), ["sender@example.com"], ["SENT"], "Re: Quarterly plan", 1, "#inbox"]);
  ({ box, gmail, call } = seeded());
  ok("reply", await call("reply", { message_id: hex("1000"), html_body: "<p>To all</p>", reply_all: true }));
  [sent] = sentBy(box, gmail);
  assert.deepEqual([gmail.log.filter(entry => entry.startsWith("menu:")), emails(sent.to), emails(sent.cc)], [["menu:Reply to all"], ["sender@example.com"], ["carol@example.com"]]);
  // to and cc replace Gmail's; bcc is added.
  ({ box, gmail, call } = seeded());
  ok("reply", await call("reply", { message_id: hex("1000"), body: "Redirected", reply_all: true, to: ["other@example.com"], cc: ["second@example.com", "third@example.com"], bcc: ["quiet@example.com"] }));
  [sent] = sentBy(box, gmail);
  assert.deepEqual([emails(sent.to), emails(sent.cc), emails(sent.bcc)], [["other@example.com"], ["second@example.com", "third@example.com"], ["quiet@example.com"]]);
  // The tab showing another conversation: that one's messages are not taken for the conversation asked for, whose
  // folded first message is found once its own view is up.
  ({ box, gmail, call } = seeded());
  gmail.setHash("#all/" + token("f:6000"));
  await new Promise(resolve => gmail.later(1000, resolve));
  assert.equal(gmail.main.querySelectorAll("[data-legacy-message-id]").length, 1);
  ok("reply", await call("reply", { message_id: hex("1000"), body: "From another conversation" }));
  assert.deepEqual([gmail.composes[0].answers.sync_id, sentBy(box, gmail).length, gmail.view()], ["msg-f:1000", 1, "#all/" + token("f:6000")]);
  // A message nobody else is on has no "Reply to all": Reply reaches the same people.
  ({ box, gmail, call } = seeded());
  ok("reply", await call("reply", { message_id: hex("6000"), body: "Just you", reply_all: true }));
  assert.deepEqual([gmail.log.filter(entry => entry.startsWith("menu:")), emails(sentBy(box, gmail)[0].to)], [["menu:Reply"], ["sender@example.com"]]);
  assert.equal(gmail.log.includes("menu:Delete") || gmail.log.includes("menu:Report spam"), false);
});

test("a conversation view that does not offer what is needed stops the call with nothing sent", async () => {
  // Another interface language: the controls are not found by their English names.
  let { box, gmail, call } = seeded({ english: false });
  failed("reply", await call("reply", { message_id: hex("1002"), body: "x" }), "site_error", /did not show message .* with its reply controls.*English interface.*Nothing was sent/s);
  failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "x" }), "wrong_page", /Compose button.*English interface/s);
  assert.deepEqual([gmail.composes.length, sentBy(box, gmail).length], [0, 0]);
  ({ box, gmail, call } = seeded({ offersReply: false }));
  failed("reply", await call("reply", { message_id: hex("6000"), body: "x" }), "site_error", /did not offer Reply/);
  assert.deepEqual([gmail.composes.length, gmail.popups.querySelectorAll("ul[role=\"menu\"]").length], [0, 0]);
  ({ box, gmail, call } = seeded({ opensCompose: false }));
  failed("forward", await call("forward", { message_id: hex("1002"), to: ["a@example.com"] }), "site_error", /did not open a compose box/);
  // A box that answers another message than the one named is discarded, not written into.
  ({ box, gmail, call } = seeded({ answersOther: true }));
  failed("reply", await call("reply", { message_id: hex("1002"), body: "x" }), "site_error", /does not answer message.*discarded.*Nothing was sent/s);
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.composes[0].pasted, gmail.composes[0].closed, sentBy(box, gmail).length], [0, [], true, 0]);
  ({ box, gmail, call } = seeded({ composeButton: false }));
  failed("create_draft", await call("create_draft", { subject: "x" }), "wrong_page", /Compose button/);
});

test("forward sends Gmail's own forward with the comment above the forwarded message and the original's attachments", async () => {
  let { box, gmail, call } = seeded();
  const result = ok("forward", await call("forward", { message_id: hex("1000"), to: ["ann@example.com"], cc: ["bob@example.com"], forward_text: "FYI, see below", attachments: [{ filename: "extra.txt", content: "QUJD" }] }));
  const [sent] = sentBy(box, gmail);
  assert.deepEqual([gmail.log.filter(entry => entry.startsWith("menu:")), emails(sent.to), emails(sent.cc), sent.subject, sent.attachments.map(file => file.filename)], [["menu:Forward"], ["ann@example.com"], ["bob@example.com"], "Fwd: Quarterly plan", ["plan.pdf", "extra.txt"]]);
  assert.equal(sent.html, "<div dir=\"ltr\"><div>FYI, see below</div><br><div class=\"gmail_quote gmail_quote_container\"><div class=\"gmail_attr\">---------- Forwarded message ---------</div>First body</div></div>");
  assert.deepEqual([result.original_message_id, result.thread_id, result.subject, result.to_recipients, gmail.composes[0].sendClicks], [hex("1000"), hex("1000"), "Fwd: Quarterly plan", ["ann@example.com"], 1]);
  // Without a comment the forwarded message is sent as Gmail built it; a recipient only in bcc is enough.
  ({ box, gmail, call } = seeded());
  ok("forward", await call("forward", { message_id: hex("1002"), bcc: ["quiet@example.com"] }));
  assert.deepEqual([emails(sentBy(box, gmail)[0].to), emails(sentBy(box, gmail)[0].bcc), gmail.composes[0].pasted], [[], ["quiet@example.com"], []]);
  assert.match(sentBy(box, gmail)[0].html, /Forwarded message/);
  ({ box, gmail, call } = seeded());
  ok("forward", await call("forward", { message_id: hex("1002"), to: ["ann@example.com"], html_body: "<p>Rich <b>comment</b></p>", forward_text: "plain" }));
  assert.match(sentBy(box, gmail)[0].html, /^<div dir="ltr"><div>Rich comment<\/div><br><div class="gmail_quote gmail_quote_container">/);
});

test("send_message threads a new message into a conversation without sending its recipients the earlier mail", async () => {
  let { box, gmail, call } = seeded();
  let result = ok("send_message", await call("send_message", { to: ["ann@example.com"], body: "Into the thread", reply_thread_id: hex("1000") }));
  let [sent] = sentBy(box, gmail);
  // The latest message that is not a draft is the one answered; Gmail's subject is kept, the recipients are the
  // caller's in every row, and the quoted original Gmail folds into a reply is taken out before sending.
  assert.deepEqual([gmail.composes[0].answers.sync_id, emails(sent.to), emails(sent.cc), emails(sent.bcc), sent.subject, result.thread_id], ["msg-f:1002", ["ann@example.com"], [], [], "Re: Quarterly plan", hex("1000")]);
  assert.equal(sent.html, "<div dir=\"ltr\"><div>Into the thread</div></div>");
  // reply, by contrast, keeps the quote.
  ({ box, gmail, call } = seeded());
  ok("reply", await call("reply", { message_id: hex("1002"), body: "With the quote" }));
  assert.match(sentBy(box, gmail)[0].html, /With the quote.*gmail_quote.*Latest/s);
  ({ box, gmail, call } = seeded());
  result = ok("send_message", await call("send_message", { to: ["ann@example.com"], cc: ["bob@example.com"], subject: "A new subject", html_body: "<p>Hi</p>", reply_to_message_id: hex("1000"), reply_thread_id: hex("1000") }));
  [sent] = sentBy(box, gmail);
  assert.deepEqual([gmail.composes[0].answers.sync_id, sent.subject, result.subject, emails(sent.cc), /gmail_quote|First/.test(sent.html)], ["msg-f:1000", "A new subject", "A new subject", ["bob@example.com"], false]);
  // A reply box that will not give up the quote is not sent from.
  ({ box, gmail, call } = seeded({ unfoldsQuote: false }));
  failed("send_message", await call("send_message", { to: ["ann@example.com"], body: "Into the thread", reply_thread_id: hex("1000") }), "site_error", /did not give up the quoted original.*discarded/s);
  assert.deepEqual([gmail.composes[0].sendClicks, sentBy(box, gmail).length, draftsOf(box).length], [0, 0, 0]);
});

test("Send is pressed only while the recipient rows still hold what they held when they were set", async () => {
  // Something adds a recipient after the rows were set (here: while the text is pasted).
  let { box, gmail, call } = seeded({ on: (event, compose) => { if (event === "paste") compose.addChip("to", "intruder@example.com"); } });
  for (const [name, input] of [["send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }], ["reply", { message_id: hex("1002"), body: "text" }], ["forward", { message_id: hex("1002"), to: ["a@example.com"], forward_text: "text" }]]) {
    failed(name, await call(name, input), "site_error", /recipients in Gmail's compose box changed while the message was being prepared\. Nothing was sent.*discarded/s);
    assert.deepEqual([gmail.composes.at(-1).sendClicks, sentBy(box, gmail).length], [0, 0], name);
  }
  // The same while the other rows are still being set: a row counts as what the call gave it, or as what Gmail
  // had in it when the box opened, never as whatever it holds once all rows are done.
  ({ box, gmail, call } = seeded({ on: (event, compose, kind) => { if (event === "recipients" && kind === "cc") compose.addChip("to", "intruder@example.com"); } }));
  for (const [name, input] of [["send_message", { to: ["a@example.com"], cc: ["b@example.com"], subject: "Hello", body: "text" }], ["reply", { message_id: hex("1002"), cc: ["b@example.com"], body: "text" }], ["forward", { message_id: hex("1002"), cc: ["b@example.com"] }]]) {
    failed(name, await call(name, input), "site_error", /recipient row of Gmail's compose box changed while the others were being set.*discarded/s);
    assert.deepEqual([gmail.composes.at(-1).sendClicks, gmail.composes.at(-1).pasted, sentBy(box, gmail).length], [0, [], 0], name);
  }
  // A draft is sent as Gmail's servers hold it: a window on it that shows other recipients (unsaved changes) is not sent from.
  ({ box, gmail, call } = seeded());
  const { stored, thread: home } = storedDraft(box, { decimal: 7000, reference: "r7000000000000000001", to: ["kept@example.com"], subject: "Stored" });
  const open = gmail.openCompose({ draft: stored, thread: home });
  open.addChip("to", "unsaved@example.com");
  failed("send_message", await call("send_message", { draft_id: "r7000000000000000001" }), "site_error", /shows other recipients than the stored draft.*Nothing was sent/s);
  assert.deepEqual([open.sendClicks, sentBy(box, gmail).length, draftsOf(box).length], [0, 0, 1]);
  // A forward or new message has exactly the rows asked for: an empty row stays empty.
  ({ box, gmail, call } = seeded());
  ok("forward", await call("forward", { message_id: hex("1000"), cc: ["only-cc@example.com"] }));
  assert.deepEqual([emails(sentBy(box, gmail)[0].to), emails(sentBy(box, gmail)[0].cc), emails(sentBy(box, gmail)[0].bcc)], [[], ["only-cc@example.com"], []]);
});

test("a canceled call stops before sending, or reports an unknown outcome once Send was pressed; reads never outlast the call's time", async () => {
  // Canceled before it began: nothing is opened.
  let { box, gmail, call } = seeded();
  failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }, { signal: AbortSignal.abort() }), "canceled", /canceled before Gmail was asked to send/);
  assert.deepEqual([gmail.composes.length, gmail.log, box.requests.length], [0, [], 0]);
  // Canceled while an attachment uploads: Send is never pressed and the box this call opened is discarded.
  for (const [name, input] of [["send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }], ["reply", { message_id: hex("1002"), body: "text" }], ["forward", { message_id: hex("1002"), to: ["a@example.com"] }], ["create_draft", { subject: "Hello" }]]) {
    const controller = new AbortController();
    ({ box, gmail, call } = seeded({ on: event => { if (event === "upload") controller.abort(); } }));
    failed(name, await call(name, { ...input, attachments: [{ content: "QUJD" }] }, { signal: controller.signal }), "canceled", /canceled before.*discarded/s);
    assert.deepEqual([gmail.composes[0].sendClicks, gmail.composes[0].closed, gmail.log.at(-1), sentBy(box, gmail).length, draftsOf(box).length], [0, true, "discard:1", 0, 0], name);
  }
  // Canceled while the message to answer is being looked up: the conversation is never opened, although the
  // lookup itself came back.
  for (const count of [1, 2, 3]) {
    const during = new AbortController();
    let requests = 0;
    ({ box, gmail, call } = seeded({ on: event => { if (event === "request" && ++requests === count) during.abort(); } }));
    failed("reply", await call("reply", { message_id: hex("1002"), body: "text" }, { signal: during.signal }), "canceled");
    assert.deepEqual([requests >= count, gmail.composes.length, gmail.hashes, box.message(hex("1002")).message.labels.includes("^u")], [true, 0, [], true], "canceled at request " + count);
  }
  // A cancel also ends a wait for an answer that never comes, at once.
  const waiting = new AbortController();
  ({ box, gmail, call } = seeded({ hangsReads: true }));
  gmail.later(2000, () => waiting.abort());
  const before = gmail.clock.now;
  failed("reply", await call("reply", { message_id: hex("1002"), body: "text" }, { signal: waiting.signal }), "canceled");
  assert.ok(gmail.clock.now - before < 5000, "the call did not wait out its budget");
  // Canceled after Send was pressed: nothing is tidied away and the outcome is unknown.
  const controller = new AbortController();
  ({ box, gmail, call } = seeded({ sendDelay: 5000, on: event => { if (event === "send") controller.abort(); } }));
  const result = failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }, { signal: controller.signal }), "outcome_unknown", /canceled after Gmail had been asked to go ahead/);
  assert.doesNotMatch(result.error_message, /discarded|Nothing was sent/);
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.log.filter(entry => entry.startsWith("discard"))], [1, []]);
  // Gmail not answering while ids are resolved uses up the call's time, not more: nothing is opened.
  ({ box, gmail, call } = seeded({ hangsReads: true }));
  const started = gmail.clock.now;
  failed("reply", await call("reply", { message_id: hex("1002"), body: "text" }), "site_error", /did not answer within the time this call has\. Nothing was sent or changed/);
  assert.deepEqual([gmail.composes.length, gmail.hashes, gmail.clock.now - started <= 51000], [0, [], true]);
  // Gmail not answering after Send was pressed: the wait for the result ends with the call's time, outcome unknown.
  ({ box, gmail, call } = seeded({ on: event => { if (event === "send") gmail.knobs.hangsReads = true; } }));
  const pressed = gmail.clock.now;
  failed("send_message", await call("send_message", { to: ["a@example.com"], subject: "Hello", body: "text" }), "outcome_unknown", /Send was pressed once/);
  assert.deepEqual([gmail.composes[0].sendClicks, gmail.clock.now - pressed <= 51000], [1, true]);
});

test("only one compose or filter call runs in a tab at a time", async () => {
  const { box, gmail, call } = seeded();
  const first = call("create_draft", { subject: "First", body: "text" });
  const second = await call("send_message", { to: ["a@example.com"], subject: "Second", body: "text" });
  failed("send_message", second, "site_error", /Another compose or filter tool call is still running.*did nothing/s);
  ok("create_draft", await first);
  assert.deepEqual([gmail.composes.length, sentBy(box, gmail).length], [1, 0]);
  ok("send_message", await call("send_message", { to: ["a@example.com"], subject: "Third", body: "text" }));
  assert.equal(sentBy(box, gmail).length, 1);
});

