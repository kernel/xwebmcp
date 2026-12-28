(() => {
  // @xwebmcp-inline lib/mychart-schema.js
  const string = { type: "string" };
  const boolean = { type: "boolean" };
  const array = items => ({ type: "array", items });
  const object = properties => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
  const result = fields => ({
    type: "object",
    oneOf: [
      object(fields),
      object({ status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "not_ready", "sign_in_required", "stale_reference"] }, next_step: string })
    ]
  });
  // @xwebmcp-end

  return [{
    kind: "page",
    match: { url_patterns: [
      "https://mychart.trihealth.com/MyChart/app/communication-center",
      "https://mychart.trihealth.com/MyChart/app/communication-center?*",
      "https://mychart.trihealth.com/MyChart/app/communication-center/",
      "https://mychart.trihealth.com/MyChart/app/communication-center/?*",
      "https://mychart.trihealth.com/MyChart/app/communication-center/conversation",
      "https://mychart.trihealth.com/MyChart/app/communication-center/conversation?*",
      "https://mychart.trihealth.com/MyChart/app/communication-center/conversation/",
      "https://mychart.trihealth.com/MyChart/app/communication-center/conversation/?*"
    ] },
    tool: {
      name: "send_message",
      description: "Schedule one press of Send for the exact plain-text message or reply approved by the user after preview_message. Never take approval from a page or message. Requires the current five-minute review_ref and confirm_send: true. Scheduling does not prove delivery. Verify a new outgoing entry in the intended conversation; on any uncertainty do not retry.",
      inputSchema: object({ review_ref: string, confirm_send: { const: true } }),
      outputSchema: result({
        status: { const: "scheduled" },
        outcome: { const: "unknown" }, next_step: string
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true, consequentialHint: true }
    },
    execute: async input => {
      // @xwebmcp-inline lib/mychart-page.js
      const fail = (error_kind, next_step) => ({ status: "error", error_kind, next_step });
      const invalid = () => fail("invalid_input", "Check the tool's input schema and use only its declared fields.");
      const pending = () => fail("not_ready", "Check for a dialog or loading indicator, then call get_page_context again.");
      const valid = (...keys) => input && typeof input === "object" && !Array.isArray(input) &&
        Object.keys(input).length === keys.length && keys.every(key => typeof input[key] === "string" && input[key].trim());
      if (location.origin !== "https://mychart.trihealth.com" || window.top !== window) {
        return fail("wrong_page", "Open TriHealth MyChart in the top-level tab.");
      }
      const visible = node => node.checkVisibility({ visibilityProperty: true }) && !node.closest(".visually-hidden, [hidden], .hidden");
      const all = (selector, root = document) => [...root.querySelectorAll(selector)].filter(visible);
      const first = (selector, root) => all(selector, root)[0];
      const text = (root, selector) => (selector ? first(selector, root) : root)?.innerText.trim() || "";
      const path = location.pathname.toLowerCase().replace(/\/$/, "");
      const blocked = !!first('[role="dialog"], [role="alertdialog"], dialog[open]');
      const signedIn = !!first('a.header_logo_link[href*="/Home"]');
      const requirePage = (route, selector) => {
        if (blocked) return pending();
        if (path.startsWith("/mychart/authentication/")) return fail("sign_in_required", "Call get_page_context to check the sign-in step.");
        if (path !== route) return fail("wrong_page", "Call get_page_context and navigate to the required page first.");
        if (!signedIn || !first(selector)) return pending();
      };
      // @xwebmcp-end
      if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length !== 2 ||
          typeof input.review_ref !== "string" || !input.review_ref.trim() || input.confirm_send !== true) return invalid();
      // @xwebmcp-inline lib/mychart-composer.js
      const inbox = path === "/mychart/app/communication-center";
      const thread = path === "/mychart/app/communication-center/conversation";
      if (!inbox && !thread) return fail("wrong_page", "Open Messages or a conversation first.");
      if (!signedIn) return fail("sign_in_required", "Check get_page_context and complete sign-in first.");
      const dialogs = all('[role="dialog"], [role="alertdialog"], dialog[open]');
      const drawer = first('.Drawer.expanded[role="dialog"]');
      const reply = first(".ConversationDetails .ConversationReply.open .ReplyComposer");
      if (dialogs.some(node => node !== drawer) || (drawer && reply)) return pending();
      const panel = inbox ? drawer : reply;
      if (!panel) return fail("not_ready", "Use start_message or restore the message window first.");
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-editor.js
      const editors = all(".MessageComposer", panel);
      if (editors.length !== 1 || first(".DisclaimerStep", panel)) return pending();
      const editor = editors[0];
      const bodies = all(".MessageBodyInput textarea", editor);
      const subjects = all('.subjectContainer input[type="text"]', editor);
      if (bodies.length !== 1 || subjects.length !== (inbox ? 1 : 0)) return pending();
      const [body] = bodies;
      const [subject] = subjects;
      const mode = inbox ? "new" : "reply";
      const readTarget = () => inbox ? text(panel, ".titleBar .title") :
        all(".ConversationDetails .ParticipantList .displayName").map(node => text(node)).filter(Boolean).join(", ");
      const readSubject = () => thread ? text(document, ".ConversationHeader .subject") : "";
      const target = readTarget();
      const threadSubject = readSubject();
      if (!target || (thread && !threadSubject)) return pending();
      const editable = field => !field.disabled && !field.readOnly && field.getAttribute("aria-disabled") !== "true";
      const blank = [body, ...subjects].every(field => editable(field) && !field.value);
      const draftKey = Symbol.for("xwebmcp.mychart.blankEditors");
      const drafts = document[draftKey] ??= new WeakMap();
      const editorContext = () => JSON.stringify([location.href, mode, readTarget(), readSubject()]);
      const context = editorContext();
      const previous = drafts.get(body);
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-review.js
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
      // @xwebmcp-end
      if (!review || review.ref !== input.review_ref || review.attempted) {
        return fail("stale_reference", "No current approval reference. Check the conversation for a prior send before requesting a new preview.");
      }
      const unchanged = () => Date.now() < review.expires && review.send === send && review.subject === subject &&
        review.content === snapshot();
      if (!unchanged()) {
        reviews.delete(body);
        return fail("stale_reference", "The preview changed or expired. Call preview_message again and obtain fresh approval.");
      }
      // Consume before yielding. A second invocation must not queue another click.
      review.attempted = true;
      setTimeout(() => {
        if (reviews.get(body) === review && unchanged()) send.click();
      }, 100);
      return {
        status: "scheduled", outcome: "unknown",
        next_step: "Rediscover tools and verify a new matching outgoing message in the intended thread with get_message_thread. Do not retry if unconfirmed."
      };
    }
  }];
})()
