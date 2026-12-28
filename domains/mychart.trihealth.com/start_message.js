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
      name: "start_message",
      description: "Open the new-message menu from Messages or the reply editor on the current conversation without entering text or sending. For reply, first read get_message_thread and confirm the intended thread. Call get_message_composer to inspect the next step.",
      inputSchema: object({ mode: { enum: ["new", "reply"] } }),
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
      if (!valid("mode") || !["new", "reply"].includes(input.mode)) return invalid();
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
      const reply = input.mode === "reply";
      const error = reply
        ? requirePage("/mychart/app/communication-center/conversation", ".ConversationDetails")
        : requirePage("/mychart/app/communication-center", ".ConversationFolder");
      if (error) return error;
      const buttons = all(reply ? ".ConversationReply button.replyButton" : ".CommunicationCenter button.sendNewMessage");
      if (buttons.length !== 1 || buttons[0].form || buttons[0].disabled || buttons[0].getAttribute("aria-disabled") === "true") {
        return fail("not_ready", "Check whether the site offers this action. A closed thread may no longer accept replies.");
      }
      return advance(buttons[0], () => !!first(reply ? ".ConversationReply.open .ReplyComposer" : '.Drawer.expanded[role="dialog"]'));
    }
  }];
})()
