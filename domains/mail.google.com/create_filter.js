(() => {
  // @xwebmcp-inline lib/google-gmail-schema.js
  // Input and output schemas shared by the mail.google.com tools. Field names are the snake_case forms of the
  // official Gmail MCP tools' camelCase fields (threadId -> thread_id, toRecipients -> to_recipients, …).
  const gmObject = (properties, required = []) => ({ type: "object", additionalProperties: false, required, properties });
  const GM_READ_ERRORS = ["invalid_input", "wrong_page", "not_authenticated", "not_found", "site_error"];
  const GM_WRITE_ERRORS = [...GM_READ_ERRORS, "outcome_unknown"];
  // Every result is { status: "ok", account, … } or { status: "error", error_kind, error_message }.
  const gmResult = (properties, required, errors = GM_READ_ERRORS) => ({
    type: "object",
    oneOf: [
      gmObject({ status: { const: "ok" }, account: { type: ["string", "null"], description: "Address of the mailbox this tab is signed in to, or null when the page does not state it." }, ...properties }, ["status", "account", ...required]),
      gmObject({ status: { const: "error" }, error_kind: { enum: errors }, error_message: { type: "string", minLength: 1 } }, ["status", "error_kind", "error_message"])
    ]
  });
  const GM_ID = { type: "string", pattern: "^[0-9a-f]{1,16}$" };
  const GM_STRINGS = { type: "array", items: { type: "string" } };
  const GM_LABEL_IDS = { type: "array", items: { type: "string", minLength: 1 }, description: "Label ids on the message: user labels (Label_…) and the system labels INBOX, TRASH, SPAM, UNREAD, STARRED, IMPORTANT, SENT, DRAFT, CHAT and CATEGORY_PERSONAL, CATEGORY_SOCIAL, CATEGORY_PROMOTIONS, CATEGORY_UPDATES, CATEGORY_FORUMS." };
  const GM_THREAD_ID_INPUT = description => ({ type: "string", pattern: "^[0-9a-fA-F]{1,16}$", description: description + " A thread id from search_threads or get_thread (the Gmail API thread id)." });
  const GM_MESSAGE_ID_INPUT = description => ({ type: "string", pattern: "^[0-9a-fA-F]{1,16}$", description: description + " A message id from search_threads or get_thread (the Gmail API message id)." });
  const GM_LABEL_IDS_INPUT = description => ({ type: "array", minItems: 1, maxItems: 50, uniqueItems: true, items: { type: "string", minLength: 1 }, description });
  const GM_MESSAGE_FORMATS = ["MESSAGE_FORMAT_UNSPECIFIED", "MINIMAL", "FULL_CONTENT", "METADATA_ONLY", "PLAIN_TEXT"];
  const GM_MESSAGE = gmObject({
    id: GM_ID,
    thread_id: GM_ID,
    snippet: { type: "string" },
    subject: { type: "string" },
    sender: { type: "string", description: "Sender email address; empty when Gmail shows none." },
    to_recipients: GM_STRINGS,
    cc_recipients: GM_STRINGS,
    bcc_recipients: GM_STRINGS,
    recipients_truncated: { type: "boolean", description: "Present and true when a recipient list was longer than 50 addresses and was cut to the first 50." },
    date: { type: "string", description: "RFC 3339 UTC timestamp (YYYY-MM-DDTHH:MM:SSZ)." },
    internal_date: { type: "string", description: "When Gmail received the message, in epoch milliseconds." },
    plaintext_body: { type: "string", description: "The body Gmail renders, converted from its HTML to plain text with markdown-style links. Only with PLAIN_TEXT or FULL_CONTENT." },
    html_body: { type: "string", description: "The body as HTML, as Gmail's web client renders it (sanitized by Gmail). Only with FULL_CONTENT." },
    body_truncated: { type: "boolean", description: "Present and true when a body was cut to keep the result within the output limit." },
    attachment_ids: GM_STRINGS,
    attachments: { type: "array", items: gmObject({ id: { type: "string", description: "Gmail web's attachment id within the message (its part id), not a Gmail API attachment id." }, mime_type: { type: "string" }, filename: { type: "string" }, part_id: { type: "string" } }, ["id", "mime_type", "filename", "part_id"]) },
    label_ids: GM_LABEL_IDS,
    raw: { type: "string", description: "The raw RFC 822 message source, as Gmail offers it for download. Only with RAW." },
    raw_truncated: { type: "boolean", description: "Present and true when raw was cut to keep the result within the output limit; size_estimate is the full size." },
    size_estimate: { type: "integer", minimum: 0, description: "Size of the raw message in characters. Only with RAW." },
    view_url: { type: "string", description: "URL that opens the message's conversation in this Gmail account." },
    address_display_names: { type: "array", items: gmObject({ email_address: { type: "string" }, display_name: { type: "string" } }, ["email_address", "display_name"]), description: "Display names Gmail shows for the sender and recipients; addresses without a name are omitted." }
  }, ["id", "thread_id", "sender", "to_recipients", "cc_recipients", "bcc_recipients", "address_display_names", "label_ids", "view_url"]);
  const GM_DRAFT = gmObject({
    id: { type: "string", pattern: "^(r-?[0-9]{1,20}|[0-9a-f]{1,16})$", description: "The draft id (takes get_draft)." },
    message_id: { ...GM_ID, description: "Id of the draft's message (takes the message label and trash tools)." },
    thread_id: GM_ID,
    subject: { type: "string" },
    snippet: { type: "string" },
    sender: { type: "string" },
    to_recipients: GM_STRINGS,
    cc_recipients: GM_STRINGS,
    bcc_recipients: GM_STRINGS,
    recipients_truncated: { type: "boolean" },
    date: { type: "string", description: "RFC 3339 UTC timestamp (YYYY-MM-DDTHH:MM:SSZ)." },
    plaintext_body: { type: "string" },
    html_body: { type: "string" },
    body_truncated: { type: "boolean" },
    label_ids: GM_LABEL_IDS,
    raw: { type: "string" },
    raw_truncated: { type: "boolean" },
    size_estimate: { type: "integer", minimum: 0 },
    view_url: { type: "string", description: "URL that opens the draft in this Gmail account: its compose window, or its conversation for a reply draft." }
  }, ["id", "message_id", "thread_id", "to_recipients", "cc_recipients", "bcc_recipients", "label_ids", "view_url"]);
  const GM_COLOR_PRESET_ENUM = ["LABEL_COLOR_PRESET_UNSPECIFIED", "LABEL_COLOR_PRESET_BLACK", "LABEL_COLOR_PRESET_DARK_GRAY", "LABEL_COLOR_PRESET_GRAY", "LABEL_COLOR_PRESET_LIGHT_GRAY", "LABEL_COLOR_PRESET_WHITE", "LABEL_COLOR_PRESET_RED", "LABEL_COLOR_PRESET_ORANGE", "LABEL_COLOR_PRESET_YELLOW", "LABEL_COLOR_PRESET_GREEN", "LABEL_COLOR_PRESET_MINT", "LABEL_COLOR_PRESET_TEAL", "LABEL_COLOR_PRESET_BLUE", "LABEL_COLOR_PRESET_PURPLE", "LABEL_COLOR_PRESET_PINK", "LABEL_COLOR_PRESET_DARK_RED", "LABEL_COLOR_PRESET_DARK_ORANGE", "LABEL_COLOR_PRESET_DARK_GREEN", "LABEL_COLOR_PRESET_DARK_BLUE", "LABEL_COLOR_PRESET_DARK_PURPLE", "LABEL_COLOR_PRESET_DARK_PINK", "LABEL_COLOR_PRESET_BROWN"];
  const GM_MESSAGE_LIST_VISIBILITY = ["MESSAGE_LIST_VISIBILITY_UNSPECIFIED", "SHOW", "HIDE"];
  const GM_LABEL_LIST_VISIBILITY = ["LABEL_LIST_VISIBILITY_UNSPECIFIED", "LABEL_SHOW", "LABEL_SHOW_IF_UNREAD", "LABEL_HIDE"];
  const GM_COLOR = gmObject({ text_color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" }, background_color: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" } }, ["text_color", "background_color"]);
  const GM_LABEL_PROPERTIES = {
    label_id: { type: "string", minLength: 1, description: "The label's id: Label_… for user labels, the well-known name for system labels." },
    name: { type: "string", description: "Display name; nesting is written with / (Parent/Child)." },
    label_type: { enum: ["SYSTEM", "USER"] },
    color: { ...GM_COLOR, description: "Deprecated in the official tools in favour of color_preset; the label's raw text and background colours." },
    color_preset: { enum: GM_COLOR_PRESET_ENUM, description: "The preset tile matching the label's colours; LABEL_COLOR_PRESET_UNSPECIFIED for a custom colour. Absent when the label has no colour." },
    message_list_visibility: { enum: ["SHOW", "HIDE"] },
    label_list_visibility: { enum: ["LABEL_SHOW", "LABEL_SHOW_IF_UNREAD", "LABEL_HIDE"] },
    threads_total: { type: "integer", minimum: 0 },
    threads_unread: { type: "integer", minimum: 0 }
  };
  const GM_LABEL_REQUIRED = ["label_id", "name", "label_type", "message_list_visibility", "label_list_visibility"];
  // What the tools that change labels on mail return: the labels each touched message has afterwards.
  const GM_MESSAGE_CHANGE = gmResult({
    message_id: GM_ID,
    thread_id: GM_ID,
    changed: { type: "boolean", description: "False when the message already showed the requested state and nothing was sent." },
    label_ids: { ...GM_LABEL_IDS, description: "The message's label ids after the change, read back from Gmail." }
  }, ["message_id", "thread_id", "changed", "label_ids"], GM_WRITE_ERRORS);
  const GM_THREAD_CHANGE = gmResult({
    thread_id: GM_ID,
    changed: { type: "boolean", description: "False when every message already showed the requested state and nothing was sent." },
    messages: { type: "array", items: gmObject({ message_id: GM_ID, label_ids: GM_LABEL_IDS }, ["message_id", "label_ids"]), description: "Every message of the thread with its label ids after the change, read back from Gmail." }
  }, ["thread_id", "changed", "messages"], GM_WRITE_ERRORS);
  const GM_PAGE = "Runs on an open, signed-in Gmail tab (https://mail.google.com/) through the requests Gmail's own web app makes; it does not move the tab or touch what the user is viewing. account in the result is the mailbox it acted on.";
  // @xwebmcp-end
  // @xwebmcp-inline lib/google-gmail-ui-schema.js
  // Input and output schemas shared by the mail.google.com tools that compose mail. Inlined after
  // lib/google-gmail-schema.js, whose gmObject, gmResult and message and draft shapes they build on.
  const gmcPick = (shape, names) => Object.fromEntries(names.map(name => [name, shape.properties[name]]));
  // canceled: the caller canceled the call before anything was sent or a filter created.
  const GMC_ERRORS = [...GM_WRITE_ERRORS, "canceled"];
  const GMC_ADDRESSES = (description, least = 0) => ({ type: "array", minItems: least, maxItems: 100, items: { type: "string", maxLength: 254, pattern: "^[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+$" }, description: description + " Each entry is a plain email address such as user@example.com; the \"Name <address>\" form is not supported." });
  const GMC_ATTACHMENTS = description => ({
    type: "array", maxItems: 20,
    items: gmObject({
      filename: { type: "string", minLength: 1, maxLength: 255, description: "File name shown to recipients, for example invoice.pdf. Default: attachment." },
      mime_type: { type: "string", maxLength: 205, description: "IANA media type, for example application/pdf. Default: application/octet-stream." },
      content: { type: "string", minLength: 1, description: "The file's bytes, base64-encoded." },
      inline: { type: "boolean", default: false, description: "True for an image (PNG, JPEG, GIF or WebP) shown inside the HTML text where an img element has src cid:attN, N being this attachment's zero-based position in attachments. An inline attachment the HTML does not show is attached as an ordinary file." }
    }, ["content"]),
    description: description + " All attachments of one call may decode to at most 700,000 bytes together, because the tool call that carries them is limited to 1 MiB (Gmail itself allows 25 MB): for anything larger, upload the file to Google Drive and put the Drive link in the message text."
  });
  const GMC_BODY = description => ({ type: "string", maxLength: 200000, description: description + " Plain text, not Markdown; line breaks are kept. When the HTML text is also given, Gmail's editor takes the HTML and derives the plain-text alternative from it." });
  const GMC_HTML_BODY = description => ({ type: "string", maxLength: 400000, description: description + " HTML (p, b, ul, li, h1, a, …); Gmail's editor cleans it the way it cleans pasted text. Every img is removed except those whose src is cid:attN naming an inline attachment." });
  const GMC_SIGNATURE = { type: "boolean", default: false, description: "True appends the signature Gmail's web interface has for this mailbox (the one Gmail inserts by itself, else the first in its Insert signature menu); signature_included says whether one was there to append. False, the default, sends without a signature, removing one Gmail inserted." };
  const GMC_DRAFT_RESULT = gmResult(gmcPick(GM_DRAFT, ["id", "message_id", "thread_id", "subject", "snippet", "sender", "to_recipients", "cc_recipients", "bcc_recipients", "recipients_truncated", "date", "label_ids", "view_url"]), GM_DRAFT.required, GMC_ERRORS);
  const GMC_SENT_RESULT = extra => gmResult({
    ...gmcPick(GM_MESSAGE, ["id", "thread_id", "subject", "snippet", "sender", "to_recipients", "cc_recipients", "bcc_recipients", "recipients_truncated", "date", "internal_date", "label_ids", "view_url", "address_display_names"]),
    signature_included: { type: "boolean", description: "Present only when include_signature was true: whether the message went out with a Gmail signature. False means this mailbox has no signature in Gmail's web interface." },
    ...extra
  }, GM_MESSAGE.required, GMC_ERRORS);
  const GMC_PAGE = "Runs on an open, signed-in Gmail tab (https://mail.google.com/) that shows a mailbox view with Gmail's English interface, by working Gmail's own controls in that tab: a compose box or the search-options form opens and closes there, and the tab's view may switch for a moment (for example to the conversation being answered) before it is put back; the page never reloads. Ids are resolved, and the result is confirmed, through the requests Gmail's own web app makes; the Gmail REST API is not called. Only one such call runs in a tab at a time, and it can take up to about 50 seconds: call it with a timeout of at least 60 seconds. A call that is canceled stops at its next step: with canceled when nothing had been sent or created yet, with outcome_unknown when Gmail had already been asked to. account in the result is the mailbox it acted on.";
  const GMC_IRREVERSIBLE = "Sending is irreversible: a sent message cannot be recalled by any tool here and reaches real people, so send only what the user asked for, to the addresses the user named. Send is pressed exactly once and never retried. status ok means Gmail's servers show the message as sent (Gmail's own short Undo option may still be on screen in the tab). outcome_unknown means Send was pressed but no result was seen in time: do not call again before checking Sent with search_threads (in:sent) and the draft with get_draft. Every other error, canceled included, means nothing was sent.";
  // @xwebmcp-end
  return [{
    kind: "page",
    match: { url_patterns: ["https://mail.google.com/*"] },
    tool: {
      name: "create_filter",
      title: "Create filter",
      description: "Create a mail filter in the signed-in Gmail mailbox: criteria that incoming mail must match, and an action applied to mail that does. All criteria set are combined with AND. Prefer the dedicated fields: from, to, subject, has_attachment, size with size_comparison (bytes), contain_words (plain words or phrases of which any one must be present) and does_not_contain_words (none may be present). Use query only for what they cannot express, in Gmail's search syntax (from:(a@example.com OR b@example.com), filename:pdf, list:, exact phrases in quotes, -from:, …); query is the filter's \"Has the words\" text and cannot be combined with contain_words or does_not_contain_words. The action is given as label ids, the way the official tools express it: add_label_ids takes STARRED (star it), TRASH (delete it), IMPORTANT (always mark as important), at most one CATEGORY_ label (categorize) and at most one user label id from list_labels (apply the label); remove_label_ids takes INBOX (skip the Inbox, archive), UNREAD (mark as read), SPAM (never send to Spam) and IMPORTANT (never mark as important). A filter that removes SPAM can be entered but never confirmed, because how Gmail stores that setting is not known to this tool: once \"Create filter\" was pressed such a call ends as outcome_unknown (or as not_authenticated when Google's check, below, stopped it), never as ok. Label names are not accepted, and forwarding cannot be set. The filter is entered in Gmail's own two-step filter form: the criteria Gmail understood are compared with the request before the actions are set, exactly the requested actions are ticked (\"Also apply filter to matching conversations\" never is, so existing mail is untouched), and \"Create filter\" is pressed once. The result is confirmed from the mailbox's filter list, where the new filter must be the one filter that stores exactly the requested criteria and actions (anything else new in the list is not reported as created), and returns the id Gmail gave it, the one list_filters reports. When Google asks to verify it's you before the change (seen for filters that skip the Inbox, delete, never send to Spam or categorize), a check only a person can pass, the question is answered Cancel and the filter list is read again: the call fails as not_authenticated, with no filter created, only when that list was read and shows nothing new, and as outcome_unknown when it could not be read or shows new filters of which none is uniquely the requested one (should the requested filter be there after all, it is returned as created). An outcome_unknown error names the ids of any new filters that were seen but could not be matched to the request. Not idempotent, unlike the official tool: Gmail's form creates a second filter for the same input, so check list_filters first. outcome_unknown means the button was pressed but the new filter was not seen in time: check list_filters before creating it again. A filter that adds TRASH deletes matching mail as it arrives." + " " + GMC_PAGE,
      inputSchema: gmObject({
        criteria: gmObject({
          from: { type: "string", maxLength: 1000, description: "The sender's display name or email address; the \"Name <address>\" form is not supported." },
          to: { type: "string", maxLength: 1000, description: "The recipient's display name or email address; the \"Name <address>\" form is not supported." },
          subject: { type: "string", maxLength: 1000, description: "Phrase found in the message's subject, without regard to case." },
          query: { type: "string", maxLength: 1000, description: "A Gmail search query messages must match, for conditions the other fields cannot express. Cannot be set with contain_words or does_not_contain_words." },
          contain_words: { type: "array", maxItems: 20, items: { type: "string", minLength: 1, maxLength: 100 }, description: "Plain words or phrases of which the message must contain at least one. Cannot be set with query." },
          does_not_contain_words: { type: "array", maxItems: 20, items: { type: "string", minLength: 1, maxLength: 100 }, description: "Plain words or phrases the message must not contain. Cannot be set with query." },
          has_attachment: { type: "boolean", description: "True matches only mail with an attachment." },
          size: { type: "integer", minimum: 0, maximum: 1000000000000, description: "Size of the whole message in bytes, compared as size_comparison says. Must be given together with size_comparison." },
          size_comparison: { enum: ["SIZE_COMPARISON_UNSPECIFIED", "SMALLER", "LARGER"], description: "SMALLER or LARGER than size. Must be given together with size; SIZE_COMPARISON_UNSPECIFIED means no size condition." }
        }, []),
        action: gmObject({
          add_label_ids: { type: "array", maxItems: 10, uniqueItems: true, items: { type: "string", minLength: 1 }, description: "STARRED, TRASH, IMPORTANT, at most one CATEGORY_PERSONAL, CATEGORY_SOCIAL, CATEGORY_UPDATES, CATEGORY_FORUMS or CATEGORY_PROMOTIONS, and at most one user label id (Label_…) from list_labels." },
          remove_label_ids: { type: "array", maxItems: 10, uniqueItems: true, items: { type: "string", minLength: 1 }, description: "INBOX (skip the Inbox), UNREAD (mark as read), SPAM (never send to Spam), IMPORTANT (never mark as important)." }
        }, [])
      }, ["criteria", "action"]),
      outputSchema: gmResult({
        id: { type: "string", minLength: 1, description: "The id Gmail gave the filter, as list_filters reports it (Gmail web's own id, not a Gmail API filter id)." },
        criteria: gmObject({
          from: { type: "string" }, to: { type: "string" }, subject: { type: "string" }, query: { type: "string" },
          contain_words: { type: "array", items: { type: "string" } }, does_not_contain_words: { type: "array", items: { type: "string" } },
          has_attachment: { type: "boolean" }, size: { type: "integer", minimum: 0 }, size_comparison: { enum: ["SMALLER", "LARGER"] }
        }, []),
        action: gmObject({ add_label_ids: GM_STRINGS, remove_label_ids: GM_STRINGS }, ["add_label_ids", "remove_label_ids"])
      }, ["id", "criteria", "action"], GMC_ERRORS),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false, untrustedContentHint: false }
    },
    execute: async (input, context) => {
      // @xwebmcp-inline lib/google-gmail.js
      // Gmail web client shared by the mail.google.com page tools. Every request is one the Gmail web app itself makes
      // from this page (same-origin fetch with the page's own session); nothing here calls the Gmail REST API. The wire
      // shapes are positional arrays, read here by the indexes observed on mail.google.com.
      const GM_ORIGIN = "https://mail.google.com";
      const gmStop = (kind, message) => { const error = new Error(message); error.kind = kind; throw error; };
      const gmFailure = error => error && error.kind
        ? { status: "error", error_kind: error.kind, error_message: error.message }
        : { status: "error", error_kind: "site_error", error_message: "Unexpected failure: " + String((error && error.message) || error).slice(0, 200) };

      // --- input ---------------------------------------------------------------------------------------------------
      // Rejects anything the tool's inputSchema would reject, before any request is made. Rules: id (a Gmail API id: hex),
      // draft_id, string, boolean, integer (min/max), enum (values), labels (non-empty unique array of label ids).
      const gmInput = (input, rules) => {
        if (!input || typeof input !== "object" || Array.isArray(input)) gmStop("invalid_input", "Input must be an object.");
        for (const key of Object.keys(input)) if (!Object.hasOwn(rules, key)) gmStop("invalid_input", "Unknown input field: " + String(key).slice(0, 60) + ".");
        const out = {};
        for (const [key, rule] of Object.entries(rules)) {
          const value = input[key];
          if (value === undefined) { if (rule.required) gmStop("invalid_input", key + " is required."); continue; }
          if (rule.type === "id") {
            if (typeof value !== "string" || !/^[0-9a-fA-F]{1,16}$/.test(value) || /^0+$/.test(value)) gmStop("invalid_input", key + " must be a Gmail id of up to 16 hexadecimal characters, as returned by the other tools.");
            out[key] = value.toLowerCase().replace(/^0+/, "");
          } else if (rule.type === "draft_id") {
            if (typeof value !== "string" || !(/^r-?\d{1,20}$/.test(value) || (/^[0-9a-fA-F]{1,16}$/.test(value) && !/^0+$/.test(value)))) gmStop("invalid_input", key + " must be a draft id as returned by list_drafts.");
            out[key] = /^r/i.test(value) ? value.toLowerCase() : value.toLowerCase().replace(/^0+/, "");
          } else if (rule.type === "string") {
            if (typeof value !== "string" || value.length > (rule.max || 2000) || (rule.required && !value.trim())) gmStop("invalid_input", key + " must be a " + (rule.required ? "non-empty " : "") + "string of at most " + (rule.max || 2000) + " characters.");
            out[key] = value;
          } else if (rule.type === "boolean") {
            if (typeof value !== "boolean") gmStop("invalid_input", key + " must be true or false.");
            out[key] = value;
          } else if (rule.type === "integer") {
            if (!Number.isInteger(value) || value < rule.min || value > rule.max) gmStop("invalid_input", key + " must be an integer from " + rule.min + " to " + rule.max + ".");
            out[key] = value;
          } else if (rule.type === "enum") {
            if (!rule.values.includes(value)) gmStop("invalid_input", key + " must be one of " + rule.values.join(", ") + ".");
            out[key] = value;
          } else if (rule.type === "labels") {
            if (!Array.isArray(value) || value.length > 50 || (rule.required && !value.length) || value.some(id => typeof id !== "string" || !id) || new Set(value).size !== value.length) {
              gmStop("invalid_input", key + " must be a list of " + (rule.required ? "1" : "0") + " to 50 distinct label ids.");
            }
            out[key] = value;
          } else if (rule.type === "object") {
            if (!value || typeof value !== "object" || Array.isArray(value)) gmStop("invalid_input", key + " must be an object.");
            out[key] = value;
          }
        }
        return out;
      };

      // --- ids -----------------------------------------------------------------------------------------------------
      // The Gmail API id of a thread or message is the hexadecimal form of the decimal id the web client carries in
      // "thread-f:<decimal>" and "msg-f:<decimal>". Items composed in this browser ("thread-a:r…", "msg-a:r…") carry
      // their decimal id in a separate field.
      const gmHexToDecimal = hex => BigInt("0x" + hex).toString(10);
      const gmDecimalToHex = decimal => (/^\d{1,20}$/.test(String(decimal ?? "")) ? BigInt(decimal).toString(16) : null);
      const gmApiId = (syncId, decimal) => {
        const match = /^(?:thread|msg)-f:(\d{1,20})$/.exec(String(syncId ?? ""));
        return match ? gmDecimalToHex(match[1]) : gmDecimalToHex(decimal);
      };

      // --- labels --------------------------------------------------------------------------------------------------
      const GM_SYSTEM_LABELS = {
        INBOX: "^i", TRASH: "^k", SPAM: "^s", STARRED: "^t", UNREAD: "^u", IMPORTANT: "^io_im", SENT: "^f", DRAFT: "^r", CHAT: "^b",
        CATEGORY_PERSONAL: "^smartlabel_personal", CATEGORY_SOCIAL: "^smartlabel_social", CATEGORY_PROMOTIONS: "^smartlabel_promo",
        CATEGORY_UPDATES: "^smartlabel_notification", CATEGORY_FORUMS: "^smartlabel_group"
      };
      const GM_INTERNAL_LABELS = Object.fromEntries(Object.entries(GM_SYSTEM_LABELS).map(([id, internal]) => [internal, id]));
      const GM_CATEGORY_LABELS = Object.values(GM_SYSTEM_LABELS).filter(internal => internal.startsWith("^smartlabel_"));
      const gmLabelToApi = internal => GM_INTERNAL_LABELS[internal] || (/^\^x_\d+$/.test(internal) ? "Label_" + internal.slice(3) : null);
      const gmLabelToInternal = id => (Object.hasOwn(GM_SYSTEM_LABELS, id) ? GM_SYSTEM_LABELS[id] : /^Label_\d{1,25}$/.test(id) ? "^x_" + id.slice(6) : null);
      const gmLabelIds = internal => [...new Set((internal || []).map(gmLabelToApi).filter(Boolean))];
      // What Gmail's own buttons send for each label, so a change made here leaves the same state as the same change
      // made in the UI. Each entry is { add, remove } of internal labels. Two deliberate differences from the UI: adding
      // INBOX and removing SPAM/TRASH do not also move the mail back to the Inbox or out of Trash/Spam, matching the
      // official tools ("does not return the message to the Inbox").
      const GM_STAR_VARIANTS = ["^ss_so", "^ss_sr", "^ss_sp", "^ss_sb", "^ss_sg", "^ss_cr", "^ss_co", "^ss_cy", "^ss_cg", "^ss_cb", "^ss_cp"];
      const GM_LABEL_ADD = {
        "^t": { add: ["^t", "^ss_sy"], remove: GM_STAR_VARIANTS },
        "^u": { add: ["^u"], remove: [] },
        "^i": { add: ["^i"], remove: ["^a"] },
        "^io_im": { add: ["^io_im", "^imi"], remove: ["^imn"] },
        "^k": { add: ["^k"], remove: ["^ri_hl", "^i", "^iim", "^t_p", "^t_rd", "^us", "^s", "^a", "^t_z", "^afw", "^pr_i_u"] },
        "^s": { add: ["^s", "^lmsc"], remove: ["^io_im", "^ri_hl", "^i", "^iim", "^t_p", "^t_rd", "^us", "^k", "^a", "^t_z", "^afw", "^pr_i_u"] }
      };
      const GM_LABEL_REMOVE = {
        "^t": { add: [], remove: ["^t", "^ss_sy", ...GM_STAR_VARIANTS] },
        "^u": { add: [], remove: ["^u", "^us"] },
        "^i": { add: ["^a"], remove: ["^i", "^iim", "^ri_hl", "^t_p", "^t_rd", "^afw"] },
        "^io_im": { add: ["^imn"], remove: ["^io_im", "^imi", "^iim"] },
        "^k": { add: [], remove: ["^k"] },
        "^s": { add: ["^lmsc"], remove: ["^s", "^p", "^p_ob", "^sps", "^unei", "^abnr", "^pr_i_u", "^s_cts", "^ns"] }
      };
      // Turns label ids to add and remove into one change: { add, remove } to send, { present, absent } to confirm
      // afterwards, and the requested labels themselves ({ adds, removes }). forbidden maps a label id to the reason this
      // tool refuses it.
      const gmLabelChange = (addIds, removeIds, forbidden = {}) => {
        const add = new Set(), remove = new Set(), present = [], absent = [];
        const internal = id => {
          if (typeof forbidden[id] === "string") gmStop("invalid_input", forbidden[id]);
          if (id === "SENT" || id === "DRAFT" || id === "CHAT") gmStop("invalid_input", id + " is read-only in Gmail and cannot be added or removed.");
          const value = gmLabelToInternal(id);
          if (!value) gmStop("invalid_input", "Unknown label id " + JSON.stringify(String(id).slice(0, 80)) + ". Use a system label id (INBOX, STARRED, UNREAD, IMPORTANT, CATEGORY_PERSONAL, CATEGORY_SOCIAL, CATEGORY_PROMOTIONS, CATEGORY_UPDATES, CATEGORY_FORUMS) or a label_id from list_labels; label names are not accepted.");
          return value;
        };
        const adds = (addIds || []).map(internal);
        let removes = (removeIds || []).map(internal);
        const both = adds.find(label => removes.includes(label));
        if (both) gmStop("invalid_input", gmLabelToApi(both) + " cannot be both added and removed.");
        const categories = adds.filter(label => GM_CATEGORY_LABELS.includes(label));
        if (categories.length > 1) gmStop("invalid_input", "Only one CATEGORY_ label can be added: a message has exactly one inbox category.");
        // Mail without another category is in Primary, so taking Primary away on its own changes nothing.
        if (!categories.length) removes = removes.filter(label => label !== "^smartlabel_personal");
        for (const label of removes) {
          const recipe = GM_LABEL_REMOVE[label] || { add: [], remove: [label] };
          recipe.add.forEach(value => add.add(value));
          recipe.remove.forEach(value => remove.add(value));
          absent.push(label);
        }
        for (const label of adds) {
          const recipe = GM_LABEL_ADD[label] || { add: [label], remove: GM_CATEGORY_LABELS.includes(label) ? GM_CATEGORY_LABELS.filter(other => other !== label) : [] };
          recipe.add.forEach(value => { add.add(value); remove.delete(value); });
          recipe.remove.forEach(value => { if (!add.has(value)) remove.add(value); });
          present.push(label);
        }
        for (const label of adds) remove.delete(label);
        return { add: [...add], remove: [...remove], present, absent, adds, removes, user_labels: [...adds, ...removes].filter(label => label.startsWith("^x_")) };
      };

      // --- session and transport -----------------------------------------------------------------------------------
      // The page states its session in an inline script: "w43KIf":["sdpc", <xsrf token>, <ik>, <origin>, "/u/<n>", …].
      const gmSession = () => {
        if (location.origin !== GM_ORIGIN) gmStop("wrong_page", "This tool runs on an open Gmail tab at " + GM_ORIGIN + "/. Nothing was read or changed.");
        let data = null;
        for (const script of document.scripts) {
          const text = script.textContent || "";
          const at = text.indexOf("\"w43KIf\":");
          const start = at < 0 ? -1 : text.indexOf("[", at);
          if (start < 0) continue;
          let depth = 0, inString = false, escaped = false;
          for (let i = start; i < text.length; i++) {
            const ch = text[i];
            if (inString) { if (escaped) escaped = false; else if (ch === "\\") escaped = true; else if (ch === "\"") inString = false; continue; }
            if (ch === "\"") inString = true;
            else if (ch === "[") depth++;
            else if (ch === "]" && --depth === 0) { try { data = JSON.parse(text.slice(start, i + 1)); } catch { data = null; } break; }
          }
          if (data) break;
        }
        const globals = Array.isArray(window.GLOBALS) ? window.GLOBALS : [];
        if (!Array.isArray(data) || typeof data[1] !== "string" || !data[1] || typeof data[2] !== "string" || !/^[0-9a-f]{6,20}$/.test(data[2]) || !/^\/u\/\d{1,2}$/.test(String(data[4]))) {
          gmStop("not_authenticated", "This Gmail tab has no signed-in mailbox session (the page did not state one). Open Gmail and sign in, then call the tool again. Nothing was read or changed.");
        }
        const account = typeof globals[10] === "string" && /^[^\s@]+@[^\s@]+$/.test(globals[10]) ? globals[10].toLowerCase() : null;
        return { xsrf: data[1], ik: data[2], user_path: data[4], build: String(window.GM_BUILD_LABEL || globals[3] || ""), client_number: globals[2] ?? null, account };
      };
      const GM_SIGNED_OUT = "Gmail did not accept this tab's session (signed out or expired). Sign in to Gmail in this tab and call the tool again.";
      // Every request stays on mail.google.com and never follows a redirect (a redirect means Gmail wants a sign-in), so
      // a change can never be replayed somewhere else. The one exception is the raw-message download (gmRawMessage).
      const gmFetch = async (url, options, unknownOutcome) => {
        try {
          return await fetch(url, { credentials: "same-origin", mode: "same-origin", redirect: "manual", ...options, ...(typeof AbortSignal !== "undefined" && AbortSignal.timeout ? { signal: AbortSignal.timeout(45000) } : {}) });
        } catch (error) {
          if (unknownOutcome) gmStop("outcome_unknown", "The request to Gmail failed after it was sent, so it is unknown whether the change was applied. Do not repeat it blindly: read the current state first (get_thread or list_labels).");
          gmStop("site_error", "A request to Gmail failed at the network level" + (error && error.name === "TimeoutError" ? " (timed out)" : "") + ". Nothing was changed by this request.");
        }
      };
      // A redirect is not followed, and a page cannot see where it leads: for a read it is taken as Gmail asking for a
      // sign-in; for a change it settles nothing.
      const gmRedirected = response => response.type === "opaqueredirect";
      const gmRefused = response => gmRedirected(response) || response.status === 401 || response.status === 403;
      // One /sync/u/<n>/i/<endpoint> call. Each call names itself as a new client, so its change number 1 never collides
      // with the tab's own pending changes. capabilities turns on optional parts of a snapshot (gmSnapshot). For a write,
      // only an answer that settles the outcome is returned or reported as an error: Gmail refusing the request outright
      // (HTTP 4xx) means it was not applied; anything else that is not Gmail's sync answer, a redirect included, leaves
      // the outcome unknown.
      const gmSync = async (session, endpoint, body, { capabilities = [], write = false } = {}) => {
        const clientId = [...crypto.getRandomValues(new Uint8Array(8))].map(byte => byte.toString(16).padStart(2, "0")).join("");
        const context = [null, null, capabilities, null, session.ik, null, 25, session.build, 1, 5, "", -new Date().getTimezoneOffset() * 60000, clientId, null, null, session.client_number, "", "", Date.now(), null, 0];
        const response = await gmFetch("/sync" + session.user_path + "/i/" + endpoint + "?hl=en&c=0&rt=r&pt=ji", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Framework-Xsrf-Token": session.xsrf, "X-Gmail-BTAI": JSON.stringify(context), "X-Google-BTD": "1" },
          body: JSON.stringify(body)
        }, write);
        if (write && gmRedirected(response)) gmStop("outcome_unknown", "Gmail answered the change with a redirect, which was not followed and does not say whether the change was applied. Do not repeat it blindly: read the current state first (get_thread or list_labels); if the tab is signed out, sign in.");
        if (gmRefused(response)) gmStop("not_authenticated", GM_SIGNED_OUT + (write ? " The change was not applied." : ""));
        let json = null;
        try { json = JSON.parse(await response.text()); } catch { json = null; }
        if (response.status === 200 && Array.isArray(json)) return json;
        if (write && !(response.status >= 400 && response.status < 500)) gmStop("outcome_unknown", "Gmail answered the change with HTTP " + response.status + " and no readable result, so it is unknown whether it was applied. Do not repeat it blindly: read the current state first (get_thread or list_labels).");
        gmStop("site_error", "Gmail answered HTTP " + response.status + (write ? " and refused the change; it was not applied." : " without the expected data."));
      };
      const gmPage = async (session, path) => {
        const response = await gmFetch(path, {});
        if (gmRefused(response)) gmStop("not_authenticated", GM_SIGNED_OUT);
        if (response.status !== 200) gmStop("site_error", "Gmail answered HTTP " + response.status + " without the expected page.");
        return response.text();
      };

      // --- text ----------------------------------------------------------------------------------------------------
      const GM_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "\u2013", mdash: "\u2014", hellip: "\u2026", rsquo: "\u2019", lsquo: "\u2018", rdquo: "\u201d", ldquo: "\u201c", copy: "\u00a9", reg: "\u00ae", trade: "\u2122", bull: "\u2022", middot: "\u00b7", zwnj: "", zwj: "" };
      const gmDecodeEntities = value => String(value ?? "").replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi, (match, name) => {
        if (name[0] === "#") {
          const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
          return code > 0 && code < 0x110000 && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : match;
        }
        return Object.hasOwn(GM_ENTITIES, name.toLowerCase()) ? GM_ENTITIES[name.toLowerCase()] : match;
      });
      // Gmail enforces Trusted Types, so a page tool cannot hand message HTML to DOMParser or innerHTML; this reduces the
      // HTML Gmail renders to readable text with markdown-style links, without ever parsing it as a document. Block
      // boundaries become one line break, <br> one each, and the end of a paragraph a blank line.
      const gmHtmlToText = html => gmDecodeEntities(String(html ?? "")
        .replace(/[\u0001\u0002\r]/g, "")
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<(style|script|head|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
        .replace(/<a\b[^>]*?\bhref\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a\s*>/gi, (match, href, inner) => {
          const label = inner.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
          const url = gmDecodeEntities(href).trim();
          if (!/^(https?:|mailto:)/i.test(url)) return label;
          return label && label !== url && "mailto:" + label !== url ? "[" + label + "](" + url + ")" : url.replace(/^mailto:/i, "");
        })
        .replace(/\s+/g, " ")
        .replace(/<br\b[^>]*>/gi, "\u0002")
        .replace(/<\/p\s*>/gi, "\u0001")
        .replace(/<li\b[^>]*>/gi, "\n- ")
        .replace(/<\/?(p|div|tr|h[1-6]|blockquote|table|ul|ol|pre|hr|section|article|header|footer)\b[^>]*>/gi, "\n")
        .replace(/<\/(td|th)\s*>/gi, " ")
        .replace(/<[^>]*>/g, ""))
        .replace(/[ \t\u00a0\u200b\u200c\ufeff]+/g, " ").replace(/ ?([\n\u0001\u0002]) ?/g, "$1").replace(/\n+/g, "\n")
        .replace(/\n?\u0001\n?/g, "\n\n").replace(/\u0002\n|\u0002/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      const gmDate = ms => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z") : null);
      // Everything of variable size in one result is charged to one budget, { left: <bytes> }, measured as it will be
      // serialized (JSON-escaped UTF-8), so a result cannot outgrow the runtime's output limit however its text escapes.
      const GM_OUTPUT_BUDGET = 200000;
      const gmBytes = value => new TextEncoder().encode(JSON.stringify(value)).length;
      // The longest prefix of a string that still fits the budget, and whether it had to be cut.
      const gmClip = (value, budget) => {
        const text = String(value ?? "");
        const room = Math.max(0, budget.left);
        const size = gmBytes(text) - 2;
        if (size <= room) { budget.left -= size; return { text, cut: false }; }
        let low = 0, high = Math.min(text.length, room);
        while (low < high) {
          const middle = (low + high + 1) >> 1;
          if (gmBytes(text.slice(0, middle)) - 2 <= room) low = middle; else high = middle - 1;
        }
        if (low > 0 && /[\ud800-\udbff]/.test(text[low - 1])) low--;
        budget.left = 0;
        return { text: text.slice(0, low), cut: true };
      };

      // --- reading threads and messages ----------------------------------------------------------------------------
      const gmPerson = entry => (Array.isArray(entry) && typeof entry[1] === "string" && entry[1] ? { email: entry[1].slice(0, 320), name: typeof entry[2] === "string" && entry[2] ? entry[2].slice(0, 200) : null } : null);
      const gmPeople = list => (Array.isArray(list) ? list.map(gmPerson).filter(Boolean) : []);
      // An attachment as the web client lists it: [1, <part id>, 1, [0, <url>, <filename>, <mime type>, <bytes>, …]].
      const gmAttachment = entry => {
        const info = Array.isArray(entry) && Array.isArray(entry[3]) ? entry[3] : null;
        return info && typeof entry[1] === "string" ? { id: entry[1], part_id: entry[1], filename: typeof info[2] === "string" ? info[2] : "", mime_type: typeof info[3] === "string" ? info[3] : "application/octet-stream" } : null;
      };
      // A message from a thread list (search results, a change echo): no body and usually no recipients.
      const gmListMessage = (m, thread) => ({
        sync_id: m[0], id: gmApiId(m[0], m[47]) || (typeof m[55] === "string" ? m[55] : null), thread_id: thread.id, thread_sync_id: thread.sync_id,
        sender: gmPerson(m[1]), to: gmPeople(m[2]), cc: gmPeople(m[3]), bcc: gmPeople(m[4]),
        date_ms: m[6] ?? null, internal_ms: m[17] ?? m[6] ?? null, subject: typeof m[7] === "string" ? m[7] : thread.subject, snippet: typeof m[9] === "string" ? m[9] : "",
        labels: Array.isArray(m[10]) ? m[10] : null, attachments: [], html: null
      });
      const gmListThread = record => {
        const d = Array.isArray(record) && Array.isArray(record[0]) ? record[0] : null;
        if (!d || typeof d[3] !== "string") return null;
        const thread = { sync_id: d[3], id: gmApiId(d[3], d[17]) || (typeof d[19] === "string" ? d[19] : null), subject: typeof d[0] === "string" ? d[0] : "" };
        thread.messages = (Array.isArray(d[4]) ? d[4] : []).filter(m => Array.isArray(m) && typeof m[0] === "string").map(m => gmListMessage(m, thread));
        return thread;
      };
      // A thread from the detail endpoint: [<thread id>, [<summary>, [<message summaries>]], [[<message id>, <detail>]…]].
      const gmDetailThread = t => {
        const summary = Array.isArray(t) && Array.isArray(t[1]) && Array.isArray(t[1][0]) ? t[1][0] : null;
        if (!summary) return null;
        const thread = { sync_id: t[0], id: gmApiId(t[0], summary[13]) || (typeof summary[15] === "string" ? summary[15] : null), subject: typeof summary[1] === "string" ? summary[1] : "" };
        const details = new Map((Array.isArray(t[2]) ? t[2] : []).filter(entry => Array.isArray(entry) && Array.isArray(entry[1])).map(entry => [entry[0], entry[1]]));
        thread.messages = (Array.isArray(t[1][1]) ? t[1][1] : []).filter(s => Array.isArray(s) && typeof s[0] === "string").map(s => {
          const x = details.get(s[0]) || [];
          const parts = Array.isArray(x[5]) && Array.isArray(x[5][1]) ? x[5][1] : [];
          const attachments = (Array.isArray(x[13]) ? x[13].map(entry => (Array.isArray(entry) ? entry[0] : null)) : Array.isArray(s[12]) ? s[12] : []).map(gmAttachment).filter(Boolean);
          return {
            sync_id: s[0], id: gmApiId(s[0], s[24] ?? x[28]) || (typeof x[34] === "string" ? x[34] : null), thread_id: thread.id, thread_sync_id: thread.sync_id,
            sender: gmPerson(s[1]) || gmPerson(x[11]), to: gmPeople(x[0]), cc: gmPeople(x[1]), bcc: gmPeople(x[2]),
            date_ms: s[2] ?? null, internal_ms: x[16] ?? s[6] ?? s[2] ?? null, subject: typeof x[4] === "string" ? x[4] : thread.subject,
            snippet: typeof s[10] === "string" ? s[10] : typeof x[6] === "string" ? x[6] : "", labels: Array.isArray(s[3]) ? s[3] : null, attachments,
            html: details.has(s[0]) ? parts.map(part => (Array.isArray(part) && Array.isArray(part[2]) && typeof part[2][1] === "string" ? part[2][1] : "")).join("") : null
          };
        });
        return thread;
      };
      // A message's labels are null when Gmail's record did not carry them: unknown, which is not the same as none.
      const gmHas = (message, label) => Array.isArray(message.labels) && message.labels.includes(label);
      const gmIsDraft = message => gmHas(message, "^r");
      // Read tools decide by labels what may be returned (drafts, Spam, Trash), so mail whose labels Gmail did not state
      // is never passed through as if it had none.
      const gmRequireLabels = message => (Array.isArray(message.labels) ? message : gmStop("site_error", "Gmail's answer did not include this mail's labels, so it cannot be told apart from drafts, Spam or Trash; nothing is returned."));
      // A thread's detail record with any labels it lacks taken from the same thread's list record.
      const gmWithListedLabels = (detail, listed) => {
        if (!detail) return listed;
        const known = new Map(listed.messages.filter(message => Array.isArray(message.labels)).map(message => [message.sync_id, message.labels]));
        return { ...detail, messages: detail.messages.map(message => (Array.isArray(message.labels) || !known.has(message.sync_id) ? message : { ...message, labels: known.get(message.sync_id) })) };
      };
      // Whether a search query itself opens Trash: a positive in:trash or in:anywhere operator, outside quotes and outside
      // any negated term or group.
      const gmReachesTrash = query => {
        const negatedGroups = [false];
        let quoted = false;
        for (let i = 0; i < query.length; i++) {
          const ch = query[i], before = i > 0 ? query[i - 1] : " ";
          if (ch === "\"") { quoted = !quoted; continue; }
          if (quoted) continue;
          if (ch === "(" || ch === "{") negatedGroups.push(negatedGroups[negatedGroups.length - 1] || before === "-");
          else if (ch === ")" || ch === "}") { if (negatedGroups.length > 1) negatedGroups.pop(); }
          else if (!negatedGroups[negatedGroups.length - 1] && /[\s({]/.test(before) && /^in:(trash|anywhere)(?![\w-])/i.test(query.slice(i, i + 13))) return true;
        }
        return false;
      };
      // Fetches whole threads by the web client's thread ids; ids Gmail does not know are simply absent from the result.
      const gmFetchThreads = async (session, syncIds) => {
        const threads = new Map(), chunks = [];
        for (let i = 0; i < syncIds.length; i += 10) chunks.push(syncIds.slice(i, i + 10));
        const answers = await Promise.all(chunks.map(chunk => gmSync(session, "fd", [chunk.map(id => [id, 1]), 2])));
        for (const json of answers) {
          for (const entry of Array.isArray(json[1]) ? json[1] : []) {
            const thread = gmDetailThread(entry);
            if (thread && thread.id) threads.set(thread.sync_id, thread);
          }
        }
        return threads;
      };
      // One page of Gmail's search results. token is the cursor Gmail returned with the previous page. Gmail matches
      // whole conversations and names, per conversation, the message it matched (thread.matched).
      const gmSearch = async (session, query, pageSize, page = 0, token = null) => {
        const now = Date.now(), zone = -new Date().getTimezoneOffset() * 60000;
        const json = await gmSync(session, "bv", [[123, pageSize, null, query, [null, null, null, null, 0, null, null, null, null, null, null, now, zone, null, null, null, null, null, null, null, null, null, null, 0, 0, 0, 0],
          "itemlist-ViewType(123)-1", 1, 2000, null, page, null, null, null, 1, null, [1, 0, 0, null, null, 0, 1, null, null, 1, null, null, 1, token, 1, null, null, null, null, null, 0],
          null, null, 1, null, null, 0, 1, 0, [[[2, pageSize]]], 0, 0, null, null, null, null, null, null], null, [0, 5, null, null, 1, 1, 1]]);
        const view = Array.isArray(json[19]) && Array.isArray(json[19][0]) ? json[19][0] : [];
        const rows = Array.isArray(view[1]) ? view[1] : [];
        const stated = Array.isArray(view[3]) && Array.isArray(view[3][1]) ? view[3][1] : [];
        const cursor = Array.isArray(json[13]) && typeof json[13][8] === "string" && json[13][8] ? json[13][8] : null;
        const threads = rows.map((row, index) => {
          const thread = gmListThread(row);
          if (thread) thread.matched = (Array.isArray(stated[index]) ? stated[index] : []).map(entry => (Array.isArray(entry) ? entry[0] : null)).filter(id => typeof id === "string");
          return thread;
        }).filter(thread => thread && thread.id);
        return { threads, cursor: json[3] === 1 ? cursor : null };
      };
      // Page tokens are opaque to callers: <Gmail page number>.<checksum of the query>.<items of that page already
      // returned>.<page size that window was cut with>.<Gmail's cursor for that page>. Null when there is nothing further
      // to point at. A token that points inside a Gmail page only makes sense with the page size it was issued for.
      const gmQueryChecksum = query => { let hash = 5381; for (const ch of query) hash = ((hash * 33) ^ ch.codePointAt(0)) >>> 0; return hash.toString(36); };
      const gmPageToken = (query, page, cursor, offset = 0, size = 0) => ((page > 0 && !cursor) || (page === 0 && !offset) ? null : page + "." + gmQueryChecksum(query) + "." + offset + "." + (offset ? size : 0) + "." + (cursor || ""));
      const gmReadPageToken = (token, query) => {
        if (token === undefined || token === "") return { page: 0, cursor: null, offset: 0, size: 0 };
        const match = /^(\d{1,6})\.([0-9a-z]{1,8})\.(\d{1,4})\.(\d{1,2})\.(.{0,2000})$/.exec(token);
        const page = match ? Number(match[1]) : 0, offset = match ? Number(match[3]) : 0, size = match ? Number(match[4]) : 0;
        if (!match || (page > 0 ? !match[5] : !offset || match[5]) || !offset !== !size) gmStop("invalid_input", "page_token is not a token returned by this tool.");
        if (match[2] !== gmQueryChecksum(query)) gmStop("invalid_input", "page_token was issued for a different query; repeat the original query (and include_trash) with it, or omit the token.");
        return { page, cursor: match[5] || null, offset, size };
      };
      // The "Show original" page of one message: the link Gmail offers to download the raw message (which names the
      // message's id). Null when Gmail says the message does not exist.
      const gmOriginal = async (session, messageRef) => {
        const html = await gmPage(session, "/mail" + session.user_path + "/?ui=2&ik=" + session.ik + "&view=om&permmsgid=" + encodeURIComponent(messageRef));
        const pre = /<pre[^>]*class="raw_message_text"[^>]*>([\s\S]*?)<\/pre>/.exec(html);
        const link = /href="(\/mail\/u\/\d{1,2}\/?\?view=att&amp;[^"]*)"/.exec(html);
        if (!pre && !link) return null;
        return { download_path: link ? gmDecodeEntities(link[1]) : null };
      };
      const GM_NOT_FOUND = (what, id) => "Gmail has no " + what + " with id " + id + " in this mailbox (it may have been deleted permanently, or the id belongs to another account). Nothing was changed.";
      // Gmail's conversation lookup by the id of a thread or of any message in it: the thread's id and the web client's
      // reference to it. Null when Gmail knows no such conversation.
      const gmConversationOf = async (session, hex) => {
        const text = await gmPage(session, "/mail" + session.user_path + "/?ui=2&ik=" + session.ik + "&view=cv&th=" + hex + "&search=all&rt=j");
        let json = null;
        try { json = JSON.parse(text.replace(/^\)\]\}'\s*/, "")); } catch { json = null; }
        const conversation = (Array.isArray(json) && Array.isArray(json[0]) ? json[0] : []).find(record => Array.isArray(record) && record[0] === "cs" && typeof record[1] === "string" && /^[0-9a-f]{1,16}$/.test(record[1]));
        if (!conversation) return null;
        const reference = conversation.find(value => typeof value === "string" && /^thread-[af]:r?-?\d{1,20}$/.test(value));
        return { id: conversation[1], sync_id: reference || "thread-f:" + gmHexToDecimal(conversation[1]) };
      };
      // The thread with this Gmail API id, with every message's details. Gmail's detail endpoint answers for ordinary
      // threads directly; a thread begun in a browser (a draft, mail sent from Gmail's own compose window) has a
      // browser-made reference, which the conversation lookup supplies.
      const gmThreadById = async (session, hex) => {
        const direct = (await gmFetchThreads(session, ["thread-f:" + gmHexToDecimal(hex)])).values().next().value;
        if (direct) return direct;
        const conversation = await gmConversationOf(session, hex);
        if (conversation && conversation.id !== hex) gmStop("not_found", "Id " + hex + " is a message of thread " + conversation.id + ", not a thread; pass thread_id " + conversation.id + " or use the message tool. Nothing was changed.");
        const thread = conversation ? (await gmFetchThreads(session, [conversation.sync_id])).get(conversation.sync_id) : null;
        if (!thread) gmStop("not_found", GM_NOT_FOUND("thread", hex));
        return thread;
      };
      // The message with this Gmail API id and its thread. A draft id ("r…") is first turned into its message's id
      // through the draft's "Show original" page.
      const gmMessageById = async (session, id) => {
        let hex = id;
        if (/^r-?\d+$/.test(id)) {
          const original = await gmOriginal(session, "msg-a:" + id);
          const link = original && original.download_path ? /[?&]th=([0-9a-f]{1,16})(?:&|$)/.exec(original.download_path) : null;
          if (!link) gmStop("not_found", GM_NOT_FOUND("draft", id));
          hex = link[1];
        }
        const direct = hex === id ? (await gmFetchThreads(session, ["thread-f:" + gmHexToDecimal(hex)])).values().next().value : null;
        let thread = direct && direct.messages.some(message => message.id === hex) ? direct : null;
        if (!thread) {
          const conversation = await gmConversationOf(session, hex);
          thread = conversation ? (await gmFetchThreads(session, [conversation.sync_id])).get(conversation.sync_id) : null;
        }
        const message = thread ? thread.messages.find(candidate => candidate.id === hex) : null;
        if (!message) gmStop("not_found", GM_NOT_FOUND(hex === id ? "message" : "draft", id));
        return { thread, message };
      };
      // The raw RFC 822 source of a message. Gmail's "Show original" page only shows an abridged rendition (headers
      // re-folded, attachment content left out), so the source comes from that page's own "Download Original" link, which
      // Gmail answers by redirecting to its download host. It is the one request allowed to leave mail.google.com, it is
      // a GET, and its answer is used only when it came from that host; there is no fallback to the abridged rendition.
      const GM_DOWNLOAD_HOSTS = ["mail.google.com", "mail-attachment.googleusercontent.com"];
      const gmRawMessage = async (session, message, budget) => {
        const original = await gmOriginal(session, /^msg-a:/.test(message.sync_id) ? message.sync_id : "msg-f:" + gmHexToDecimal(message.id));
        if (!original) gmStop("not_found", GM_NOT_FOUND("message", message.id));
        if (!original.download_path) gmStop("site_error", "Gmail's \"Show original\" page offered no download of the raw message; the site may have changed.");
        const response = await gmFetch(original.download_path, { mode: "cors", redirect: "follow", referrerPolicy: "no-referrer" });
        let host = "";
        try { host = new URL(response.url).host; } catch { host = ""; }
        if (response.status !== 200 || !GM_DOWNLOAD_HOSTS.includes(host)) gmStop("site_error", "Gmail did not serve the raw message for download (HTTP " + response.status + "); the raw source is unavailable. The other message formats still work.");
        const raw = await response.text();
        if (!raw) gmStop("site_error", "Gmail served an empty download for the raw message; the raw source is unavailable.");
        const clipped = gmClip(raw, budget);
        return { raw: clipped.text, raw_truncated: clipped.cut, size_estimate: raw.length };
      };
      // The URL Gmail's own UI uses for a conversation: #all/<token>, where the token is the base64 text of the web
      // client's thread reference without its "thread-" prefix, rewritten from base 64 into a 40-consonant alphabet.
      const gmViewUrl = (session, threadSyncId) => {
        const base64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", consonants = "BCDFGHJKLMNPQRSTVWXZbcdfghjklmnpqrstvwxz";
        let number = 0n, token = "";
        for (const ch of btoa(String(threadSyncId).replace(/^thread-/, "")).replace(/=+$/, "")) number = number * 64n + BigInt(base64.indexOf(ch));
        while (number > 0n) { token = consonants[Number(number % 40n)] + token; number /= 40n; }
        return GM_ORIGIN + "/mail" + session.user_path + "/#all/" + token;
      };
      // Recipient lists are bounded so that one message cannot spend the whole budget on addresses.
      const GM_RECIPIENT_LIMIT = 50;
      const gmRecipients = (message, out) => {
        const lists = { to_recipients: message.to, cc_recipients: message.cc, bcc_recipients: message.bcc };
        for (const [key, people] of Object.entries(lists)) out[key] = people.slice(0, GM_RECIPIENT_LIMIT).map(person => person.email);
        if (Object.values(lists).some(people => people.length > GM_RECIPIENT_LIMIT)) out.recipients_truncated = true;
        return [message.to, message.cc, message.bcc].flatMap(people => people.slice(0, GM_RECIPIENT_LIMIT));
      };
      // Adds the body a format asks for, as far as the budget allows.
      const gmBodyOut = (out, message, level, budget) => {
        if ((level !== "plain" && level !== "full") || message.html === null) return out;
        const text = gmClip(gmHtmlToText(message.html), budget);
        out.plaintext_body = text.text;
        let cut = text.cut;
        if (level === "full") { const html = gmClip(message.html, budget); out.html_body = html.text; cut = cut || html.cut; }
        if (cut) out.body_truncated = true;
        return out;
      };
      // A message in the output shape of the official Gmail tools (snake_case). level: "metadata" | "minimal" | "plain" |
      // "full". Everything but the body is charged to the budget first; withBody false leaves the body to gmBodyOut.
      const gmMessageOut = (session, message, level, budget = { left: GM_OUTPUT_BUDGET }, withBody = true) => {
        const out = { id: message.id, thread_id: message.thread_id, sender: message.sender ? message.sender.email : "" };
        const people = [message.sender, ...gmRecipients(message, out)].filter(Boolean);
        out.address_display_names = [...new Map(people.filter(person => person.name).map(person => [person.email, { email_address: person.email, display_name: person.name }])).values()];
        out.label_ids = gmLabelIds(message.labels);
        out.view_url = gmViewUrl(session, message.thread_sync_id);
        const date = gmDate(message.date_ms);
        if (date) out.date = date;
        if (Number.isFinite(message.internal_ms)) out.internal_date = String(message.internal_ms);
        if (level !== "metadata") { out.subject = message.subject; out.snippet = message.snippet; }
        if (level === "plain" || level === "full") { out.attachment_ids = message.attachments.map(attachment => attachment.id); out.attachments = message.attachments; }
        budget.left -= gmBytes(out);
        return withBody ? gmBodyOut(out, message, level, budget) : out;
      };
      const GM_MESSAGE_LEVELS = { METADATA_ONLY: "metadata", MINIMAL: "minimal", PLAIN_TEXT: "plain", MESSAGE_FORMAT_UNSPECIFIED: "plain", FULL_CONTENT: "full" };
      // A draft in the output shape of the official tools. Its id is the web client's own draft reference ("r…"), which
      // is also the draft id of the Gmail API; message_id is the id of the draft's message.
      const gmDraftId = message => (/^msg-a:(r-?\d+)$/.exec(message.sync_id) || [null, message.id])[1];
      const gmDraftOut = (session, message, level, budget = { left: GM_OUTPUT_BUDGET }, withBody = true) => {
        const out = { id: gmDraftId(message), message_id: message.id, thread_id: message.thread_id };
        gmRecipients(message, out);
        out.label_ids = gmLabelIds(message.labels);
        out.view_url = gmViewUrl(session, message.thread_sync_id);
        if (message.sender) out.sender = message.sender.email;
        const date = gmDate(message.date_ms);
        if (date) out.date = date;
        if (level !== "metadata") { out.subject = message.subject; out.snippet = message.snippet; }
        budget.left -= gmBytes(out);
        return withBody ? gmBodyOut(out, message, level, budget) : out;
      };
      // Builds one list item against a copy of the budget and keeps it only if all of it fits; otherwise the budget is
      // untouched and null is returned, so the caller can name the item as left out instead.
      const gmIfFits = (budget, build) => {
        const trial = { left: budget.left };
        const item = build(trial);
        if (trial.left < 0) return null;
        budget.left = trial.left;
        return item;
      };

      // --- changing labels on mail ---------------------------------------------------------------------------------
      // Sends one label change for the given messages of a thread, as a single numbered change of a fresh client, then
      // confirms it from Gmail's own echo of the thread (or by re-reading the thread). Returns the thread's messages
      // after the change. Never retried. Once the change has been sent, its outcome is whatever the thread then shows:
      // applied, or (when Gmail answered with a refusal status, which it occasionally does transiently) not applied.
      // An answer or read-back that does not establish either is reported as outcome_unknown.
      const GM_UNKNOWN_CHANGE = " Do not repeat it blindly: read the thread with get_thread to see its current labels.";
      const gmChangeLabels = async (session, thread, messages, change) => {
        const targets = messages.map(message => message.sync_id);
        const holds = message => Array.isArray(message.labels) && change.present.every(label => message.labels.includes(label)) && change.absent.every(label => !message.labels.includes(label));
        const confirmed = after => !!after && targets.every(id => after.some(message => message.sync_id === id && holds(message)));
        // Exactly the labels each target had before the change: the only proof that a refused change did nothing.
        const sameLabels = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every(label => b.includes(label));
        const untouched = after => !!after && messages.every(message => after.some(now => now.sync_id === message.sync_id && sameLabels(message.labels, now.labels)));
        const stamp = await gmSync(session, "s", [null, null, null, null, 2]);
        const version = Array.isArray(stamp[3]) && Number.isInteger(stamp[3][0]) ? stamp[3][0] : gmStop("site_error", "Gmail did not state the mailbox's current sync version; nothing was changed.");
        const json = await gmSync(session, "s", [null, [[[1, [thread.sync_id, [null, null, null, null, null, null, [change.add.length ? change.add : null, change.remove.length ? change.remove : null, targets]]]]]],
          [1, version, null, null, [null, 0], null, 1], null, 2], { write: true });
        const ack = Array.isArray(json[0]) && Array.isArray(json[0][0]) ? json[0][0].find(entry => Array.isArray(entry) && entry[0] === 1) : null;
        if (!ack || !Number.isInteger(ack[1])) gmStop("outcome_unknown", "Gmail's answer did not say whether the change was applied." + GM_UNKNOWN_CHANGE);
        let after = null;
        for (const entry of ack[1] === 0 && Array.isArray(json[1]) && Array.isArray(json[1][5]) ? json[1][5] : []) {
          const record = Array.isArray(entry) && Array.isArray(entry[0]) && entry[0][0] === thread.sync_id && Array.isArray(entry[0][2]) ? entry[0][2][6] : null;
          const echoed = record ? gmListThread(record) : null;
          if (echoed) after = echoed.messages;
        }
        if (!confirmed(after)) {
          try { after = ((await gmFetchThreads(session, [thread.sync_id])).get(thread.sync_id) || { messages: null }).messages; } catch { after = null; }
        }
        if (!confirmed(after)) {
          if (ack[1] !== 0 && untouched(after)) gmStop("site_error", "Gmail refused the change (status " + ack[1] + ") and the thread, read back, has exactly the labels it had before: it was not applied. Gmail occasionally refuses a change in passing, so it can be tried again.");
          const known = !!after && targets.every(id => after.some(message => message.sync_id === id && Array.isArray(message.labels)));
          gmStop("outcome_unknown", (ack[1] === 0 ? "Gmail acknowledged the change" : "Gmail answered the change with status " + ack[1])
            + (!known ? ", and the thread could not be read back to see whether it was applied." : ack[1] === 0 ? ", but the thread, read back, does not show it on every targeted message yet." : ", and the thread, read back, shows neither the whole change nor exactly the labels from before.") + GM_UNKNOWN_CHANGE);
        }
        return after.map(message => ({ ...message, id: message.id || (thread.messages.find(known => known.sync_id === message.sync_id) || {}).id || null, thread_id: thread.id, thread_sync_id: thread.sync_id }));
      };
      const gmMessageLabelsOut = message => ({ message_id: message.id, label_ids: gmLabelIds(message.labels) });
      // The whole flow of a tool that changes labels on one message, or on every message of one thread. Each message
      // is only sent the part of the change it does not already show, so a label it has is never re-applied (starring a
      // red-starred message would otherwise turn it yellow); messages needing the same part share one change, and a
      // change the mail already shows entirely is not sent at all (changed: false).
      const gmChangeMail = async (kind, id, change) => {
        const session = gmSession();
        await gmRequireUserLabels(session, change.user_labels);
        const found = kind === "message" ? await gmMessageById(session, id) : { thread: await gmThreadById(session, id) };
        const groups = new Map();
        for (const message of kind === "message" ? [found.message] : found.thread.messages) {
          const adds = change.adds.filter(label => !gmHas(message, label)), removes = change.removes.filter(label => !Array.isArray(message.labels) || message.labels.includes(label));
          if (!adds.length && !removes.length) continue;
          const key = JSON.stringify([adds, removes]);
          if (!groups.has(key)) groups.set(key, { adds, removes, messages: [] });
          groups.get(key).messages.push(message);
        }
        let after = found.thread.messages, sent = 0;
        for (const group of groups.values()) {
          const part = gmLabelChange(group.adds.map(gmLabelToApi), group.removes.map(gmLabelToApi));
          if (!part.add.length && !part.remove.length) continue;
          try {
            after = await gmChangeLabels(session, found.thread, group.messages, part);
          } catch (error) {
            if (error && error.kind && sent) error.message += " Part of this change had already been applied to " + sent + " other message(s) of the thread.";
            throw error;
          }
          sent += group.messages.length;
        }
        if (kind === "thread") return { status: "ok", account: session.account, thread_id: found.thread.id, changed: sent > 0, messages: after.filter(message => message.id).map(gmMessageLabelsOut) };
        const now = after.find(message => message.sync_id === found.message.sync_id);
        return { status: "ok", account: session.account, message_id: found.message.id, thread_id: found.thread.id, changed: sent > 0, label_ids: gmLabelIds(now.labels) };
      };

      // --- labels and filters of the mailbox -----------------------------------------------------------------------
      // The capability flags the web client sends to get these optional parts of a mailbox snapshot: 12 per-label unread
      // thread counts, 25 their totals, 21 filters, 31/46/57 the system labels.
      const GM_SNAPSHOT_CAPABILITIES = (() => { const flags = new Array(58).fill(null); for (const index of [12, 21, 25, 31, 46, 57]) flags[index] = 1; return flags; })();
      const gmSnapshot = async session => {
        const json = await gmSync(session, "s", [[1, null, null, 0], null, [1, null, null, null, [null, 1], null, 1], null, 2], { capabilities: GM_SNAPSHOT_CAPABILITIES });
        const state = Array.isArray(json[1]) ? json[1] : [];
        if (state[0] !== 0 || !Array.isArray(state[2])) gmStop("site_error", "Gmail did not return the mailbox's labels; the site may have changed.");
        const counts = new Map((Array.isArray(json[2]) && Array.isArray(json[2][0]) ? json[2][0] : []).filter(entry => Array.isArray(entry) && Number.isInteger(entry[1]) && Number.isInteger(entry[2])).map(entry => [entry[0], { unread: entry[1], total: entry[2] }]));
        return {
          labels: state[2].map(entry => (Array.isArray(entry) ? entry[0] : null)).filter(record => Array.isArray(record) && typeof record[0] === "string" && typeof record[1] === "string"),
          filters: (Array.isArray(state[5]) ? state[5] : []).map(entry => (Array.isArray(entry) && entry[0] === null && Array.isArray(entry[2]) ? entry[2][1] : null)).filter(record => Array.isArray(record) && typeof record[0] === "string"),
          counts
        };
      };
      // The 21 colour tiles of the official tools: preset -> [background, text].
      const GM_COLOR_PRESETS = {
        LABEL_COLOR_PRESET_BLACK: ["#000000", "#ffffff"], LABEL_COLOR_PRESET_DARK_GRAY: ["#434343", "#ffffff"], LABEL_COLOR_PRESET_GRAY: ["#666666", "#ffffff"],
        LABEL_COLOR_PRESET_LIGHT_GRAY: ["#cccccc", "#000000"], LABEL_COLOR_PRESET_WHITE: ["#ffffff", "#000000"], LABEL_COLOR_PRESET_RED: ["#fb4c2f", "#ffffff"],
        LABEL_COLOR_PRESET_ORANGE: ["#ffad47", "#000000"], LABEL_COLOR_PRESET_YELLOW: ["#fad165", "#000000"], LABEL_COLOR_PRESET_GREEN: ["#16a765", "#ffffff"],
        LABEL_COLOR_PRESET_MINT: ["#43d692", "#000000"], LABEL_COLOR_PRESET_TEAL: ["#2da2bb", "#ffffff"], LABEL_COLOR_PRESET_BLUE: ["#4a86e8", "#ffffff"],
        LABEL_COLOR_PRESET_PURPLE: ["#a479e2", "#ffffff"], LABEL_COLOR_PRESET_PINK: ["#f691b2", "#000000"], LABEL_COLOR_PRESET_DARK_RED: ["#822111", "#ffffff"],
        LABEL_COLOR_PRESET_DARK_ORANGE: ["#a46a21", "#ffffff"], LABEL_COLOR_PRESET_DARK_GREEN: ["#076239", "#ffffff"], LABEL_COLOR_PRESET_DARK_BLUE: ["#1c4587", "#ffffff"],
        LABEL_COLOR_PRESET_DARK_PURPLE: ["#41236d", "#ffffff"], LABEL_COLOR_PRESET_DARK_PINK: ["#83334c", "#ffffff"], LABEL_COLOR_PRESET_BROWN: ["#7a4706", "#ffffff"]
      };
      const gmColorHex = number => (Number.isInteger(number) && number >= 0 && number <= 0xffffff ? "#" + number.toString(16).padStart(6, "0") : null);
      const gmColorNumber = hex => parseInt(hex.slice(1), 16);
      // A label record carries its colour as [<text colour>, <background colour>] in 24-bit integers.
      const gmLabelOut = (record, counts) => {
        const system = GM_INTERNAL_LABELS[record[0]];
        const out = {
          label_id: system || gmLabelToApi(record[0]), name: system || record[1], label_type: system ? "SYSTEM" : "USER",
          message_list_visibility: record[21] === 1 ? "HIDE" : "SHOW", label_list_visibility: record[20] === 1 ? "LABEL_HIDE" : record[20] === 3 ? "LABEL_SHOW_IF_UNREAD" : "LABEL_SHOW"
        };
        const text = Array.isArray(record[14]) ? gmColorHex(record[14][0]) : null, background = Array.isArray(record[14]) ? gmColorHex(record[14][1]) : null;
        if (text && background) {
          out.color = { text_color: text, background_color: background };
          out.color_preset = (Object.entries(GM_COLOR_PRESETS).find(([, pair]) => pair[0] === background && pair[1] === text) || ["LABEL_COLOR_PRESET_UNSPECIFIED"])[0];
        }
        const count = counts && counts.get(record[0]);
        if (count) { out.threads_total = count.total; out.threads_unread = count.unread; }
        return out;
      };
      // The record the web client sends when it saves a label: the stored fields it edits, in its own layout.
      const gmLabelWire = record => { const wire = new Array(27).fill(null); for (const index of [0, 1, 6, 8, 11, 12, 14, 17, 20, 21]) wire[index] = record[index] ?? null; wire[24] = 0; wire[26] = 0; return wire; };
      const gmApplyLabelSettings = (wire, settings) => {
        if (settings.display_name !== undefined) wire[1] = settings.display_name;
        if (settings.colors) wire[14] = [gmColorNumber(settings.colors.text), gmColorNumber(settings.colors.background)];
        if (settings.label_list_visibility && settings.label_list_visibility !== "LABEL_LIST_VISIBILITY_UNSPECIFIED") wire[20] = { LABEL_HIDE: 1, LABEL_SHOW: 2, LABEL_SHOW_IF_UNREAD: 3 }[settings.label_list_visibility];
        if (settings.message_list_visibility && settings.message_list_visibility !== "MESSAGE_LIST_VISIBILITY_UNSPECIFIED") wire[21] = { HIDE: 1, SHOW: 2 }[settings.message_list_visibility];
        return wire;
      };
      // color_preset wins over the deprecated color object; returns null when neither asks for a colour.
      const gmColorInput = (preset, color) => {
        if (preset && preset !== "LABEL_COLOR_PRESET_UNSPECIFIED") return { background: GM_COLOR_PRESETS[preset][0], text: GM_COLOR_PRESETS[preset][1] };
        if (color === undefined) return null;
        const keys = Object.keys(color);
        const valid = value => typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
        if (keys.some(key => key !== "text_color" && key !== "background_color") || !valid(color.text_color) || !valid(color.background_color)) {
          gmStop("invalid_input", "color needs text_color and background_color as 6-digit hex strings such as #ffffff; prefer color_preset.");
        }
        return { background: color.background_color.toLowerCase(), text: color.text_color.toLowerCase() };
      };
      // Refuses label ids the mailbox does not have, so a change can never create a stray label.
      const gmRequireUserLabels = async (session, internalIds) => {
        if (!internalIds.length) return;
        const known = new Set((await gmSnapshot(session)).labels.map(record => record[0]));
        const missing = internalIds.find(id => !known.has(id));
        if (missing) gmStop("not_found", "This mailbox has no label with id " + gmLabelToApi(missing) + ". Use a label_id from list_labels. Nothing was changed.");
      };
      const gmLabelName = name => {
        const value = name.replace(/\s+/g, " ").trim();
        if (!value || value.length > 225 || /^\/|\/$|\/\/|\/ | \//.test(value) || /[\u0000-\u001f^]/.test(value)) gmStop("invalid_input", "display_name must be 1 to 225 characters, must not contain ^ or control characters, and must not start or end a nesting level (/) with nothing or a space.");
        return value;
      };
      // A new label as the web client creates it: an id it picks itself ("^x_" + 18 digits) and its default settings.
      const gmNewLabelWire = name => {
        const random = crypto.getRandomValues(new Uint32Array(2));
        const wire = new Array(27).fill(null);
        wire[0] = "^x_" + (100000000000000000n + ((BigInt(random[0]) << 32n) | BigInt(random[1])) % 100000000000000000n).toString();
        wire[1] = name; wire[6] = 1; wire[11] = 10000; wire[12] = 1; wire[17] = 2; wire[26] = 0;
        return wire;
      };
      const GM_RESERVED_LABEL_NAMES = ["inbox", "starred", "snoozed", "sent", "sent mail", "drafts", "draft", "important", "chats", "chat", "scheduled", "all mail", "spam", "trash", "bin", "unread"];
      const gmUserLabels = snapshot => snapshot.labels.filter(record => /^\^x_\d+$/.test(record[0]));
      // Creates (create: true) or saves a label as one numbered change and returns Gmail's stored record of it. As with
      // mail, once the change has been sent its outcome is what Gmail's label list then shows; a refusal status with the
      // label read back exactly as before (the record passed as before, or no label for a new one) is a definite failure,
      // and anything unsettled is outcome_unknown.
      const GM_UNKNOWN_LABEL = " Do not repeat it blindly: check with list_labels first.";
      const gmSaveLabel = async (session, wire, create, before = null) => {
        const saved = stored => !!stored && stored[1] === wire[1] && (wire[14] === null || JSON.stringify(stored[14]) === JSON.stringify(wire[14])) && (wire[20] === null || stored[20] === wire[20]) && (wire[21] === null || stored[21] === wire[21]);
        const stamp = await gmSync(session, "s", [null, null, null, null, 2]);
        const version = Array.isArray(stamp[3]) && Number.isInteger(stamp[3][0]) ? stamp[3][0] : gmStop("site_error", "Gmail did not state the mailbox's current sync version; nothing was changed.");
        const json = await gmSync(session, "s", [null, [[[1, null, null, [wire[0], create ? [[wire]] : [null, null, null, null, null, [wire]]]]]], [1, version, null, null, [null, 0], null, 1], null, 2], { write: true });
        const ack = Array.isArray(json[0]) && Array.isArray(json[0][0]) ? json[0][0].find(entry => Array.isArray(entry) && entry[0] === 1) : null;
        if (!ack || !Number.isInteger(ack[1])) gmStop("outcome_unknown", "Gmail's answer did not say whether the label change was applied." + GM_UNKNOWN_LABEL);
        let stored = (ack[1] === 0 && Array.isArray(json[1]) && Array.isArray(json[1][2]) ? json[1][2] : []).map(entry => (Array.isArray(entry) ? entry[0] : null)).find(record => Array.isArray(record) && record[0] === wire[0]);
        let read = false;
        if (!saved(stored)) {
          try { stored = (await gmSnapshot(session)).labels.find(record => record[0] === wire[0]); read = true; } catch { stored = null; }
        }
        if (!saved(stored)) {
          // Proof that a refused change did nothing: a new label is absent, an existing one has its settings from before.
          const untouched = read && (create ? !stored : !!stored && !!before && [1, 14, 20, 21].every(index => JSON.stringify(stored[index] ?? null) === JSON.stringify(before[index] ?? null)));
          if (ack[1] !== 0 && untouched) gmStop("site_error", "Gmail refused the label change (status " + ack[1] + ") and the label list, read back, is as it was before: it was not applied. Gmail occasionally refuses a change in passing, so it can be tried again.");
          gmStop("outcome_unknown", (ack[1] === 0 ? "Gmail acknowledged the label change" : "Gmail answered the label change with status " + ack[1])
            + (!read ? ", and the label list could not be read back to see whether it was applied." : ack[1] === 0 ? ", but the label list, read back, does not show it yet." : ", and the label list, read back, shows neither the whole change nor the label as it was before.") + GM_UNKNOWN_LABEL);
        }
        return stored;
      };
      // A filter record: [<id>, <criteria as text>, [from, to, subject, has words, doesn't have, has attachment, …], then
      // its actions by position. Only encodings seen on a live mailbox are translated; anything else set on the record
      // is reported through has_unmapped_fields instead of being guessed. "Has the words" is a Gmail query and is given
      // as query; "Doesn't have" is given as does_not_contain_words only when it is a single plain word on its own, and
      // otherwise as the negated group -(…) of query, which says the same thing.
      const gmFilterOut = record => {
        const c = Array.isArray(record[2]) ? record[2] : [];
        const criteria = {}, add = [], remove = [];
        let unmapped = false;
        if (typeof c[0] === "string" && c[0]) criteria.from = c[0];
        if (typeof c[1] === "string" && c[1]) criteria.to = c[1];
        if (typeof c[2] === "string" && c[2]) criteria.subject = c[2];
        const has = typeof c[3] === "string" ? c[3].trim() : "", hasNot = typeof c[4] === "string" ? c[4].trim() : "";
        if (hasNot && !has && /^[^\s"(){}:|+-][^\s"(){}:|]*$/.test(hasNot)) criteria.does_not_contain_words = [hasNot];
        else if (hasNot) criteria.query = (has ? "(" + has + ") " : "") + "-(" + hasNot + ")";
        else if (has) criteria.query = has;
        if (c[5] === 1) criteria.has_attachment = true;
        if (c.slice(6).some(value => value !== null && value !== 0 && value !== "")) unmapped = true;
        if (record[3] === 1) remove.push("UNREAD");
        if (record[6] === 1) remove.push("INBOX");
        if (record[7] === 1) add.push("TRASH");
        if (record[11] === 1) add.push("IMPORTANT"); else if (record[11] === 2) remove.push("IMPORTANT"); else if (record[11]) unmapped = true;
        const category = typeof record[13] === "string" ? gmLabelToApi(record[13]) : null;
        if (category) add.push(category); else if (record[13]) unmapped = true;
        // Seen only together, on a filter that both never sends to Spam and categorizes; either flag alone is not translated.
        if (record[9] === 2 && record[12] === 1) remove.push("SPAM"); else if (record[9] || record[12]) unmapped = true;
        for (const index of [4, 5, 8, 10, 14, 15]) {
          const value = record[index];
          if (typeof value === "string" && /^\^x_\d+$/.test(value)) add.push(gmLabelToApi(value));
          else if (value !== null && value !== undefined && value !== 0 && value !== "") unmapped = true;
        }
        return { id: record[0], criteria, action: { add_label_ids: add, remove_label_ids: remove }, has_unmapped_fields: unmapped };
      };
      // @xwebmcp-end
      // @xwebmcp-inline lib/google-gmail-ui.js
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
      // @xwebmcp-end
      try {
        const call = gmuCall(context);
        const args = gmInput(input, { criteria: { type: "object", required: true }, action: { type: "object", required: true } });
        const plan = gmuFilterPlan(args.criteria, args.action);
        const session = gmSession();
        const created = await gmuCreateFilter(call, session, plan);
        return { status: "ok", account: session.account, id: created[0], criteria: plan.criteria, action: plan.action };
      } catch (error) {
        return gmFailure(error);
      }
    }
  }];
})()
