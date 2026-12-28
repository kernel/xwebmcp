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
      name: "get_message_composer",
      description: "Inspect the current MyChart topic menu, consent step or open new-message or reply editor without changing it. Use a listed option_ref with choose_message_topic. A draft_ref is for filling a blank editor only. For replies target lists the displayed conversation participants; for new messages it is the window heading, not a verified delivery address. Use preview_message before requesting approval to send.",
      inputSchema: object({}),
      outputSchema: result({
        status: { const: "ok" },
        step: { enum: ["topics", "consent", "editor"] }, mode: { enum: ["new", "reply"] },
        options: array(object({ label: string, option_ref: string })), target: string,
        subject: string, body: string, notice: string, draft_ref: { type: ["string", "null"] },
        send_enabled: boolean, next_step: string
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true }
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
      if (!valid()) return invalid();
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
      // @xwebmcp-inline lib/mychart-reference.js
      // Keep personalized links in the document. A replaced row or a reused node with a new target invalidates the reference.
      const key = Symbol.for("xwebmcp.mychart.references");
      const references = document[key] ??= new WeakMap();
      const reference = node => {
        const target = node.href || node.innerText;
        const old = references.get(node);
        if (old?.target === target) return old.id;
        const id = crypto.randomUUID();
        references.set(node, { target, id });
        return id;
      };
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-topics.js
      // Only these branches lead to the inspected message flow. Other choices can launch separate services.
      const topics = new Map([
        ["New message", ["Ask a medical question", "Ask a customer service question"]],
        ["Customer service question", ["Compliments", "Complaints", "Billing Concerns/Questions", "Itemized Statement Request", "Website Issues"]]
      ]);
      const title = text(panel, ".titleBar .title");
      const consent = first(".DisclaimerStep", panel);
      const choices = [];
      if (drawer && !consent && !first(".MessageComposer", panel)) {
        for (const button of all(".workflowStep .SelectionList button.Topic.selectionOption:not(.aiTopic)", panel)) {
          const label = text(button, ".displayName");
          if (!topics.get(title)?.includes(label) || button.form || button.disabled || button.getAttribute("aria-disabled") === "true") continue;
          choices.push({ button, label, option_ref: reference(button) });
        }
      }
      // @xwebmcp-end
      if (consent || choices.length) {
        return {
          status: "ok", step: consent ? "consent" : "topics", mode: "new", target: title,
          options: choices.map(({ label, option_ref }) => ({ label, option_ref })),
          subject: "", body: "", notice: consent ? text(consent, ".disclaimerText") : text(panel, ".stepTitle"),
          draft_ref: null, send_enabled: false,
          next_step: consent ? "Stop. The user must review any consent, location and billing terms in MyChart personally." :
            "Use choose_message_topic with one listed option_ref. Other workflows require the browser."
        };
      }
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
      if (!blank) drafts.delete(body);
      else if (previous?.context !== context || previous.subject !== subject) {
        drafts.set(body, { context, subject, ref: crypto.randomUUID() });
      }
      const send = first(".Actions button.sendMsg", editor);
      return {
        status: "ok", step: "editor", mode, options: [], target, subject: subject?.value ?? threadSubject,
        body: body.value, notice: text(editor, ".ComposeDisclaimer"), draft_ref: drafts.get(body)?.ref ?? null,
        send_enabled: !!send && !send.disabled && send.getAttribute("aria-disabled") !== "true",
        next_step: blank ? "Use draft_message with draft_ref, body and subject (empty for a reply)." :
          "Call preview_message to check send eligibility and review the exact content before asking for approval."
      };
    }
  }];
})()
