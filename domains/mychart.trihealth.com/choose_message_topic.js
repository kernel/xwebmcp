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
      "https://mychart.trihealth.com/MyChart/app/communication-center/?*"
    ] },
    tool: {
      name: "choose_message_topic",
      description: "Choose one supported messaging topic from get_message_composer in the open new-message window. Cannot accept terms, schedule appointments, start an e-visit or send. Inspect the next step before continuing.",
      inputSchema: object({ option_ref: string }),
      outputSchema: result({
        status: { const: "ok" },
        next_step: string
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
      if (!valid("option_ref")) return invalid();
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
      // @xwebmcp-inline lib/mychart-message-step.js
      const advance = async (button, arrived) => {
        button.click();
        for (let i = 0; i < 20; i++) {
          if (arrived()) return { status: "ok", next_step: "Call get_message_composer with {} to inspect the current step." };
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        return fail("not_ready", "The control was clicked once. Check get_message_composer before taking another action.");
      };
      // @xwebmcp-end
      const choice = choices.find(item => item.option_ref === input.option_ref);
      if (!choice) return fail("stale_reference", "Check get_message_composer for choices on this step. Do not accept terms on the user's behalf.");
      const routeKey = Symbol.for("xwebmcp.mychart.serviceRoute");
      delete panel[routeKey];
      if (title === "Customer service question") {
        return advance(choice.button, () => {
          const body = first(".MessageComposer .MessageBodyInput textarea", panel);
          if (!body || text(panel, ".titleBar .title") !== choice.label) return false;
          panel[routeKey] = { body, label: choice.label };
          return true;
        });
      }
      return advance(choice.button, () => !choice.button.isConnected || !visible(choice.button) || text(panel, ".titleBar .title") !== title);
    }
  }];
})()
