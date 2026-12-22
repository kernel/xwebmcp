import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { librarySource } from "./google-gmail-page.mjs";

// The snippet is plain page JavaScript; evaluate it once and hand back the pieces under test.
const NAMES = ["gmInput", "gmHexToDecimal", "gmDecimalToHex", "gmApiId", "gmLabelToApi", "gmLabelToInternal", "gmLabelIds", "gmLabelChange", "gmSession", "gmHtmlToText", "gmDecodeEntities", "gmDate", "gmClip",
  "gmPageToken", "gmReadPageToken", "gmViewUrl", "gmListThread", "gmDetailThread", "gmMessageOut", "gmBodyOut", "gmDraftOut", "gmDraftId", "gmBytes", "gmHas", "gmIsDraft", "gmRequireLabels", "gmWithListedLabels", "gmReachesTrash", "gmIfFits", "gmLabelOut", "gmLabelWire", "gmApplyLabelSettings", "gmColorInput", "gmLabelName",
  "gmNewLabelWire", "gmFilterOut", "gmFailure", "GM_COLOR_PRESETS", "GM_SYSTEM_LABELS", "GM_SNAPSHOT_CAPABILITIES", "GM_RESERVED_LABEL_NAMES"];
const load = (page = {}) => runInNewContext(`${librarySource}\n({ ${NAMES.join(", ")} })`, {
  location: { origin: "https://mail.google.com" }, document: { scripts: [] }, window: {}, crypto: globalThis.crypto, btoa: globalThis.btoa, TextEncoder, JSON, BigInt, ...page
});
const lib = load();
const plain = value => JSON.parse(JSON.stringify(value));
const stops = (fn, kind, pattern) => assert.throws(fn, error => error.kind === kind && (!pattern || pattern.test(error.message)), `expected ${kind}`);

test("ids convert between the Gmail API's hex form and the web client's decimal references", () => {
  assert.equal(lib.gmHexToDecimal("ff"), "255");
  assert.equal(lib.gmHexToDecimal("1a2b3c4d5e6f7081"), "1885667171979194497");
  assert.equal(lib.gmDecimalToHex("1885667171979194497"), "1a2b3c4d5e6f7081");
  assert.equal(lib.gmDecimalToHex("18446744073709551615"), "ffffffffffffffff");
  assert.equal(lib.gmDecimalToHex("not a number"), null);
  assert.equal(lib.gmDecimalToHex(null), null);
  assert.equal(lib.gmApiId("thread-f:255"), "ff");
  assert.equal(lib.gmApiId("msg-f:1885667171979194497"), "1a2b3c4d5e6f7081");
  // Mail composed in a browser carries its decimal id separately.
  assert.equal(lib.gmApiId("msg-a:r-8000000000000000001", "4096"), "1000");
  assert.equal(lib.gmApiId("thread-a:r7000000000000000002", null), null);
});

test("label ids map to Gmail's internal labels and back; internal-only labels are dropped", () => {
  assert.equal(lib.gmLabelToInternal("INBOX"), "^i");
  assert.equal(lib.gmLabelToInternal("TRASH"), "^k");
  assert.equal(lib.gmLabelToInternal("SPAM"), "^s");
  assert.equal(lib.gmLabelToInternal("STARRED"), "^t");
  assert.equal(lib.gmLabelToInternal("UNREAD"), "^u");
  assert.equal(lib.gmLabelToInternal("IMPORTANT"), "^io_im");
  assert.equal(lib.gmLabelToInternal("CATEGORY_PERSONAL"), "^smartlabel_personal");
  assert.equal(lib.gmLabelToInternal("CATEGORY_UPDATES"), "^smartlabel_notification");
  assert.equal(lib.gmLabelToInternal("CATEGORY_FORUMS"), "^smartlabel_group");
  assert.equal(lib.gmLabelToInternal("CATEGORY_PROMOTIONS"), "^smartlabel_promo");
  assert.equal(lib.gmLabelToInternal("Label_42"), "^x_42");
  assert.equal(lib.gmLabelToInternal("Label_176000000000000001"), "^x_176000000000000001");
  for (const bad of ["Receipts", "label_42", "Label_", "Label_4x", "inbox", "^i", "", "constructor", "__proto__"]) assert.equal(lib.gmLabelToInternal(bad), null, bad);
  assert.equal(lib.gmLabelToApi("^x_42"), "Label_42");
  assert.equal(lib.gmLabelToApi("^smartlabel_social"), "CATEGORY_SOCIAL");
  assert.equal(lib.gmLabelToApi("^io_unim"), null);
  assert.deepEqual(plain(lib.gmLabelIds(["^all", "^i", "^io_unim", "^u", "^x_7", "^p_ood", "^i"])), ["INBOX", "UNREAD", "Label_7"]);
  assert.deepEqual(plain(lib.gmLabelIds(null)), []);
});

test("trash and spam send exactly what Gmail's Delete and Report spam buttons send", () => {
  const trash = plain(lib.gmLabelChange(["TRASH"], []));
  assert.deepEqual(trash.add, ["^k"]);
  assert.deepEqual(trash.remove, ["^ri_hl", "^i", "^iim", "^t_p", "^t_rd", "^us", "^s", "^a", "^t_z", "^afw", "^pr_i_u"]);
  assert.deepEqual(trash.present, ["^k"]);
  const spam = plain(lib.gmLabelChange(["SPAM"], []));
  assert.deepEqual(spam.add, ["^s", "^lmsc"]);
  assert.deepEqual(spam.remove, ["^io_im", "^ri_hl", "^i", "^iim", "^t_p", "^t_rd", "^us", "^k", "^a", "^t_z", "^afw", "^pr_i_u"]);
});

test("leaving Trash or Spam never puts mail back in the Inbox", () => {
  const untrash = plain(lib.gmLabelChange([], ["TRASH"]));
  assert.deepEqual(untrash, { add: [], remove: ["^k"], present: [], absent: ["^k"], adds: [], removes: ["^k"], user_labels: [] });
  const unspam = plain(lib.gmLabelChange([], ["SPAM"]));
  assert.ok(!unspam.add.includes("^i"));
  assert.deepEqual(unspam.add, ["^lmsc"]);
  assert.deepEqual(unspam.remove, ["^s", "^p", "^p_ob", "^sps", "^unei", "^abnr", "^pr_i_u", "^s_cts", "^ns"]);
  assert.deepEqual(unspam.absent, ["^s"]);
});

test("ordinary labels follow Gmail's own buttons", () => {
  assert.deepEqual(plain(lib.gmLabelChange(["STARRED"], [])).add, ["^t", "^ss_sy"]);
  assert.ok(plain(lib.gmLabelChange([], ["STARRED"])).remove.includes("^ss_sy"));
  assert.deepEqual(plain(lib.gmLabelChange(["UNREAD"], [])), { add: ["^u"], remove: [], present: ["^u"], absent: [], adds: ["^u"], removes: [], user_labels: [] });
  assert.deepEqual(plain(lib.gmLabelChange([], ["UNREAD"])).remove, ["^u", "^us"]);
  const toInbox = plain(lib.gmLabelChange(["INBOX"], []));
  assert.deepEqual([toInbox.add, toInbox.remove], [["^i"], ["^a"]]);
  const archive = plain(lib.gmLabelChange([], ["INBOX"]));
  assert.deepEqual(archive.add, ["^a"]);
  assert.ok(archive.remove.includes("^i") && !archive.remove.includes("^k") && !archive.remove.includes("^s"), "archiving must not take mail out of Trash or Spam");
  assert.deepEqual(plain(lib.gmLabelChange(["IMPORTANT"], [])).add, ["^io_im", "^imi"]);
  assert.deepEqual(plain(lib.gmLabelChange([], ["IMPORTANT"])).add, ["^imn"]);
  const user = plain(lib.gmLabelChange(["Label_5"], ["Label_6"]));
  assert.deepEqual(user, { add: ["^x_5"], remove: ["^x_6"], present: ["^x_5"], absent: ["^x_6"], adds: ["^x_5"], removes: ["^x_6"], user_labels: ["^x_5", "^x_6"] });
});

test("adding a category removes the other four; removing one only removes it", () => {
  const change = plain(lib.gmLabelChange(["CATEGORY_SOCIAL"], []));
  assert.deepEqual(change.add, ["^smartlabel_social"]);
  assert.deepEqual(change.remove.sort(), ["^smartlabel_group", "^smartlabel_notification", "^smartlabel_personal", "^smartlabel_promo"]);
  assert.deepEqual(plain(lib.gmLabelChange([], ["CATEGORY_SOCIAL"])).remove, ["^smartlabel_social"]);
  // Moving between two categories in one call keeps the added one.
  const move = plain(lib.gmLabelChange(["CATEGORY_UPDATES"], ["CATEGORY_SOCIAL"]));
  assert.ok(move.add.includes("^smartlabel_notification") && !move.remove.includes("^smartlabel_notification") && move.remove.includes("^smartlabel_social"));
});

test("a message has one category: two cannot be added, and removing Primary alone is no change", () => {
  stops(() => lib.gmLabelChange(["CATEGORY_SOCIAL", "CATEGORY_UPDATES"], []), "invalid_input", /Only one CATEGORY_ label/);
  // Mail without another category is in Primary, so there is nothing to send or to wait for.
  assert.deepEqual(plain(lib.gmLabelChange([], ["CATEGORY_PERSONAL"])), { add: [], remove: [], present: [], absent: [], adds: [], removes: [], user_labels: [] });
  const withOther = plain(lib.gmLabelChange([], ["CATEGORY_PERSONAL", "UNREAD"]));
  assert.deepEqual([withOther.removes, withOther.absent], [["^u"], ["^u"]]);
  // Leaving Primary for another category is a real move.
  const leave = plain(lib.gmLabelChange(["CATEGORY_FORUMS"], ["CATEGORY_PERSONAL"]));
  assert.deepEqual([leave.add, leave.absent, leave.remove.includes("^smartlabel_personal")], [["^smartlabel_group"], ["^smartlabel_personal"], true]);
});

test("a combined change keeps every added label out of the removals", () => {
  const change = plain(lib.gmLabelChange(["INBOX", "Label_9"], ["UNREAD", "STARRED"]));
  for (const label of change.add) assert.ok(!change.remove.includes(label), label);
  assert.deepEqual(change.present, ["^i", "^x_9"]);
  assert.deepEqual(change.absent, ["^u", "^t"]);
  // Archiving adds the archived marker; moving to the Inbox in the same breath must win over it.
  const both = plain(lib.gmLabelChange(["INBOX"], ["IMPORTANT"]));
  assert.ok(both.add.includes("^i") && !both.remove.includes("^i"));
});

test("label changes refuse forbidden, read-only, unknown and contradictory ids", () => {
  stops(() => lib.gmLabelChange(["TRASH"], [], { TRASH: "TRASH cannot be added with this tool; use trash_message." }), "invalid_input", /trash_message/);
  stops(() => lib.gmLabelChange([], ["SPAM"], { SPAM: "use unmark_thread_spam" }), "invalid_input", /unmark_thread_spam/);
  for (const id of ["SENT", "DRAFT", "CHAT"]) stops(() => lib.gmLabelChange([id], []), "invalid_input", /read-only/);
  stops(() => lib.gmLabelChange(["Receipts"], []), "invalid_input", /label names are not accepted/);
  stops(() => lib.gmLabelChange(["toString"], []), "invalid_input", /Unknown label id/);
  stops(() => lib.gmLabelChange(["STARRED"], ["STARRED"]), "invalid_input", /both added and removed/);
});

test("input rules reject what the schemas reject", () => {
  const rules = { thread_id: { type: "id", required: true }, page_size: { type: "integer", min: 1, max: 50 }, flag: { type: "boolean" }, view: { type: "enum", values: ["A", "B"] }, label_ids: { type: "labels", required: true }, query: { type: "string", max: 5 }, color: { type: "object" }, draft_id: { type: "draft_id" } };
  const ok = { thread_id: "00AB12", label_ids: ["INBOX"] };
  assert.deepEqual(plain(lib.gmInput({ ...ok, page_size: 50, flag: false, view: "B", query: "", draft_id: "r-12" }, rules)), { thread_id: "ab12", page_size: 50, flag: false, view: "B", label_ids: ["INBOX"], query: "", draft_id: "r-12" });
  for (const bad of [null, undefined, "x", 3, []]) stops(() => lib.gmInput(bad, rules), "invalid_input", /must be an object/);
  stops(() => lib.gmInput({ ...ok, extra: 1 }, rules), "invalid_input", /Unknown input field: extra/);
  stops(() => lib.gmInput({ label_ids: ["INBOX"] }, rules), "invalid_input", /thread_id is required/);
  for (const id of ["", "xyz", "12345678901234567", "0", "0000", 12, null, "thread-f:12", "12 "]) stops(() => lib.gmInput({ ...ok, thread_id: id }, rules), "invalid_input", /thread_id/);
  for (const size of [0, 51, 1.5, "10", null]) stops(() => lib.gmInput({ ...ok, page_size: size }, rules), "invalid_input", /page_size/);
  stops(() => lib.gmInput({ ...ok, flag: "true" }, rules), "invalid_input", /flag/);
  stops(() => lib.gmInput({ ...ok, view: "C" }, rules), "invalid_input", /one of A, B/);
  for (const labels of [[], "INBOX", [""], [1], ["A", "A"], new Array(51).fill(0).map((_, i) => "Label_" + i)]) stops(() => lib.gmInput({ thread_id: "1", label_ids: labels }, rules), "invalid_input", /label_ids/);
  stops(() => lib.gmInput({ ...ok, query: "123456" }, rules), "invalid_input", /query/);
  stops(() => lib.gmInput({ ...ok, color: [] }, rules), "invalid_input", /color/);
  for (const id of ["r", "r--1", "R-1x", "", "draft"]) stops(() => lib.gmInput({ ...ok, draft_id: id }, rules), "invalid_input", /draft_id/);
  assert.equal(lib.gmInput({ ...ok, draft_id: "1A2B" }, rules).draft_id, "1a2b");
  assert.equal(lib.gmInput({ ...ok, draft_id: "001A2B" }, rules).draft_id, "1a2b", "a message id given as a draft id is normalised like any message id");
  assert.equal(lib.gmInput({ ...ok, draft_id: "r8000000000000000001" }, rules).draft_id, "r8000000000000000001");
});

test("the session is read from the page's own inline script", () => {
  const script = text => ({ document: { scripts: [{ textContent: "var a = 1;" }, { textContent: text }] }, window: { GLOBALS: [0, 0, 77, "build-x", 0, 0, 0, 0, 0, 0, "Owner@Example.com"], GM_BUILD_LABEL: "build-label" } });
  const session = plain(load(script(`_GM_setData({"w43KIf":["sdpc","token-with-\\"quote]:123","0a1b2c3d4e","https://mail.google.com","/u/3",[null,null,"US","en"]]});`)).gmSession());
  assert.deepEqual(session, { xsrf: "token-with-\"quote]:123", ik: "0a1b2c3d4e", user_path: "/u/3", build: "build-label", client_number: 77, account: "owner@example.com" });
  const noAccount = load({ document: { scripts: [{ textContent: `x({"w43KIf":["sdpc","t","0a1b2c3d4e","o","/u/0"]})` }] }, window: { GLOBALS: [] } }).gmSession();
  assert.equal(noAccount.account, null);
  assert.equal(noAccount.build, "");
  stops(() => load({ location: { origin: "https://www.google.com" } }).gmSession(), "wrong_page");
  stops(() => load().gmSession(), "not_authenticated");
  for (const text of [`{"w43KIf":["sdpc","","0a1b2c3d4e","o","/u/0"]}`, `{"w43KIf":["sdpc","t","NOT-HEX","o","/u/0"]}`, `{"w43KIf":["sdpc","t","0a1b2c3d4e","o","/mail"]}`, `{"w43KIf":["sdpc","t"`, `{"w43KIf":"none"}`]) {
    stops(() => load({ document: { scripts: [{ textContent: text }] }, window: {} }).gmSession(), "not_authenticated");
  }
});

test("message HTML becomes readable text without being parsed as a document", () => {
  const text = lib.gmHtmlToText(`<head><title>t</title><style>p{color:red}</style></head><div>Hello&nbsp;<b>World</b> &amp; &lt;all&gt; &#39;q&#39; &#x263A;</div><p>Read <a href="https://example.com/a?b=1&amp;c=2">the docs</a> or <a href="https://example.com/">https://example.com/</a> or <a href="mailto:pat@example.com">pat@example.com</a></p><script>alert(1)</script><!-- hidden --><ul><li>one</li><li>two</li></ul>line<br>break<table><tr><td>a</td><td>b</td></tr></table>`);
  assert.equal(text, "Hello World & <all> 'q' ☺\nRead [the docs](https://example.com/a?b=1&c=2) or https://example.com/ or pat@example.com\n\n- one\n- two\nline\nbreak\na b");
  // One line per block, <br> kept, a blank line after a paragraph, source whitespace ignored.
  assert.equal(lib.gmHtmlToText("<div dir=\"ltr\">Line one<div>Line two</div><div><br></div><div>After blank</div></div>"), "Line one\nLine two\n\nAfter blank");
  assert.equal(lib.gmHtmlToText("<p>Para one</p><p>Para two</p>text<br><br>gap"), "Para one\n\nPara two\n\ntext\n\ngap");
  assert.equal(lib.gmHtmlToText("Hello<div>World</div>\n   spaced   out\n text"), "Hello\nWorld\nspaced out text");
  assert.equal(lib.gmHtmlToText(null), "");
  assert.equal(lib.gmHtmlToText("<a href=\"javascript:alert(1)\">click</a>"), "click");
  assert.equal(lib.gmDecodeEntities("&bogus; &#0; &#xD800; &amp;amp;"), "&bogus; &#0; &#xD800; &amp;");
});

test("dates are RFC 3339 UTC seconds; text is bounded by its serialized size", () => {
  assert.equal(lib.gmDate(1790000000123), "2026-09-21T14:13:20Z");
  assert.equal(lib.gmDate(null), null);
  assert.equal(lib.gmDate(0), null);
  assert.equal(lib.gmBytes("aé\n\"\\"), 11, "quotes, UTF-8 and JSON escapes all count");
  const budget = { left: 10 };
  assert.deepEqual(plain(lib.gmClip("abcd", budget)), { text: "abcd", cut: false });
  assert.equal(budget.left, 6);
  const cut = lib.gmClip("é".repeat(10), budget);
  assert.deepEqual([cut.cut, cut.text, budget.left], [true, "ééé", 0]);
  assert.deepEqual(plain(lib.gmClip("more", budget)), { text: "", cut: true });
  // Text that doubles when escaped is cut by what it will occupy, not by its length.
  const escaped = lib.gmClip("\\".repeat(100) + "\n".repeat(100), { left: 150 });
  assert.deepEqual([escaped.cut, escaped.text.length, lib.gmBytes(escaped.text) - 2], [true, 75, 150]);
  // A cut never leaves half of a surrogate pair behind.
  assert.equal(lib.gmClip("a😀", { left: 4 }).text, "a");
  for (const [text, room] of [["x".repeat(5000) + "\"".repeat(5000), 7000], ["\u0001é😀\r\n".repeat(700), 3333], ["plain", 0]]) {
    const clipped = lib.gmClip(text, { left: room });
    assert.ok(lib.gmBytes(clipped.text) - 2 <= room && text.startsWith(clipped.text), "fits and is a prefix");
  }
});

test("page tokens are bound to their query and can point inside a Gmail page", () => {
  const token = lib.gmPageToken("from:a", 1, "Cursor_-abc=");
  assert.match(token, /^1\.[0-9a-z]+\.0\.0\.Cursor_-abc=$/);
  assert.deepEqual(plain(lib.gmReadPageToken(token, "from:a")), { page: 1, cursor: "Cursor_-abc=", offset: 0, size: 0 });
  assert.deepEqual(plain(lib.gmReadPageToken(undefined, "from:a")), { page: 0, cursor: null, offset: 0, size: 0 });
  assert.deepEqual(plain(lib.gmReadPageToken("", "from:a")), { page: 0, cursor: null, offset: 0, size: 0 });
  assert.equal(lib.gmPageToken("from:a", 4, null), null, "no cursor from Gmail: no further page");
  assert.equal(lib.gmPageToken("from:a", 0, null), null, "the first page needs no token");
  // The rest of an over-long first page: no cursor yet, only how much of it was returned and with which page size.
  assert.deepEqual(plain(lib.gmReadPageToken(lib.gmPageToken("from:a", 0, null, 20, 20), "from:a")), { page: 0, cursor: null, offset: 20, size: 20 });
  assert.deepEqual(plain(lib.gmReadPageToken(lib.gmPageToken("from:a", 2, "c.d", 5, 5), "from:a")), { page: 2, cursor: "c.d", offset: 5, size: 5 });
  // A token that points at the start of a Gmail page carries no page size: any size continues from there.
  assert.equal(lib.gmPageToken("from:a", 2, "c", 0, 7), lib.gmPageToken("from:a", 2, "c"));
  stops(() => lib.gmReadPageToken(token, "from:b"), "invalid_input", /different query/);
  const sum = token.split(".")[1];
  for (const bad of ["abc", "1." + sum + ".Cursor", "1." + sum + ".0.Cursor", "0." + sum + ".0.0.", "0." + sum + ".0.0.cursor", "0." + sum + ".3.3.cursor", "1." + sum + ".0.0.", "1." + sum + ".3.0.c", "1." + sum + ".0.3.c", "x." + sum + ".0.0.c", "1..0.0.c"]) stops(() => lib.gmReadPageToken(bad, "from:a"), "invalid_input", /not a token/);
});

test("only a positive folder operator of the query itself opens Trash", () => {
  for (const query of ["in:trash", "in:anywhere", "invoice in:trash", "(in:anywhere invoice)", "{in:trash in:inbox}", "IN:Trash", "from:a OR in:trash", "-(spam) in:trash", "\"quoted\" in:anywhere", "-{a b} (c (in:trash))"]) assert.equal(lib.gmReachesTrash(query), true, query);
  for (const query of ["", "invoice", "-in:trash", "-in:anywhere", "subject:\"notes in:trash\"", "\"in:anywhere\"", "-(in:trash)", "-(a (in:trash))", "-{in:trash in:spam}", "-( in:anywhere )", "in:trashcan", "in:trash-old", "plain:in:trash", "within:trash", "xin:trash", "in:inbox", "label:in:anywhere", "a -(b) -(c in:trash) d"]) assert.equal(lib.gmReachesTrash(query), false, query);
});

test("view URLs carry Gmail's own conversation token", () => {
  const decode = url => {
    const consonants = "BCDFGHJKLMNPQRSTVWXZbcdfghjklmnpqrstvwxz", base64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let number = 0n, text = "";
    for (const ch of url.split("#all/")[1]) { assert.ok(consonants.includes(ch), ch); number = number * 40n + BigInt(consonants.indexOf(ch)); }
    while (number > 0n) { text = base64[Number(number % 64n)] + text; number /= 64n; }
    return Buffer.from(text, "base64").toString("utf8");
  };
  const session = { user_path: "/u/2" };
  const url = lib.gmViewUrl(session, "thread-f:1885776411419504769");
  assert.ok(url.startsWith("https://mail.google.com/mail/u/2/#all/"));
  assert.equal(decode(url), "f:1885776411419504769");
  assert.equal(decode(lib.gmViewUrl(session, "thread-a:r-8000000000000000001")), "a:r-8000000000000000001");
});

test("thread list and detail records are read by position", () => {
  const sparse = (length, entries) => { const out = new Array(length).fill(null); for (const [index, value] of Object.entries(entries)) out[index] = value; return out; };
  const listed = plain(lib.gmListThread([sparse(25, { 0: "Subject", 3: "thread-a:r5", 17: "4096", 4: [sparse(60, { 0: "msg-a:r6", 1: [1, "a@example.com", "A"], 6: 1790000000000, 9: "snip", 10: ["^r"], 47: "4097" }), sparse(60, { 0: "msg-f:255", 1: [1, "b@example.com"], 2: [[1, "c@example.com", "C"]], 7: "Own subject", 10: ["^i"] }), "junk"] }), 12]));
  assert.equal(listed.id, "1000");
  assert.deepEqual(listed.messages.map(m => [m.id, m.sync_id, m.thread_id, m.thread_sync_id, m.subject]), [["1001", "msg-a:r6", "1000", "thread-a:r5", "Subject"], ["ff", "msg-f:255", "1000", "thread-a:r5", "Own subject"]]);
  assert.deepEqual(listed.messages[1].to, [{ email: "c@example.com", name: "C" }]);
  assert.deepEqual(listed.messages[1].sender, { email: "b@example.com", name: null });
  assert.equal(lib.gmListThread(null), null);
  assert.equal(lib.gmListThread([[1, 2, 3]]), null);
  // Labels Gmail did not send are unknown, not "none": nothing may be concluded from them.
  const bare = lib.gmListThread([sparse(25, { 3: "thread-f:9", 4: [sparse(60, { 0: "msg-f:9" })] }), 1]).messages[0];
  assert.equal(bare.labels, null);
  assert.deepEqual([lib.gmHas(bare, "^r"), lib.gmIsDraft(bare), lib.gmHas(listed.messages[0], "^r"), lib.gmIsDraft(listed.messages[0])], [false, false, true, true]);
  stops(() => lib.gmRequireLabels(bare), "site_error", /did not include this mail's labels/);
  assert.equal(lib.gmRequireLabels(listed.messages[0]), listed.messages[0]);
  // A detail record without labels takes them from the list record of the same thread, and only from there.
  const filled = lib.gmWithListedLabels({ id: "9", messages: [{ sync_id: "msg-a:r6", labels: null }, { sync_id: "msg-f:255", labels: ["^k"] }, { sync_id: "msg-f:999", labels: null }] }, listed);
  assert.deepEqual(plain(filled.messages.map(m => m.labels)), [["^r"], ["^k"], null]);
  assert.equal(lib.gmWithListedLabels(undefined, listed), listed);

  const summary = sparse(21, { 0: "thread-f:255", 1: "Subject", 13: "255", 15: "ff" });
  const attachment = [1, "0.1", 1, [0, "https://mail.google.com/x", "report.pdf", "application/pdf", 2048, []]];
  const detail = plain(lib.gmDetailThread(["thread-f:255", [summary, [sparse(57, { 0: "msg-f:255", 1: [1, "a@example.com", "A"], 2: 1790000000000, 3: ["^i", "^u"], 10: "snip", 24: "255", 39: "<id@example.com>" }), sparse(57, { 0: "msg-f:256", 2: 1790000001000, 3: ["^r"], 12: [attachment] })]],
    [["msg-f:255", sparse(55, { 0: [[1, "to@example.com", "To"]], 1: [[1, "cc@example.com"]], 2: [[1, "bcc@example.com"]], 4: "Own subject", 5: [null, [[0, null, [null, "<p>one</p>"], 1], [0, null, [null, "<p>two</p>"], 2]], 0], 11: [1, "a@example.com"], 13: [[attachment, null, ""]], 16: 1790000000005, 28: "255" })]], null, 9]));
  assert.equal(detail.id, "ff");
  const [first, second] = detail.messages;
  assert.equal(first.html, "<p>one</p><p>two</p>");
  assert.deepEqual([first.to, first.cc, first.bcc], [[{ email: "to@example.com", name: "To" }], [{ email: "cc@example.com", name: null }], [{ email: "bcc@example.com", name: null }]]);
  assert.deepEqual(first.attachments, [{ id: "0.1", part_id: "0.1", filename: "report.pdf", mime_type: "application/pdf" }]);
  assert.equal(first.internal_ms, 1790000000005);
  assert.equal(first.subject, "Own subject");
  // A message Gmail sent no detail for has no body, but keeps the attachments its summary lists.
  assert.equal(second.html, null);
  assert.equal(second.id, "100");
  assert.equal(second.sender, null);
  assert.deepEqual(second.attachments.map(a => a.filename), ["report.pdf"]);
  assert.equal(lib.gmDetailThread(["thread-f:255", [summary, [sparse(57, { 0: "msg-f:255" })]], []]).messages[0].labels, null);
  assert.equal(lib.gmDetailThread(["thread-f:1"]), null);
});

test("messages are shaped per format and never exceed the body budget", () => {
  const session = { user_path: "/u/0" };
  const message = { sync_id: "msg-f:255", id: "ff", thread_id: "ff", thread_sync_id: "thread-f:255", sender: { email: "a@example.com", name: "A" }, to: [{ email: "b@example.com", name: null }, { email: "c@example.com", name: "C" }], cc: [{ email: "a@example.com", name: "A" }], bcc: [],
    date_ms: 1790000000123, internal_ms: 1790000000500, subject: "S", snippet: "sn", labels: ["^i", "^u", "^x_3", "^io_unim"], attachments: [{ id: "0.1", part_id: "0.1", filename: "f.txt", mime_type: "text/plain" }], html: "<p>Hello <b>you</b></p>" };
  const metadata = plain(lib.gmMessageOut(session, message, "metadata"));
  assert.deepEqual(Object.keys(metadata).sort(), ["address_display_names", "bcc_recipients", "cc_recipients", "date", "id", "internal_date", "label_ids", "sender", "thread_id", "to_recipients", "view_url"]);
  assert.deepEqual(metadata.address_display_names, [{ email_address: "a@example.com", display_name: "A" }, { email_address: "c@example.com", display_name: "C" }]);
  assert.deepEqual(metadata.label_ids, ["INBOX", "UNREAD", "Label_3"]);
  assert.equal(metadata.internal_date, "1790000000500");
  const minimal = plain(lib.gmMessageOut(session, message, "minimal"));
  assert.deepEqual([minimal.subject, minimal.snippet, minimal.plaintext_body, minimal.attachments], ["S", "sn", undefined, undefined]);
  const text = plain(lib.gmMessageOut(session, message, "plain"));
  assert.deepEqual([text.plaintext_body, text.html_body, text.attachment_ids, text.body_truncated], ["Hello you", undefined, ["0.1"], undefined]);
  const full = plain(lib.gmMessageOut(session, message, "full"));
  assert.equal(full.html_body, "<p>Hello <b>you</b></p>");
  // The message's own metadata is charged to the budget before its body.
  const metadataSize = lib.gmBytes({ ...text, plaintext_body: undefined });
  const tight = plain(lib.gmMessageOut(session, message, "full", { left: metadataSize + 12 }));
  assert.deepEqual([tight.plaintext_body, tight.html_body, tight.body_truncated], ["Hello you", "<p>", true]);
  const spent = { left: 10 };
  const starved = plain(lib.gmMessageOut(session, message, "plain", spent));
  assert.deepEqual([starved.plaintext_body, starved.body_truncated, spent.left], ["", true, 0]);
  // The body can be added later, once every message's metadata has been placed.
  const later = { left: 100000 };
  const head = lib.gmMessageOut(session, message, "plain", later, false);
  assert.equal(head.plaintext_body, undefined);
  assert.equal(plain(lib.gmBodyOut(head, message, "plain", later)).plaintext_body, "Hello you");
  // Recipient lists are bounded and say so.
  const crowd = Array.from({ length: 150 }, (_, index) => ({ email: `r${index}@example.com`, name: "R" + index }));
  const crowded = plain(lib.gmMessageOut(session, { ...message, to: crowd, cc: [], bcc: [] }, "metadata"));
  assert.deepEqual([crowded.to_recipients.length, crowded.recipients_truncated, crowded.address_display_names.length], [50, true, 51]);
  // An item is kept only if all of it fits what is left; otherwise the budget is untouched.
  const room = { left: lib.gmBytes(metadata) };
  assert.deepEqual(plain(lib.gmIfFits(room, trial => lib.gmMessageOut(session, message, "metadata", trial))), metadata);
  assert.equal(room.left, 0);
  const tooSmall = { left: lib.gmBytes(metadata) - 1 };
  assert.equal(lib.gmIfFits(tooSmall, trial => lib.gmMessageOut(session, message, "metadata", trial)), null);
  assert.equal(tooSmall.left, lib.gmBytes(metadata) - 1);
  // Names and addresses are bounded too, so one message's metadata cannot be arbitrarily large.
  const long = lib.gmListThread([[null, null, null, "thread-f:9", [["msg-f:9", [1, "a".repeat(400) + "@example.com", "N".repeat(500)]]]], 1]).messages[0].sender;
  assert.deepEqual([long.email.length, long.name.length], [320, 200]);
  assert.equal(metadata.recipients_truncated, undefined);
  assert.deepEqual(plain(lib.gmMessageOut(session, { ...message, labels: null }, "metadata")).label_ids, []);
  const noBody = plain(lib.gmMessageOut(session, { ...message, html: null, sender: null, date_ms: null, internal_ms: null }, "full"));
  assert.deepEqual([noBody.plaintext_body, noBody.sender, noBody.date, noBody.internal_date], [undefined, "", undefined, undefined]);
});

test("drafts are shaped with their draft id, message id and format", () => {
  const session = { user_path: "/u/0" };
  const draft = { sync_id: "msg-a:r-8000000000000000001", id: "1001", thread_id: "1000", thread_sync_id: "thread-a:r5", sender: { email: "owner@example.com", name: "O" }, to: [{ email: "b@example.com", name: null }], cc: [], bcc: [], date_ms: 1790000000123, subject: "S", snippet: "sn", labels: ["^r", "^all"], attachments: [], html: "<div>Body</div>" };
  assert.equal(lib.gmDraftId(draft), "r-8000000000000000001");
  assert.equal(lib.gmDraftId({ sync_id: "msg-f:255", id: "ff" }), "ff");
  const metadata = plain(lib.gmDraftOut(session, draft, "metadata"));
  assert.deepEqual(Object.keys(metadata).sort(), ["bcc_recipients", "cc_recipients", "date", "id", "label_ids", "message_id", "sender", "thread_id", "to_recipients", "view_url"]);
  assert.deepEqual([metadata.id, metadata.message_id, metadata.thread_id, metadata.label_ids], ["r-8000000000000000001", "1001", "1000", ["DRAFT"]]);
  assert.equal(plain(lib.gmDraftOut(session, draft, "minimal")).plaintext_body, undefined);
  assert.equal(plain(lib.gmDraftOut(session, draft, "plain")).plaintext_body, "Body");
  assert.equal(plain(lib.gmDraftOut(session, draft, "full")).html_body, "<div>Body</div>");
  assert.equal(plain(lib.gmDraftOut(session, draft, "full", { left: 2 })).body_truncated, true);
  const many = plain(lib.gmDraftOut(session, { ...draft, bcc: Array.from({ length: 51 }, (_, index) => ({ email: `b${index}@example.com`, name: null })) }, "metadata"));
  assert.deepEqual([many.bcc_recipients.length, many.recipients_truncated], [50, true]);
  const deferred = lib.gmDraftOut(session, draft, "full", { left: 100000 }, false);
  assert.deepEqual([deferred.plaintext_body, deferred.subject], [undefined, "S"]);
});

test("labels are read from and written to the web client's record layout", () => {
  const record = new Array(28).fill(null);
  Object.assign(record, { 0: "^x_7", 1: "Projects/Alpha", 6: 1, 11: 10000, 14: [16777215, 16469039], 17: 2, 20: 3, 21: 1, 23: 1, 24: 0, 27: 2 });
  const counts = new Map([["^x_7", { unread: 2, total: 9 }]]);
  assert.deepEqual(plain(lib.gmLabelOut(record, counts)), { label_id: "Label_7", name: "Projects/Alpha", label_type: "USER", message_list_visibility: "HIDE", label_list_visibility: "LABEL_SHOW_IF_UNREAD", color: { text_color: "#ffffff", background_color: "#fb4c2f" }, color_preset: "LABEL_COLOR_PRESET_RED", threads_total: 9, threads_unread: 2 });
  assert.deepEqual(plain(lib.gmLabelOut(["^i", "^i"], new Map())), { label_id: "INBOX", name: "INBOX", label_type: "SYSTEM", message_list_visibility: "SHOW", label_list_visibility: "LABEL_SHOW" });
  const custom = [...record]; custom[14] = [865394, 11980789]; custom[20] = 1;
  const out = plain(lib.gmLabelOut(custom));
  assert.deepEqual([out.color, out.color_preset, out.label_list_visibility], [{ text_color: "#0d3472", background_color: "#b6cff5" }, "LABEL_COLOR_PRESET_UNSPECIFIED", "LABEL_HIDE"]);

  const wire = plain(lib.gmLabelWire(record));
  assert.equal(wire.length, 27);
  assert.deepEqual([wire[0], wire[1], wire[6], wire[11], wire[14], wire[17], wire[20], wire[21], wire[23], wire[24], wire[26]], ["^x_7", "Projects/Alpha", 1, 10000, [16777215, 16469039], 2, 3, 1, null, 0, 0]);
  // Only the given settings change.
  const renamed = plain(lib.gmApplyLabelSettings(lib.gmLabelWire(record), { display_name: "New" }));
  assert.deepEqual([renamed[1], renamed[14], renamed[20], renamed[21]], ["New", [16777215, 16469039], 3, 1]);
  const restyled = plain(lib.gmApplyLabelSettings(lib.gmLabelWire(record), { colors: { text: "#000000", background: "#fad165" }, label_list_visibility: "LABEL_HIDE", message_list_visibility: "SHOW" }));
  assert.deepEqual([restyled[1], restyled[14], restyled[20], restyled[21]], ["Projects/Alpha", [0, 16437605], 1, 2]);
  const unspecified = plain(lib.gmApplyLabelSettings(lib.gmLabelWire(record), { label_list_visibility: "LABEL_LIST_VISIBILITY_UNSPECIFIED", message_list_visibility: "MESSAGE_LIST_VISIBILITY_UNSPECIFIED" }));
  assert.deepEqual([unspecified[20], unspecified[21]], [3, 1]);

  const fresh = plain(lib.gmNewLabelWire("Fresh"));
  assert.match(fresh[0], /^\^x_1\d{17}$/);
  assert.deepEqual([fresh.length, fresh[1], fresh[6], fresh[11], fresh[12], fresh[17], fresh[20], fresh[21], fresh[26]], [27, "Fresh", 1, 10000, 1, 2, null, null, 0]);
  assert.notEqual(lib.gmNewLabelWire("a")[0], lib.gmNewLabelWire("a")[0]);
});

test("the official colour presets are the 21 documented tiles", () => {
  const presets = plain(lib.GM_COLOR_PRESETS);
  assert.equal(Object.keys(presets).length, 21);
  assert.deepEqual(presets.LABEL_COLOR_PRESET_BLACK, ["#000000", "#ffffff"]);
  assert.deepEqual(presets.LABEL_COLOR_PRESET_LIGHT_GRAY, ["#cccccc", "#000000"]);
  assert.deepEqual(presets.LABEL_COLOR_PRESET_GREEN, ["#16a765", "#ffffff"]);
  assert.deepEqual(presets.LABEL_COLOR_PRESET_PINK, ["#f691b2", "#000000"]);
  assert.deepEqual(presets.LABEL_COLOR_PRESET_BROWN, ["#7a4706", "#ffffff"]);
  for (const pair of Object.values(presets)) for (const colour of pair) assert.match(colour, /^#[0-9a-f]{6}$/);
  assert.equal(new Set(Object.values(presets).map(pair => pair.join())).size, 21);
  assert.deepEqual(plain(lib.gmColorInput("LABEL_COLOR_PRESET_TEAL", { text_color: "#000000", background_color: "#111111" })), { background: "#2da2bb", text: "#ffffff" });
  assert.deepEqual(plain(lib.gmColorInput("LABEL_COLOR_PRESET_UNSPECIFIED", { text_color: "#00000A", background_color: "#11111B" })), { background: "#11111b", text: "#00000a" });
  assert.equal(lib.gmColorInput(undefined, undefined), null);
  assert.equal(lib.gmColorInput("LABEL_COLOR_PRESET_UNSPECIFIED", undefined), null);
  for (const bad of [{}, { text_color: "#fff", background_color: "#000000" }, { text_color: "red", background_color: "#000000" }, { text_color: "#000000", background_color: "#000000", extra: 1 }, { text_color: "#000000" }]) stops(() => lib.gmColorInput(undefined, bad), "invalid_input", /color/);
});

test("label names are normalised and nonsense is refused", () => {
  assert.equal(lib.gmLabelName("  Projects/Alpha   Beta "), "Projects/Alpha Beta");
  for (const bad of ["", "   ", "/a", "a/", "a//b", "a/ b", "a /b", "a^b", "a\u0001b", "x".repeat(226)]) stops(() => lib.gmLabelName(bad), "invalid_input", /display_name/);
  assert.ok(plain(lib.GM_RESERVED_LABEL_NAMES).includes("inbox") && plain(lib.GM_RESERVED_LABEL_NAMES).includes("trash"));
});

test("filters translate only the encodings seen live and flag the rest", () => {
  const record = (criteria, actions = {}) => { const out = new Array(17).fill(null); Object.assign(out, { 0: "1700000000001", 1: "text", 2: criteria, 3: 0, 4: 0, 6: 0, 7: 0, 16: "1700000000001", ...actions }); return out; };
  assert.deepEqual(plain(lib.gmFilterOut(record(["news@example.com", null, "Weekly digest", null, null, 0, null, 0], { 3: 1, 6: 1 }))),
    { id: "1700000000001", criteria: { from: "news@example.com", subject: "Weekly digest" }, action: { add_label_ids: [], remove_label_ids: ["UNREAD", "INBOX"] }, has_unmapped_fields: false });
  assert.deepEqual(plain(lib.gmFilterOut(record(["vip@example.com", null, null, null, null, 0, null, 0], { 9: 2, 11: 1, 12: 1, 13: "^smartlabel_personal" }))),
    { id: "1700000000001", criteria: { from: "vip@example.com" }, action: { add_label_ids: ["IMPORTANT", "CATEGORY_PERSONAL"], remove_label_ids: ["SPAM"] }, has_unmapped_fields: false });
  // Importance has a slot of its own: 1 always marks as important, 2 never does.
  assert.deepEqual(plain(lib.gmFilterOut(record(["a@example.com"], { 11: 1 }))), { id: "1700000000001", criteria: { from: "a@example.com" }, action: { add_label_ids: ["IMPORTANT"], remove_label_ids: [] }, has_unmapped_fields: false });
  assert.deepEqual(plain(lib.gmFilterOut(record(["a@example.com"], { 11: 2 }))), { id: "1700000000001", criteria: { from: "a@example.com" }, action: { add_label_ids: [], remove_label_ids: ["IMPORTANT"] }, has_unmapped_fields: false });
  // A label id in an action slot is the label the filter applies.
  assert.deepEqual(plain(lib.gmFilterOut(record(["a@example.com"], { 5: "^x_12" }))).action, { add_label_ids: ["Label_12"], remove_label_ids: [] });
  // Anything not seen live is flagged instead of guessed.
  for (const unknown of [{ 4: 1 }, { 8: "forward@example.com" }, { 9: 1 }, { 9: 2 }, { 9: 1, 12: 1 }, { 11: 3 }, { 12: 1 }, { 12: 1, 13: "^smartlabel_social" }, { 13: "^unknown" }, { 14: 1 }, { 15: "x" }]) assert.equal(lib.gmFilterOut(record(["a@example.com"], unknown)).has_unmapped_fields, true, JSON.stringify(unknown));
  // One of the two never-spam flags alone is neither never-spam nor, as it was once read, importance.
  assert.deepEqual(plain(lib.gmFilterOut(record(["a@example.com"], { 9: 2 })).action), { add_label_ids: [], remove_label_ids: [] });
  assert.deepEqual(plain(lib.gmFilterOut(record(["a@example.com"], { 11: 3 })).action), { add_label_ids: [], remove_label_ids: [] });
  assert.equal(lib.gmFilterOut(record(["a@example.com", null, null, null, null, 0, 5, 1])).has_unmapped_fields, true);
  assert.deepEqual(plain(lib.gmFilterOut(record(null))), { id: "1700000000001", criteria: {}, action: { add_label_ids: [], remove_label_ids: [] }, has_unmapped_fields: false });
});

test("a filter's word rules are reported without changing what they match", () => {
  const criteria = (has, hasNot) => { const out = new Array(17).fill(null); Object.assign(out, { 0: "1", 2: [null, null, null, has, hasNot, 0, null, 0] }); return plain(lib.gmFilterOut(out)).criteria; };
  assert.deepEqual(criteria("from:(a@example.com OR b@example.com) has:attachment", null), { query: "from:(a@example.com OR b@example.com) has:attachment" });
  // One plain word on its own is the only "doesn't have" a word list states exactly.
  assert.deepEqual(criteria(null, " unsubscribe "), { does_not_contain_words: ["unsubscribe"] });
  // Several words, operators or phrases stay one Gmail query: splitting them would change the rule.
  assert.deepEqual(criteria(null, "promo sale OR deal"), { query: "-(promo sale OR deal)" });
  assert.deepEqual(criteria(null, "\"exact phrase\""), { query: "-(\"exact phrase\")" });
  assert.deepEqual(criteria(null, "from:x@example.com"), { query: "-(from:x@example.com)" });
  assert.deepEqual(criteria(null, "-minus"), { query: "-(-minus)" });
  // query and does_not_contain_words are never both present.
  assert.deepEqual(criteria("invoice OR receipt", "draft"), { query: "(invoice OR receipt) -(draft)" });
  assert.deepEqual(criteria("", "  "), {});
});

test("failures become the tools' error shape", () => {
  const stopped = Object.assign(new Error("why"), { kind: "not_found" });
  assert.deepEqual(plain(lib.gmFailure(stopped)), { status: "error", error_kind: "not_found", error_message: "why" });
  assert.deepEqual(plain(lib.gmFailure(new TypeError("x is not a function"))), { status: "error", error_kind: "site_error", error_message: "Unexpected failure: x is not a function" });
  assert.equal(lib.gmFailure("text").error_kind, "site_error");
  assert.deepEqual(plain(lib.GM_SNAPSHOT_CAPABILITIES).map((flag, index) => (flag ? index : null)).filter(index => index !== null), [12, 21, 25, 31, 46, 57]);
});
