// Works Gmail's own compose window, reply and forward boxes and filter form for the mail.google.com page tools that
// write mail. Inlined after lib/google-gmail.js: ids are resolved, and every outcome is confirmed, through that
// file's reads of Gmail's own data, while the writing is done by Gmail's controls in the open tab, found by the ARIA
// labels and form field names of its English interface as observed on mail.google.com. Changing the tab's hash is
// same-document routing, so the page that runs the tool stays loaded. Nothing is pressed twice: once Gmail has been
// asked to send, save or create, the outcome is whatever its servers then show.
const GMU_BUDGET_MS = 50000;
const GMU_ATTACHMENT_LIMIT = 700000;
const GMU_BODY = "div[role=\"textbox\"][aria-label=\"Message Body\"]";
const GMU_SEND = "div[role=\"button\"][aria-label^=\"Send\"]";
const GMU_QUOTE = ".gmail_quote, .gmail_quote_container";
const GMU_SIGNATURE = ".gmail_signature, .gmail_signature_prefix, [data-smartmail=\"gmail_signature\"]";
const GMU_FIELDS = { to: "To recipients", cc: "CC recipients", bcc: "BCC recipients" };

// --- waiting and input events ---------------------------------------------------------------------------------
const gmuSleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// A call that its caller has canceled stops at the next step: before the control that cannot be taken back was
// pressed nothing of the kind happens any more; after it, the outcome is unknown.
const gmuCheck = run => {
  if (!run.signal || !run.signal.aborted) return;
  if (run.pressed) gmStop("outcome_unknown", "The call was canceled after Gmail had been asked to go ahead, so it is unknown whether that happened. Do not repeat the call blindly: check the mailbox first (search_threads with in:sent, list_drafts or list_filters).");
  gmStop("canceled", "The call was canceled before Gmail was asked to send anything or to create a filter; neither was done.");
};
// Polls probe until it returns something truthy; null when ms, or the call's whole time budget, runs out first.
// A probe that is still waiting for Gmail when the time is up, or when the call is canceled, is left behind: no
// wait outlasts the budget, and a cancel is acted on at once, before anything the probe returned is used.
const gmuUntil = async (run, probe, ms, step = 150) => {
  const end = Math.min(Date.now() + ms, run.end);
  for (;;) {
    gmuCheck(run);
    const look = Promise.resolve().then(probe);
    look.catch(() => {});
    let timer = null, wake = null;
    const over = new Promise(resolve => {
      wake = () => resolve(null);
      timer = setTimeout(wake, Math.max(0, end - Date.now()));
      if (run.signal) run.signal.addEventListener("abort", wake, { once: true });
    });
    const value = await Promise.race([look, over]).finally(() => { clearTimeout(timer); if (run.signal) run.signal.removeEventListener("abort", wake); });
    gmuCheck(run);
    if (value) return value;
    if (Date.now() >= end) return null;
    await gmuSleep(step);
  }
};
// One read of Gmail's data that has to fit in what is left of the call's time (a request alone may take 45 s).
const gmuRead = async (run, read, nothing) => {
  const answer = await gmuUntil(run, async () => ({ value: await read() }), GMU_BUDGET_MS);
  if (!answer) gmStop("site_error", "Gmail did not answer within the time this call has. " + nothing);
  return answer.value;
};
const gmuVisible = element => !!element && element.getBoundingClientRect().width > 0;
// Gmail's menus ignore a release at the very point where the press that opened them happened, so every mouse event
// carries the position of the element it is aimed at.
const gmuPress = (element, types = ["mousedown", "mouseup", "click"]) => {
  const box = element.getBoundingClientRect();
  const init = { bubbles: true, cancelable: true, view: window, button: 0, clientX: Math.round(box.left + box.width / 2), clientY: Math.round(box.top + box.height / 2) };
  for (const type of types) element.dispatchEvent(new MouseEvent(type, init));
};
const gmuKey = (element, key, code) => { for (const type of ["keydown", "keyup"]) element.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, key, code: key, keyCode: code, which: code })); };
const gmuType = (field, value, settle = true) => {
  field.focus();
  field.value = value;
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: value ? "insertText" : "deleteContentBackward", data: value || null }));
  if (settle) field.dispatchEvent(new Event("change", { bubbles: true }));
};
// The text of a dialog Gmail has put in front of the page, or "".
const gmuDialogs = () => [...document.querySelectorAll("[role=\"alertdialog\"]")].filter(gmuVisible);
const gmuDialogText = () => gmuDialogs().map(dialog => dialog.textContent.replace(/\s+/g, " ").trim().slice(0, 300)).filter(Boolean).join(" / ");
// Answers every such dialog with its Cancel button, never with anything that would go ahead. True only when each
// one offered a Cancel, it was pressed, and the dialogs are gone.
const gmuCancelDialogs = async run => {
  let all = true;
  for (const dialog of gmuDialogs()) { const cancel = [...dialog.querySelectorAll("button, [role=\"button\"]")].find(button => button.textContent.trim() === "Cancel"); if (cancel) cancel.click(); else all = false; }
  return all && !!await gmuUntil(run, () => !gmuDialogs().length, 2000);
};

// --- input ----------------------------------------------------------------------------------------------------
const GMU_EMAIL = /^[^\s@<>()[\],;:"\\]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
// A recipient list: plain addresses only, compared without case. Returns [] when the field is omitted.
const gmuAddresses = (input, key) => {
  const value = input[key];
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100 || value.some(address => typeof address !== "string" || address.length > 254 || !GMU_EMAIL.test(address))) {
    gmStop("invalid_input", key + " must be a list of at most 100 plain email addresses such as user@example.com; the \"Name <address>\" form is not supported.");
  }
  return value.filter((address, index) => value.findIndex(other => other.toLowerCase() === address.toLowerCase()) === index);
};
// Attachments arrive base64-encoded inside the tool call, whose whole payload is limited to 1 MiB, so their combined
// decoded size is capped well under that. Everything is decoded here, before the page is touched.
const gmuAttachments = (input, key = "attachments") => {
  const value = input[key];
  const bad = message => gmStop("invalid_input", message);
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) bad(key + " must be a list of at most 20 attachments.");
  let total = 0;
  const files = value.map((item, index) => {
    const at = key + "[" + index + "]";
    if (!item || typeof item !== "object" || Array.isArray(item) || Object.keys(item).some(name => !["filename", "mime_type", "content", "inline"].includes(name))) bad(at + " must be an object with content and, optionally, filename, mime_type and inline.");
    const filename = item.filename === undefined ? "attachment" : item.filename;
    if (typeof filename !== "string" || !filename.trim() || filename.length > 255 || /[\u0000-\u001f\\/]/.test(filename)) bad(at + ".filename must be a file name of 1 to 255 characters without slashes or control characters.");
    const type = item.mime_type === undefined ? "application/octet-stream" : item.mime_type;
    if (typeof type !== "string" || !/^[a-z0-9][a-z0-9!#$&^_.+-]{0,100}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,100}$/i.test(type)) bad(at + ".mime_type must be an IANA media type such as application/pdf.");
    if (item.inline !== undefined && typeof item.inline !== "boolean") bad(at + ".inline must be true or false.");
    if (item.inline && !/^image\/(png|jpeg|gif|webp)$/i.test(type)) bad(at + " is inline, which Gmail's editor only takes for image/png, image/jpeg, image/gif and image/webp.");
    if (typeof item.content !== "string" || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(item.content)) bad(at + ".content must be the file's bytes as a non-empty base64 string.");
    const base64 = item.content.replace(/=+$/, "").replace(/-/g, "+").replace(/_/g, "/");
    if (base64.length % 4 === 1) bad(at + ".content is not valid base64.");
    total += Math.floor(base64.length * 3 / 4);
    return { filename, mime_type: type.toLowerCase(), inline: item.inline === true, base64: base64 + "=".repeat((4 - base64.length % 4) % 4) };
  });
  if (total > GMU_ATTACHMENT_LIMIT) {
    bad(key + " decode to " + total + " bytes in total, more than the " + GMU_ATTACHMENT_LIMIT + " bytes this tool can take (the tool call that carries them is limited to 1 MiB). Upload larger files to Google Drive and put the Drive link in the message text instead.");
  }
  for (const file of files) {
    let binary = null;
    try { binary = atob(file.base64); } catch { bad(key + " contains content that is not valid base64."); }
    file.bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  }
  return files;
};
// The text to put in a message, or null when neither field carries any. In html every <img> is dropped except
// cid:attN ones naming an inline attachment, which become data: images that Gmail's editor uploads as inline
// images; inline attachments the html does not show are attached as ordinary files instead.
const gmuContent = (text, html, attachments) => {
  if (html.trim()) {
    const shown = html.replace(/<img\b[^>]*>/gi, tag => {
      const source = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
      const cid = source ? /^cid:att(\d{1,2})$/i.exec((source[1] ?? source[2] ?? source[3]).trim()) : null;
      const file = cid ? attachments[Number(cid[1])] : null;
      if (!file || !file.inline) return "";
      file.shown = true;
      return tag.replace(source[0], "src=\"data:" + file.mime_type + ";base64," + file.base64 + "\"");
    });
    return { html: shown, text: text.trim() ? text : gmHtmlToText(html), images: attachments.filter(file => file.shown).length };
  }
  return text ? { html: null, text, images: 0 } : null;
};

// --- one call at a time ---------------------------------------------------------------------------------------
// A call's clock starts when the tool is entered: everything it does, resolving ids included, has to fit in one
// budget, and its caller's cancel signal is honoured throughout.
const gmuCall = context => ({ end: Date.now() + GMU_BUDGET_MS, signal: (context && context.signal) || null });
// These tools share the tab's one compose surface and its view, so a second call waits its turn by failing fast.
// A run carries the call's deadline and signal, the view the tab showed when it started, and whether the control
// that cannot be taken back (Send, or the final "Create filter") has been pressed: from then on a failure this code
// did not foresee leaves the outcome unknown, and is reported as that rather than as a plain error.
const gmuRun = async (call, work) => {
  const key = Symbol.for("xwebmcp.gmail.ui");
  if (window[key] > Date.now() - 120000) gmStop("site_error", "Another compose or filter tool call is still running in this Gmail tab. Wait for it to finish, then call again. This call did nothing.");
  window[key] = Date.now();
  const run = { end: call.end, signal: call.signal, view: location.hash, pressed: false };
  try {
    gmuCheck(run);
    return await work(run);
  } catch (error) {
    if (run.pressed && !(error && error.kind)) gmStop("outcome_unknown", "The tool failed unexpectedly after Gmail had been asked to go ahead (" + String((error && error.message) || error).slice(0, 150) + "), so it is unknown whether that happened. Do not repeat the call blindly: check the mailbox first (search_threads with in:sent, list_drafts or list_filters).");
    throw error;
  } finally {
    window[key] = 0;
  }
};
// Send and "Create filter" are pressed only when the call has not been canceled, no dialog is in the way and there
// is time left to see the result.
const gmuReadyToPress = (run, nothing) => {
  gmuCheck(run);
  const dialog = gmuDialogText();
  if (dialog) gmStop("site_error", "Gmail is showing a dialog (\"" + dialog + "\") that has to be dealt with in the tab first. " + nothing);
  if (run.end - Date.now() < 8000) gmStop("site_error", "Preparing this in Gmail took so long that too little of the call's time was left to confirm the result. " + nothing + " Call again.");
  run.pressed = true;
};
// Puts the tab back on the view it showed. Only the view is set: Gmail keeps the ?compose= part of the hash in step
// with the compose windows that are open, and naming a window that has since closed there would open a new one.
const gmuRestore = run => { const view = run.view.split("?")[0]; if (location.hash.split("?")[0] !== view) location.hash = view; };

// --- compose windows ------------------------------------------------------------------------------------------
// Every compose window and inline reply box has a form with hidden fields stating its ids: composeid (unique in the
// tab), draft ("#msg-a:r…", the draft it saves to), rt (its thread) and rm (the message it answers).
const gmuComposeIds = () => [...document.querySelectorAll("input[name=\"composeid\"]")];
const gmuBind = id => {
  const form = id.closest("form");
  // A compose window is a dialog of its own; an inline reply box is the part of the conversation around its form.
  let root = id.closest("[role=\"dialog\"]") || form;
  while (root && !(root.querySelector(GMU_BODY) && root.querySelector(GMU_SEND))) root = root.parentElement;
  if (!form || !root || root.querySelectorAll("input[name=\"composeid\"]").length !== 1) return null;
  const hidden = name => { const field = form.querySelector("input[name=\"" + name + "\"]"); return field ? String(field.value || "") : ""; };
  const draft = /^#(msg-[af]:r?-?\d{1,20})$/.exec(hidden("draft")), thread = /^#(thread-[af]:r?-?\d{1,20})$/.exec(hidden("rt"));
  if (!draft || !thread) return null;
  return { id, root, draft_ref: draft[1], thread_ref: thread[1], answers: hidden("rm").replace(/^#/, ""), draft_id: draft[1].replace(/^msg-a:/, "") };
};
// Runs open(), which presses the Gmail control that starts a message, and binds to the one compose box that was not
// there before, so a window the user already had open is never written into.
const gmuOpened = async (run, open) => {
  const before = new Set(gmuComposeIds().map(id => id.value));
  await open();
  const compose = await gmuUntil(run, () => { const id = gmuComposeIds().find(candidate => !before.has(candidate.value)); return id ? gmuBind(id) : null; }, 10000);
  if (!compose) gmStop("site_error", "Gmail did not open a compose box in this tab (the tab must show a Gmail mailbox view with Gmail's English interface). Nothing was sent or saved.");
  return compose;
};
const gmuOpenBlank = run => {
  const button = [...document.querySelectorAll("div[role=\"button\"]")].find(candidate => gmuVisible(candidate) && candidate.textContent.trim() === "Compose");
  if (!button) gmStop("wrong_page", "This tab does not show Gmail's Compose button. Open a Gmail mailbox view (for example the Inbox) with Gmail's English interface and call the tool again. Nothing was sent or saved.");
  return gmuOpened(run, () => button.click());
};
// Gmail's own URL token for a thread or compose reference (gmViewUrl builds the thread form of it).
const gmuToken = (session, reference) => gmViewUrl(session, "thread-" + reference).split("#all/")[1];
// Opens an existing draft: in its own compose window through Gmail's ?compose=<token> route, or, for a draft that
// answers a conversation, inline in that conversation. A window the tab already has open on the draft is used as is.
const gmuOpenDraft = async (run, session, target) => {
  const field = () => [...document.querySelectorAll("input[name=\"draft\"]")].find(candidate => candidate.value === "#" + target.message.sync_id);
  const bound = () => { const draft = field(), form = draft ? draft.closest("form") : null, id = form ? form.querySelector("input[name=\"composeid\"]") : null; return id ? gmuBind(id) : null; };
  let compose = bound();
  if (!compose) {
    // Gmail opens the draft next to any compose windows already open and rewrites the hash to name them all.
    location.hash = (location.hash.split("?")[0] || "#inbox") + "?compose=" + gmuToken(session, target.thread.sync_id.replace(/^thread-/, "") + "+" + target.message.sync_id);
    compose = await gmuUntil(run, bound, 8000);
  }
  if (!compose) {
    location.hash = "#all/" + gmuToken(session, target.thread.sync_id.replace(/^thread-/, ""));
    compose = await gmuUntil(run, bound, 8000);
  }
  if (!compose) gmStop("site_error", "Gmail did not open draft " + gmDraftId(target.message) + " for editing in this tab (the tab must show a Gmail mailbox view with Gmail's English interface). The draft was not changed or sent.");
  return compose;
};
// Opens Gmail's own reply, reply-all or forward box on one message: the conversation is shown, the message found by
// its id, and the entry of its "More message options" menu pressed, so Gmail itself sets the subject prefix, the
// threading headers, the quoted text and, for a forward, the original attachments.
const gmuOpenResponse = async (run, session, target, mode) => {
  const stated = id => document.querySelector("[data-legacy-message-id=\"" + id + "\"]"), shown = () => stated(target.message.id);
  if (!shown()) location.hash = "#all/" + gmuToken(session, target.thread.sync_id.replace(/^thread-/, ""));
  // Gmail folds the earlier messages of a conversation, and a folded message does not state its id. The
  // conversation is on screen once any of its messages states one (the view shown before may still be there for a
  // moment); its "Expand all" control then unfolds the rest.
  await gmuUntil(run, () => target.thread.messages.some(message => message.id && stated(message.id)), 8000);
  let element = shown();
  if (!element) {
    const expand = [...document.querySelectorAll("[aria-label=\"Expand all\"]")].find(gmuVisible);
    if (expand) { expand.click(); element = await gmuUntil(run, shown, 6000); }
  }
  const more = element ? element.querySelector("button[aria-label=\"More message options\"]") : null, menu = element ? element.querySelector("ul[role=\"menu\"]") : null;
  if (!more || !menu) gmStop("site_error", "Gmail opened the conversation but did not show message " + target.message.id + " with its reply controls (the tab must use Gmail's English interface). Nothing was sent or saved.");
  more.click();
  const items = await gmuUntil(run, () => (gmuVisible(menu) ? [...menu.querySelectorAll("[role=\"menuitem\"]")] : null), 4000) || [];
  const named = name => items.find(item => item.textContent.trim() === name);
  // A message with nobody else on it has no "Reply to all": plain Reply reaches the same people.
  const item = mode === "forward" ? named("Forward") : (mode === "reply_all" && named("Reply to all")) || named("Reply");
  if (!item) {
    gmuKey(menu, "Escape", 27);
    gmStop("site_error", "Gmail's menu for message " + target.message.id + " did not offer " + (mode === "forward" ? "Forward" : "Reply") + ". Nothing was sent or saved.");
  }
  const compose = await gmuOpened(run, () => item.click());
  // Gmail addresses a reply by itself, a moment after the box is there.
  if (mode !== "forward") await gmuUntil(run, () => gmuRows(compose)[0].length, 3000);
  if (compose.answers !== target.message.sync_id) {
    await gmuDiscard(run, compose);
    gmStop("site_error", "The box Gmail opened does not answer message " + target.message.id + "; it was discarded. Nothing was sent or saved.");
  }
  return compose;
};
const gmuDiscard = async (run, compose) => {
  const button = compose.id.isConnected ? compose.root.querySelector("div[role=\"button\"][aria-label^=\"Discard draft\"]") : null;
  if (button) button.click();
  return !!await gmuUntil(run, () => !compose.id.isConnected, 3000);
};

// --- filling a compose window ---------------------------------------------------------------------------------
const gmuRecipientField = (compose, kind) => compose.root.querySelector("input[aria-label=\"" + GMU_FIELDS[kind] + "\"]");
// A recipient field sits in a row with one chip per recipient already entered; a chip states its address.
const gmuChips = field => { const row = field.closest("[role=\"listbox\"]"); return row ? [...row.querySelectorAll("div[role=\"option\"]")] : []; };
const gmuChipAddress = chip => (chip.getAttribute("data-hovercard-id") || "").toLowerCase();
// Replaces one recipient row with exactly these addresses (none empties it). They are pasted, which Gmail turns into chips as written;
// typing them and pressing Enter would instead take whatever contact Gmail's suggestions put first. The row is then
// read back, and anything but the requested addresses stops the call.
const gmuSetRecipients = async (run, compose, kind, addresses) => {
  let field = gmuRecipientField(compose, kind);
  if (!field && kind !== "to" && addresses.length) {
    const link = compose.root.querySelector("span[role=\"link\"][aria-label^=\"Add " + (kind === "cc" ? "Cc" : "Bcc") + "\"]");
    if (link) link.click();
    field = await gmuUntil(run, () => gmuRecipientField(compose, kind), 3000);
  }
  // A row that is not there holds nobody, which is what an empty list asks for.
  if (!field && !addresses.length) return;
  if (!field) gmStop("site_error", "Gmail's compose box has no " + kind + " field in this tab; the site may have changed.");
  for (let chips = gmuChips(field); chips.length; chips = gmuChips(field)) {
    const remove = chips[0].querySelector("[aria-label=\"Press delete to remove this chip\"]");
    if (remove) gmuPress(remove);
    if (!remove || !await gmuUntil(run, () => gmuChips(field).length < chips.length, 2000)) gmStop("site_error", "Gmail did not remove a recipient that was already in the " + kind + " field.");
  }
  if (field.value) gmuType(field, "", false);
  const wanted = JSON.stringify(addresses.map(address => address.toLowerCase())), shown = () => JSON.stringify(gmuChips(field).map(gmuChipAddress));
  if (addresses.length) {
    field.focus();
    const data = new DataTransfer();
    data.setData("text/plain", addresses.join(", "));
    field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }
  if (!await gmuUntil(run, () => shown() === wanted, 4000) || field.value) gmStop("site_error", "After entering them, Gmail's " + kind + " field does not show exactly the requested recipients.");
};
// Gmail folds the recipient rows of a draft it reopens into one summary line, which unfolds when it takes focus.
const gmuUnfold = async (run, compose) => {
  const to = gmuRecipientField(compose, "to");
  for (const line of to && !gmuVisible(to) ? compose.root.querySelectorAll("div[tabindex=\"1\"]") : []) {
    if (!gmuVisible(line) || line.getAttribute("role") || line.getAttribute("aria-label")) continue;
    line.focus();
    if (await gmuUntil(run, () => gmuVisible(to), 800)) break;
  }
};
// Removes everything inside node except the parts matching keep (and what holds them); everything when keep is "".
const gmuStrip = (node, keep) => {
  for (const child of [...node.childNodes]) {
    if (keep && child.nodeType === 1 && child.matches(keep)) continue;
    if (keep && child.nodeType === 1 && child.querySelector(keep)) gmuStrip(child, keep);
    else child.remove();
  }
};
// Gmail enforces Trusted Types, so a page tool cannot set innerHTML or run insertHTML. Its editor does take a paste:
// the handler reads the clipboard data of the event, cleans the HTML the way it cleans any paste, inserts it at the
// caret and uploads data: images as inline images. The caret is put in a new first line of the editor, so the text
// lands above any quoted mail and signature rather than inside them.
const gmuPaste = (body, content) => {
  const line = document.createElement("div");
  line.appendChild(document.createElement("br"));
  if (body.firstChild) body.prepend(document.createElement("br"));
  body.prepend(line);
  body.focus();
  const range = document.createRange();
  range.setStart(line, 0);
  range.collapse(true);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  const data = new DataTransfer();
  if (content.html !== null) data.setData("text/html", content.html);
  data.setData("text/plain", content.text);
  // A paste Gmail handles is cancelled by its handler; one it leaves alone would insert nothing.
  if (body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }))) gmStop("site_error", "Gmail's editor did not take the message text (its paste handling may have changed).");
};
// Uploaded files are listed outside the editor as chips labelled "Attachment: <name>. Press enter to view…".
const gmuUploaded = compose => [...compose.root.querySelectorAll("[aria-label^=\"Attachment:\"]")].filter(chip => !chip.closest(GMU_BODY));
const gmuUploading = compose => !!compose.root.querySelector("[role=\"progressbar\"]");
const gmuInsertSignature = async (run, compose) => {
  const button = compose.root.querySelector("div[role=\"button\"][aria-label=\"Insert signature\"]");
  if (!button) return false;
  gmuPress(button);
  const menu = await gmuUntil(run, () => [...document.querySelectorAll("[role=\"menu\"]")].find(candidate => gmuVisible(candidate) && candidate.querySelector("[role=\"menuitemcheckbox\"]")), 3000);
  const item = menu ? [...menu.querySelectorAll("[role=\"menuitemcheckbox\"]")].find(candidate => candidate.textContent.trim() !== "No signature") : null;
  if (!item) { if (menu) gmuKey(menu, "Escape", 27); return false; }
  gmuPress(item, ["mouseover", "mousedown", "mouseup", "click"]);
  return !!await gmuUntil(run, () => compose.root.querySelector(GMU_BODY).querySelector(".gmail_signature"), 3000);
};
// Makes an open compose box hold what the call asks for. spec: to, cc, bcc (address lists; null leaves the row as
// Gmail filled it), subject (null leaves it), content (from gmuContent; null leaves the text; new text replaces
// everything in the editor except quoted mail and a signature that was asked for), quote (false: take the quoted
// original out of a reply), signature (true: make sure Gmail's signature is there; false: remove it; null: no say),
// replace_files (remove the uploaded attachments, and inline images of text that is kept, first) and files.
// Returns whether the box ends up with a Gmail signature.
const gmuFill = async (run, compose, spec) => {
  await gmuUnfold(run, compose);
  // Who this message is for: the lists the call gave, and for a row it left alone what Gmail had put there when
  // the box opened. The rows must hold exactly that once they are set, and again when Send is pressed.
  const expected = gmuRows(compose);
  for (const [index, kind] of Object.keys(GMU_FIELDS).entries()) {
    if (!spec[kind]) continue;
    await gmuSetRecipients(run, compose, kind, spec[kind]);
    expected[index] = spec[kind].map(address => address.toLowerCase());
  }
  compose.rows = JSON.stringify(expected);
  if (JSON.stringify(gmuRows(compose)) !== compose.rows) gmStop("site_error", "A recipient row of Gmail's compose box changed while the others were being set.");
  const subject = compose.root.querySelector("input[name=\"subjectbox\"]");
  if (spec.subject !== null) {
    if (!subject) gmStop("site_error", "Gmail's compose box has no subject field in this tab; the site may have changed.");
    gmuType(subject, spec.subject);
  }
  const body = compose.root.querySelector(GMU_BODY);
  // Parts taken out of the editor by hand (Gmail is told with an input event, as it is told of typing), and how
  // many changes to text, files and images were made in all.
  const removed = parts => { for (const part of parts) part.remove(); return parts.length; };
  let edited = 0;
  if (spec.replace_files) {
    for (let chips = gmuUploaded(compose); chips.length; chips = gmuUploaded(compose)) {
      const remove = chips[0].querySelector("[role=\"button\"][aria-label=\"Remove attachment\"]");
      if (remove) gmuPress(remove);
      if (!remove || !await gmuUntil(run, () => gmuUploaded(compose).length < chips.length, 3000)) gmStop("site_error", "Gmail did not remove an attachment the draft already had.");
      edited++;
    }
    // An inline image is an attachment too: text that is kept loses the ones it shows (quoted mail keeps its own).
    if (!spec.content) edited += removed(gmuInlineImages(body).filter(image => !image.closest(GMU_QUOTE)));
  }
  if (spec.quote === false) {
    // Gmail keeps the quoted original of a reply folded away outside the editor until "Show trimmed content" is
    // pressed; once it is in the editor it can be taken out like any other text.
    const folded = () => { const field = compose.id.closest("form").querySelector("input[name=\"uet\"]"); return !!field && !!field.value; };
    const show = folded() ? compose.root.querySelector("[aria-label=\"Show trimmed content\"]") : null;
    if (show) show.click();
    if (!await gmuUntil(run, () => !folded(), 3000)) gmStop("site_error", "Gmail's reply box did not give up the quoted original, which this message must not carry.");
    edited += removed([...body.querySelectorAll(GMU_QUOTE)]);
    compose.unquoted = () => !folded() && !body.querySelector(GMU_QUOTE);
  }
  if (spec.signature === false) edited += removed([...body.querySelectorAll(GMU_SIGNATURE)]);
  const signed = spec.signature === true ? !!body.querySelector(".gmail_signature") || await gmuInsertSignature(run, compose) : !!body.querySelector(".gmail_signature");
  gmuCheck(run);
  if (spec.content) {
    gmuStrip(body, [...(spec.quote === false ? [] : [GMU_QUOTE]), ...(spec.signature === true ? [GMU_SIGNATURE] : [])].join(", "));
    gmuPaste(body, spec.content);
    edited++;
    const images = () => [...body.querySelectorAll("img")].map(image => [image.getAttribute("src") || "", image.getAttribute("data-surl") || ""]);
    if (spec.content.images && !await gmuUntil(run, () => images().every(([source]) => !/^data:/i.test(source)) && images().filter(([, stored]) => /^cid:/i.test(stored)).length >= spec.content.images, 30000, 250)) {
      gmStop("site_error", "Gmail's editor did not finish taking the inline images.");
    }
  } else if (edited) {
    body.dispatchEvent(new InputEvent("input", { bubbles: true }));
  }
  // Text, files or images that were put in or taken out: the draft Gmail then saves is a new version, even when it
  // lists the same names and words as the one before.
  compose.changed = edited > 0 || spec.files.length > 0;
  if (spec.files.length) {
    const picker = compose.root.querySelector("input[type=\"file\"][name=\"Filedata\"]");
    if (!picker) gmStop("site_error", "Gmail's compose box has no attachment field in this tab; the site may have changed.");
    const count = gmuUploaded(compose).length, data = new DataTransfer();
    for (const file of spec.files) data.items.add(new File([file.bytes], file.filename, { type: file.mime_type }));
    picker.files = data.files;
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    let refused = "";
    const done = await gmuUntil(run, () => (refused = gmuDialogText()) || (gmuUploaded(compose).length >= count + spec.files.length && !gmuUploading(compose)), 40000, 250);
    if (!done || refused) gmStop("site_error", refused ? "Gmail refused an attachment: " + refused : "Gmail did not finish uploading the attachments within the wait.");
  }
  return signed;
};

// --- what a compose box holds, and what Gmail's servers then show ----------------------------------------------
const gmuLetters = text => text.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
// The text of a node without the hints Gmail draws into an empty editor (they are not editable and never saved).
const gmuOwnText = node => [...node.childNodes].map(child => (child.nodeType === 3 ? child.textContent : child.nodeType === 1 && child.getAttribute("contenteditable") !== "false" ? gmuOwnText(child) : "")).join(" ");
// The inline images the editor holds; Gmail's servers list each as one more attachment of the message.
const gmuInlineImages = body => [...body.querySelectorAll("img")].filter(image => /^cid:/i.test(image.getAttribute("data-surl") || ""));
// The three recipient rows as the addresses their chips state ("" for a chip that states none).
const gmuRows = compose => Object.keys(GMU_FIELDS).map(kind => { const field = gmuRecipientField(compose, kind); return field ? gmuChips(field).map(gmuChipAddress) : []; });
const gmuState = compose => {
  const body = compose.root.querySelector(GMU_BODY), [to, cc, bcc] = gmuRows(compose);
  return {
    to, cc, bcc, subject: (compose.root.querySelector("input[name=\"subjectbox\"]") || { value: "" }).value.trim(), text: gmuLetters(gmuOwnText(body)),
    // Text left in a field, or a chip that states no address, is a recipient this code cannot name.
    loose: [to, cc, bcc].some(row => row.includes("")) || Object.keys(GMU_FIELDS).some(kind => { const field = gmuRecipientField(compose, kind); return !!field && !!field.value.trim(); }),
    files: gmuUploaded(compose).map(chip => (/^Attachment: (.*)\. Press enter/.exec(chip.getAttribute("aria-label")) || [null, ""])[1]), inline: gmuInlineImages(body).length
  };
};
// The recipients and subject of a box, to tell whether filling it changed them.
const gmuPrint = compose => { const state = gmuState(compose); return JSON.stringify([state.to, state.cc, state.bcc, state.subject]); };
// Gmail's own record of the message a compose box saves to, or null when it has none (yet).
const gmuStored = async (session, compose) => {
  const thread = (await gmFetchThreads(session, [compose.thread_ref])).get(compose.thread_ref);
  const message = thread ? thread.messages.find(candidate => candidate.sync_id === compose.draft_ref) : null;
  return message ? { thread, message } : null;
};
const gmuSameAddresses = (people, wanted) => JSON.stringify(people.map(person => person.email.toLowerCase()).sort()) === JSON.stringify([...wanted].sort());
// Whether a stored message is what the box holds: the same recipients and subject, text that begins with the
// box's text (a reply's folded quote follows it), and exactly the box's files plus one attachment per inline image.
const gmuHolds = (message, state) => {
  const text = gmuLetters(gmDecodeEntities(String(message.html || "").replace(/<[^>]*>/g, " ")));
  const others = message.attachments.map(file => file.filename);
  const listed = state.files.every(name => { const at = others.indexOf(name); if (at >= 0) others.splice(at, 1); return at >= 0; });
  return gmuSameAddresses(message.to, state.to) && gmuSameAddresses(message.cc, state.cc) && gmuSameAddresses(message.bcc, state.bcc) && String(message.subject || "").trim() === state.subject
    && text.startsWith(state.text) && listed && others.length === state.inline;
};
const GMU_LOOSE = "Gmail's compose box holds recipient text that is not a plain address chip, so who would receive the message cannot be told.";
// Waits until Gmail's servers show a draft with exactly what the box holds, closes a compose window with its "Save
// & close" button, and reads the draft once more: the record returned is the one stored after the window closed.
// Gmail saves a changed box by itself within a second or two; the button is pressed only after that has had time
// to happen, because pressed at once it closes a new window before Gmail has noticed the changes and nothing is
// kept. Pressed later it also makes Gmail save a change it had not saved by itself. When filling the box changed
// it, only a version of the draft saved since then counts (Gmail gives every save a new message id): the version
// from before, which may hold much the same, proves nothing.
const gmuKeepDraft = async (run, session, compose, earlier) => {
  const state = gmuState(compose);
  if (state.loose) gmStop("site_error", GMU_LOOSE);
  const stored = async () => {
    let found = null;
    try { found = await gmuStored(session, compose); } catch { return null; }
    return found && gmIsDraft(found.message) && found.message.id !== earlier && gmuHolds(found.message, state) ? found : null;
  };
  const close = compose.root.querySelector("button[aria-label=\"Save & close\"]");
  let saved = await gmuUntil(run, stored, close ? 2500 : 20000, 400);
  if (close) { close.click(); saved = await gmuUntil(run, stored, 17000, 500); }
  if (!saved) gmStop("outcome_unknown", "Gmail was asked to save draft " + compose.draft_id + ", but its servers did not show it with this content within the wait: it may still be saving, or hold only part of the change. Read it with get_draft before doing anything else with it.");
  return saved;
};
// Presses Send once and waits until Gmail's servers show the message as sent. Gmail asks its questions about a
// send (a message with neither subject nor text, an attachment the text mentions but that is missing) through
// window.confirm, called from the press itself, which would hold the page until somebody answers; such a question
// is answered Cancel and reported, so a message is never sent on a question nobody saw. Never pressed twice.
// "Nothing was sent" is only said when the press itself asked and was answered Cancel, the box is still open and
// Gmail's servers still show a draft. Anything else that comes up afterwards (a dialog, a notice, a later
// question) is not known to belong to this send: without a confirmed result the outcome is then unknown, and the
// box and any dialog are left as they are. draft is Gmail's record of an existing draft that is sent as it is.
const gmuSend = async (run, session, compose, draft) => {
  const state = gmuState(compose), rows = JSON.stringify([state.to, state.cc, state.bcc]);
  if (state.loose) gmStop("site_error", GMU_LOOSE);
  if (!(state.to.length + state.cc.length + state.bcc.length)) gmStop("invalid_input", "The message has no recipient. Nothing was sent.");
  if (rows !== compose.rows) gmStop("site_error", "The recipients in Gmail's compose box changed while the message was being prepared. Nothing was sent.");
  if (draft && !(gmuSameAddresses(draft.to, state.to) && gmuSameAddresses(draft.cc, state.cc) && gmuSameAddresses(draft.bcc, state.bcc))) {
    gmStop("site_error", "The window Gmail has open on this draft shows other recipients than the stored draft (it may hold changes that are not saved). Nothing was sent.");
  }
  if (compose.unquoted && !compose.unquoted()) gmStop("site_error", "Gmail's reply box holds the quoted original again, which this message must not carry. Nothing was sent.");
  if (!state.subject && !state.text) gmStop("invalid_input", "The message has neither a subject nor text, which Gmail only sends after asking for confirmation. Give it a subject or a body. Nothing was sent.");
  if (gmuUploading(compose)) gmStop("site_error", "An attachment was still uploading. Nothing was sent.");
  const button = compose.root.querySelector(GMU_SEND);
  if (!button) gmStop("site_error", "Gmail's compose box has no Send button in this tab; the site may have changed. Nothing was sent.");
  gmuReadyToPress(run, "Nothing was sent.");
  const record = async () => { try { return await gmuStored(session, compose); } catch { return null; } };
  const isSent = found => !!found && gmHas(found.message, "^f") && !gmIsDraft(found.message);
  const said = [], native = { confirm: window.confirm, alert: window.alert };
  let pressing = false, declined = false;
  window.confirm = message => { said.push(String(message)); if (pressing) declined = true; return false; };
  window.alert = message => { said.push(String(message)); };
  let sent = null;
  try {
    pressing = true;
    try { button.click(); } finally { pressing = false; }
    sent = await gmuUntil(run, async () => {
      const dialog = compose.id.isConnected ? gmuDialogText() : "";
      if (dialog) said.push(dialog);
      if (said.length) return { said: said.join(" / ") };
      const found = await record();
      return isSent(found) ? found : null;
    }, 25000, 400);
  } finally {
    window.confirm = native.confirm;
    window.alert = native.alert;
  }
  if (sent && sent.said) {
    const found = await gmuUntil(run, record, 3000, 400);
    if (isSent(found)) return found;
    if (declined && said.length === 1 && compose.id.isConnected && found && gmIsDraft(found.message) && !gmHas(found.message, "^f")) {
      gmStop("site_error", "Gmail did not send the message. When Send was pressed it asked: \"" + sent.said.slice(0, 300) + "\", which was answered Cancel; the message is still a draft. Nothing was sent.");
    }
    gmStop("outcome_unknown", "Send was pressed once and Gmail then said: \"" + sent.said.slice(0, 300) + "\". Its servers do not show the message as sent, but that it was not sent could not be established either. Do not send it again blindly: look at the tab, in Sent (search_threads with in:sent) and at the draft (get_draft " + compose.draft_id + ") first.");
  }
  if (!sent) gmStop("outcome_unknown", "Send was pressed once, but Gmail's servers did not show the message as sent within the wait. It may have been sent, may still be sending, or may be waiting in an open compose box. Do not send it again blindly: look in Sent (search_threads with in:sent) and at the draft (get_draft " + compose.draft_id + ") first.");
  return sent;
};
// One whole compose call. plan.find reads the mail the call is about (the draft to open when plan.existing, else
// the message to answer; null for a new message); the box is then opened and filled, and saved as a draft or sent,
// and the tab is put back on the view it showed. A box this call opened is discarded when the call fails without
// having sent; an existing draft is closed as it then is. The result is Gmail's record of the draft or sent
// message, with found (what plan.find read) and signed (whether it carries a Gmail signature).
const gmuDeliver = (call, session, plan) => gmuRun(call, async run => {
  let compose = null;
  try {
    const found = plan.find ? await gmuRead(run, plan.find, "Nothing was sent or changed.") : null;
    compose = plan.existing ? await gmuOpenDraft(run, session, found) : found ? await gmuOpenResponse(run, session, found, plan.mode) : await gmuOpenBlank(run);
    // A window Gmail has just opened on a draft fills in a moment; what it then holds is what the draft was.
    if (plan.existing) await gmuUntil(run, () => gmuHolds(found.message, gmuState(compose)), 3000);
    const before = gmuPrint(compose);
    const signed = await gmuFill(run, compose, plan);
    const result = plan.send ? await gmuSend(run, session, compose, plan.existing ? found.message : null)
      : await gmuKeepDraft(run, session, compose, plan.existing && (compose.changed || gmuPrint(compose) !== before) ? found.message.id : null);
    gmuRestore(run);
    return { ...result, found, signed };
  } catch (error) {
    // Nothing is tidied away while the outcome is unknown: the box, or the draft, is what tells what happened.
    if (error && error.kind ? error.kind !== "outcome_unknown" : !run.pressed) {
      if (compose && compose.id.isConnected) {
        const close = plan.existing ? compose.root.querySelector("button[aria-label=\"Save & close\"]") : null;
        if (close) close.click();
        // Tidying up is not part of what a canceled or timed-out call may no longer do: it gets a moment of its own.
        const gone = plan.existing || await gmuDiscard({ ...run, signal: null, end: Date.now() + 4000 }, compose);
        if (error && error.kind) error.message += plan.existing ? (plan.edits ? " The draft may have been left partly changed: read it with get_draft." : "") : gone ? " The compose box this call opened was discarded." : " A draft (" + compose.draft_id + ") may have been left behind: check list_drafts.";
      }
      gmuRestore(run);
    }
    throw error;
  }
});
// The message a reply, forward or reply draft answers: named by its id, or the latest message of a thread that can
// be answered. Drafts, and mail in Trash or Spam (which Gmail's conversation view does not offer to answer), are
// refused before the page is touched.
const gmuAnswerable = async (session, messageId, threadId) => {
  const answerable = message => Array.isArray(message.labels) && !gmIsDraft(message) && !gmHas(message, "^k") && !gmHas(message, "^s");
  if (!messageId) {
    const thread = await gmThreadById(session, threadId);
    const message = [...thread.messages].reverse().find(answerable);
    if (!message) gmStop("not_found", "Thread " + threadId + " has no message that can be answered (only drafts, or mail in Trash or Spam). Nothing was sent or saved.");
    return { thread, message };
  }
  const target = await gmMessageById(session, messageId);
  gmRequireLabels(target.message);
  if (threadId && target.thread.id !== threadId) gmStop("invalid_input", "Message " + messageId + " belongs to thread " + target.thread.id + ", not to thread " + threadId + ". Nothing was sent or saved.");
  if (gmIsDraft(target.message)) gmStop("invalid_input", "Id " + messageId + " names a draft, which cannot be answered or forwarded; use send_message with its draft_id to send it. Nothing was sent or saved.");
  if (!answerable(target.message)) gmStop("not_found", "Message " + messageId + " is in Trash or Spam, where Gmail offers no reply or forward. Restore it first (untrash_message or unmark_message_spam). Nothing was sent or saved.");
  return target;
};
const gmuDraftById = async (session, draftId) => {
  const target = await gmMessageById(session, draftId);
  gmRequireLabels(target.message);
  if (!gmIsDraft(target.message)) gmStop("not_found", "Id " + draftId + " names a sent or received message, not a draft. Nothing was changed or sent.");
  if (gmHas(target.message, "^k")) gmStop("not_found", "Draft " + draftId + " is in Trash. Nothing was changed or sent.");
  return target;
};

// --- filters --------------------------------------------------------------------------------------------------
// What a filter can do, as the check boxes of Gmail's "Create filter" form.
const GMU_FILTER_ADDS = { STARRED: "Star it", TRASH: "Delete it", IMPORTANT: "Always mark it as important" };
const GMU_FILTER_REMOVES = { INBOX: "Skip the Inbox (Archive it)", UNREAD: "Mark as read", SPAM: "Never send it to Spam", IMPORTANT: "Never mark it as important" };
const GMU_CATEGORY_NAMES = { CATEGORY_PERSONAL: "Primary", CATEGORY_SOCIAL: "Social", CATEGORY_UPDATES: "Updates", CATEGORY_FORUMS: "Forums", CATEGORY_PROMOTIONS: "Promotions" };
// Checks a filter's criteria and action against what Gmail's form can express and turns them into what to type
// and tick. Nothing here touches the page.
const gmuFilterPlan = (criteria, action) => {
  const bad = message => gmStop("invalid_input", message);
  const known = (object, names, what) => { for (const name of Object.keys(object)) if (!names.includes(name)) bad("Unknown " + what + " field: " + String(name).slice(0, 60) + "."); };
  known(criteria, ["from", "to", "subject", "query", "contain_words", "does_not_contain_words", "has_attachment", "size", "size_comparison"], "criteria");
  known(action, ["add_label_ids", "remove_label_ids"], "action");
  const text = name => {
    const value = criteria[name];
    if (value === undefined) return "";
    if (typeof value !== "string" || value.length > 1000 || /[\u0000-\u001f]/.test(value)) bad("criteria." + name + " must be a string of at most 1000 characters without line breaks.");
    return value.trim();
  };
  const words = name => {
    const value = criteria[name];
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 20 || value.some(word => typeof word !== "string" || !word.trim() || word.length > 100 || /[\u0000-\u001f"(){}:]/.test(word) || /^[-+]/.test(word.trim()))) {
      bad("criteria." + name + " must be a list of at most 20 plain words or phrases, without quotes, brackets, colons or a leading - or +; put search operators in criteria.query instead.");
    }
    return value.map(word => word.trim());
  };
  const out = {}, plan = { from: text("from"), to: text("to"), subject: text("subject"), attach: false, size: null, larger: true, checks: [], label: null, category: null, category_label: null };
  for (const name of ["from", "to"]) if (/[<>]/.test(plan[name])) bad("criteria." + name + " must be a display name or an email address; the \"Name <address>\" form is not supported.");
  for (const name of ["from", "to", "subject"]) if (plan[name]) out[name] = plan[name];
  const query = text("query"), contain = words("contain_words"), exclude = words("does_not_contain_words");
  if (query && (contain.length || exclude.length)) bad("criteria.query cannot be combined with contain_words or does_not_contain_words; put every word condition in query instead.");
  // Gmail reads the words of "Has the words" as all required, so alternatives are joined with OR; "Doesn't have"
  // already excludes mail holding any of its words.
  const term = word => (/\s/.test(word) || /^(OR|AND|AROUND)$/.test(word) ? "\"" + word + "\"" : word);
  plan.has = query || contain.map(term).join(" OR ");
  plan.hasnot = exclude.map(term).join(" ");
  if (query) out.query = query;
  if (contain.length) out.contain_words = contain;
  if (exclude.length) out.does_not_contain_words = exclude;
  if (criteria.has_attachment !== undefined && typeof criteria.has_attachment !== "boolean") bad("criteria.has_attachment must be true or false.");
  if (criteria.has_attachment) { plan.attach = true; out.has_attachment = true; }
  const comparison = criteria.size_comparison === "SIZE_COMPARISON_UNSPECIFIED" ? undefined : criteria.size_comparison;
  if (criteria.size !== undefined || comparison !== undefined) {
    if (!Number.isInteger(criteria.size) || criteria.size < 0 || criteria.size > 1e12 || (comparison !== "SMALLER" && comparison !== "LARGER")) bad("criteria.size (a whole number of bytes) and criteria.size_comparison (SMALLER or LARGER) must be given together.");
    plan.size = criteria.size; plan.larger = comparison === "LARGER";
    out.size = criteria.size; out.size_comparison = comparison;
  }
  if (!Object.keys(out).length) bad("criteria must set at least one of from, to, subject, query, contain_words, does_not_contain_words, has_attachment or size.");
  const ids = name => {
    const value = action[name];
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 10 || value.some(id => typeof id !== "string" || !id) || new Set(value).size !== value.length) bad("action." + name + " must be a list of distinct label ids.");
    return value;
  };
  const add = ids("add_label_ids"), remove = ids("remove_label_ids");
  for (const id of add) {
    if (Object.hasOwn(GMU_FILTER_ADDS, id)) plan.checks.push(GMU_FILTER_ADDS[id]);
    else if (Object.hasOwn(GMU_CATEGORY_NAMES, id)) { if (plan.category) bad("A filter can add at most one CATEGORY_ label; create separate filters for more."); plan.category = GMU_CATEGORY_NAMES[id]; plan.category_label = gmLabelToInternal(id); plan.checks.push("Categorize as:"); }
    else if (/^Label_\d{1,25}$/.test(id)) { if (plan.label) bad("A filter can add at most one user label; create separate filters for more."); plan.label = gmLabelToInternal(id); plan.checks.push("Apply the label:"); }
    else bad("A Gmail filter cannot add " + JSON.stringify(id.slice(0, 80)) + ". add_label_ids takes STARRED, TRASH, IMPORTANT, one CATEGORY_ label and one user label id (Label_…) from list_labels; label names are not accepted.");
  }
  for (const id of remove) {
    if (!Object.hasOwn(GMU_FILTER_REMOVES, id)) bad("A Gmail filter cannot remove " + JSON.stringify(id.slice(0, 80)) + ". remove_label_ids takes INBOX (skip the Inbox), UNREAD (mark as read), SPAM (never send to Spam) and IMPORTANT (never mark as important).");
    plan.checks.push(GMU_FILTER_REMOVES[id]);
  }
  if (add.includes("IMPORTANT") && remove.includes("IMPORTANT")) bad("IMPORTANT cannot be both added and removed.");
  if (!plan.checks.length) bad("action must add or remove at least one label.");
  return { ...plan, criteria: out, action: { add_label_ids: add, remove_label_ids: remove } };
};
// Gmail's search-options form: the panel that holds its fields, and its visible "Create filter" button.
const gmuFilterForm = () => {
  const button = [...document.querySelectorAll("button")].find(candidate => gmuVisible(candidate) && candidate.textContent.trim() === "Create filter");
  let panel = button;
  while (panel && panel.querySelectorAll("label").length < 5) panel = panel.parentElement;
  return panel ? { panel, button } : null;
};
const gmuLabelled = (panel, text) => { const label = [...panel.querySelectorAll("label")].find(candidate => candidate.textContent.trim() === text); return label ? document.getElementById(label.getAttribute("for")) : null; };
// Picks one entry of a Gmail drop-down: the box is pressed, and the entry is taken from the list that then opens
// (its entries are the options that are not the closed box's own display of its current value).
const gmuChoose = async (run, box, matches) => {
  if (box) gmuPress(box);
  const option = box ? await gmuUntil(run, () => [...document.querySelectorAll("[role=\"option\"]")].find(candidate => gmuVisible(candidate) && !candidate.closest("[role=\"listbox\"][aria-expanded]") && matches(candidate)), 3000) : null;
  if (!option) return false;
  const text = option.textContent.trim();
  gmuPress(option, ["mouseover", "mousedown", "mouseup", "click"]);
  return !!await gmuUntil(run, () => box.textContent.trim() === text && box.getAttribute("aria-expanded") !== "true", 2000);
};
const GMU_FILTER_UNTOUCHED = " No filter was created.";
// Creates one filter through Gmail's two-step form and returns Gmail's record of it. Step 1 is the search-options
// panel; pressing its "Create filter" moves the tab to #create-filter/<criteria>, which states the criteria Gmail
// understood and is checked against the request before step 2, the actions, is touched. The filter is confirmed
// from the mailbox's own filter list, where it appears with the id Gmail gave it.
const gmuCreateFilter = (call, session, plan) => gmuRun(call, async run => {
  try {
    const stop = (kind, message) => gmStop(kind, message + GMU_FILTER_UNTOUCHED);
    const before = await gmuRead(run, () => gmSnapshot(session), "No filter was created.");
    const label = plan.label ? gmUserLabels(before).find(record => record[0] === plan.label) : null;
    if (plan.label && !label) gmStop("not_found", "This mailbox has no label with id " + gmLabelToApi(plan.label) + ". Use a label_id from list_labels." + GMU_FILTER_UNTOUCHED);
    const known = new Set(before.filters.map(record => record[0]));
    const opener = document.querySelector("button[aria-label=\"Advanced search options\"]");
    if (!opener) gmStop("wrong_page", "This tab does not show Gmail's search box with its search options. Open a Gmail mailbox view (for example the Inbox) with Gmail's English interface and call the tool again." + GMU_FILTER_UNTOUCHED);
    let form = gmuFilterForm();
    if (!form) { opener.click(); form = await gmuUntil(run, gmuFilterForm, 5000); }
    const fields = { From: plan.from, To: plan.to, Subject: plan.subject, "Has the words": plan.has, "Doesn't have": plan.hasnot };
    const size = form ? form.panel.querySelector("input[aria-label=\"Size value\"]") : null, attach = form ? gmuLabelled(form.panel, "Has attachment") : null;
    if (!form || !size || !attach || Object.keys(fields).some(name => !gmuLabelled(form.panel, name))) stop("site_error", "Gmail's search options did not open with the expected fields (the tab must use Gmail's English interface).");
    // The panel keeps what was last typed into it, so every field is set, the empty ones included.
    for (const [name, value] of Object.entries(fields)) gmuType(gmuLabelled(form.panel, name), value);
    gmuType(size, plan.size === null ? "" : String(plan.size));
    if (plan.size !== null) {
      const box = name => form.panel.querySelector("[role=\"listbox\"][aria-label=\"" + name + "\"]");
      const operator = plan.larger ? "greater than" : "less than";
      if (!await gmuChoose(run, box("Size operator"), option => option.textContent.trim() === operator) || !await gmuChoose(run, box("Size unit"), option => option.textContent.trim() === "Bytes")) stop("site_error", "Gmail's size condition could not be set.");
    }
    if (attach.checked !== plan.attach) attach.click();
    if (!await gmuUntil(run, () => !form.button.disabled, 2000)) stop("site_error", "Gmail's search options did not accept the criteria (its \"Create filter\" button stayed disabled).");
    form.button.click();
    const boxes = panel => [...panel.querySelectorAll("input[type=\"checkbox\"]")].map(box => { const text = box.id ? [...panel.querySelectorAll("label")].find(candidate => candidate.getAttribute("for") === box.id) : null; return { box, name: text ? text.textContent.trim() : "" }; });
    form = await gmuUntil(run, () => { const next = location.hash.startsWith("#create-filter/") ? gmuFilterForm() : null; return next && boxes(next.panel).some(entry => entry.name === "Mark as read") ? next : null; }, 8000);
    if (!form) stop("site_error", "Gmail did not show the filter's actions after its criteria were entered.");
    const understood = new URLSearchParams(location.hash.slice("#create-filter/".length));
    const expected = { from: plan.from, to: plan.to, subject: plan.subject, has: plan.has, hasnot: plan.hasnot, size: plan.size === null ? "" : String(plan.size), attach: plan.attach ? "true" : "" };
    const sizeUnderstood = plan.size === null || (understood.get("sizeoperator") === (plan.larger ? "s_sl" : "s_ss") && understood.get("sizeunit") === "s_sb");
    if (Object.entries(expected).some(([name, value]) => (understood.get(name) || "") !== value) || !sizeUnderstood || [...understood.keys()].some(name => !Object.hasOwn(expected, name) && name !== "sizeoperator" && name !== "sizeunit")) {
      stop("site_error", "Gmail understood other criteria than the ones requested (its form may have changed, or held a condition this tool does not set).");
    }
    const lists = () => [...form.panel.querySelectorAll("[role=\"listbox\"][aria-expanded]")].filter(gmuVisible);
    const shows = text => lists().some(list => list.textContent.trim() === text);
    if (label && !await gmuChoose(run, lists().find(list => list.textContent.trim() === "Choose label..."), option => option.getAttribute("title") === label[1] || option.textContent.trim() === label[1])) stop("site_error", "Gmail's filter form did not offer the label " + gmLabelToApi(plan.label) + ".");
    if (plan.category && !await gmuChoose(run, lists().find(list => list.textContent.trim() === "Choose category..."), option => option.textContent.trim() === plan.category)) stop("site_error", "Gmail's filter form did not offer the category " + plan.category + ".");
    // Every box is put in the state the request gives it: anything not asked for, forwarding and "also apply to
    // matching conversations" included, ends up unticked.
    for (const { box, name } of boxes(form.panel)) if (box.checked !== plan.checks.includes(name) && !box.disabled) box.click();
    const ticked = boxes(form.panel);
    if (plan.checks.some(name => !ticked.some(entry => entry.name === name)) || ticked.some(entry => entry.box.checked !== plan.checks.includes(entry.name)) || shows("Choose label...") !== !label || shows("Choose category...") !== !plan.category) {
      stop("site_error", "Gmail's filter form does not show exactly the requested actions after setting them.");
    }
    gmuReadyToPress(run, "No filter was created.");
    form.button.click();
    // What the mailbox's filter list shows that was not there before: the ids of the new filters, and the one of
    // them, if exactly one, that is this call's filter. Undefined when the list could not be read. This call's
    // filter stores exactly what was asked for and nothing else: the criteria fields, the size condition as
    // [bytes, 1 for smaller or 0 for larger, 2 for the unit bytes] or with no number at all (zero bytes is a
    // size condition like any other), and each action in its own slot of the
    // record: mark as read, star, the label, skip the Inbox, delete, 1 or 2 for always or never important, the
    // category. How "never send to Spam" is stored was not observed (it is in one of the slots otherwise left
    // empty), so a filter asked to do that cannot be recognised, and no filter counts that has such a slot set.
    const empty = value => value === null || value === undefined || value === 0 || value === "";
    const mine = record => {
      const c = Array.isArray(record[2]) ? record[2] : [], stored = Array.isArray(c[8]) ? c[8] : [], asked = name => plan.checks.includes(name);
      return [plan.from, plan.to, plan.subject, plan.has, plan.hasnot].every((value, index) => (c[index] || "") === value) && (c[5] === 1) === plan.attach
        && (plan.size === null ? stored[0] === null || stored[0] === undefined : stored[0] === plan.size && stored[1] === (plan.larger ? 0 : 1) && stored[2] === 2)
        && [[3, "Mark as read"], [4, "Star it"], [6, "Skip the Inbox (Archive it)"], [7, "Delete it"]].every(([slot, name]) => (asked(name) ? record[slot] === 1 : empty(record[slot])))
        && (record[5] || null) === plan.label && (record[13] || null) === plan.category_label
        && (asked("Always mark it as important") ? record[11] === 1 : asked("Never mark it as important") ? record[11] === 2 : empty(record[11]))
        && !asked("Never send it to Spam") && [8, 9, 10, 12, 14, 15].every(slot => empty(record[slot]));
    };
    const listed = async () => {
      let now = null;
      try { now = await gmSnapshot(session); } catch { return undefined; }
      const fresh = now.filters.filter(record => !known.has(record[0])), matching = fresh.filter(mine);
      return { fresh: fresh.map(record => String(record[0])), record: matching.length === 1 ? matching[0] : null };
    };
    let dialog = "", seen = null;
    let created = await gmuUntil(run, async () => { if ((dialog = gmuDialogText())) return dialog; seen = await listed() || seen; return seen && seen.record; }, 20000, 600);
    if (dialog) {
      // Google sometimes wants the user to pass a sign-in check before a filter is changed: a dialog that belongs
      // to this press and that only a person can pass. It is answered Cancel, and the filter list, read within
      // the call's time like every other read, then says whether anything was created after all: nothing new means
      // no filter. Any other dialog is left alone, with the outcome unknown.
      const after = /verify it.s you/i.test(dialog) && await gmuCancelDialogs(run) ? await gmuUntil(run, listed, 8000, 600) : null;
      if (after && !after.fresh.length) {
        gmuRestore(run);
        gmStop("not_authenticated", "Gmail did not create the filter. It said: \"" + dialog + "\", which was answered Cancel. This is Google's own sign-in check before a filter change, which only a person can pass: ask the user to create or edit a filter by hand in this tab once, then call again." + GMU_FILTER_UNTOUCHED);
      }
      // Without that read nothing is decided; what an earlier read saw is still named in the error below.
      created = after ? after.record : null;
      seen = after || seen;
    }
    if (!created) {
      gmStop("outcome_unknown", "\"Create filter\" was pressed once, but the mailbox's filter list did not show a new filter that stores exactly what was asked for within the wait" + (dialog ? " (Gmail said: \"" + dialog + "\")" : "")
        + (seen && seen.fresh.length ? ". It does show " + seen.fresh.length + " new filter(s) (" + seen.fresh.join(", ").slice(0, 200) + ") whose stored settings could not be matched to the request" + (plan.checks.includes("Never send it to Spam") ? "; how Gmail stores \"never send to Spam\" is not known to this tool, so such a filter can never be confirmed here" : "") : "")
        + ". Do not create it again blindly: check list_filters and Gmail's filter settings first.");
    }
    if (location.hash.startsWith("#create-filter/")) gmuRestore(run);
    return created;
  } catch (error) {
    // Whatever stops the call before the last press leaves no filter and no open form behind.
    if (!run.pressed) gmuRestore(run);
    throw error;
  }
});
