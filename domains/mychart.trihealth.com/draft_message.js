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
      name: "draft_message",
      description: "Fill a blank plain-text message or reply in the current MyChart editor for manual review, never press Send. The site may autosave. Use draft_ref from get_message_composer after checking the target. Provide a single-line subject for a new message or an empty string for a reply. Does not overwrite a draft, upload files or confirm persistence.",
      inputSchema: object({ draft_ref: string, subject: string, body: string }),
      outputSchema: result({
        status: { const: "ok" },
        mode: { enum: ["new", "reply"] }, next_step: string
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false }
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
      if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length !== 3 ||
          typeof input.draft_ref !== "string" || !input.draft_ref.trim() || typeof input.subject !== "string" ||
          /[\r\n]/.test(input.subject) || typeof input.body !== "string" || !input.body.trim() || input.body.includes("\r")) return invalid();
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
      if ((inbox && !input.subject.trim()) || (thread && input.subject !== "")) return invalid();
      if (!blank || previous?.ref !== input.draft_ref || previous.context !== context || previous.subject !== subject) {
        return fail("stale_reference", "Check get_message_composer again. Existing text cannot be overwritten.");
      }
      const fields = subject ? [[subject, input.subject], [body, input.body]] : [[body, input.body]];
      if (fields.some(([field, value]) => field.maxLength >= 0 && value.length > field.maxLength)) return invalid();
      drafts.delete(body);
      const changed = () => fail("not_ready", "The editor changed. Inspect the possibly partial draft with get_message_composer; do not retry automatically.");
      for (const [field, value] of fields) {
        if (editorContext() !== context || !field.isConnected || !visible(field) || !editable(field) || field.value) return changed();
        const prototype = field === body ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, "value").set.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
      await new Promise(resolve => setTimeout(resolve, 100));
      if (editorContext() !== context || fields.some(([field, value]) => !field.isConnected || field.value !== value)) return changed();
      return { status: "ok", mode, next_step: "Text filled, not sent. Use preview_message and get explicit approval before calling send_message." };
    }
  }];
})()
