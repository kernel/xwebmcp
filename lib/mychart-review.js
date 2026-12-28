const reviews = document[Symbol.for("xwebmcp.mychart.messageReviews")] ??= new WeakMap();
const review = reviews.get(body);
const send = first(".Actions button.sendMsg", editor);
const snapshot = () => {
  const controls = all(".Actions button.sendMsg", editor);
  if (controls.length !== 1 || controls[0] !== send || !send.isConnected || send.form || send.disabled ||
      send.getAttribute("aria-disabled") === "true" || text(send) !== "Send") return null;
  const fieldsReady = [body, ...subjects].every(field => field.isConnected && visible(field) && editable(field) && field.value.trim());
  if (!fieldsReady || !editor.isConnected || !panel.isConnected || first(".MessageBodyInput textarea", editor) !== body ||
      first('.subjectContainer input[type="text"]', editor) !== subject) return null;
  if (all('[role="dialog"], [role="alertdialog"], dialog[open]').some(node => node !== drawer) ||
      first(".DisclaimerStep", panel) || !first('a.header_logo_link[href*="/Home"]')) return null;

  // Uploads can clear the hidden file input. Reject attachment rows and unfamiliar composer sections too.
  if ([...editor.querySelectorAll('input[type="file"]')].some(field => field.files?.length) ||
      first('.Attachment, .attachment, [class*="AttachmentList"], [role="alert"], [aria-invalid="true"]', editor) ||
      first(".scrollableSection > :not(.ComposeDisclaimer, .Composer), .Composer > :not(.subjectContainer, .MessageBodyInput)", editor)) return null;

  const messages = all(".ConversationMessages .Message");
  if (thread) {
    if (!new URL(location.href).searchParams.get("id") || !messages.length) return null;
  } else {
    const route = panel[Symbol.for("xwebmcp.mychart.serviceRoute")];
    if (!route || route.body !== body || route.label !== readTarget()) return null;
  }
  return JSON.stringify([editorContext(), subject?.value, body.value, text(editor, ".ComposeDisclaimer"),
    messages.length, text(messages[0]), text(messages.at(-1))]);
};
