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
  recipients_truncated: { type: "boolean", description: "Present and true when a recipient list was longer than 100 addresses and was cut to the first 100." },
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
