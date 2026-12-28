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
      "https://mychart.trihealth.com/MyChart/Authentication/Login",
      "https://mychart.trihealth.com/MyChart/Authentication/Login?*",
      "https://mychart.trihealth.com/MyChart/Authentication/Login/",
      "https://mychart.trihealth.com/MyChart/Authentication/Login/?*",
      "https://mychart.trihealth.com/mychart/Authentication/Login",
      "https://mychart.trihealth.com/mychart/Authentication/Login?*",
      "https://mychart.trihealth.com/mychart/Authentication/Login/",
      "https://mychart.trihealth.com/mychart/Authentication/Login/?*"
    ] },
    tool: {
      name: "login",
      description: "Schedule a single click on the active MyChart login step after secure vault fill. Fill #loginForm #Login first, call login, then check get_page_context before filling #loginForm #Password and calling login again. No credentials in inputs. Never retry an uncertain submission. Check get_page_context for email verification steps.",
      inputSchema: object({}),
      outputSchema: result({
        status: { const: "scheduled" },
        step: { enum: ["username", "password"] }, next_step: string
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
      if (!valid()) return invalid();
      // @xwebmcp-inline lib/mychart-login.js
      const submit = first("#loginForm #submit");
      const username = first("#loginForm #Login");
      const password = first("#loginForm #Password");
      const stage = submit?.value === "Continue" && username && !password ? "username" :
        submit?.value === "Log in" && username && password ? "password" : null;
      // @xwebmcp-end
      if (path !== "/mychart/authentication/login" || signedIn) return fail("wrong_page", "Check get_page_context before signing in.");
      if (blocked || !stage || submit.disabled || submit.form?.method !== "post" ||
          new URL(submit.form.action).origin !== location.origin) return pending();
      if (!username.value || (stage === "password" && !password.value)) {
        return fail("not_ready", `Securely fill the ${stage} field before calling login.`);
      }
      const label = submit.value;
      setTimeout(() => {
        if (submit.isConnected && visible(submit) && submit.value === label && !submit.disabled &&
            new URL(submit.form.action).origin === location.origin) submit.click();
      }, 100);
      return { status: "scheduled", step: stage, next_step: "Rediscover tools and check get_page_context. Do not retry automatically." };
    }
  }];
})()
