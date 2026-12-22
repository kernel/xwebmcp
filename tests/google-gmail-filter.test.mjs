import assert from "node:assert/strict";
import test from "node:test";
import { conforms, definition, filter, mailbox, run } from "./google-gmail-page.mjs";
import { FakeGmail } from "./google-gmail-ui-page.mjs";

const ok = result => { assert.equal(result.status, "ok", JSON.stringify(result)); assert.deepEqual(conforms(definition("create_filter").tool.outputSchema, result), []); return result; };
const failed = (result, kind, pattern) => { assert.equal(result.status, "error", JSON.stringify(result)); assert.deepEqual(conforms(definition("create_filter").tool.outputSchema, result), []); assert.equal(result.error_kind, kind, result.error_message); if (pattern) assert.match(result.error_message, pattern); return result; };
// A mailbox with the labels of google-gmail-page.mjs (Label_1 Receipts, Label_2 Projects, Label_3 Projects/Alpha) and one filter.
function seeded(knobs) {
  const box = mailbox();
  box.filters.push(filter("1700000000001", "from:(old@example.com)", ["old@example.com", null, null, null, null, null], { 3: 1 }));
  const gmail = new FakeGmail(box, knobs);
  return { box, gmail, call: (input, options) => run("create_filter", input, box, { tab: gmail, ...options }) };
}
const SIMPLE = { criteria: { from: "billing@example.com" }, action: { remove_label_ids: ["UNREAD"] } };

test("create_filter takes the official criteria and action fields in snake_case", () => {
  const { tool } = definition("create_filter");
  assert.deepEqual([Object.keys(tool.inputSchema.properties), tool.inputSchema.required], [["criteria", "action"], ["criteria", "action"]]);
  assert.deepEqual(Object.keys(tool.inputSchema.properties.criteria.properties).sort(), ["contain_words", "does_not_contain_words", "from", "has_attachment", "query", "size", "size_comparison", "subject", "to"]);
  assert.deepEqual(tool.inputSchema.properties.criteria.properties.size_comparison.enum, ["SIZE_COMPARISON_UNSPECIFIED", "SMALLER", "LARGER"]);
  assert.deepEqual(Object.keys(tool.inputSchema.properties.action.properties), ["add_label_ids", "remove_label_ids"]);
  assert.deepEqual(Object.keys(tool.outputSchema.oneOf[0].properties).sort(), ["account", "action", "criteria", "id", "status"]);
  assert.match(tool.description, /Not idempotent, unlike the official tool.*check list_filters/s);
  assert.ok(["outcome_unknown", "canceled", "not_authenticated"].every(kind => tool.outputSchema.oneOf[1].properties.error_kind.enum.includes(kind)));
});

test("create_filter refuses a wrong page, a signed-out tab and criteria or actions Gmail's form cannot express, before touching Gmail", async () => {
  const untouched = ({ box, gmail }) => { assert.deepEqual([gmail.log, gmail.hashes, gmail.panel, box.requests.length, box.filters.length], [[], [], undefined, 0, 1]); };
  for (const [options, kind] of [[{ origin: "https://www.google.com" }, "wrong_page"], [{ signedIn: false }, "not_authenticated"]]) {
    const state = seeded();
    failed(await state.call(SIMPLE, options), kind);
    untouched(state);
  }
  const C = SIMPLE.criteria, A = SIMPLE.action;
  for (const [input, pattern] of [
    [null], ["text"], [{ criteria: C }, /action is required/], [{ action: A }, /criteria is required/], [{ ...SIMPLE, extra: 1 }, /Unknown input field/], [{ criteria: [], action: A }, /must be an object/],
    [{ criteria: {}, action: A }, /at least one of from/], [{ criteria: { has_attachment: false }, action: A }, /at least one of from/], [{ criteria: { ...C, label: "x" }, action: A }, /Unknown criteria field: label/], [{ criteria: C, action: { ...A, forward: "x@example.com" } }, /Unknown action field: forward/],
    [{ criteria: C, action: {} }, /at least one label/], [{ criteria: C, action: { add_label_ids: [], remove_label_ids: [] } }, /at least one label/],
    // query is mutually exclusive with the word lists.
    [{ criteria: { query: "list:dev", contain_words: ["alpha"] }, action: A }, /query cannot be combined with contain_words or does_not_contain_words/], [{ criteria: { query: "list:dev", does_not_contain_words: ["alpha"] }, action: A }, /query cannot be combined/],
    [{ criteria: { contain_words: "alpha" }, action: A }, /plain words or phrases/], [{ criteria: { contain_words: ["from:someone"] }, action: A }, /put search operators in criteria\.query/], [{ criteria: { does_not_contain_words: ["-alpha"] }, action: A }, /plain words/], [{ criteria: { contain_words: ["say \"hi\""] }, action: A }, /plain words/], [{ criteria: { contain_words: [""] }, action: A }, /plain words/],
    [{ criteria: { from: "Ann Example <ann@example.com>" }, action: A }, /"Name <address>" form is not supported/], [{ criteria: { to: "<ann@example.com>" }, action: A }, /not supported/], [{ criteria: { subject: 7 }, action: A }, /criteria\.subject must be a string/], [{ criteria: { subject: "two\nlines" }, action: A }, /without line breaks/],
    [{ criteria: { ...C, has_attachment: "yes" }, action: A }, /true or false/],
    // size and size_comparison only together.
    [{ criteria: { size: 1000 }, action: A }, /must be given together/], [{ criteria: { ...C, size_comparison: "LARGER" }, action: A }, /must be given together/], [{ criteria: { size: 1000, size_comparison: "SIZE_COMPARISON_UNSPECIFIED" }, action: A }, /must be given together/],
    [{ criteria: { size: 1.5, size_comparison: "LARGER" }, action: A }, /whole number of bytes/], [{ criteria: { size: -1, size_comparison: "SMALLER" }, action: A }, /must be given together/], [{ criteria: { size: 10, size_comparison: "EQUAL" }, action: A }, /SMALLER or LARGER/],
    // At most one user label and one category; only the labels a filter can set.
    [{ criteria: C, action: { add_label_ids: ["Label_1", "Label_2"] } }, /at most one user label; create separate filters/], [{ criteria: C, action: { add_label_ids: ["CATEGORY_SOCIAL", "CATEGORY_UPDATES"] } }, /at most one CATEGORY_ label/],
    [{ criteria: C, action: { add_label_ids: ["INBOX"] } }, /cannot add "INBOX"/], [{ criteria: C, action: { add_label_ids: ["Receipts"] } }, /label names are not accepted/], [{ criteria: C, action: { add_label_ids: ["UNREAD"] } }, /cannot add "UNREAD"/], [{ criteria: C, action: { add_label_ids: ["SPAM"] } }, /cannot add/],
    [{ criteria: C, action: { remove_label_ids: ["STARRED"] } }, /cannot remove "STARRED"/], [{ criteria: C, action: { remove_label_ids: ["Label_1"] } }, /cannot remove/], [{ criteria: C, action: { remove_label_ids: ["TRASH"] } }, /cannot remove/],
    [{ criteria: C, action: { add_label_ids: ["IMPORTANT"], remove_label_ids: ["IMPORTANT"] } }, /IMPORTANT cannot be both added and removed/], [{ criteria: C, action: { add_label_ids: ["STARRED", "STARRED"] } }, /distinct label ids/], [{ criteria: C, action: { add_label_ids: "STARRED" } }, /list of distinct label ids/]
  ]) {
    const state = seeded();
    failed(await state.call(input), "invalid_input", pattern);
    untouched(state);
  }
});

test("create_filter enters criteria and actions in Gmail's two-step form, presses Create filter once and returns the new filter's id", async () => {
  const { box, gmail, call } = seeded({ staleCriteria: { To: "left-over@example.com", "Doesn't have": "stale" }, alsoApplyTicked: true });
  const input = {
    criteria: { from: " billing@example.com ", subject: "Your invoice", contain_words: ["alpha", "beta gamma", "OR"], does_not_contain_words: ["delta", "epsilon zeta"], has_attachment: true, size: 12345, size_comparison: "SMALLER" },
    action: { add_label_ids: ["STARRED", "Label_3", "CATEGORY_UPDATES", "IMPORTANT"], remove_label_ids: ["INBOX", "UNREAD"] }
  };
  const result = ok(await call(input));
  // The criteria Gmail understood: alternatives joined with OR, phrases quoted, bytes as the size unit, and what an
  // earlier use left in the panel (the To field) cleared.
  assert.deepEqual(Object.fromEntries(new URLSearchParams(gmail.created.params)), { from: "billing@example.com", subject: "Your invoice", has: "alpha OR \"beta gamma\" OR \"OR\"", hasnot: "delta \"epsilon zeta\"", attach: "true", size: "12345", sizeoperator: "s_ss", sizeunit: "s_sb" });
  // Exactly the requested actions are ticked: "Also apply filter to matching conversations", ticked by the page, is not.
  assert.deepEqual(gmail.created.ticked, ["Skip the Inbox (Archive it)", "Mark as read", "Star it", "Apply the label:", "Always mark it as important", "Categorize as:"]);
  assert.deepEqual([gmail.created.label, gmail.created.category], ["Projects/Alpha", "Updates"]);
  assert.deepEqual(gmail.log, ["criteria", "create-filter"]);
  const stored = box.filters.at(-1);
  assert.deepEqual([box.filters.length, result.id, stored[5]], [2, stored[0], "^x_3"]);
  assert.deepEqual(result.criteria, { from: "billing@example.com", subject: "Your invoice", contain_words: ["alpha", "beta gamma", "OR"], does_not_contain_words: ["delta", "epsilon zeta"], has_attachment: true, size: 12345, size_comparison: "SMALLER" });
  assert.deepEqual(result.action, input.action);
  // The tab is back on the view it showed, with the form closed.
  assert.deepEqual([gmail.hash, gmail.panel], ["#inbox", null]);
});

test("a query is typed as the filter's \"Has the words\" text, and LARGER, never-important and a lone category map to Gmail's controls", async () => {
  let { gmail, call } = seeded();
  ok(await call({ criteria: { to: "team@example.com", query: "from:(a@example.com OR b@example.com) filename:pdf", size: 5000000, size_comparison: "LARGER" }, action: { add_label_ids: ["TRASH"], remove_label_ids: ["IMPORTANT"] } }));
  assert.deepEqual(Object.fromEntries(new URLSearchParams(gmail.created.params)), { to: "team@example.com", has: "from:(a@example.com OR b@example.com) filename:pdf", size: "5000000", sizeoperator: "s_sl", sizeunit: "s_sb" });
  assert.deepEqual([gmail.created.ticked, gmail.created.label, gmail.created.category], [["Delete it", "Never mark it as important"], "Choose label...", "Choose category..."]);
  ({ gmail, call } = seeded());
  const result = ok(await call({ criteria: { has_attachment: true, size_comparison: "SIZE_COMPARISON_UNSPECIFIED" }, action: { add_label_ids: ["CATEGORY_PERSONAL"] } }));
  assert.deepEqual([gmail.created.params, gmail.created.ticked, gmail.created.category], ["attach=true&sizeoperator=s_sl&sizeunit=s_smb", ["Categorize as:"], "Primary"]);
  assert.deepEqual(result.criteria, { has_attachment: true });
});

test("a label the mailbox does not have is refused before the form is opened", async () => {
  const { box, gmail, call } = seeded();
  failed(await call({ criteria: SIMPLE.criteria, action: { add_label_ids: ["Label_99"] } }), "not_found", /no label with id Label_99.*list_labels.*No filter was created/s);
  assert.deepEqual([gmail.log, gmail.hashes, box.filters.length], [[], [], 1]);
});

test("the filter is not created when Gmail understood other criteria than the request", async () => {
  // A condition this tool does not set (here a date range the form held) shows in the criteria Gmail states.
  let { box, gmail, call } = seeded({ extraCriterion: ["within", "1d"] });
  failed(await call(SIMPLE), "site_error", /understood other criteria.*No filter was created/s);
  assert.deepEqual([gmail.log, box.filters.length, gmail.hash, gmail.panel], [["criteria"], 1, "#inbox", null]);
  // The size unit did not take: Gmail would read the number as megabytes.
  ({ box, gmail, call } = seeded({ sizeKeepsUnit: true }));
  failed(await call({ criteria: { size: 2048, size_comparison: "LARGER" }, action: SIMPLE.action }), "site_error", /understood other criteria/);
  assert.deepEqual([gmail.log, box.filters.length], [["criteria"], 1]);
});

test("every action is confirmed in the slot Gmail stores it in; never-send-to-Spam, whose slot is not known, never is", async () => {
  const spam = seeded();
  const unknown = failed(await spam.call({ criteria: SIMPLE.criteria, action: { remove_label_ids: ["SPAM", "UNREAD"] } }), "outcome_unknown", /does show 1 new filter.*how Gmail stores "never send to Spam" is not known to this tool.*check list_filters/s);
  assert.deepEqual([spam.gmail.created.ticked, spam.box.filters.length, /No filter was created/.test(unknown.error_message)], [["Mark as read", "Never send it to Spam"], 2, false]);
  for (const action of [{ remove_label_ids: ["INBOX"] }, { add_label_ids: ["TRASH"] }, { add_label_ids: ["IMPORTANT"] }, { remove_label_ids: ["IMPORTANT"] }, { add_label_ids: ["CATEGORY_FORUMS"] }, { add_label_ids: ["STARRED", "Label_1"], remove_label_ids: ["UNREAD"] }]) {
    const { box, call } = seeded();
    const result = ok(await call({ criteria: { subject: "Stored as asked", query: "larger:10M" }, action }));
    assert.equal(result.id, box.filters.at(-1)[0], JSON.stringify(action));
  }
  for (const criteria of [{ from: "a@example.com", size: 500, size_comparison: "LARGER" }, { from: "a@example.com", size: 500, size_comparison: "SMALLER", query: "larger:1M" }, { from: "a@example.com", size: 0, size_comparison: "LARGER" }]) {
    const { box, call } = seeded();
    assert.equal(ok(await call({ criteria, action: SIMPLE.action })).id, box.filters.at(-1)[0], JSON.stringify(criteria));
  }
});

test("Google's verify-it's-you check is answered Cancel and reported as something only a person can pass", async () => {
  const { box, gmail, call } = seeded({ verifyOnCategory: true });
  const result = failed(await call({ criteria: SIMPLE.criteria, action: { add_label_ids: ["CATEGORY_SOCIAL"] } }), "not_authenticated", /did not create the filter.*verify it’s you.*answered Cancel.*only a person can pass.*No filter was created/s);
  assert.deepEqual([gmail.log, box.filters.length, gmail.hash, gmail.panel], [["criteria", "create-filter", "dialog:Cancel"], 1, "#inbox", null]);
  assert.doesNotMatch(result.error_message, /outcome|blindly/);
  // The same mailbox still takes a filter that Google does not ask about.
  ok(await call(SIMPLE));
  assert.equal(box.filters.length, 2);
});

test("after Google's check is answered Cancel, only a filter list that was read and shows nothing new means no filter", async () => {
  const CATEGORIZE = { criteria: SIMPLE.criteria, action: { add_label_ids: ["CATEGORY_SOCIAL"] } };
  // When the check comes up, state.then() runs: what the mailbox or the caller does at that moment.
  const asked = then => {
    const state = seeded({ verifyOnCategory: true });
    const dialog = state.gmail.dialog;
    state.gmail.dialog = function (...args) { then(state); return dialog.apply(this, args); };
    return state;
  };
  // A new filter that is not recognisably this call's is in the list: not "no filter", and not this call's either.
  let { box, gmail, call } = asked(state => state.box.filters.push(filter("z000000999*7", "other", ["other@example.com", null, null, null, null, 0, null, 0, [null, 0, 0]], { 3: 1 })));
  let result = failed(await call(CATEGORIZE), "outcome_unknown", /Gmail said: "We need to verify it’s you.*does show 1 new filter\(s\) \(z000000999\*7\)/s);
  assert.doesNotMatch(result.error_message, /No filter was created/);
  assert.deepEqual([gmail.log, box.filters.length], [["criteria", "create-filter", "dialog:Cancel"], 2]);
  // The list cannot be read after the Cancel: the wait ends within the call's time, with the outcome unknown.
  ({ box, gmail, call } = asked(state => { state.gmail.knobs.hangsReads = true; }));
  const started = gmail.clock.now;
  result = failed(await call(CATEGORIZE), "outcome_unknown", /pressed once.*Gmail said: "We need to verify/s);
  assert.doesNotMatch(result.error_message, /No filter was created|does show/);
  assert.deepEqual([gmail.log.at(-1), gmail.clock.now - started < 20000], ["dialog:Cancel", true]);
  // A new filter seen before the check came up is still named when the list cannot be read after the Cancel, and
  // when the dialog is not Google's check at all.
  for (const text of ["We need to verify it’s you to continue", "Something else came up."]) {
    ({ box, gmail, call } = seeded({ on: event => { if (event === "filter") { box.filters.push(filter("z000000999*8", "other", ["other@example.com", null, null, null, null, 0, null, 0, [null, 0, 0]], { 3: 1 })); gmail.later(2000, () => { gmail.knobs.hangsReads = true; gmail.dialog(text, ["Cancel", "Continue"]); }); } }, filterWorks: false }));
    result = failed(await call(SIMPLE), "outcome_unknown", /does show 1 new filter\(s\) \(z000000999\*8\)/);
    assert.doesNotMatch(result.error_message, /No filter was created/);
  }
  // The caller cancels while that list is being read: the press had happened, so the outcome is unknown.
  const controller = new AbortController();
  ({ box, gmail, call } = asked(state => { state.gmail.knobs.hangsReads = true; state.gmail.later(1500, () => controller.abort()); }));
  result = failed(await call(CATEGORIZE, { signal: controller.signal }), "outcome_unknown", /canceled after Gmail had been asked to go ahead/);
  assert.equal(gmail.log.at(-1), "dialog:Cancel");
});

test("Create filter is pressed once: a filter the mailbox's list never shows is outcome_unknown, a slow one is waited for", async () => {
  let { box, gmail, call } = seeded({ filterWorks: false });
  failed(await call(SIMPLE), "outcome_unknown", /pressed once.*did not show a new filter.*check list_filters/s);
  assert.deepEqual([gmail.log, box.filters.length], [["criteria", "create-filter"], 1]);
  ({ box, gmail, call } = seeded({ filterDelay: 7000 }));
  const result = ok(await call(SIMPLE));
  assert.deepEqual([gmail.log, box.filters.length, result.id], [["criteria", "create-filter"], 2, box.filters.at(-1)[0]]);
  assert.deepEqual(gmail.created.ticked, ["Mark as read"]);
});

test("Create filter is not pressed with a dialog in the way, and a failure after the press is outcome_unknown", async () => {
  let { box, gmail, call } = seeded();
  gmail.dialog("Your storage is almost full.", ["OK"]);
  failed(await call(SIMPLE), "site_error", /showing a dialog.*No filter was created/s);
  assert.deepEqual([gmail.log, box.filters.length, gmail.hash, gmail.panel], [["criteria"], 1, "#inbox", null]);
  // A dialog that comes up after the press and is not Google's sign-in check is left alone, its Cancel included.
  ({ box, gmail, call } = seeded({ filterWorks: false, on: event => { if (event === "filter") gmail.dialog("Something went wrong.", ["Cancel", "Retry"]); } }));
  failed(await call(SIMPLE), "outcome_unknown", /did not show a new filter.*Gmail said: "Something went wrong\.CancelRetry"/s);
  assert.deepEqual(gmail.log, ["criteria", "create-filter"]);
  ({ box, gmail, call } = seeded());
  gmail.store = () => { throw new TypeError("page script failed"); };
  const result = failed(await call(SIMPLE), "outcome_unknown", /failed unexpectedly after Gmail had been asked to go ahead.*list_filters/s);
  assert.doesNotMatch(result.error_message, /No filter was created/);
  assert.deepEqual(gmail.log, ["criteria", "create-filter"]);
});

test("only the filter that stores what was asked for is reported: another new filter is not taken for it", async () => {
  // A filter written from elsewhere while this call waits (other criteria) is not this call's filter.
  let { box, gmail, call } = seeded({ filterWorks: false, on: event => { if (event === "filter") box.filters.push(filter("z000000999*1", "from:(other@example.com)", ["other@example.com", null, null, null, null, null], { 3: 1 })); } });
  failed(await call(SIMPLE), "outcome_unknown", /did not show a new filter/);
  assert.equal(box.filters.length, 2);
  // Nor is a new filter with the requested criteria but other stored actions (one more, one fewer, or another one:
  // it also stars, archives, deletes, never sends to Spam, categorizes, ...), another size condition, a size
  // condition nobody asked for, or another label.
  const criteriaOf = (from, size) => [from, null, null, null, null, 0, null, 0, size];
  for (const [input, knobs] of [
    [SIMPLE, { storesOther: { 4: 1 } }], [SIMPLE, { storesOther: { 3: 0 } }], [SIMPLE, { storesOther: { 11: 2 } }], [SIMPLE, { storesOther: { 11: 1 } }], [SIMPLE, { storesOther: { 5: "^x_1" } }],
    [SIMPLE, { storesOther: { 6: 1 } }], [SIMPLE, { storesOther: { 7: 1 } }], [SIMPLE, { storesOther: { 9: 2 } }], [SIMPLE, { storesOther: { 12: 1 } }], [SIMPLE, { storesOther: { 13: "^smartlabel_social" } }], [SIMPLE, { storesOther: { 8: 1 } }], [SIMPLE, { storesOther: { 14: "x@example.com" } }],
    [SIMPLE, { storesOther: { 2: criteriaOf("billing@example.com", [777, 1, 2]) } }], [SIMPLE, { storesOther: { 2: criteriaOf("billing@example.com", [0, 0, 2]) } }], [SIMPLE, { storesOther: { 2: criteriaOf("billing@example.com", [0, 1, 2]) } }],
    [{ criteria: { from: "billing@example.com", size: 0, size_comparison: "LARGER" }, action: SIMPLE.action }, { storesOther: { 2: criteriaOf("billing@example.com", [null, 0, 0]) } }],
    // The size is read from the stored condition itself (bytes, direction, unit), not from the filter's wording:
    // megabytes instead of bytes, smaller instead of larger, or another number are other filters.
    [{ criteria: { from: "billing@example.com", size: 500, size_comparison: "LARGER" }, action: SIMPLE.action }, { storesOther: { 2: criteriaOf("billing@example.com", [500, 0, 0]) } }],
    [{ criteria: { from: "billing@example.com", size: 500, size_comparison: "LARGER" }, action: SIMPLE.action }, { storesOther: { 2: criteriaOf("billing@example.com", [500, 1, 2]) } }],
    [{ criteria: { from: "billing@example.com", size: 500, size_comparison: "SMALLER", query: "larger:500" }, action: SIMPLE.action }, { storesOther: { 2: ["billing@example.com", null, null, "larger:500", null, 0, null, 0, [500, 0, 2]] } }],
    [{ criteria: { from: "billing@example.com", size: 500, size_comparison: "LARGER" }, action: SIMPLE.action }, { storesOther: { 2: criteriaOf("billing@example.com", [5000, 0, 2]) } }],
    [{ criteria: SIMPLE.criteria, action: { add_label_ids: ["IMPORTANT"] } }, { storesOther: { 11: 2 } }], [{ criteria: SIMPLE.criteria, action: { remove_label_ids: ["IMPORTANT"] } }, { storesOther: { 11: 1 } }],
    [{ criteria: SIMPLE.criteria, action: { add_label_ids: ["CATEGORY_SOCIAL"] } }, { storesOther: { 13: "^smartlabel_promo" } }], [{ criteria: SIMPLE.criteria, action: { remove_label_ids: ["SPAM"] } }, { storesOther: { 9: null } }],
    [{ criteria: SIMPLE.criteria, action: { remove_label_ids: ["INBOX"] } }, { storesOther: { 6: 0 } }], [{ criteria: SIMPLE.criteria, action: { add_label_ids: ["TRASH"] } }, { storesOther: { 7: 0 } }],
    [{ criteria: SIMPLE.criteria, action: { add_label_ids: ["Label_2"] } }, { storesOther: { 5: "^x_1" } }]
  ]) {
    ({ box, gmail, call } = seeded(knobs));
    const result = failed(await call(input), "outcome_unknown", /pressed once.*did not show a new filter that stores exactly what was asked for.*does show 1 new filter\(s\) \(z000000\d+\*\d+\) whose stored settings could not be matched.*check list_filters/s);
    assert.doesNotMatch(result.error_message, /No filter was created/);
    assert.deepEqual([gmail.log, box.filters.length], [["criteria", "create-filter"], 2]);
  }
  // Two new filters that both match cannot be told apart either.
  ({ box, gmail, call } = seeded({ on: event => { if (event === "filter") box.filters.push(filter("z000000999*2", "criteria", criteriaOf("billing@example.com", [null, 0, 0]), { 3: 1 })); } }));
  failed(await call(SIMPLE), "outcome_unknown");
  assert.equal(box.filters.length, 3);
});

test("a canceled create_filter stops before the last press, or reports an unknown outcome after it", async () => {
  let { box, gmail, call } = seeded();
  failed(await call(SIMPLE, { signal: AbortSignal.abort() }), "canceled", /canceled before/);
  assert.deepEqual([gmail.log, gmail.hashes, box.requests.length, box.filters.length], [[], [], 0, 1]);
  // Canceled between the two steps: the actions are never confirmed and the form is closed again.
  const between = new AbortController();
  ({ box, gmail, call } = seeded());
  const actions = gmail.actions;
  gmail.actions = function (...args) { between.abort(); return actions.apply(this, args); };
  failed(await call(SIMPLE, { signal: between.signal }), "canceled");
  assert.deepEqual([gmail.log, box.filters.length, gmail.hash, gmail.panel], [["criteria"], 1, "#inbox", null]);
  const after = new AbortController();
  ({ box, gmail, call } = seeded({ filterDelay: 4000 }));
  const store = gmail.store;
  gmail.store = function (...args) { after.abort(); return store.apply(this, args); };
  failed(await call(SIMPLE, { signal: after.signal }), "outcome_unknown", /canceled after Gmail had been asked to go ahead.*list_filters/s);
  assert.deepEqual(gmail.log, ["criteria", "create-filter"]);
  // Gmail not answering uses up the call's time and no more.
  ({ box, gmail, call } = seeded({ hangsReads: true }));
  failed(await call(SIMPLE), "site_error", /did not answer within the time this call has\. No filter was created/);
  assert.deepEqual([gmail.log, gmail.hashes], [[], []]);
});

test("a tab without Gmail's English search options is a wrong page for create_filter", async () => {
  const { box, gmail, call } = seeded({ english: false });
  failed(await call(SIMPLE), "wrong_page", /search options.*English interface.*No filter was created/s);
  assert.deepEqual([gmail.log, gmail.hashes, box.filters.length], [[], [], 1]);
});
