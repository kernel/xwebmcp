import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { librarySource, uiLibrarySource } from "./google-gmail-page.mjs";

// lib/google-gmail-ui.js is plain page JavaScript that builds on lib/google-gmail.js; evaluate both once and hand
// back the pieces that need no page.
const NAMES = ["gmuAddresses", "gmuAttachments", "gmuContent", "gmuFilterPlan", "gmuLetters", "gmuHolds", "gmuToken", "gmuUntil", "gmuRead", "gmuCall", "gmuRun", "gmuRestore", "GMU_ATTACHMENT_LIMIT", "GMU_BUDGET_MS", "gmViewUrl"];
const load = (page = {}) => runInNewContext(`${librarySource}\n${uiLibrarySource}\n({ ${NAMES.join(", ")} })`, {
  location: { origin: "https://mail.google.com", hash: "#inbox" }, document: { scripts: [] }, window: {}, crypto: globalThis.crypto, btoa, atob, TextEncoder, JSON, BigInt, setTimeout, clearTimeout, ...page
});
const lib = load();
const plain = value => JSON.parse(JSON.stringify(value));
const stops = (fn, kind, pattern) => assert.throws(fn, error => error.kind === kind && (!pattern || pattern.test(error.message)), `expected ${kind}`);
const base64Of = bytes => Buffer.alloc(bytes, 65).toString("base64");

test("recipient lists take plain addresses only and drop repeats without regard to case", () => {
  assert.deepEqual(plain(lib.gmuAddresses({}, "to")), []);
  assert.deepEqual(plain(lib.gmuAddresses({ to: ["Ann@Example.com", "bob@example.co.uk", "ann@example.com", "o'neil+tag@sub.example.com"] }, "to")), ["Ann@Example.com", "bob@example.co.uk", "o'neil+tag@sub.example.com"]);
  for (const bad of ["a@example.com", ["Ann <ann@example.com>"], ["ann@example"], ["ann example@example.com"], ["ann@example.com, bob@example.com"], ["ann@exa mple.com"], ["@example.com"], ["ann@"], [""], [null], ["a@-example.com"], new Array(101).fill("a@example.com"), ["a".repeat(250) + "@example.com"]]) {
    stops(() => lib.gmuAddresses({ cc: bad }, "cc"), "invalid_input", /cc must be a list of at most 100 plain email addresses.*"Name <address>" form is not supported/);
  }
});

test("attachments are decoded up front and their combined decoded size is capped under the 1 MiB call limit", () => {
  assert.equal(lib.GMU_ATTACHMENT_LIMIT, 700000);
  // The cap leaves room for the rest of the call: base64 of the cap plus the envelope stays under 1 MiB.
  assert.ok(Math.ceil(lib.GMU_ATTACHMENT_LIMIT / 3) * 4 < 1024 * 1024 - 100000);
  assert.deepEqual(plain(lib.gmuAttachments({})), []);
  const [file, urlSafe, bare] = lib.gmuAttachments({ attachments: [{ filename: "héllo wörld.txt", mime_type: "Text/Plain", content: "aGVsbG8=" }, { content: "-_-_", inline: false }, { content: "aGk" }] });
  assert.deepEqual([file.filename, file.mime_type, file.inline, Buffer.from(file.bytes).toString(), file.base64], ["héllo wörld.txt", "text/plain", false, "hello", "aGVsbG8="]);
  // URL-safe base64 and missing padding are accepted; the defaults are those of the official tool.
  assert.deepEqual([urlSafe.filename, urlSafe.mime_type, [...urlSafe.bytes], urlSafe.base64], ["attachment", "application/octet-stream", [251, 255, 191], "+/+/"]);
  assert.deepEqual([Buffer.from(bare.bytes).toString(), bare.base64], ["hi", "aGk="]);
  assert.equal(lib.gmuAttachments({ attachments: [{ content: base64Of(700000) }] })[0].bytes.length, 700000);
  assert.equal(lib.gmuAttachments({ attachments: [{ content: base64Of(350000) }, { content: base64Of(350000) }] }).length, 2);
  stops(() => lib.gmuAttachments({ attachments: [{ content: base64Of(700001) }] }), "invalid_input", /attachments decode to 700001 bytes in total, more than the 700000 bytes.*limited to 1 MiB.*Upload larger files to Google Drive and put the Drive link in the message text/);
  stops(() => lib.gmuAttachments({ attachments: [{ content: base64Of(350000) }, { content: base64Of(350001) }] }), "invalid_input", /700001 bytes in total/);
  for (const [bad, pattern] of [
    ["text", /list of at most 20/], [new Array(21).fill({ content: "QUJD" }), /at most 20/], [[null], /attachments\[0\] must be an object/], [[{ content: "QUJD" }, []], /attachments\[1\] must be an object/], [[{ content: "QUJD", id: "x" }], /must be an object with content/],
    [[{}], /attachments\[0\]\.content must be the file's bytes/], [[{ content: "" }], /content must be/], [[{ content: 7 }], /content must be/], [[{ content: "QUJD QUJD" }], /content must be/], [[{ content: "QUJD=QUJD" }], /content must be/], [[{ content: "QUJDR" }], /not valid base64/],
    [[{ content: "QUJD", filename: "" }], /filename must be/], [[{ content: "QUJD", filename: "a/b.txt" }], /without slashes/], [[{ content: "QUJD", filename: "a\\b.txt" }], /without slashes/], [[{ content: "QUJD", filename: "a\nb" }], /control characters/], [[{ content: "QUJD", filename: "x".repeat(256) }], /1 to 255/],
    [[{ content: "QUJD", mime_type: "text" }], /IANA media type/], [[{ content: "QUJD", mime_type: "text/plain; charset=utf-8" }], /IANA media type/], [[{ content: "QUJD", inline: 1 }], /inline must be true or false/],
    [[{ content: "QUJD", inline: true }], /inline, which Gmail's editor only takes for image\/png/], [[{ content: "QUJD", inline: true, mime_type: "image/svg+xml" }], /only takes for/]
  ]) stops(() => lib.gmuAttachments({ attachments: bad }), "invalid_input", pattern);
});

test("message content: HTML wins over plain text, inline images become data: URIs and all other images go", () => {
  const files = () => lib.gmuAttachments({ attachments: [{ content: "QUJD", mime_type: "application/pdf" }, { content: "aW1n", mime_type: "image/png", inline: true }, { content: "anBn", mime_type: "image/jpeg", inline: true }] });
  assert.equal(lib.gmuContent("", "", []), null);
  assert.equal(lib.gmuContent("", "   \n", []), null);
  assert.deepEqual(plain(lib.gmuContent("Just text\n", "", [])), { html: null, text: "Just text\n", images: 0 });
  assert.deepEqual(plain(lib.gmuContent("  ", "", [])), { html: null, text: "  ", images: 0 });
  let attachments = files();
  const content = lib.gmuContent("", "<p>A <img src=\"cid:att1\" width=\"10\"> B <img src='CID:ATT2'/> C <img src=cid:att0> D <img src=\"cid:att3\"> E <img src=\"https://example.com/x.png\"> F <img alt=\"no source\"> G <IMG\nSRC=\"cid:att1\"></p>", attachments);
  assert.equal(content.html, "<p>A <img src=\"data:image/png;base64,aW1n\" width=\"10\"> B <img src=\"data:image/jpeg;base64,anBn\"/> C  D  E  F  G <IMG\nsrc=\"data:image/png;base64,aW1n\"></p>");
  // Without plain text the alternative is derived from the HTML; inline images count once each.
  assert.deepEqual([content.text, content.images, attachments.map(file => !!file.shown)], ["A B C D E F G", 2, [false, true, true]]);
  attachments = files();
  assert.deepEqual(plain(lib.gmuContent("Typed alternative", "<b>Bold</b>", attachments)), { html: "<b>Bold</b>", text: "Typed alternative", images: 0 });
  assert.deepEqual(attachments.map(file => !!file.shown), [false, false, false], "inline attachments the HTML does not show stay ordinary files");
  // Plain text never becomes markup.
  assert.deepEqual(plain(lib.gmuContent("<img src=\"cid:att1\"> & <b>", "", files())), { html: null, text: "<img src=\"cid:att1\"> & <b>", images: 0 });
});

test("a filter request becomes the text Gmail's form is given and the boxes it is to tick", () => {
  const plan = lib.gmuFilterPlan({ from: " a@example.com ", to: "Team", subject: " Weekly report ", contain_words: [" alpha ", "beta gamma", "AND"], does_not_contain_words: ["delta", "x y"], has_attachment: true, size: 0, size_comparison: "LARGER" },
    { add_label_ids: ["STARRED", "TRASH", "IMPORTANT", "CATEGORY_FORUMS", "Label_42"], remove_label_ids: ["INBOX", "UNREAD", "SPAM"] });
  assert.deepEqual(plain({ from: plan.from, to: plan.to, subject: plan.subject, has: plan.has, hasnot: plan.hasnot, attach: plan.attach, size: plan.size, larger: plan.larger, label: plan.label, category: plan.category }),
    { from: "a@example.com", to: "Team", subject: "Weekly report", has: "alpha OR \"beta gamma\" OR \"AND\"", hasnot: "delta \"x y\"", attach: true, size: 0, larger: true, label: "^x_42", category: "Forums" });
  assert.deepEqual(plain(plan.checks), ["Star it", "Delete it", "Always mark it as important", "Categorize as:", "Apply the label:", "Skip the Inbox (Archive it)", "Mark as read", "Never send it to Spam"]);
  assert.deepEqual(plain(plan.criteria), { from: "a@example.com", to: "Team", subject: "Weekly report", contain_words: ["alpha", "beta gamma", "AND"], does_not_contain_words: ["delta", "x y"], has_attachment: true, size: 0, size_comparison: "LARGER" });
  const query = lib.gmuFilterPlan({ query: " list:dev.example.com OR subject:(build failed) " }, { remove_label_ids: ["IMPORTANT"] });
  assert.deepEqual(plain([query.has, query.hasnot, query.size, query.checks, query.criteria, query.action]), ["list:dev.example.com OR subject:(build failed)", "", null, ["Never mark it as important"], { query: "list:dev.example.com OR subject:(build failed)" }, { add_label_ids: [], remove_label_ids: ["IMPORTANT"] }]);
  for (const category of ["CATEGORY_PERSONAL", "CATEGORY_SOCIAL", "CATEGORY_UPDATES", "CATEGORY_FORUMS", "CATEGORY_PROMOTIONS"]) {
    assert.equal(lib.gmuFilterPlan({ from: "a" }, { add_label_ids: [category] }).category, { CATEGORY_PERSONAL: "Primary", CATEGORY_SOCIAL: "Social", CATEGORY_UPDATES: "Updates", CATEGORY_FORUMS: "Forums", CATEGORY_PROMOTIONS: "Promotions" }[category]);
  }
  stops(() => lib.gmuFilterPlan({ query: "a", contain_words: ["b"] }, { add_label_ids: ["STARRED"] }), "invalid_input", /cannot be combined/);
  stops(() => lib.gmuFilterPlan({ from: "a" }, { add_label_ids: ["SENT"] }), "invalid_input", /cannot add "SENT"/);
  stops(() => lib.gmuFilterPlan({ from: "a" }, { add_label_ids: ["Label_1", "CATEGORY_SOCIAL", "Label_2"] }), "invalid_input", /at most one user label/);
});

test("a saved message is recognised by its recipients, subject, the start of its text and its exact attachments", () => {
  assert.equal(lib.gmuLetters("Héllo, Wörld! 123 — 日本語 <b>"), "héllowörld123日本語b");
  const message = { to: [{ email: "Ann@Example.com" }, { email: "bob@example.com" }], cc: [], bcc: [{ email: "c@example.com" }], subject: " Hello there ", attachments: [{ filename: "a.txt" }, { filename: "image.png" }],
    html: "<div dir=\"ltr\"><p>Rich&nbsp;<b>text</b> &amp; <a href=\"https://example.com/\">a link</a></p></div><br><div class=\"gmail_quote\">On a day somebody wrote</div>" };
  // The box holds one file and shows one inline image, which Gmail lists as a second attachment; a reply's folded
  // quote follows the box's text in the stored message.
  const state = { to: ["bob@example.com", "ann@example.com"], cc: [], bcc: ["c@example.com"], subject: "Hello there", text: lib.gmuLetters("Rich text & a link"), files: ["a.txt"], inline: 1 };
  assert.equal(lib.gmuHolds(message, state), true);
  for (const change of [{ to: ["ann@example.com"] }, { cc: ["bob@example.com"] }, { bcc: [] }, { subject: "Hello" }, { text: lib.gmuLetters("Rich text and more") }, { text: lib.gmuLetters("text & a link") },
    { files: ["a.txt", "b.txt"] }, { files: [] }, { files: ["a.txt", "a.txt"] }, { inline: 0 }, { inline: 2 }, { files: ["a.txt", "image.png"], inline: 1 }]) assert.equal(lib.gmuHolds(message, { ...state, ...change }), false, JSON.stringify(change));
  assert.equal(lib.gmuHolds(message, { ...state, files: ["a.txt", "image.png"], inline: 0 }), true);
  assert.equal(lib.gmuHolds({ ...message, html: null, subject: null, attachments: [] }, { ...state, subject: "", text: "", files: [], inline: 0 }), true);
});

test("compose tokens are Gmail's own, waits respect the call's time budget, and the view is restored without its compose part", async () => {
  const session = { user_path: "/u/0" };
  // The token of "<thread>+<message>" is built the way gmViewUrl builds a thread's.
  assert.equal("https://mail.google.com/mail/u/0/#all/" + lib.gmuToken(session, "f:12345"), lib.gmViewUrl(session, "thread-f:12345"));
  assert.match(lib.gmuToken(session, "a:r-9000000000000000003+msg-a:r-9000000000000000004"), /^[BCDFGHJKLMNPQRSTVWXZbcdfghjklmnpqrstvwxz]{60,90}$/);
  let probes = 0;
  assert.equal(await lib.gmuUntil({ end: Date.now() + 60000 }, () => { probes++; return probes === 3 ? "found" : null; }, 5000, 1), "found");
  // A wait never outlives the call's budget, however long it was asked to wait: one last look, then null.
  probes = 0;
  assert.equal(await lib.gmuUntil({ end: Date.now() - 1 }, () => { probes++; return null; }, 60000, 1), null);
  assert.equal(probes, 1);
  assert.equal(lib.GMU_BUDGET_MS, 50000);
  const page = { location: { origin: "https://mail.google.com", hash: "#all/XYZ?compose=new" }, window: {} };
  const tab = load(page);
  tab.gmuRestore({ view: "#inbox?compose=AbCd" });
  assert.equal(page.location.hash, "#inbox", "the compose part of the earlier hash is not put back: it could name a window that has closed");
  page.location.hash = "#inbox?compose=new";
  tab.gmuRestore({ view: "#inbox" });
  assert.equal(page.location.hash, "#inbox?compose=new", "a view that did not change is left alone, with whatever windows Gmail has open");
  // A second call fails fast while one runs, and the lock is released when the first ends, even by an error.
  let release;
  const call = () => tab.gmuCall(undefined);
  const running = tab.gmuRun(call(), () => new Promise(resolve => { release = resolve; }));
  await assert.rejects(tab.gmuRun(call(), async () => "second"), error => error.kind === "site_error" && /Another compose or filter tool call is still running/.test(error.message));
  release("first");
  assert.equal(await running, "first");
  await assert.rejects(tab.gmuRun(call(), async () => { throw new Error("boom"); }), /boom/);
  assert.equal(await tab.gmuRun(call(), async run => run.view), "#inbox?compose=new");
  // The call's clock and cancel signal are those the tool was entered with.
  const entered = tab.gmuCall({ signal: AbortSignal.abort() });
  assert.ok(entered.end - Date.now() <= 50000 && entered.end - Date.now() > 49000 && entered.signal.aborted);
  await assert.rejects(tab.gmuRun(entered, async () => "never"), error => error.kind === "canceled");
  await assert.rejects(tab.gmuRun(call(), async run => { run.signal = AbortSignal.abort(); run.pressed = true; return tab.gmuUntil(run, () => "never", 1000); }), error => error.kind === "outcome_unknown");
  // A read that Gmail never answers ends with the call's time; one that fails late is not left unhandled.
  await assert.rejects(tab.gmuRead({ end: Date.now() + 30 }, () => new Promise(() => {}), "Nothing was done."), error => error.kind === "site_error" && /did not answer within the time this call has\. Nothing was done\./.test(error.message));
  await assert.rejects(tab.gmuRead({ end: Date.now() + 30 }, () => new Promise((resolve, reject) => setTimeout(() => reject(new Error("late")), 60)), "x"), error => error.kind === "site_error");
  await new Promise(resolve => setTimeout(resolve, 80));
  assert.equal(await tab.gmuRead({ end: Date.now() + 1000 }, async () => 0, "x"), 0);
});
