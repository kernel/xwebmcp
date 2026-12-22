import assert from "node:assert/strict";
import test from "node:test";
import { ACCOUNT, conforms, definition, hex, mailbox, message, run, thread } from "./google-gmail-page.mjs";

const ok = (name, result) => { assert.equal(result.status, "ok", JSON.stringify(result)); assert.deepEqual(conforms(definition(name).tool.outputSchema, result), [], name); return result; };
const failed = (name, result, kind, pattern) => { assert.equal(result.status, "error", JSON.stringify(result)); assert.deepEqual(conforms(definition(name).tool.outputSchema, result), [], name); assert.equal(result.error_kind, kind, result.error_message); if (pattern) assert.match(result.error_message, pattern); return result; };
const TRASH_REMOVES = ["^ri_hl", "^i", "^iim", "^t_p", "^t_rd", "^us", "^s", "^a", "^t_z", "^afw", "^pr_i_u"];
const SPAM_REMOVES = ["^io_im", "^ri_hl", "^i", "^iim", "^t_p", "^t_rd", "^us", "^k", "^a", "^t_z", "^afw", "^pr_i_u"];
const UNSPAM_REMOVES = ["^s", "^p", "^p_ob", "^sps", "^unei", "^abnr", "^pr_i_u", "^s_cts", "^ns"];

// One inbox thread of two messages plus a draft reply, and one thread composed in the browser.
function seeded() {
  const box = mailbox();
  box.add(thread("1000", [
    message("1000", { labels: ["^all", "^i", "^u", "^smartlabel_notification"] }),
    message("1001", { labels: ["^all", "^i", "^x_1"] }),
    message("1002", { sync_id: "msg-a:r-9000000000000000001", labels: ["^all", "^r"] })
  ]));
  box.add(thread("2000", [message("2001", { sync_id: "msg-a:r-9000000000000000002", labels: ["^all", "^f"] })], { sync_id: "thread-a:r-9000000000000000003" }));
  return box;
}
const labelsOf = (box, id) => box.message(id).message.labels;
// A label change a call sent: [thread reference, add, remove, message references].
const change = write => { const [number, [reference, payload]] = write; return { number, reference, add: payload[6][0], remove: payload[6][1], targets: payload[6][2], payload }; };
const sent = box => { assert.equal(box.writes.length, 1, "exactly one change is sent"); return change(box.writes[0]); };

test("trash_message sends Gmail's Delete change for that one message and confirms it", async () => {
  const box = seeded();
  const result = ok("trash_message", await run("trash_message", { message_id: hex("1001") }, box));
  assert.deepEqual(result, { status: "ok", account: ACCOUNT, message_id: hex("1001"), thread_id: hex("1000"), changed: true, label_ids: ["Label_1", "TRASH"] });
  const change = sent(box);
  assert.deepEqual([change.number, change.reference, change.add, change.remove, change.targets], [1, "thread-f:1000", ["^k"], TRASH_REMOVES, ["msg-f:1001"]]);
  assert.equal(change.payload.length, 7, "nothing but the label change is sent");
  assert.deepEqual(labelsOf(box, hex("1000")), ["^all", "^i", "^u", "^smartlabel_notification"], "the other messages are untouched");
  // The write names the mailbox version it read just before, as the web client does.
  const writes = box.requests.filter(request => request.path.endsWith("/i/s"));
  assert.deepEqual(writes[0].body, [null, null, null, null, 2]);
  assert.deepEqual(writes[1].body.slice(2), [[1, 7000, null, null, [null, 0], null, 1], null, 2]);
});

test("untrash and unmark-spam do not move mail back to the Inbox", async () => {
  const box = seeded();
  box.message(hex("1001")).message.labels = ["^all", "^k", "^x_1"];
  const untrashed = ok("untrash_message", await run("untrash_message", { message_id: hex("1001") }, box));
  assert.deepEqual(untrashed.label_ids, ["Label_1"]);
  let change = sent(box);
  assert.deepEqual([change.add, change.remove, change.targets], [null, ["^k"], ["msg-f:1001"]]);

  const spam = seeded();
  for (const m of spam.threads.get("thread-f:1000").messages) m.labels = ["^all", "^s"];
  const unmarked = ok("unmark_thread_spam", await run("unmark_thread_spam", { thread_id: hex("1000") }, spam));
  assert.deepEqual(unmarked.messages, [{ message_id: hex("1000"), label_ids: [] }, { message_id: hex("1001"), label_ids: [] }, { message_id: hex("1002"), label_ids: [] }]);
  change = sent(spam);
  assert.deepEqual([change.add, change.remove], [["^lmsc"], UNSPAM_REMOVES]);
  assert.ok(!change.add.includes("^i"));

  const one = seeded();
  one.message(hex("1000")).message.labels = ["^all", "^s"];
  assert.deepEqual(ok("unmark_message_spam", await run("unmark_message_spam", { message_id: hex("1000") }, one)).label_ids, []);
  const trashedThread = seeded();
  for (const m of trashedThread.threads.get("thread-f:1000").messages) m.labels = ["^all", "^k"];
  ok("untrash_thread", await run("untrash_thread", { thread_id: hex("1000") }, trashedThread));
  assert.deepEqual([sent(trashedThread).add, sent(trashedThread).remove], [null, ["^k"]]);
});

test("thread tools change every message currently in the thread, drafts included", async () => {
  const box = seeded();
  const result = ok("trash_thread", await run("trash_thread", { thread_id: hex("1000") }, box));
  assert.deepEqual(result.messages.map(m => [m.message_id, m.label_ids]), [[hex("1000"), ["UNREAD", "CATEGORY_UPDATES", "TRASH"]], [hex("1001"), ["Label_1", "TRASH"]], [hex("1002"), ["DRAFT", "TRASH"]]]);
  assert.deepEqual([result.thread_id, result.changed], [hex("1000"), true]);
  const change = sent(box);
  assert.deepEqual([change.add, change.remove, change.targets], [["^k"], TRASH_REMOVES, ["msg-f:1000", "msg-f:1001", "msg-a:r-9000000000000000001"]]);

  const spam = seeded();
  ok("mark_thread_spam", await run("mark_thread_spam", { thread_id: hex("1000") }, spam));
  assert.deepEqual([sent(spam).add, sent(spam).remove], [["^s", "^lmsc"], SPAM_REMOVES]);
  const single = seeded();
  assert.deepEqual(ok("mark_message_spam", await run("mark_message_spam", { message_id: hex("1000") }, single)).label_ids, ["UNREAD", "CATEGORY_UPDATES", "SPAM"]);
  assert.deepEqual(sent(single).targets, ["msg-f:1000"]);
});

test("browser-composed threads are addressed by the reference Gmail's lookup gives", async () => {
  const box = seeded();
  const result = ok("label_thread", await run("label_thread", { thread_id: hex("2000"), label_ids: ["STARRED"] }, box));
  assert.deepEqual(result.messages, [{ message_id: hex("2001"), label_ids: ["SENT", "STARRED"] }]);
  assert.deepEqual([sent(box).reference, sent(box).targets], ["thread-a:r-9000000000000000003", ["msg-a:r-9000000000000000002"]]);
  const byMessage = seeded();
  const starred = ok("label_message", await run("label_message", { message_id: hex("2001"), label_ids: ["STARRED"] }, byMessage));
  assert.deepEqual([starred.message_id, starred.thread_id, starred.label_ids], [hex("2001"), hex("2000"), ["SENT", "STARRED"]]);
  failed("trash_thread", await run("trash_thread", { thread_id: hex("1001") }, seeded()), "not_found", /message of thread/);
});

test("apply_sensitive tools add exactly TRASH or SPAM", async () => {
  const box = seeded();
  assert.deepEqual(ok("apply_sensitive_message_label", await run("apply_sensitive_message_label", { message_id: hex("1001"), label_option: "TRASH" }, box)).label_ids, ["Label_1", "TRASH"]);
  assert.deepEqual([sent(box).add, sent(box).remove], [["^k"], TRASH_REMOVES]);
  const spam = seeded();
  ok("apply_sensitive_thread_label", await run("apply_sensitive_thread_label", { thread_id: hex("1000"), label_option: "SPAM" }, spam));
  assert.deepEqual([sent(spam).add, sent(spam).targets.length], [["^s", "^lmsc"], 3]);
  for (const name of ["apply_sensitive_message_label", "apply_sensitive_thread_label"]) {
    const id = name.includes("message") ? { message_id: hex("1001") } : { thread_id: hex("1000") };
    const refused = seeded();
    failed(name, await run(name, { ...id, label_option: "LABEL_OPTION_UNSPECIFIED" }, refused), "invalid_input", /TRASH or SPAM/);
    failed(name, await run(name, { ...id, label_option: "INBOX" }, refused), "invalid_input");
    failed(name, await run(name, id, refused), "invalid_input", /label_option is required/);
    assert.equal(refused.requests.length, 0);
  }
});

test("label_message and label_thread add labels the way Gmail's buttons do and refuse TRASH and SPAM", async () => {
  const box = seeded();
  const result = ok("label_message", await run("label_message", { message_id: hex("1001"), label_ids: ["STARRED", "IMPORTANT", "Label_2"] }, box));
  assert.deepEqual(result.label_ids, ["INBOX", "Label_1", "STARRED", "IMPORTANT", "Label_2"]);
  const change = sent(box);
  assert.deepEqual(change.add, ["^t", "^ss_sy", "^io_im", "^imi", "^x_2"]);
  assert.ok(change.remove.includes("^imn") && change.remove.includes("^ss_so") && !change.remove.includes("^t"));
  // A user label is checked against the mailbox before anything is sent.
  assert.deepEqual(box.requests.map(request => request.path.replace("/sync/u/0/i/", "")), ["s", "fd", "/mail/u/0/", "fd", "s", "s"]);

  const category = seeded();
  const moved = ok("label_thread", await run("label_thread", { thread_id: hex("1000"), label_ids: ["CATEGORY_SOCIAL"] }, category));
  assert.deepEqual(moved.messages[0].label_ids, ["INBOX", "UNREAD", "CATEGORY_SOCIAL"]);
  assert.deepEqual([sent(category).add, sent(category).remove.sort()], [["^smartlabel_social"], ["^smartlabel_group", "^smartlabel_notification", "^smartlabel_personal", "^smartlabel_promo"]]);

  for (const [name, id, tool] of [["label_message", { message_id: hex("1001") }, "message"], ["label_thread", { thread_id: hex("1000") }, "thread"]]) {
    const refused = seeded();
    failed(name, await run(name, { ...id, label_ids: ["TRASH"] }, refused), "invalid_input", new RegExp("use trash_" + tool));
    failed(name, await run(name, { ...id, label_ids: ["INBOX", "SPAM"] }, refused), "invalid_input", new RegExp("use mark_" + tool + "_spam"));
    for (const readOnly of ["SENT", "DRAFT", "CHAT"]) failed(name, await run(name, { ...id, label_ids: [readOnly] }, refused), "invalid_input", /read-only/);
    failed(name, await run(name, { ...id, label_ids: ["Receipts"] }, refused), "invalid_input", /label names are not accepted/);
    failed(name, await run(name, { ...id, label_ids: [] }, refused), "invalid_input", /label_ids/);
    failed(name, await run(name, { ...id, label_ids: ["STARRED", "STARRED"] }, refused), "invalid_input", /distinct/);
    assert.equal(refused.requests.length, 0, "refused before any request");
    failed(name, await run(name, { ...id, label_ids: ["Label_404"] }, refused), "not_found", /no label with id Label_404/);
    assert.equal(refused.writes.length, 0, "an unknown label never reaches a write");
  }
});

test("unlabel tools remove labels, allow TRASH and refuse SPAM", async () => {
  const box = seeded();
  const read = ok("unlabel_thread", await run("unlabel_thread", { thread_id: hex("1000"), label_ids: ["UNREAD", "INBOX"] }, box));
  assert.deepEqual(read.messages.map(m => m.label_ids), [["CATEGORY_UPDATES"], ["Label_1"], ["DRAFT"]]);
  // Each message is sent only what it still shows: the unread one both removals, the read one the archive alone,
  // and the draft, which is neither unread nor in the Inbox, nothing.
  const [first, second] = box.writes.map(change);
  assert.equal(box.writes.length, 2);
  assert.deepEqual([first.targets, first.add], [["msg-f:1000"], ["^a"]], "archiving marks the mail archived, as Gmail's Archive button does");
  assert.ok(["^u", "^us", "^i", "^iim"].every(label => first.remove.includes(label)) && !first.remove.includes("^k") && !first.remove.includes("^s"));
  assert.deepEqual([second.targets, second.add, second.remove.includes("^i"), second.remove.includes("^u")], [["msg-f:1001"], ["^a"], true, false]);

  const one = seeded();
  assert.deepEqual(ok("unlabel_message", await run("unlabel_message", { message_id: hex("1001"), label_ids: ["Label_1"] }, one)).label_ids, ["INBOX"]);
  assert.deepEqual([sent(one).add, sent(one).remove, sent(one).targets], [null, ["^x_1"], ["msg-f:1001"]]);
  const trashed = seeded();
  trashed.message(hex("1001")).message.labels = ["^all", "^k"];
  assert.deepEqual(ok("unlabel_message", await run("unlabel_message", { message_id: hex("1001"), label_ids: ["TRASH"] }, trashed)).label_ids, []);
  const category = seeded();
  assert.deepEqual(ok("unlabel_message", await run("unlabel_message", { message_id: hex("1000"), label_ids: ["CATEGORY_UPDATES"] }, category)).label_ids, ["INBOX", "UNREAD", "CATEGORY_PERSONAL"], "Gmail files mail without a category under Primary");
  for (const [name, id, tool] of [["unlabel_message", { message_id: hex("1001") }, "message"], ["unlabel_thread", { thread_id: hex("1000") }, "thread"]]) {
    const refused = seeded();
    failed(name, await run(name, { ...id, label_ids: ["SPAM"] }, refused), "invalid_input", new RegExp("use unmark_" + tool + "_spam"));
    assert.equal(refused.requests.length, 0);
  }
});

test("categories: one at a time, and Primary is where mail without another category already is", async () => {
  const refused = seeded();
  failed("label_message", await run("label_message", { message_id: hex("1000"), label_ids: ["CATEGORY_SOCIAL", "CATEGORY_FORUMS"] }, refused), "invalid_input", /Only one CATEGORY_ label/);
  failed("update_message_labels", await run("update_message_labels", { message_id: hex("1000"), add_label_ids: ["CATEGORY_SOCIAL", "CATEGORY_PROMOTIONS"] }, refused), "invalid_input", /Only one CATEGORY_ label/);
  failed("label_thread", await run("label_thread", { thread_id: hex("1000"), label_ids: ["CATEGORY_UPDATES", "CATEGORY_PERSONAL"] }, refused), "invalid_input", /Only one CATEGORY_ label/);
  assert.equal(refused.requests.length, 0);
  // Removing Primary on its own cannot take effect in Gmail: it is reported as no change, not as a failure.
  const primary = seeded();
  primary.message(hex("1000")).message.labels = ["^all", "^i", "^smartlabel_personal"];
  const kept = ok("unlabel_message", await run("unlabel_message", { message_id: hex("1000"), label_ids: ["CATEGORY_PERSONAL"] }, primary));
  assert.deepEqual([kept.changed, kept.label_ids, primary.writes.length], [false, ["INBOX", "CATEGORY_PERSONAL"], 0]);
  const also = ok("update_message_labels", await run("update_message_labels", { message_id: hex("1000"), remove_label_ids: ["CATEGORY_PERSONAL", "INBOX"] }, primary));
  assert.deepEqual([also.changed, also.label_ids], [true, ["CATEGORY_PERSONAL"]]);
  assert.ok(!sent(primary).remove.includes("^smartlabel_personal"));
  // Moving out of Primary is a real change.
  const moving = seeded();
  moving.message(hex("1000")).message.labels = ["^all", "^smartlabel_personal"];
  assert.deepEqual(ok("update_message_labels", await run("update_message_labels", { message_id: hex("1000"), add_label_ids: ["CATEGORY_FORUMS"], remove_label_ids: ["CATEGORY_PERSONAL"] }, moving)).label_ids, ["CATEGORY_FORUMS"]);
});

test("a label a message already shows is never re-applied to it", async () => {
  // A red star is still a star: adding STARRED alongside a new label must not turn it yellow.
  const box = seeded();
  box.message(hex("1001")).message.labels = ["^all", "^i", "^t", "^ss_sr"];
  const result = ok("label_message", await run("label_message", { message_id: hex("1001"), label_ids: ["STARRED", "Label_2"] }, box));
  assert.deepEqual([result.changed, result.label_ids], [true, ["INBOX", "STARRED", "Label_2"]]);
  assert.deepEqual([sent(box).add, sent(box).remove], [["^x_2"], null]);
  assert.ok(box.message(hex("1001")).message.labels.includes("^ss_sr"));
  // Starring a thread leaves the already-starred message alone and stars the others together.
  const mixed = seeded();
  mixed.message(hex("1000")).message.labels = ["^all", "^i", "^t", "^ss_sr"];
  const starred = ok("label_thread", await run("label_thread", { thread_id: hex("1000"), label_ids: ["STARRED"] }, mixed));
  assert.deepEqual(starred.messages.map(m => m.label_ids.includes("STARRED")), [true, true, true]);
  assert.deepEqual([sent(mixed).targets, sent(mixed).add], [["msg-f:1001", "msg-a:r-9000000000000000001"], ["^t", "^ss_sy"]]);
  assert.ok(mixed.message(hex("1000")).message.labels.includes("^ss_sr") && !mixed.message(hex("1000")).message.labels.includes("^ss_sy"));
  // Marking a thread not important does not stamp "not important" on messages that never were.
  const important = seeded();
  important.message(hex("1001")).message.labels = ["^all", "^i", "^io_im"];
  ok("unlabel_thread", await run("unlabel_thread", { thread_id: hex("1000"), label_ids: ["IMPORTANT"] }, important));
  assert.deepEqual([sent(important).targets, sent(important).add], [["msg-f:1001"], ["^imn"]]);
  // When a later part of a split change fails, the answer says an earlier part was applied.
  const split = seeded();
  const push = split.writes.push.bind(split.writes);
  split.writes.push = write => { const count = push(write); if (count === 2) split.acknowledge = 5; return count; };
  failed("unlabel_thread", await run("unlabel_thread", { thread_id: hex("1000"), label_ids: ["UNREAD", "INBOX"] }, split), "site_error", /status 5.*already been applied to 1 other message/);
  assert.equal(split.writes.length, 2);
});

test("update_message_labels adds and removes in one change and refuses TRASH and SPAM both ways", async () => {
  const box = seeded();
  const result = ok("update_message_labels", await run("update_message_labels", { message_id: hex("1001"), add_label_ids: ["Label_2", "UNREAD"], remove_label_ids: ["Label_1", "INBOX"] }, box));
  assert.deepEqual(result, { status: "ok", account: ACCOUNT, message_id: hex("1001"), thread_id: hex("1000"), changed: true, label_ids: ["Label_2", "UNREAD"] });
  const change = sent(box);
  assert.ok(change.add.includes("^x_2") && change.add.includes("^u") && change.add.includes("^a"));
  assert.ok(change.remove.includes("^x_1") && change.remove.includes("^i") && !change.remove.includes("^u"));
  ok("update_message_labels", await run("update_message_labels", { message_id: hex("1000"), remove_label_ids: ["UNREAD"] }, seeded()));
  ok("update_message_labels", await run("update_message_labels", { message_id: hex("1000"), add_label_ids: ["STARRED"], remove_label_ids: [] }, seeded()));
  const refused = seeded();
  failed("update_message_labels", await run("update_message_labels", { message_id: hex("1001") }, refused), "invalid_input", /at least one label id/);
  failed("update_message_labels", await run("update_message_labels", { message_id: hex("1001"), add_label_ids: [], remove_label_ids: [] }, refused), "invalid_input", /at least one label id/);
  failed("update_message_labels", await run("update_message_labels", { message_id: hex("1001"), add_label_ids: ["STARRED"], remove_label_ids: ["STARRED"] }, refused), "invalid_input", /both added and removed/);
  for (const forbidden of ["TRASH", "SPAM"]) {
    failed("update_message_labels", await run("update_message_labels", { message_id: hex("1001"), add_label_ids: [forbidden] }, refused), "invalid_input", /cannot be added or removed/);
    failed("update_message_labels", await run("update_message_labels", { message_id: hex("1001"), remove_label_ids: [forbidden] }, refused), "invalid_input", /cannot be added or removed/);
  }
  assert.equal(refused.requests.length, 0);
});

test("a change the mail already shows is not sent again", async () => {
  const box = seeded();
  const result = ok("label_message", await run("label_message", { message_id: hex("1001"), label_ids: ["INBOX", "Label_1"] }, box));
  assert.deepEqual([result.changed, result.label_ids], [false, ["INBOX", "Label_1"]]);
  assert.equal(box.writes.length, 0);
  const thread = ok("unlabel_thread", await run("unlabel_thread", { thread_id: hex("1000"), label_ids: ["STARRED"] }, box));
  assert.deepEqual([thread.changed, thread.messages.length], [false, 3]);
  assert.equal(box.writes.length, 0);
  // One message of the thread still differs: the change is sent for the whole thread.
  assert.equal(ok("unlabel_thread", await run("unlabel_thread", { thread_id: hex("1000"), label_ids: ["UNREAD"] }, box)).changed, true);
  assert.equal(box.writes.length, 1);
});

test("once a change is sent, only confirmation or an outright refusal settles it", async () => {
  const unknown = async (name, input, prepare, pattern) => {
    const box = seeded();
    prepare(box);
    failed(name, await run(name, input, box), "outcome_unknown", pattern);
    assert.equal(box.requests.filter(request => request.path.endsWith("/i/s") && Array.isArray(request.body[1])).length, 1, "the change is sent once and never repeated");
  };
  const trash = ["trash_message", { message_id: hex("1001") }];
  await unknown(...trash, box => { box.failWrite = true; }, /unknown whether the change was applied/);
  await unknown("trash_thread", { thread_id: hex("1000") }, box => { box.syncStatus = 503; }, /HTTP 503/);
  // HTTP 200 without Gmail's sync answer says nothing about the change.
  await unknown(...trash, box => { box.writeBody = "<html>proxy error</html>"; }, /HTTP 200 and no readable result/);
  await unknown(...trash, box => { box.writeBody = "{\"not\":\"an array\"}"; }, /no readable result/);
  // An acknowledgement that does not state a status is not a rejection.
  for (const entry of [[1], [1, null, null, 7000], [1, "0"], [2, 0, null, 7000]]) await unknown(...trash, box => { box.ackEntry = entry; }, /did not say whether the change was applied/);
  // Acknowledged, but the mail does not show it (yet): unknown, not a failure and not a success.
  await unknown("label_message", { message_id: hex("1001"), label_ids: ["STARRED"] }, box => { box.applyWrites = false; }, /acknowledged the change, but the thread, read back, does not show it on every targeted message yet/);
  // Acknowledged, and the read that should confirm it fails.
  await unknown(...trash, box => { box.echo = false; box.failReadsAfterWrite = true; }, /acknowledged the change, and the thread could not be read back/);
  // An echo that carries no label data confirms nothing, least of all a removal.
  await unknown("unlabel_message", { message_id: hex("1001"), label_ids: ["Label_1"] }, box => { box.echoLabels = false; box.applyWrites = false; }, /read back, does not show it/);

  // A refusal status is settled by reading the thread back: unchanged means it was not applied.
  const rejected = seeded();
  rejected.acknowledge = 13;
  failed("mark_message_spam", await run("mark_message_spam", { message_id: hex("1001") }, rejected), "site_error", /refused the change \(status 13\) and the thread, read back, has exactly the labels it had before: it was not applied/);
  assert.equal(rejected.writes.length, 1);
  assert.equal(rejected.requests.at(-1).path, "/sync/u/0/i/fd");
  // A refusal status whose read-back fails settles nothing.
  await unknown(...trash, box => { box.acknowledge = 13; box.failReadsAfterWrite = true; }, /answered the change with status 13, and the thread could not be read back/);
  // Nor does a refusal after which the thread shows part of the change: only the additions, or only one message.
  await unknown("update_message_labels", { message_id: hex("1001"), add_label_ids: ["STARRED"], remove_label_ids: ["Label_1"] }, box => { box.acknowledge = 13; box.refusedButApplies = "adds"; }, /status 13, and the thread, read back, shows neither the whole change nor exactly the labels from before/);
  await unknown("trash_thread", { thread_id: hex("1000") }, box => { box.acknowledge = 13; box.refusedButApplies = "first"; }, /shows neither the whole change nor exactly the labels from before/);
  // A redirect in answer to a change is not followed, and says nothing about the change.
  await unknown(...trash, box => { const fetched = box.requests.push.bind(box.requests); box.requests.push = request => { if (request.path.endsWith("/i/s") && Array.isArray(request.body[1])) box.signInRedirect = true; return fetched(request); }; }, /answered the change with a redirect, which was not followed/);
  const refused = seeded();
  refused.syncStatus = 400;
  failed("trash_message", await run("trash_message", { message_id: hex("1001") }, refused), "site_error", /HTTP 400 and refused the change; it was not applied/);
  // Without an echo of the thread, or with one that lacks labels, the change is confirmed by reading the thread again.
  for (const prepare of [box => { box.echo = false; }, box => { box.echoLabels = false; }]) {
    const quiet = seeded();
    prepare(quiet);
    assert.deepEqual(ok("trash_message", await run("trash_message", { message_id: hex("1001") }, quiet)).label_ids, ["Label_1", "TRASH"]);
    assert.equal(quiet.requests.at(-1).path, "/sync/u/0/i/fd");
  }
  failed("trash_message", await run("trash_message", { message_id: "abcdef" }, seeded()), "not_found", /no message with id abcdef/);
  failed("untrash_thread", await run("untrash_thread", { thread_id: "abcdef" }, seeded()), "not_found", /no thread with id abcdef/);
});

test("requests never leave mail.google.com or follow a redirect, so a change cannot be replayed elsewhere", async () => {
  const box = seeded();
  ok("trash_message", await run("trash_message", { message_id: hex("1001") }, box));
  assert.ok(box.requests.length >= 4);
  for (const request of box.requests) assert.deepEqual([request.mode, request.redirect, request.credentials], ["same-origin", "manual", "same-origin"], request.path);
  // A redirect before anything was sent is Gmail asking for a sign-in: nothing is followed, nothing is written.
  const expired = seeded();
  expired.signInRedirect = true;
  failed("trash_message", await run("trash_message", { message_id: hex("1001") }, expired), "not_authenticated", /Sign in/);
  assert.equal(expired.writes.length, 0);
  assert.ok(expired.requests.every(request => !Array.isArray(request.body && request.body[1])), "the change itself was never sent");
  failed("list_labels", await run("list_labels", {}, expired), "not_authenticated", /Sign in/);
  failed("get_thread", await run("get_thread", { thread_id: hex("2000") }, expired), "not_authenticated");
});

test("create_label creates the label with Gmail's own record and reports it", async () => {
  const box = mailbox();
  const result = ok("create_label", await run("create_label", { display_name: "  Travel  " }, box));
  assert.match(result.label_id, /^Label_1\d{17}$/);
  assert.deepEqual({ ...result, label_id: "" }, { status: "ok", account: ACCOUNT, label_id: "", name: "Travel", label_type: "USER", message_list_visibility: "SHOW", label_list_visibility: "LABEL_SHOW", created_parent_label_ids: [] });
  assert.equal(box.writes.length, 1);
  const [number, , , [id, change]] = box.writes[0];
  const record = change[0][0];
  assert.deepEqual([number, id, record.length, record[0], record[1], record[6], record[11], record[12], record[14], record[17], record[20], record[21], record[26]], [1, "^x_" + result.label_id.slice(6), 27, id, "Travel", 1, 10000, 1, null, 2, null, null, 0]);
  assert.ok(box.labels.some(stored => stored[1] === "Travel"));
});

test("create_label creates missing parents first unless told not to", async () => {
  const box = mailbox();
  const result = ok("create_label", await run("create_label", { display_name: "Projects/Beta/Sprint-1", color_preset: "LABEL_COLOR_PRESET_TEAL" }, box));
  assert.deepEqual([result.name, result.color, result.color_preset, result.created_parent_label_ids.length], ["Projects/Beta/Sprint-1", { text_color: "#ffffff", background_color: "#2da2bb" }, "LABEL_COLOR_PRESET_TEAL", 1]);
  assert.deepEqual(box.writes.map(write => write[3][1][0][0][1]), ["Projects/Beta", "Projects/Beta/Sprint-1"], "Projects exists already; only Projects/Beta is created");
  assert.equal(box.writes[0][3][1][0][0][14], null, "parents get Gmail's default settings");
  assert.deepEqual(box.writes[1][3][1][0][0][14], [0xffffff, 0x2da2bb]);
  assert.equal("Label_" + box.writes[0][3][0].slice(3), result.created_parent_label_ids[0]);

  const flat = mailbox();
  const orphan = ok("create_label", await run("create_label", { display_name: "Clients/Acme", auto_create_parent_labels: false, color: { text_color: "#FFFFFF", background_color: "#4A86E8" } }, flat));
  assert.deepEqual([orphan.created_parent_label_ids, orphan.color_preset, flat.writes.length], [[], "LABEL_COLOR_PRESET_BLUE", 1]);
  const deep = mailbox();
  assert.equal(ok("create_label", await run("create_label", { display_name: "A/B/C", auto_create_parent_labels: true }, deep)).created_parent_label_ids.length, 2);
  assert.deepEqual(deep.writes.map(write => write[3][1][0][0][1]), ["A", "A/B", "A/B/C"]);
});

test("create_label applies visibility as a second change, as Gmail's UI does", async () => {
  const box = mailbox();
  const result = ok("create_label", await run("create_label", { display_name: "Quiet", label_list_visibility: "LABEL_SHOW_IF_UNREAD", message_list_visibility: "HIDE" }, box));
  assert.deepEqual([result.label_list_visibility, result.message_list_visibility], ["LABEL_SHOW_IF_UNREAD", "HIDE"]);
  assert.equal(box.writes.length, 2);
  const update = box.writes[1][3][1];
  assert.deepEqual([update.slice(0, 5), update[5][0][1], update[5][0][20], update[5][0][21]], [[null, null, null, null, null], "Quiet", 3, 1]);
  // Asking for the defaults needs no second change.
  const plain = mailbox();
  ok("create_label", await run("create_label", { display_name: "Loud", label_list_visibility: "LABEL_SHOW", message_list_visibility: "SHOW", color_preset: "LABEL_COLOR_PRESET_UNSPECIFIED" }, plain));
  assert.equal(plain.writes.length, 1);
});

test("create_label refuses duplicates, reserved names and bad input without creating anything", async () => {
  const box = mailbox();
  failed("create_label", await run("create_label", { display_name: "projects/ALPHA" }, box), "already_exists", /already has a label named/);
  assert.equal(box.writes.length, 0);
  for (const name of ["Inbox", "TRASH", "all mail"]) failed("create_label", await run("create_label", { display_name: name }, box), "invalid_input", /reserves the label name/);
  for (const bad of [{ display_name: "" }, { display_name: "   " }, { display_name: "/x" }, { display_name: "a//b" }, { display_name: "a^b" }, { display_name: "x".repeat(226) }, { display_name: 5 }, { display_name: "ok", color_preset: "RED" }, { display_name: "ok", color: { text_color: "white", background_color: "#000000" } },
    { display_name: "ok", color: "#ffffff" }, { display_name: "ok", auto_create_parent_labels: "yes" }, { display_name: "ok", label_list_visibility: "HIDE" }, { display_name: "ok", message_list_visibility: "LABEL_HIDE" }]) {
    failed("create_label", await run("create_label", bad, box), "invalid_input");
  }
  assert.equal(box.requests.length, 1, "only the duplicate check reached Gmail");
  // A failure after parents were created says which labels now exist.
  const partial = mailbox();
  let writes = 0;
  const original = partial.labels.push.bind(partial.labels);
  partial.labels.push = record => { writes++; if (writes === 2) partial.acknowledge = 9; return original(record); };
  const result = failed("create_label", await run("create_label", { display_name: "New/Child/Leaf" }, partial), "site_error", /Parent labels created before this failure: Label_\d+, Label_\d+\./);
  assert.match(result.error_message, /refused the label change \(status 9\) and the label list, read back, is as it was before: it was not applied/);
  const unknown = mailbox();
  unknown.failWrite = true;
  failed("create_label", await run("create_label", { display_name: "Unknown" }, unknown), "outcome_unknown", /unknown whether the change was applied/);
});

test("update_label changes only the given fields and keeps the rest", async () => {
  const box = mailbox();
  const renamed = ok("update_label", await run("update_label", { label_id: "Label_3", display_name: "Projects/Gamma" }, box));
  assert.deepEqual(renamed, { status: "ok", account: ACCOUNT, label_id: "Label_3", name: "Projects/Gamma", label_type: "USER", message_list_visibility: "SHOW", label_list_visibility: "LABEL_SHOW_IF_UNREAD", color: { text_color: "#ffffff", background_color: "#fb4c2f" }, color_preset: "LABEL_COLOR_PRESET_RED", changed: true });
  const [number, , , [id, change]] = box.writes[0];
  const record = change[5][0];
  assert.deepEqual([number, id, change.slice(0, 5), record.length, record[1], record[14], record[20], record[21], record[24], record[26]], [1, "^x_3", [null, null, null, null, null], 27, "Projects/Gamma", [16777215, 16469039], 3, 2, 0, 0]);

  const recoloured = ok("update_label", await run("update_label", { label_id: "Label_3", color_preset: "LABEL_COLOR_PRESET_DARK_BLUE" }, box));
  assert.deepEqual([recoloured.name, recoloured.color_preset, recoloured.label_list_visibility], ["Projects/Gamma", "LABEL_COLOR_PRESET_DARK_BLUE", "LABEL_SHOW_IF_UNREAD"]);
  const hidden = ok("update_label", await run("update_label", { label_id: "Label_1", label_list_visibility: "LABEL_SHOW", message_list_visibility: "SHOW" }, box));
  assert.deepEqual([hidden.name, hidden.label_list_visibility, hidden.message_list_visibility, hidden.color, hidden.threads_total], ["Receipts", "LABEL_SHOW", "SHOW", undefined, 4]);
  const custom = ok("update_label", await run("update_label", { label_id: "Label_2", color: { text_color: "#0d3472", background_color: "#b6cff5" } }, box));
  assert.deepEqual([custom.color, custom.color_preset], [{ text_color: "#0d3472", background_color: "#b6cff5" }, "LABEL_COLOR_PRESET_UNSPECIFIED"]);
  assert.equal(box.writes.length, 4);
});

test("update_label sends nothing when nothing would change", async () => {
  const box = mailbox();
  for (const input of [{ label_id: "Label_3" }, { label_id: "Label_3", color_preset: "LABEL_COLOR_PRESET_UNSPECIFIED", label_list_visibility: "LABEL_LIST_VISIBILITY_UNSPECIFIED", message_list_visibility: "MESSAGE_LIST_VISIBILITY_UNSPECIFIED" },
    { label_id: "Label_3", display_name: "Projects/Alpha", color_preset: "LABEL_COLOR_PRESET_RED", label_list_visibility: "LABEL_SHOW_IF_UNREAD", message_list_visibility: "SHOW" }]) {
    const result = ok("update_label", await run("update_label", input, box));
    assert.deepEqual([result.changed, result.name, result.color_preset], [false, "Projects/Alpha", "LABEL_COLOR_PRESET_RED"]);
  }
  assert.equal(box.writes.length, 0);
});

test("update_label refuses system labels, unknown labels, name clashes and bad input", async () => {
  const box = mailbox();
  for (const id of ["INBOX", "CATEGORY_SOCIAL", "Receipts", "label_1", "^x_1"]) failed("update_label", await run("update_label", { label_id: id, display_name: "x" }, box), "invalid_input", /user label id/);
  assert.equal(box.requests.length, 0);
  failed("update_label", await run("update_label", { label_id: "Label_404", display_name: "x" }, box), "not_found", /no label with id Label_404/);
  failed("update_label", await run("update_label", { label_id: "Label_1", display_name: "PROJECTS" }, box), "already_exists", /another label named/);
  failed("update_label", await run("update_label", { label_id: "Label_1", display_name: "Spam" }, box), "invalid_input", /reserves/);
  for (const bad of [{ display_name: "x" }, { label_id: "Label_1", display_name: "" }, { label_id: "Label_1", display_name: "a/" }, { label_id: "Label_1", color_preset: "BLUE" }, { label_id: "Label_1", label_list_visibility: "SHOW" }, { label_id: "Label_1", color: { text_color: "#fff" } }]) {
    failed("update_label", await run("update_label", bad, box), "invalid_input");
  }
  assert.equal(box.writes.length, 0);
  // Renaming a label to its own name in another case is allowed.
  assert.equal(ok("update_label", await run("update_label", { label_id: "Label_1", display_name: "RECEIPTS" }, box)).name, "RECEIPTS");
  const ignored = mailbox();
  ignored.applyWrites = false;
  failed("update_label", await run("update_label", { label_id: "Label_1", display_name: "Renamed" }, ignored), "outcome_unknown", /acknowledged the label change, but the label list, read back, does not show it yet/);
  assert.equal(ignored.writes.length, 1);
  for (const prepare of [box => { box.ackEntry = [1]; }, box => { box.writeBody = "garbage"; }, box => { box.echo = false; box.failReadsAfterWrite = true; }]) {
    for (const [name, input] of [["update_label", { label_id: "Label_1", display_name: "Renamed" }], ["create_label", { display_name: "Brand new" }]]) {
      const unsettled = mailbox();
      prepare(unsettled);
      failed(name, await run(name, input, unsettled), "outcome_unknown", /list_labels/);
      assert.equal(unsettled.writes.length, 1);
    }
  }
  const quiet = mailbox();
  quiet.echo = false;
  assert.equal(ok("update_label", await run("update_label", { label_id: "Label_1", display_name: "Renamed" }, quiet)).name, "Renamed");
  const rejected = mailbox();
  rejected.acknowledge = 3;
  failed("update_label", await run("update_label", { label_id: "Label_1", display_name: "Renamed" }, rejected), "site_error", /refused the label change \(status 3\).*not applied/);
  const unreadable = mailbox();
  unreadable.acknowledge = 3;
  unreadable.failReadsAfterWrite = true;
  failed("update_label", await run("update_label", { label_id: "Label_1", display_name: "Renamed" }, unreadable), "outcome_unknown", /status 3/);
  // Refused, yet the label read back is neither as asked nor as before: not "not applied".
  const half = mailbox();
  half.acknowledge = 3;
  half.refusedButApplies = "adds";
  failed("update_label", await run("update_label", { label_id: "Label_1", display_name: "Renamed", color_preset: "LABEL_COLOR_PRESET_RED" }, half), "outcome_unknown", /status 3, and the label list, read back, shows neither the whole change nor the label as it was before/);
  assert.equal(half.writes.length, 1);
  const offline = mailbox();
  offline.failWrite = true;
  failed("update_label", await run("update_label", { label_id: "Label_1", display_name: "Renamed" }, offline), "outcome_unknown");
});
