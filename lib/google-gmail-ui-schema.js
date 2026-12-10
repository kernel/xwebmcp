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
