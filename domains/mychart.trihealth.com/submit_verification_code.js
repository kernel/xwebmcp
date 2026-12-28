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
      "https://mychart.trihealth.com/MyChart/Authentication/SecondaryValidation",
      "https://mychart.trihealth.com/MyChart/Authentication/SecondaryValidation?*",
      "https://mychart.trihealth.com/MyChart/Authentication/SecondaryValidation/",
      "https://mychart.trihealth.com/MyChart/Authentication/SecondaryValidation/?*",
      "https://mychart.trihealth.com/mychart/Authentication/SecondaryValidation",
      "https://mychart.trihealth.com/mychart/Authentication/SecondaryValidation?*",
      "https://mychart.trihealth.com/mychart/Authentication/SecondaryValidation/",
      "https://mychart.trihealth.com/mychart/Authentication/SecondaryValidation/?*"
    ] },
    tool: {
      name: "submit_verification_code",
      description: "Enter a six-digit MyChart verification code and schedule verification once with Remember Me off. Use only the fresh code for this authorized sign-in. Pass it as a string, never display or log it. The acknowledgment does not confirm sign-in. Rediscover tools and check get_page_context. Never retry automatically.",
      inputSchema: object({ code: { type: "string", pattern: "^[0-9]{6}$" } }),
      outputSchema: result({ status: { const: "scheduled" }, next_step: string }),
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
      if (!valid("code") || !/^[0-9]{6}$/.test(input.code)) return invalid();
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
      if (!verificationPage) return fail("wrong_page", "Check get_page_context for the current sign-in step.");
      if (verificationStep() !== "enter_code") return pending();
      const remember = first("#rememberMe");
      const form = verifyButton.form;
      const safeForm = () => form?.id === "two-factor-wrapper-form" && form === verifyButton.form &&
        form === codeField.form && form === remember?.form && form.action === location.href &&
        !form.hasAttribute("method") && !form.hasAttribute("action") &&
        !verifyButton.hasAttribute("formaction") && !verifyButton.hasAttribute("formmethod");
      if (!remember || remember.type !== "checkbox" || !safeForm()) return pending();
      if (remember.checked && enabled(remember)) remember.click();
      if (remember.checked || !codeField.isConnected || codeField.value) return pending();
      // MyChart handles Verify in JavaScript. Block the wrapper's default GET so a code cannot end up in the URL.
      form.addEventListener("submit", event => event.preventDefault(), { capture: true });
      codeField.focus();
      codeField.value = input.code;
      codeField.dispatchEvent(new Event("input", { bubbles: true }));
      codeField.dispatchEvent(new Event("change", { bubbles: true }));
      const ready = () => [codeField, remember, verifyButton].every(node => node.isConnected && visible(node)) &&
        !remember.checked && enabled(verifyButton) && codeField.value === input.code && safeForm();
      if (!ready()) return fail("not_ready", "Check the verification form in the browser. Do not retry automatically.");
      document[submitted] = true;
      setTimeout(() => {
        if (ready()) verifyButton.click();
      }, 100);
      return { status: "scheduled", next_step: "Rediscover tools and check get_page_context for sign-in. Do not resubmit automatically." };
    }
  }];
})()
