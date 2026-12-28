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
    match: { url_patterns: ["https://mychart.trihealth.com/*"] },
    tool: {
      name: "get_page_context",
      description: "Identify the current TriHealth MyChart page, sign-in step, supported destinations and next read. Call after navigation with a fresh tool reference. Ready means the page controls are present, not that every row has loaded. No credentials or message contents are returned.",
      inputSchema: object({}),
      outputSchema: result({
        status: { const: "ok" },
        page: string, signed_in: { type: ["boolean", "null"] }, blocked: boolean, ready: boolean,
        login_step: { type: ["string", "null"] }, destinations: array(string),
        registered_tools: { type: ["array", "null"], items: string }, next_step: string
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
      // @xwebmcp-inline lib/mychart-navigation.js
      const destinations = {
        dashboard: "/MyChart/Home",
        messages: "/MyChart/Messaging",
        appointments: "/MyChart/Visits",
        scheduling: "/MyChart/Scheduling",
        test_results: "/MyChart/Clinical/TestResults",
        medications: "/MyChart/Clinical/Medications",
        billing: "/MyChart/Billing/Summary"
      };
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-login.js
      const submit = first("#loginForm #submit");
      const username = first("#loginForm #Login");
      const password = first("#loginForm #Password");
      const stage = submit?.value === "Continue" && username && !password ? "username" :
        submit?.value === "Log in" && username && password ? "password" : null;
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-verification.js
      const verificationPage = path === "/mychart/authentication/secondaryvalidation" && !signedIn;
      const requested = Symbol.for("xwebmcp.mychart.emailRequested");
      const submitted = Symbol.for("xwebmcp.mychart.verificationSubmitted");
      const emailButton = verificationPage && first("#emailCode");
      const codeField = verificationPage && first("#twofactorcode");
      const verifyButton = verificationPage && first("#submitSecondaryValidation");
      const enabled = node => node && !node.disabled && node.getAttribute("aria-disabled") !== "true";
      const verificationStep = () => {
        if (!verificationPage || blocked) return null;
        if (document[submitted]) return "verification_submitted";
        if (codeField && verifyButton) return enabled(codeField) && !codeField.readOnly && !codeField.value ? "enter_code" : null;
        if (document[requested]) return "email_requested";
        if (enabled(emailButton) && text(emailButton) === "Send to my email") return "request_email";
        return null;
      };
      // @xwebmcp-end
      const pages = {
        "/mychart/home": ["dashboard", "get_dashboard", "main .feedItem:not(.slide)"],
        "/mychart/app/communication-center": ["messages", "list_messages", ".ConversationFolder"],
        "/mychart/app/communication-center/conversation": ["conversation", "get_message_thread", ".ConversationMessages .Message"],
        "/mychart/app/visits/past-details": ["visit_summary", "get_visit_summary", ".AfterVisitSummary"],
        "/mychart/visits": ["appointments", "list_appointments", ".Visits .pastvisits"],
        "/mychart/scheduling": ["scheduling", "get_scheduling_context", "#scheduling-workflow"],
        "/mychart/app/test-results": ["test_results", "list_test_results", ".ResultList"],
        "/mychart/app/test-results/details": ["test_result", "get_test_result", ".ResultDetailsMainContentSection"],
        "/mychart/clinical/medications": ["medications", "list_medications", ".medicationcontainer"],
        "/mychart/billing/summary": ["billing", "get_billing_summary", ".ba_card_status"],
        "/mychart/authentication/login": ["login"],
        "/mychart/authentication/secondaryvalidation": ["verification"]
      };
      const [page, reader, selector] = pages[path] || ["other"];
      const loginStep = page === "login" ? stage : verificationStep();
      const ready = !blocked && (reader ? signedIn && !!first(selector) :
        page === "login" ? !!stage : ["request_email", "enter_code"].includes(loginStep));
      const context = document.modelContext || navigator.modelContext;
      let registered = null;
      if (context?.getTools) {
        try {
          registered = (await context.getTools()).map(tool => String(tool.name ?? tool).split(".").pop());
        } catch { /* Tool discovery is optional. */ }
      }
      const available = name => !registered || registered.includes(name);
      let next = "Wait for the page to load or inspect the current page.";
      const composing = (page === "messages" && first('.Drawer.expanded[role="dialog"]')) ||
        (page === "conversation" && !blocked && first(".ConversationReply.open .ReplyComposer"));
      if (composing && available("get_message_composer")) next = "Call get_message_composer with {}. Leave consent to the user. Use preview_message for approval before sending.";
      else if (blocked) next = "Resolve the open dialog in the browser first.";
      else if (page === "verification") {
        if (loginStep === "request_email" && available("request_email_code")) {
          next = "If email verification is authorized, call request_email_code with {} once.";
        } else if (loginStep === "enter_code" && available("submit_verification_code")) {
          next = "Call submit_verification_code with the fresh six-digit code as a string. Do not log or display it.";
        } else if (loginStep === "email_requested" || loginStep === "verification_submitted") {
          next = "Wait for the page to update. Do not repeat the request or submission.";
        } else next = "Check the verification page in the browser. Do not resubmit the login form.";
      } else if (page === "login" && stage) {
        next = `Securely fill the ${stage} field with the vault, then ${available("login") ? "call login" : "use the form"}.`;
      } else if (ready && reader && available(reader)) {
        next = `Call ${reader} with {}.`;
        if (page === "appointments" && available("navigate_to_page")) {
          next += " To inspect a past visit reason, navigate_to_page with page visit_summary and its appointment_ref.";
        }
        const start = page === "messages" ? first(".CommunicationCenter button.sendNewMessage") :
          page === "conversation" ? first(".ConversationReply button.replyButton") : null;
        if (start && !start.disabled && !start.form && start.getAttribute("aria-disabled") !== "true" && available("start_message")) {
          const mode = page === "messages" ? "new" : "reply";
          next += ` To compose without sending, use start_message with {"mode":"${mode}"}.`;
        }
      }
      return {
        status: "ok", page, signed_in: signedIn ? true : ["login", "verification"].includes(page) ? false : null,
        blocked, ready, login_step: loginStep,
        destinations: signedIn && !blocked && available("navigate_to_page") ? Object.keys(destinations) : [],
        registered_tools: registered, next_step: next
      };
    }
  }];
})()
