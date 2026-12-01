// A fabricated Gmail for the mail.google.com tool tests: an in-memory mailbox behind the endpoints the tools call,
// answering in the web client's positional wire shapes. Nothing here is real mail and nothing contacts Google.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

export const ORIGIN = "https://mail.google.com";
export const ACCOUNT = "owner@example.com";
export const registry = JSON.parse(readFileSync(new URL("../registry.json", import.meta.url), "utf8"));
// The tools that work Gmail's compose and filter controls in the page (tested with google-gmail-ui-page.mjs), and
// the tools that only make Gmail's own requests.
export const GMAIL_UI_TOOLS = ["create_draft", "create_filter", "forward", "reply", "send_message", "update_draft"];
const MAIL_TOOLS = registry.tools.filter(entry => entry.domain === "google.com" && entry.url_patterns[0] === "https://mail.google.com/*").map(entry => entry.tool);
export const GMAIL_TOOLS = MAIL_TOOLS.filter(name => !GMAIL_UI_TOOLS.includes(name));
const sources = Object.fromEntries(MAIL_TOOLS.map(name => [name, readFileSync(new URL(`../domains/google.com/${name}.js`, import.meta.url), "utf8")]));
// The tool's metadata as plain data of this realm, plus its execute function.
export const definition = name => {
  const [tool] = runInNewContext(`(${sources[name].trim()})`, { URL });
  return { ...JSON.parse(JSON.stringify({ kind: tool.kind, match: tool.match, tool: tool.tool })), execute: tool.execute };
};
export const librarySource = readFileSync(new URL("../lib/google-gmail.js", import.meta.url), "utf8");
export const uiLibrarySource = readFileSync(new URL("../lib/google-gmail-ui.js", import.meta.url), "utf8");

export const hex = decimal => BigInt(decimal).toString(16);
const sparse = (length, entries) => { const out = new Array(length).fill(null); for (const [index, value] of Object.entries(entries)) out[index] = value; return out; };

// --- mailbox ---------------------------------------------------------------------------------------------------
let clock = 1790000000000;
export function message(decimal, fields = {}) {
  clock += 60000;
  return {
    sync_id: fields.sync_id || `msg-f:${decimal}`, decimal: String(decimal),
    from: fields.from || [1, "sender@example.com", "Sam Sender"], to: fields.to || [[1, ACCOUNT, "Olive Owner"]], cc: fields.cc || null, bcc: fields.bcc || null,
    date: fields.date || clock, labels: fields.labels || ["^all", "^i", "^u"], subject: fields.subject ?? "Fabricated subject", snippet: fields.snippet ?? "Fabricated snippet",
    html: fields.html ?? "<div>Hello <b>there</b><br>second line</div>", attachments: fields.attachments || [], header: fields.header || `<${decimal}@mail.example.com>`,
    raw: fields.raw || `Message-ID: <${decimal}@mail.example.com>\r\nSubject: Fabricated subject\r\n\r\nHello there`
  };
}
export function thread(decimal, messages, fields = {}) {
  return { sync_id: fields.sync_id || `thread-f:${decimal}`, decimal: String(decimal), subject: fields.subject ?? messages[0].subject, messages };
}
const userLabel = (id, name, extra = {}) => sparse(28, { 0: id, 1: name, 6: 1, 11: 10000, 17: 2, 20: 2, 21: 2, 23: 1, 24: 0, 27: 2, ...extra });
const systemLabel = (id, extra = {}) => sparse(28, { 0: id, 1: id, 6: 1, 17: 5, 23: 1, 24: 0, 27: 5, ...extra });

export function mailbox() {
  clock = 1790000000000;
  const box = {
    version: 7000, account: ACCOUNT, userPath: "/u/0", ik: "0123abcdef", xsrf: "fabricated-xsrf-token:1790000000000",
    labels: [
      systemLabel("^i"), systemLabel("^k", { 20: 1 }), systemLabel("^s", { 20: 1 }), systemLabel("^t"), systemLabel("^f"), systemLabel("^r"), systemLabel("^io_im", { 20: 1 }), systemLabel("^all", { 20: 1 }),
      userLabel("^x_1", "Receipts", { 20: 1, 21: 1 }), userLabel("^x_2", "Projects"), userLabel("^x_3", "Projects/Alpha", { 14: [16777215, 16469039], 20: 3 })
    ],
    counts: [["^i", 2, 3], ["^x_1", 0, 4], ["^k", 0, 1], ["^afw"]],
    filters: [],
    threads: new Map(),
    requests: [], writes: [],
    // Test knobs.
    acknowledge: 0, ackEntry: undefined, refusedButApplies: null, echo: true, echoLabels: true, applyWrites: true, failWrite: false, writeBody: null, failReadsAfterWrite: false,
    listLabels: true, detailLabels: true, nameMatches: true,
    status: 200, syncStatus: null, signInRedirect: false, conversationLookup: true, downloadStatus: 200, downloadUrl: "https://mail-attachment.googleusercontent.com/attachment/u/0/"
  };
  box.add = item => { box.threads.set(item.sync_id, item); return item; };
  box.message = id => [...box.threads.values()].flatMap(t => t.messages.map(m => ({ thread: t, message: m }))).find(found => hex(found.message.decimal) === id || found.message.sync_id === id);
  return box;
}
export const filter = (id, text, criteria, actions = {}) => sparse(17, { 0: id, 1: text, 2: criteria, 3: 0, 4: 0, 6: 0, 7: 0, 16: id, ...actions });

// --- wire shapes -------------------------------------------------------------------------------------------------
const attachmentWire = attachment => [1, attachment.part, 1, [0, "https://mail.google.com/mail/?ui=2&fabricated=1", attachment.filename, attachment.mime, attachment.size || 10, []]];
const listMessage = (m, withLabels = true) => sparse(90, { 0: m.sync_id, 1: m.from, 6: m.date, 9: m.snippet, 10: withLabels ? [...m.labels] : null, 17: m.date + 5, ...(m.sync_id.startsWith("msg-a:") ? { 47: m.decimal } : { 55: hex(m.decimal) }) });
const listThread = (t, version, withLabels = true) => [sparse(25, { 0: t.subject, 1: t.messages.at(-1).snippet, 2: t.messages.at(-1).date, 3: t.sync_id, 4: t.messages.map(m => listMessage(m, withLabels)), ...(t.sync_id.startsWith("thread-a:") ? { 17: t.decimal } : { 19: hex(t.decimal) }) }), version];
const detailThread = (t, version, withLabels = true) => [
  t.sync_id,
  [sparse(21, { 0: t.sync_id, 1: t.subject, 2: t.messages.at(-1).snippet, 3: t.messages.at(-1).date, 13: t.decimal, ...(t.sync_id.startsWith("thread-f:") ? { 15: hex(t.decimal) } : {}) }),
    t.messages.map(m => sparse(57, { 0: m.sync_id, 1: m.from, 2: m.date, 3: withLabels ? [...m.labels] : null, 6: m.date + 5, 10: m.snippet, 12: m.attachments.length ? m.attachments.map(attachmentWire) : null, 24: m.decimal, 39: m.header }))],
  t.messages.map(m => [m.sync_id, sparse(55, { 0: m.to, 1: m.cc, 2: m.bcc, 4: m.subject, 5: [null, [[0, null, [null, m.html], 12345]], 0], 6: m.snippet, 7: m.header, 11: [1, m.from[1]], 13: m.attachments.length ? m.attachments.map(a => [attachmentWire(a), null, ""]) : null, 16: m.date + 5, 28: m.decimal, ...(m.sync_id.startsWith("msg-f:") ? { 34: hex(m.decimal) } : {}) })]),
  null, version
];

// A small subset of Gmail search, enough for the queries the tools build and the tests type: terms that must all
// hold, quoted phrases (literal text), a negated term or one-term group, and grouping parentheses, which are ignored.
// Like Gmail it matches conversations and names one matching message of each (the latest).
function search(box, query) {
  const tokens = query.match(/-\([^)]*\)|"[^"]*"|[^\s()]+/g) || [];
  const anywhere = tokens.some(token => ["in:anywhere", "in:trash", "in:spam"].includes(token));
  const holds = (term, m) => {
    if (term.startsWith("\"")) return (m.subject + " " + m.snippet).toLowerCase().includes(term.slice(1, -1).toLowerCase());
    if (/^-\(.*\)$/.test(term)) return !holds(term.slice(2, -1).trim(), m);
    if (term === "in:anywhere") return true;
    if (term === "in:spam") return m.labels.includes("^s");
    if (term === "in:trash") return m.labels.includes("^k");
    if (term === "-in:spam") return !m.labels.includes("^s");
    if (term === "-in:trash") return !m.labels.includes("^k");
    if (term === "in:^r") return m.labels.includes("^r");
    if (/^-in:\^/.test(term)) return !m.labels.includes(term.slice(4));
    if (term.startsWith("subject:")) return m.subject.toLowerCase().includes(term.slice(8).toLowerCase());
    return (m.subject + " " + m.snippet).toLowerCase().includes(term.toLowerCase());
  };
  const matches = m => (anywhere || !(m.labels.includes("^k") || m.labels.includes("^s"))) && tokens.every(token => holds(token, m));
  return [...box.threads.values()].map(t => ({ thread: t, matched: t.messages.filter(matches).at(-1) })).filter(found => found.matched)
    .sort((a, b) => b.thread.messages.at(-1).date - a.thread.messages.at(-1).date);
}

function sync(box, endpoint, body, context) {
  const capabilities = context[2] || [];
  if (endpoint === "bv") {
    const [, size, , query, , , , , , , ] = body[0];
    const token = body[0][15][13];
    const offset = token ? Number(token.replace("cursor-", "")) : 0;
    const found = search(box, query);
    const page = found.slice(offset, offset + size);
    const more = offset + size < found.length;
    return sparse(20, { 0: 0, 3: more ? 1 : 0, 4: box.version, 11: [offset + 1, offset + page.length], 13: sparse(10, { 4: query, ...(more ? { 8: "cursor-" + (offset + size) } : {}), 9: "refresh-token" }),
      19: [[2, page.map(found => listThread(found.thread, box.version, box.listLabels)), 0, [page.map(found => found.matched.snippet), page.map(found => (box.nameMatches ? [[found.matched.sync_id]] : []))]]] });
  }
  if (endpoint === "fd") {
    const ids = body[0].map(entry => entry[0]);
    return [0, ids.map(id => (box.threads.has(id) ? detailThread(box.threads.get(id), box.version, box.detailLabels) : [id])), ids.filter(id => !box.threads.has(id)), null, [box.version]];
  }
  // endpoint "s"
  if (Array.isArray(body[0])) {
    const labels = box.labels.filter(record => record[17] !== 5 || capabilities[31] === 1).map(record => [record, 100]);
    const items = [[[`thread-f:1`, null, []]], ...(capabilities[21] === 1 ? box.filters.map(record => [null, null, [null, record]]) : [])];
    const counts = capabilities[12] === 1 ? [box.counts.map(entry => (capabilities[25] === 1 ? entry : entry.slice(0, 2)))] : null;
    return [null, [0, null, labels, null, ["1", "2"], items, 1, box.version, null, null, "token"], counts, [box.version]];
  }
  const operation = Array.isArray(body[1]) ? body[1][0][0] : null;
  if (!operation) return [null, null, null, [box.version]];
  box.writes.push(JSON.parse(JSON.stringify(operation)));
  if (box.ackEntry !== undefined) return [[[box.ackEntry]], [0, null, null, null, [], null, 0, box.version], null, [box.version]];
  const refused = box.acknowledge !== 0;
  // A refusal status normally means nothing happened; refusedButApplies models Gmail applying part of it anyway:
  // "adds" (only the additions) or "first" (only the first targeted message).
  if (refused && !box.refusedButApplies) return [[[[operation[0], box.acknowledge, null, box.version]]], [0, null, null, null, [], null, 0, box.version], null, [box.version]];
  box.version += 10;
  if (Array.isArray(operation[1])) {
    const [threadId, payload] = operation[1];
    const [add, sentRemove, sentTargets] = payload[6];
    const remove = refused && box.refusedButApplies === "adds" ? [] : sentRemove;
    const targets = refused && box.refusedButApplies === "first" ? sentTargets.slice(0, 1) : sentTargets;
    const target = box.threads.get(threadId);
    if (refused && target) {
      for (const m of target.messages.filter(candidate => targets.includes(candidate.sync_id))) { m.labels = m.labels.filter(label => !(remove || []).includes(label)); for (const label of add || []) if (!m.labels.includes(label)) m.labels.push(label); }
      return [[[[operation[0], box.acknowledge, null, box.version]]], [0, null, null, null, [], null, 0, box.version], null, [box.version]];
    }
    if (target && box.applyWrites) {
      for (const m of target.messages.filter(candidate => targets.includes(candidate.sync_id))) {
        m.labels = m.labels.filter(label => !(remove || []).includes(label));
        for (const label of add || []) if (!m.labels.includes(label)) m.labels.push(label);
        // Gmail files a message without a category under Primary.
        if ((remove || []).some(label => label.startsWith("^smartlabel_")) && !m.labels.some(label => label.startsWith("^smartlabel_"))) m.labels.push("^smartlabel_personal");
      }
    }
    const echoed = target && box.echo ? [[[threadId, null, [null, null, null, null, null, null, listThread(target, box.version, box.echoLabels)]]]] : null;
    return [[[[operation[0], 0, null, box.version]]], [0, null, null, null, [], echoed, 0, box.version], null, [box.version]];
  }
  const [labelId, change] = operation[3];
  const creating = Array.isArray(change[0]);
  const sent = creating ? change[0][0] : change[5][0];
  let stored = box.labels.find(record => record[0] === labelId);
  if (refused) {
    // The refused label change that half-applied: the name is saved, the other settings are not.
    if (stored) stored[1] = sent[1];
    return [[[[operation[0], box.acknowledge, null, box.version]]], [0, null, null, null, [], null, 0, box.version], null, [box.version]];
  }
  if (creating) {
    // Like Gmail, a new label is stored shown regardless of the visibility sent with it.
    stored = userLabel(labelId, sent[1], { 8: [5], 12: 1, 14: sent[14], 20: null, 21: 2 });
    if (box.applyWrites) box.labels.push(stored);
  } else if (stored && box.applyWrites) {
    for (const index of [1, 14, 20, 21]) stored[index] = sent[index];
  }
  return [[[[operation[0], 0, null, box.version]]], [0, null, box.echo && stored ? [[stored, box.version]] : null, null, [], null, 0, box.version], null, [box.version]];
}

const escapeHtml = text => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function page(box, url) {
  const view = url.searchParams.get("view");
  if (view === "cv") {
    if (!box.conversationLookup) return { status: 404, text: "gone" };
    const id = url.searchParams.get("th");
    const found = [...box.threads.values()].find(t => hex(t.decimal) === id || t.messages.some(m => hex(m.decimal) === id));
    const records = [["qu", "", "", "0"], ["aos", 1], ["mla", [["other-account@example.com", 0, 0, 1, "Other"]]]];
    if (found) records.push(sparse(32, { 0: "cs", 1: hex(found.decimal), 2: hex(found.messages.at(-1).decimal), 9: found.messages.map(m => hex(m.decimal)), 22: found.subject, ...(found.sync_id.startsWith("thread-a:") ? { 31: found.sync_id } : {}) }));
    else records.push(["cnf"]);
    return { status: 200, text: ")]}'\n\n" + JSON.stringify([records, "0011223344556677"]) };
  }
  if (view === "om") {
    const reference = url.searchParams.get("permmsgid");
    const found = [...box.threads.values()].flatMap(t => t.messages).find(m => m.sync_id === reference || `msg-f:${m.decimal}` === reference);
    if (!found) return { status: 200, text: "<html><head><title>Original Message</title></head><body>The message you requested does not exist.</body></html>" };
    return { status: 200, text: `<html><body><table><tr><th>Message ID</th><td class="message_id">${escapeHtml(found.header)}</td></tr></table><div class="download-links"><a class="download-buttons" href="/mail${box.userPath}?view=att&amp;th=${hex(found.decimal)}&amp;attid=0&amp;disp=comp&amp;safe=1&amp;zw">Download Original</a></div><pre class="raw_message_text" id="raw_message_text">${escapeHtml(found.raw.slice(0, 40))}</pre></body></html>` };
  }
  if (view === "att") {
    const found = [...box.threads.values()].flatMap(t => t.messages).find(m => hex(m.decimal) === url.searchParams.get("th"));
    // Gmail answers the download with a redirect to its download host; a followed fetch ends up there.
    return found && box.downloadStatus === 200 ? { status: 200, text: found.raw, url: box.downloadUrl } : { status: found ? box.downloadStatus : 404, text: "", url: box.downloadUrl };
  }
  return { status: 404, text: "" };
}

// --- running a tool -----------------------------------------------------------------------------------------------
// Runs one tool the way the runtime does: execute is re-created from its source inside a page-like context. tab is
// a fabricated Gmail tab (google-gmail-ui-page.mjs) for the tools that work Gmail's controls; signal is the
// WebMCP cancel signal those tools are handed.
export async function run(name, input, box, { origin = ORIGIN, signedIn = true, scripts = null, tab = null, signal = undefined } = {}) {
  const tool = definition(name);
  const inline = scripts || (signedIn ? [`_GM_setData({"w43KIf":["sdpc","${box.xsrf}","${box.ik}","${ORIGIN}","${box.userPath}",[null,null,"US","en"]]});`] : ["window.unrelated = [1, 2];"]);
  const fetch = async (target, options = {}) => {
    const url = new URL(target, ORIGIN);
    const method = options.method || "GET";
    let body = null;
    try { body = options.body ? JSON.parse(options.body) : null; } catch { body = options.body; }
    const record = { method, path: url.pathname, search: url.search, body, headers: options.headers || {}, mode: options.mode, redirect: options.redirect, credentials: options.credentials };
    box.requests.push(record);
    const respond = (status, text, finalUrl = url.href) => ({ status, type: "basic", url: finalUrl, text: async () => text });
    // With redirect: "manual" a redirect is not followed: the caller only learns that there was one.
    if (box.signInRedirect) return options.redirect === "manual" ? { status: 0, type: "opaqueredirect", url: "", text: async () => "" } : respond(200, "<html>Sign in</html>", "https://accounts.google.com/ServiceLogin");
    if (box.status !== 200) return respond(box.status, "denied");
    const syncMatch = /^\/sync(\/u\/\d+)\/i\/(s|bv|fd)$/.exec(url.pathname);
    const written = box.writes.length > 0;
    if (syncMatch) {
      if (syncMatch[1] !== box.userPath || record.headers["X-Framework-Xsrf-Token"] !== box.xsrf || record.headers["X-Google-BTD"] !== "1") return respond(401, "unauthorized");
      const context = JSON.parse(record.headers["X-Gmail-BTAI"]);
      if (context[4] !== box.ik) return respond(401, "unauthorized");
      const write = syncMatch[2] === "s" && Array.isArray(body) && Array.isArray(body[1]);
      if (write && box.failWrite) throw new TypeError("Failed to fetch");
      if (box.syncStatus && write) return respond(box.syncStatus, "error");
      if (!write && written && box.failReadsAfterWrite) throw new TypeError("Failed to fetch");
      const answer = JSON.stringify(sync(box, syncMatch[2], body, context));
      return respond(200, write && box.writeBody !== null ? box.writeBody : answer);
    }
    if (url.pathname === `/mail${box.userPath}/` || url.pathname === `/mail${box.userPath}`) {
      const answer = page(box, url);
      return respond(answer.status, answer.text, answer.url);
    }
    return respond(404, "not found");
  };
  const window = { GLOBALS: sparse(12, { 2: 424242, 3: "gmail.fabricated_build", 9: box.ik, 10: box.account }), GM_BUILD_LABEL: "gmail.fabricated_build" };
  const context = {
    window, location: { origin, href: origin + "/mail" + box.userPath + "/" }, document: { scripts: inline.map(textContent => ({ textContent })) },
    fetch, crypto: globalThis.crypto, btoa: globalThis.btoa, TextEncoder, URL, JSON, BigInt, AbortSignal, console
  };
  if (tab) tab.install(context);
  const execute = runInNewContext(`(${tool.execute.toString()})`, context);
  // Results cross the vm boundary as JSON, as they do when the runtime serializes them.
  return JSON.parse(JSON.stringify(await (signal ? execute(input, { signal }) : execute(input))));
}

// --- JSON Schema subset ---------------------------------------------------------------------------------------------
export function conforms(schema, value, path = "$") {
  const problems = [];
  const fail = text => problems.push(`${path}: ${text}`);
  const type = v => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
  if ("const" in schema && value !== schema.const) fail(`must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) fail(`must be one of ${schema.enum.join(", ")}`);
  if (schema.type && ![schema.type].flat().some(t => t === type(value) || (t === "number" && type(value) === "integer"))) fail(`expected ${schema.type}, got ${type(value)}`);
  if (schema.oneOf) {
    const matching = schema.oneOf.filter(option => conforms(option, value, path).length === 0).length;
    if (matching !== 1) fail(`matches ${matching} oneOf branches: ${schema.oneOf.map(option => conforms(option, value, path).join("; ")).join(" | ")}`);
  }
  if (typeof value === "string") {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) fail(`"${value}" does not match ${schema.pattern}`);
    if (value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? Infinity)) fail("length out of range");
  }
  if (typeof value === "number" && (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity))) fail("out of range");
  if (Array.isArray(value)) {
    if (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity)) fail("item count out of range");
    if (schema.uniqueItems && new Set(value.map(item => JSON.stringify(item))).size !== value.length) fail("items not unique");
    if (schema.items) value.forEach((item, index) => problems.push(...conforms(schema.items, item, `${path}[${index}]`)));
  }
  if (type(value) === "object") {
    for (const key of schema.required || []) if (!Object.hasOwn(value, key)) fail(`missing ${key}`);
    for (const [key, item] of Object.entries(value)) {
      if (schema.properties && Object.hasOwn(schema.properties, key)) problems.push(...conforms(schema.properties[key], item, `${path}.${key}`));
      else if (schema.additionalProperties === false) fail(`unexpected ${key}`);
    }
  }
  return problems;
}
