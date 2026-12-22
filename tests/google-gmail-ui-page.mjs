// A fabricated Gmail tab for the compose and filter tool tests: a small DOM holding the controls those tools work
// (compose windows, inline reply boxes, the conversation view, the search-options and filter form), wired to the
// in-memory mailbox of google-gmail-page.mjs so that what the fake page saves, sends or creates is what the tools'
// reads then find. It behaves the way mail.google.com was observed to: menus and drop-downs open on mousedown and
// ignore a release at the point where they were opened, recipients become chips on paste, the editor takes HTML
// only as a paste, a new compose window closed at once is not kept, and time is virtual so waits cost nothing.
import { ACCOUNT, hex, message, thread } from "./google-gmail-page.mjs";

// --- virtual time ---------------------------------------------------------------------------------------------
export class Clock {
  constructor() { this.now = 1790000100000; this.queue = []; this.pumping = false; }
  setTimeout(fn, ms = 0, ...args) { const timer = { at: this.now + Math.max(0, ms), fn: () => fn(...args) }; this.queue.push(timer); this.pump(); return timer; }
  clearTimeout(timer) { this.queue = this.queue.filter(queued => queued !== timer); }
  pump() {
    if (this.pumping) return;
    this.pumping = true;
    setImmediate(() => {
      this.pumping = false;
      this.queue.sort((a, b) => a.at - b.at);
      const next = this.queue.shift();
      if (!next) return;
      this.now = Math.max(this.now, next.at);
      if (this.queue.length) this.pump();
      next.fn();
    });
  }
}

// --- a small DOM ----------------------------------------------------------------------------------------------
let serial = 0;
const escapeHtml = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
class Text {
  constructor(text) { this.nodeType = 3; this.text = String(text); this.parentNode = null; }
  get textContent() { return this.text; }
  remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter(node => node !== this); this.parentNode = null; }
  html() { return escapeHtml(this.text); }
}
// One compound selector: tag, .class and [attr], [attr="value"], [attr^="value"] parts.
function parseCompound(source) {
  const parts = { tag: null, classes: [], attrs: [] };
  let rest = source.trim();
  const tag = /^[a-zA-Z][\w-]*/.exec(rest);
  if (tag) { parts.tag = tag[0].toUpperCase(); rest = rest.slice(tag[0].length); }
  while (rest) {
    let match;
    if ((match = /^\.([\w-]+)/.exec(rest))) parts.classes.push(match[1]);
    else if ((match = /^\[([\w-]+)(?:(\^?=)"([^"]*)")?\]/.exec(rest))) parts.attrs.push({ name: match[1], op: match[2] || null, value: match[3] });
    else throw new Error("fake DOM: unsupported selector " + source);
    rest = rest.slice(match[0].length);
  }
  return parts;
}
const splitSelectors = selector => selector.match(/(?:[^,"]|"[^"]*")+/g).map(parseCompound);
export class El {
  constructor(tag, attrs = {}, children = []) {
    this.nodeType = 1; this.tagName = tag.toUpperCase(); this.attrs = {}; this.childNodes = []; this.parentNode = null;
    this.listeners = {}; this.hidden = false; this.serial = ++serial; this.value = ""; this.checked = false; this.disabled = false; this.files = [];
    for (const [name, value] of Object.entries(attrs)) this.attrs[name] = String(value);
    for (const child of children) this.appendChild(typeof child === "string" ? new Text(child) : child);
  }
  get parentElement() { return this.parentNode; }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get id() { return this.attrs.id || ""; }
  get className() { return this.attrs.class || ""; }
  get textContent() { return this.childNodes.map(node => node.textContent).join(""); }
  get isConnected() { let node = this; while (node.parentNode) node = node.parentNode; return node.tagName === "HTML"; }
  get visible() { for (let node = this; node; node = node.parentNode) if (node.hidden) return false; return this.isConnected; }
  getAttribute(name) { return Object.hasOwn(this.attrs, name) ? this.attrs[name] : null; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
  removeAttribute(name) { delete this.attrs[name]; }
  // Every element sits at its own spot, so the centre of one is never the centre of another.
  getBoundingClientRect() { return this.visible ? { left: this.serial * 10, top: this.serial * 6, width: 8, height: 4 } : { left: 0, top: 0, width: 0, height: 0 }; }
  appendChild(node) { node.remove(); node.parentNode = this; this.childNodes.push(node); return node; }
  prepend(node) { node.remove(); node.parentNode = this; this.childNodes.unshift(node); }
  before(node) { node.remove(); node.parentNode = this.parentNode; this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 0, node); }
  remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter(node => node !== this); this.parentNode = null; }
  empty() { for (const node of [...this.childNodes]) node.remove(); }
  contains(node) { for (let at = node; at; at = at.parentNode) if (at === this) return true; return false; }
  descendants() { return this.children.flatMap(child => [child, ...child.descendants()]); }
  matchesCompound(parts) {
    if (parts.tag && parts.tag !== this.tagName) return false;
    if (parts.classes.some(name => !this.className.split(/\s+/).includes(name))) return false;
    return parts.attrs.every(({ name, op, value }) => {
      const actual = this.getAttribute(name);
      return actual !== null && (!op || (op === "=" ? actual === value : actual.startsWith(value)));
    });
  }
  matches(selector) { return splitSelectors(selector).some(parts => this.matchesCompound(parts)); }
  querySelectorAll(selector) { const list = splitSelectors(selector); return this.descendants().filter(node => list.some(parts => node.matchesCompound(parts))); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  closest(selector) { for (let node = this; node && node.nodeType === 1; node = node.parentNode) if (node.matches(selector)) return node; return null; }
  on(type, handler) { (this.listeners[type] ||= []).push(handler); return this; }
  dispatchEvent(event) {
    event.target ||= this;
    for (let node = this; node; node = event.bubbles ? node.parentNode : null) for (const handler of node.listeners[event.type] || []) handler(event);
    return !event.defaultPrevented;
  }
  click() { if (this.attrs.type === "checkbox" && !this.disabled) this.checked = !this.checked; this.dispatchEvent(new FakeEvent("click", { bubbles: true })); }
  focus() { this.dispatchEvent(new FakeEvent("focus")); }
  html() {
    const attrs = Object.entries(this.attrs).map(([name, value]) => ` ${name}="${String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`).join("");
    const tag = this.tagName.toLowerCase();
    return ["br", "img", "input"].includes(tag) ? `<${tag}${attrs}>` : `<${tag}${attrs}>${this.childNodes.map(node => node.html()).join("")}</${tag}>`;
  }
}
export class FakeEvent {
  constructor(type, init = {}) { Object.assign(this, { bubbles: false, cancelable: false }, init); this.type = type; this.defaultPrevented = false; }
  preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
}
class FakeDataTransfer {
  constructor() { this.data = {}; this.files = []; this.items = { add: file => this.files.push(file) }; }
  setData(type, value) { this.data[type] = String(value); }
  getData(type) { return this.data[type] || ""; }
}
class FakeFile { constructor(parts, name, options = {}) { this.name = name; this.type = options.type || ""; this.size = parts.reduce((sum, part) => sum + part.length, 0); } }
const h = (tag, attrs, ...children) => new El(tag, attrs, children.flat());

// Gmail's URL token for a reference, as the tools build it (see gmViewUrl).
export function token(reference) {
  const base64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", consonants = "BCDFGHJKLMNPQRSTVWXZbcdfghjklmnpqrstvwxz";
  let number = 0n, out = "";
  for (const ch of btoa(reference).replace(/=+$/, "")) number = number * 64n + BigInt(base64.indexOf(ch));
  while (number > 0n) { out = consonants[Number(number % 40n)] + out; number /= 40n; }
  return out;
}
const textOfHtml = html => html.replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// --- the fabricated Gmail tab ---------------------------------------------------------------------------------
export class FakeGmail {
  constructor(box, knobs = {}) {
    this.box = box;
    this.clock = new Clock();
    this.knobs = {
      english: true, composeButton: true,
      autosave: true, saveDelay: 600, noticeDelay: 250, saves: true,
      signatures: [], signatureInserted: false,
      completesTo: {}, strayRecipientText: false, pasteHandled: true, inlineUploads: true,
      uploadDelay: 300, uploadRefused: null, uploadStalls: false,
      sendWorks: true, sendDelay: 0, sendDialog: null, sendIgnored: false,
      expandOnlyLast: true, offersReply: true, answersOther: false, opensCompose: true, unfoldsQuote: true,
      filterWorks: true, filterDelay: 0, verifyOnCategory: false, storesOther: null,
      // Called as on(event, compose, detail) when the page takes a paste into a recipient field ("recipients", with
      // the row's kind) or into the editor ("paste"), starts an upload ("upload"), is asked to send ("send"),
      // stores a filter ("filter"), or a request is made to Gmail ("request").
      on: () => {}, hangsReads: false, staleCriteria: null, extraCriterion: null, alsoApplyTicked: false, sizeKeepsUnit: false,
      ...knobs
    };
    this.composeSerial = 0; this.draftSerial = 9100000000000000000n; this.decimal = 500000; this.cidSerial = 0;
    this.composes = []; this.log = []; this.nativeConfirms = []; this.hashes = [];
    this.hash = "#inbox";
    this.html = h("html", {});
    this.body = this.html.appendChild(h("body", {}));
    this.nav = this.body.appendChild(h("div", { class: "nav" }));
    if (this.knobs.composeButton) this.nav.appendChild(h("div", { role: "button", class: "T-I" }, this.knobs.english ? "Compose" : "Nouveau message").on("click", () => { this.setHash(this.view() + "?compose=new"); this.openCompose({}); }));
    this.searchOptions = this.nav.appendChild(h("button", { "aria-label": this.knobs.english ? "Advanced search options" : "Options de recherche" }).on("click", () => this.togglePanel()));
    this.main = this.body.appendChild(h("div", { role: "main" }));
    this.popups = this.body.appendChild(h("div", { class: "popups" }));
    this.document = {
      querySelectorAll: selector => this.html.querySelectorAll(selector), querySelector: selector => this.html.querySelector(selector),
      getElementById: id => this.html.descendants().find(node => node.id === id) || null,
      createElement: tag => new El(tag), createRange: () => ({ setStart(node, offset) { this.node = node; this.offset = offset; }, collapse() {} })
    };
    this.selection = { range: null, removeAllRanges: () => { this.selection.range = null; }, addRange: range => { this.selection.range = range; } };
  }
  // Adds this tab to the context a tool runs in (see run in google-gmail-page.mjs).
  install(context) {
    const gmail = this, clock = this.clock;
    this.document.scripts = context.document.scripts;
    context.document = this.document;
    // Every call in this tab sees the same window, as calls in one real tab do.
    this.window = context.window = this.window || context.window;
    // Requests to Gmail that never come back.
    const fetch = context.fetch;
    context.fetch = (...args) => { this.knobs.on("request", null); return this.knobs.hangsReads ? new Promise(() => {}) : fetch(...args); };
    context.window.getSelection = () => this.selection;
    context.window.confirm = message => { this.nativeConfirms.push(String(message)); return true; };
    context.window.alert = message => { this.nativeConfirms.push(String(message)); };
    Object.defineProperty(context.location, "hash", { get: () => gmail.hash, set: value => gmail.setHash(String(value)), configurable: true });
    Object.assign(context, {
      MouseEvent: FakeEvent, KeyboardEvent: FakeEvent, InputEvent: FakeEvent, ClipboardEvent: FakeEvent, Event: FakeEvent, DataTransfer: FakeDataTransfer, File: FakeFile,
      URLSearchParams, atob, setTimeout: (fn, ms, ...args) => clock.setTimeout(fn, ms, ...args), clearTimeout: timer => clock.clearTimeout(timer),
      Date: class extends Date { constructor(...args) { if (args.length) super(...args); else super(clock.now); } static now() { return clock.now; } }
    });
  }
  view() { return this.hash.split("?")[0]; }
  later(ms, fn) { this.clock.setTimeout(fn, ms); }

  // --- routing ---
  setHash(value) {
    this.hashes.push(value);
    this.hash = value;
    const [view, query = ""] = value.split("?");
    if (this.panel && !view.startsWith("#create-filter/")) this.closePanel();
    const named = new URLSearchParams(query).get("compose");
    if (named && named !== "new") {
      const draft = this.drafts().find(found => token(found.thread.sync_id.replace(/^thread-/, "") + "+" + found.message.sync_id) === named);
      // Gmail answers a compose token it does not know with a new, empty window.
      if (!draft) this.openCompose({});
      else if (!this.composeOf(draft.message.sync_id) && this.knobs.opensCompose) this.later(100, () => this.openDraft(draft));
    }
    if (view.startsWith("#all/")) {
      const shown = [...this.box.threads.values()].find(candidate => token(candidate.sync_id.replace(/^thread-/, "")) === view.slice(5));
      if (shown && shown.messages.every(m => m.labels.includes("^r"))) { this.hash = "#all"; if (this.knobs.opensCompose && !this.composeOf(shown.messages[0].sync_id)) this.later(100, () => this.openDraft({ thread: shown, message: shown.messages[0] })); }
      else if (shown) this.later(150, () => this.showThread(shown));
    } else if (!view.startsWith("#create-filter/")) {
      this.main.empty();
    }
  }
  drafts() { return [...this.box.threads.values()].flatMap(t => t.messages.filter(m => m.labels.includes("^r")).map(m => ({ thread: t, message: m }))); }
  composeOf(reference) { return this.composes.find(compose => compose.draftRef === reference && compose.root.isConnected); }

  // --- the conversation view ---
  showThread(shown) {
    this.main.empty();
    const list = this.main.appendChild(h("div", { role: "list" }));
    for (const m of shown.messages) m.labels = m.labels.filter(label => label !== "^u");
    const mail = shown.messages.filter(m => !m.labels.includes("^r"));
    const expand = this.knobs.expandOnlyLast && mail.length > 1 ? this.main.appendChild(h("div", { role: "button", "aria-label": this.knobs.english ? "Expand all" : "Tout développer" })) : null;
    const render = all => {
      list.empty();
      mail.forEach((m, index) => {
        const item = list.appendChild(h("div", { role: "listitem" }));
        if (!all && this.knobs.expandOnlyLast && index < mail.length - 1) { item.appendChild(h("div", { class: "kv" }, m.snippet)); return; }
        const menu = h("ul", { role: "menu", "aria-label": "More message options menu" });
        menu.hidden = true;
        const element = item.appendChild(h("div", { class: "adn ads", "data-message-id": "#" + m.sync_id, "data-legacy-message-id": hex(m.decimal) }));
        const others = [...(m.to || []), ...(m.cc || [])].filter(person => person[1] !== ACCOUNT).length + (m.from[1] !== ACCOUNT ? 1 : 0);
        const entries = !this.knobs.english ? ["Répondre", "Transférer"] : [...(this.knobs.offersReply ? ["Reply"] : []), ...(others > 1 ? ["Reply to all"] : []), "Forward", "Delete", "Report spam"];
        for (const name of entries) {
          menu.appendChild(h("li", { role: "menuitem" }, name).on("click", () => {
            this.log.push("menu:" + name);
            menu.hidden = true; element.appendChild(menu);
            const mode = { Reply: "reply", "Reply to all": "reply_all", Forward: "forward" }[name];
            if (mode && this.knobs.opensCompose) this.later(100, () => this.openCompose({ answers: this.knobs.answersOther ? mail[0] : m, thread: shown, mode, item }));
          }));
        }
        menu.on("keydown", event => { if (event.key === "Escape") { menu.hidden = true; element.appendChild(menu); } });
        element.appendChild(h("button", { "aria-label": this.knobs.english ? "More message options" : "Plus d'options" }).on("click", () => { menu.hidden = false; this.popups.appendChild(menu); }));
        element.appendChild(menu);
        element.appendChild(h("div", {}, textOfHtml(m.html)));
      });
    };
    render(false);
    if (expand) expand.on("click", () => this.later(120, () => { render(true); expand.remove(); }));
  }

  // --- compose windows and inline reply boxes ---
  openDraft({ thread: home, message: stored }) {
    this.openCompose({ draft: stored, thread: home, folded: (stored.to || []).length > 0 });
  }
  openCompose({ draft = null, thread: home = null, answers = null, mode = null, item = null, folded = false }) {
    const gmail = this, english = this.knobs.english;
    const compose = {
      id: String(++this.composeSerial), dirtyAt: null, pasted: [], sendClicks: 0, closed: false,
      draftRef: draft ? draft.sync_id : "msg-a:r" + (this.draftSerial += 7n), threadRef: home ? home.sync_id : "thread-a:r" + (this.draftSerial += 7n),
      quote: answers && mode !== "forward" ? "<div class=\"gmail_quote\"><div class=\"gmail_attr\">On a day, " + answers.from[1] + " wrote:<br></div><blockquote class=\"gmail_quote\">" + answers.html + "</blockquote></div>" : ""
    };
    this.composes.push(compose);
    const edited = bodyChanged => {
      compose.dirtyAt ??= this.clock.now;
      // Gmail saves by itself when the text or the attachments change.
      if (this.knobs.autosave && bodyChanged) this.later(this.knobs.saveDelay, () => { if (!compose.closed) this.save(compose); });
    };
    const hidden = (name, value) => { const field = h("input", { type: "hidden", name }); field.value = value; return field; };
    const trimmed = hidden("uet", compose.quote);
    const form = h("form", {}, hidden("composeid", compose.id), hidden("draft", "#" + compose.draftRef), hidden("rt", "#" + compose.threadRef), hidden("rm", answers ? "#" + answers.sync_id : ""), trimmed);
    const rows = {};
    const addChip = (kind, address) => {
      const chip = h("div", { role: "option", ...(address === null ? {} : { "data-hovercard-id": this.knobs.completesTo[address] || address }) });
      chip.appendChild(h("div", { "aria-label": "Press delete to remove this chip", "aria-hidden": "true" }).on("click", () => { chip.remove(); edited(false); }));
      rows[kind].field.parentNode.before(chip);
    };
    const addRow = (kind, addresses = []) => {
      const field = h("input", { "aria-label": { to: "To recipients", cc: "CC recipients", bcc: "BCC recipients" }[kind], role: "combobox", type: "text" });
      const row = h("div", { role: "listbox", "aria-label": "Search Field" }, h("div", { role: "presentation" }, field));
      rows[kind] = { row, field };
      field.on("paste", event => {
        event.preventDefault();
        for (const address of event.clipboardData.getData("text/plain").split(/[\s,;]+/).filter(Boolean)) addChip(kind, address);
        if (this.knobs.strayRecipientText) field.value = "left-over";
        this.knobs.on("recipients", compose, kind);
        edited(false);
      });
      // Typed text entered with Enter becomes whatever contact Gmail's suggestions put first.
      field.on("keydown", event => { if (event.key === "Enter" && field.value) { addChip(kind, "suggested-" + field.value); edited(false); } });
      recipients.appendChild(row);
      for (const address of addresses) addChip(kind, address);
      return row;
    };
    const recipients = h("div", { class: "recipients" });
    const summary = h("div", { tabindex: "1", class: "aoD hl" }, "summary");
    const links = h("div", {});
    for (const kind of ["cc", "bcc"]) {
      const link = h("span", { role: "link", "aria-label": (english ? "Add " : "Ajouter ") + (kind === "cc" ? "Cc" : "Bcc") + " recipients" }).on("click", () => { if (!rows[kind]) addRow(kind); link.hidden = true; });
      links.appendChild(link);
    }
    const emails = people => (people || []).map(person => person[1]);
    const answered = answers && mode !== "forward" ? [answers.from[1], ...(mode === "reply_all" ? emails(answers.to).filter(address => address !== ACCOUNT) : [])] : [];
    addRow("to", draft ? emails(draft.to) : answered);
    if (draft && emails(draft.cc).length) addRow("cc", emails(draft.cc));
    else if (mode === "reply_all" && emails(answers.cc).length) addRow("cc", emails(answers.cc));
    if (draft && emails(draft.bcc).length) addRow("bcc", emails(draft.bcc));
    if (folded) { recipients.hidden = true; summary.on("focus", () => { recipients.hidden = false; summary.hidden = true; }); } else summary.hidden = true;
    const subject = h("input", { name: "subjectbox", "aria-label": "Subject" });
    subject.value = draft ? draft.subject : answers ? (mode === "forward" ? "Fwd: " : "Re: ") + answers.subject.replace(/^(Re|Fwd): /, "") : "";
    subject.on("input", () => edited(false));
    form.appendChild(summary); form.appendChild(recipients); form.appendChild(links); form.appendChild(subject);

    const editor = h("div", { role: "textbox", "aria-label": english ? "Message Body" : "Corps du message", contenteditable: "true" });
    const signature = text => [h("span", { class: "gmail_signature_prefix" }, "-- "), h("div", { class: "gmail_signature", "data-smartmail": "gmail_signature" }, text)];
    if (draft) {
      const wrapper = editor.appendChild(h("div", { dir: "ltr" }));
      for (const node of draft.nodes || [new Text(textOfHtml(draft.html.replace(/<div class="gmail_quote[\s\S]*$/, "")))]) wrapper.appendChild(node);
      if (draft.quoteNode) wrapper.appendChild(draft.quoteNode);
    } else if (answers && mode === "forward") {
      editor.appendChild(h("br")); editor.appendChild(h("br"));
      editor.appendChild(h("div", { class: "gmail_quote gmail_quote_container" }, h("div", { class: "gmail_attr" }, "---------- Forwarded message ---------"), textOfHtml(answers.html)));
    } else if (answers) {
      editor.appendChild(h("span", { class: "jKzJCd", contenteditable: "false" }, "Press / for Help me write")); editor.appendChild(h("br"));
    } else {
      editor.appendChild(h("br"));
    }
    if (!draft && this.knobs.signatureInserted && this.knobs.signatures.length) for (const node of signature(this.knobs.signatures[0])) editor.appendChild(node);
    editor.on("input", () => edited(true));
    editor.on("paste", event => {
      if (!this.knobs.pasteHandled) return;
      event.preventDefault();
      const html = event.clipboardData.getData("text/html"), plain = event.clipboardData.getData("text/plain");
      compose.pasted.push({ html, plain });
      this.knobs.on("paste", compose);
      // The text lands where the caret is: in the line the selection names when that line is in this editor.
      const range = this.selection.range, line = range && range.node && editor.contains(range.node) && range.node !== editor ? range.node : editor.appendChild(h("div", {}));
      line.empty();
      if (html) {
        line.appendChild(new Text(textOfHtml(html)));
        for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
          const source = /src="([^"]*)"/.exec(tag)[1];
          const image = line.appendChild(h("img", { src: source }));
          if (/^data:/.test(source) && this.knobs.inlineUploads) this.later(this.knobs.uploadDelay, () => { image.setAttribute("src", "blob:https://mail.google.com/" + (++this.cidSerial)); image.setAttribute("data-surl", "cid:ii_" + this.cidSerial); });
        }
      } else {
        plain.split("\n").forEach((text, index) => { if (index) line.appendChild(h("br")); line.appendChild(new Text(text)); });
      }
      edited(true);
    });

    const attachments = h("div", { class: "attachments" });
    const addFile = name => {
      const chip = h("div", { tabindex: "-1", "aria-label": "Attachment: " + name + ". Press enter to view the attachment and delete to remove it" }, name);
      // The remove button answers a real press (mousedown), not a bare click event.
      chip.appendChild(h("div", { role: "button", "aria-label": "Remove attachment" }).on("mousedown", () => { chip.remove(); edited(true); }));
      attachments.appendChild(chip);
    };
    for (const file of (draft ? draft.attachments : answers && mode === "forward" ? answers.attachments : []) || []) addFile(file.filename);
    const picker = h("input", { type: "file", name: "Filedata" }).on("change", () => {
      this.knobs.on("upload", compose);
      for (const file of picker.files) {
        compose.uploaded = (compose.uploaded || []).concat([{ name: file.name, type: file.type, size: file.size }]);
        if (this.knobs.uploadRefused) { this.dialog(this.knobs.uploadRefused, ["OK"]); continue; }
        const bar = attachments.appendChild(h("div", { role: "progressbar", "aria-valuenow": "0" }));
        if (!this.knobs.uploadStalls) this.later(this.knobs.uploadDelay, () => { bar.remove(); addFile(file.name); edited(true); });
      }
    });
    const send = h("div", { role: "button", "aria-label": english ? "Send ‪(Ctrl-Enter)‬" : "Envoyer" }).on("click", () => this.send(compose));
    const discard = h("div", { role: "button", "aria-label": english ? "Discard draft ‪(Ctrl-Shift-D)‬" : "Supprimer le brouillon" }).on("click", () => { this.log.push("discard:" + compose.id); this.close(compose); this.unsave(compose); });
    const signatureButton = h("div", { role: "button", "aria-label": "Insert signature" });
    this.menu(signatureButton, () => [{ role: "menuitem", name: "Manage signatures" }, { role: "menuitemcheckbox", name: "No signature" }, ...this.knobs.signatures.map(name => ({ role: "menuitemcheckbox", name }))], name => {
      if (!this.knobs.signatures.includes(name)) return;
      for (const node of signature(name)) { const quote = editor.querySelector(".gmail_quote_container"); if (quote) quote.before(node); else editor.appendChild(node); }
      edited(true);
    });
    // The quoted original of a reply stays folded away, outside the editor, until this is pressed.
    const showTrimmed = h("div", { role: "button", "aria-label": "Show trimmed content" }).on("click", () => {
      if (!compose.quote || !this.knobs.unfoldsQuote) return;
      editor.appendChild(h("div", { class: "gmail_quote gmail_quote_container" }, "On a day, " + answers.from[1] + " wrote: " + textOfHtml(answers.html)));
      compose.quote = ""; trimmed.value = "";
    });
    const tools = h("div", { class: "toolbar" }, send, signatureButton, picker, discard, ...(compose.quote ? [showTrimmed] : []));

    if (item) {
      compose.root = item.appendChild(h("table", {}, h("td", { class: "I5" }, form, editor, attachments, tools)));
    } else {
      const close = h("button", { "aria-label": english ? "Save & close" : "Enregistrer et fermer" }).on("click", () => {
        this.log.push("save-close:" + compose.id);
        // A window closed before Gmail has noticed its changes is not kept.
        if (compose.dirtyAt !== null && this.clock.now - compose.dirtyAt >= this.knobs.noticeDelay) this.save(compose);
        this.close(compose);
      });
      compose.root = this.popups.appendChild(h("div", { role: "dialog" }, h("div", { class: "header" }, close), h("div", { class: "inner" }, form, h("div", {}, editor, attachments, tools))));
    }
    Object.assign(compose, { form, editor, subject, rows, attachments, mode, answers, addChip });
    return compose;
  }
  close(compose) {
    compose.closed = true;
    compose.root.remove();
    if (!this.composes.some(other => !other.closed && other.root.closest("[role=\"dialog\"]"))) this.hash = this.view();
  }
  // Writes the compose box to the mailbox as a draft, the way Gmail's own save does; its message id changes each time.
  save(compose) {
    if (!this.knobs.saves) return;
    const chips = kind => (compose.rows[kind] ? compose.rows[kind].row.querySelectorAll("div[role=\"option\"]").map(chip => [1, chip.getAttribute("data-hovercard-id") || "group@example.com", null]) : []);
    const own = node => node.childNodes.filter(child => !(child.nodeType === 1 && child.getAttribute("contenteditable") === "false")).map(child => child.html()).join("");
    const fields = {
      sync_id: compose.draftRef, from: [1, ACCOUNT, "Olive Owner"], to: chips("to"), cc: chips("cc"), bcc: chips("bcc"), labels: ["^all", "^r"], subject: compose.subject.value,
      html: "<div dir=\"ltr\">" + own(compose.editor) + "</div>" + (compose.quote ? "<br>" + compose.quote : ""), snippet: compose.editor.textContent.slice(0, 80),
      // Gmail lists an inline image of the text as one more attachment of the message.
      attachments: [...compose.editor.querySelectorAll("img").filter(image => /^cid:/.test(image.getAttribute("data-surl") || "")).map(() => "image.png"), ...compose.attachments.querySelectorAll("[aria-label^=\"Attachment:\"]").map(chip => chip.childNodes[0].textContent)]
        .map((filename, index) => ({ part: "0." + (index + 1), filename, mime: "application/octet-stream" }))
    };
    const stored = message(String(++this.decimal), fields);
    let home = this.box.threads.get(compose.threadRef);
    if (!home) home = this.box.add(thread(String(++this.decimal), [stored], { sync_id: compose.threadRef }));
    else home.messages = home.messages.filter(m => m.sync_id !== compose.draftRef).concat([stored]);
    compose.stored = stored; compose.dirtyAt = null;
    this.log.push("save:" + compose.id);
  }
  unsave(compose) {
    const home = this.box.threads.get(compose.threadRef);
    if (!home) return;
    home.messages = home.messages.filter(m => m.sync_id !== compose.draftRef);
    if (!home.messages.length) this.box.threads.delete(compose.threadRef);
  }
  send(compose) {
    compose.sendClicks++;
    this.log.push("send:" + compose.id);
    this.knobs.on("send", compose);
    if (this.knobs.sendIgnored) return;
    const recipients = ["to", "cc", "bcc"].flatMap(kind => (compose.rows[kind] ? compose.rows[kind].row.querySelectorAll("div[role=\"option\"]") : []));
    if (!recipients.length) { this.window.alert("Please specify at least one recipient."); return; }
    const text = compose.editor.childNodes.filter(node => !(node.nodeType === 1 && node.getAttribute("contenteditable") === "false")).map(node => node.textContent).join("").trim();
    if (!compose.subject.value.trim() && !text && !this.window.confirm("Send this message without a subject or text in the body?")) return;
    if (this.knobs.sendDialog) { this.dialog(this.knobs.sendDialog.text, this.knobs.sendDialog.buttons, name => { if (name === "OK" || name === "Send anyway") this.deliver(compose); }); return; }
    this.deliver(compose);
  }
  deliver(compose) {
    const saves = this.knobs.saves;
    this.knobs.saves = true; this.save(compose); this.knobs.saves = saves;
    this.close(compose);
    const apply = () => { if (this.knobs.sendWorks) { compose.stored.labels = ["^all", "^f", "^f_bt", "^pfg"]; this.log.push("sent:" + compose.id); } };
    if (this.knobs.sendDelay) this.later(this.knobs.sendDelay, apply); else apply();
  }
  dialog(text, buttons, onPress = () => {}) {
    const dialog = this.popups.appendChild(h("div", { role: "alertdialog" }, text));
    for (const name of buttons) dialog.appendChild(h("button", {}, name).on("click", () => { this.log.push("dialog:" + name); dialog.remove(); onPress(name); }));
    return dialog;
  }
  // A Closure menu or drop-down: it opens on mousedown, and an entry is taken on mouseup once the pointer has moved
  // onto it, never by the very release that follows the opening press at the same point.
  menu(button, entries, onPick) {
    button.on("mousedown", event => {
      const opened = { x: event.clientX, y: event.clientY, used: false };
      const menu = this.popups.appendChild(h("div", { role: "menu" }));
      menu.on("keydown", key => { if (key.key === "Escape") menu.remove(); });
      for (const entry of entries()) {
        let over = false;
        menu.appendChild(h("div", { role: entry.role, ...(entry.role === "menuitemcheckbox" ? { "aria-checked": "false" } : {}) }, entry.name)
          .on("mouseover", () => { over = true; })
          .on("mouseup", release => { if (!over || (!opened.used && release.clientX === opened.x && release.clientY === opened.y)) { opened.used = true; return; } menu.remove(); onPick(entry.name); }));
      }
    });
  }
  dropdown(label, initial, options, onPick = () => {}) {
    const display = h("div", { role: "option", "aria-selected": "true" }, initial);
    const box = h("div", { role: "listbox", "aria-expanded": "false", tabindex: "0", "aria-haspopup": "true", ...(label ? { "aria-label": label } : {}) }, display);
    box.on("mousedown", event => {
      if (box.getAttribute("aria-expanded") === "true") return;
      const opened = { x: event.clientX, y: event.clientY, used: false };
      const list = h("div", { role: "listbox", "aria-haspopup": "true" });
      box.parentNode.appendChild(list);
      box.setAttribute("aria-expanded", "true");
      for (const option of options()) {
        let over = false;
        list.appendChild(h("div", { role: "option", ...(option.title ? { title: option.title } : {}) }, option.name)
          .on("mouseover", () => { over = true; })
          .on("mouseup", release => {
            if (!over || (!opened.used && release.clientX === opened.x && release.clientY === opened.y)) { opened.used = true; return; }
            list.remove(); box.setAttribute("aria-expanded", "false"); display.empty(); display.appendChild(new Text(option.name)); box.chosen = option.name; onPick(option.name);
          }));
      }
    });
    box.chosen = initial;
    return box;
  }

  // --- the search-options panel and the filter form ---
  togglePanel() { if (this.panel) this.closePanel(); else this.openPanel(); }
  closePanel() { if (this.panel) this.panel.remove(); this.panel = null; }
  openPanel() {
    const panel = this.panel = this.body.appendChild(h("div", { class: "ZZ" }));
    const fields = {};
    const create = h("button", { "aria-label": "Create filter" }, "Create filter");
    create.disabled = true;
    const enable = () => { create.disabled = !Object.values(fields).some(field => field.value) && !attach.checked; };
    ["From", "To", "Subject", "Has the words", "Doesn't have"].forEach((name, index) => {
      const field = fields[name] = h("input", { type: "text", id: ":f" + index }).on("input", enable);
      field.value = (this.knobs.staleCriteria || {})[name] || "";
      panel.appendChild(h("label", { for: field.id }, name)); panel.appendChild(field);
    });
    const size = fields.Size = h("input", { type: "text", "aria-label": "Size value" }).on("input", enable);
    const operator = this.dropdown("Size operator", "greater than", () => [{ name: "greater than" }, { name: "less than" }]);
    const unit = this.dropdown("Size unit", "MB", () => [{ name: "MB" }, { name: "KB" }, { name: "Bytes" }], name => { if (this.knobs.sizeKeepsUnit) unit.chosen = "MB"; });
    panel.appendChild(h("label", { for: ":fsize" }, "Size")); panel.appendChild(h("div", { id: ":fsize" }, operator, size, unit));
    const attach = h("input", { type: "checkbox", id: ":fattach" }).on("click", enable);
    panel.appendChild(h("label", { for: ":fattach" }, "Has attachment")); panel.appendChild(attach);
    panel.appendChild(h("button", {}, "Search"));
    panel.appendChild(create);
    enable();
    create.on("click", () => {
      if (create.disabled) return;
      this.log.push("criteria");
      const params = new URLSearchParams();
      for (const [key, name] of [["from", "From"], ["to", "To"], ["subject", "Subject"], ["has", "Has the words"], ["hasnot", "Doesn't have"]]) if (fields[name].value) params.set(key, fields[name].value);
      if (attach.checked) params.set("attach", "true");
      if (size.value) params.set("size", size.value);
      params.set("sizeoperator", operator.chosen === "less than" ? "s_ss" : "s_sl");
      params.set("sizeunit", { MB: "s_smb", KB: "s_skb", Bytes: "s_sb" }[unit.chosen]);
      if (this.knobs.extraCriterion) params.set(...this.knobs.extraCriterion);
      const back = this.hash;
      this.hash = "#create-filter/" + params.toString();
      this.later(120, () => this.actions(panel, params, back));
    });
  }
  actions(panel, params, back) {
    if (this.panel !== panel) return;
    panel.empty();
    panel.appendChild(h("div", { role: "link" }, "« back to search options"));
    const boxes = {};
    const names = ["Skip the Inbox (Archive it)", "Mark as read", "Star it", "Apply the label:", "Forward it", "Delete it", "Never send it to Spam", "Always mark it as important", "Never mark it as important", "Categorize as:", "Also apply filter to 3 matching conversations."];
    let label = null, category = null;
    names.forEach((name, index) => {
      const box = boxes[name] = h("input", { type: "checkbox", id: ":a" + index });
      if (name === "Forward it") box.disabled = true;
      if (name.startsWith("Also apply") && this.knobs.alsoApplyTicked) box.checked = true;
      panel.appendChild(box); panel.appendChild(h("label", { for: box.id }, name));
      if (name === "Apply the label:") panel.appendChild(h("div", {}, label = this.dropdown(null, "Choose label...", () => [{ name: "Choose label..." }, { name: "New label..." }, ...this.box.labels.filter(record => /^\^x_/.test(record[0])).map(record => ({ name: record[1], title: record[1] }))], () => { box.checked = true; })));
      if (name === "Categorize as:") panel.appendChild(h("div", {}, category = this.dropdown(null, "Choose category...", () => ["Choose category...", "Primary", "Purchases", "Social", "Updates", "Forums", "Promotions"].map(option => ({ name: option })), () => { box.checked = true; })));
    });
    panel.appendChild(h("button", { "aria-label": "Create filter" }, "Create filter").on("click", () => {
      this.log.push("create-filter");
      this.created = { params: params.toString(), ticked: names.filter(name => boxes[name].checked), label: label.chosen, category: category.chosen };
      // Google asks who is there before it lets a filter categorize mail.
      if (this.knobs.verifyOnCategory && boxes["Categorize as:"].checked) {
        this.dialog("We need to verify it’s you to continueFollow the steps in the secure Google verification popup once you click continue", ["Cancel", "Continue"], name => { if (name === "Continue") this.store(panel, params, boxes, label, category, back); });
        return;
      }
      if (this.knobs.filterDelay) this.later(this.knobs.filterDelay, () => this.store(panel, params, boxes, label, category, back)); else this.store(panel, params, boxes, label, category, back);
    }));
  }
  store(panel, params, boxes, label, category, back) {
    this.knobs.on("filter", null);
    if (this.knobs.filterWorks) {
      const record = new Array(17).fill(null);
      const id = "z000000" + this.clock.now + "*" + (++this.decimal);
      const labelRecord = this.box.labels.find(found => found[1] === label.chosen);
      const size = params.get("size"), smaller = params.get("sizeoperator") === "s_ss", ticked = name => boxes[name].checked;
      record[0] = id; record[1] = "criteria" + (size ? " " + (smaller ? "smaller" : "larger") + ":" + size : "");
      record[2] = [params.get("from"), params.get("to"), params.get("subject"), params.get("has"), params.get("hasnot"), params.get("attach") ? 1 : 0, null, 0, size ? [Number(size), smaller ? 1 : 0, params.get("sizeunit") === "s_sb" ? 2 : 0] : [null, 0, 0]];
      record[3] = ticked("Mark as read") ? 1 : 0; record[4] = ticked("Star it") ? 1 : 0; record[5] = ticked("Apply the label:") && labelRecord ? labelRecord[0] : null;
      record[6] = ticked("Skip the Inbox (Archive it)") ? 1 : 0; record[7] = ticked("Delete it") ? 1 : 0; record[9] = ticked("Never send it to Spam") ? 2 : null;
      record[11] = ticked("Always mark it as important") ? 1 : ticked("Never mark it as important") ? 2 : null;
      record[13] = ticked("Categorize as:") ? { Primary: "^smartlabel_personal", Social: "^smartlabel_social", Updates: "^smartlabel_notification", Forums: "^smartlabel_group", Promotions: "^smartlabel_promo" }[category.chosen] || null : null;
      record[16] = "^}q";
      Object.assign(record, this.knobs.storesOther || {});
      this.box.filters.push(record);
    }
    if (this.panel === panel) this.closePanel();
    this.hash = back;
  }
}

// A draft already in the mailbox: its message and thread, as a compose box of the fake page would have saved them.
export function storedDraft(box, { decimal, reference, to = [], cc = [], bcc = [], subject = "Stored draft", text = "Stored text", attachments = [], labels = ["^all", "^r"], nodes = null }) {
  const stored = message(String(decimal), { sync_id: "msg-a:" + reference, from: [1, ACCOUNT, "Olive Owner"], to: to.map(address => [1, address, null]), cc: cc.map(address => [1, address, null]), bcc: bcc.map(address => [1, address, null]), labels, subject, html: "<div dir=\"ltr\">" + escapeHtml(text) + "</div>", snippet: text, attachments: attachments.map((filename, index) => ({ part: "0." + (index + 1), filename, mime: "text/plain" })) });
  if (nodes) stored.nodes = nodes();
  const home = box.add(thread(String(decimal + 1), [stored], { sync_id: "thread-a:r" + (decimal + 1) }));
  return { stored, thread: home };
}
export { Text, h };
