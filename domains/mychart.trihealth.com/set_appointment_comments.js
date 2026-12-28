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
      "https://mychart.trihealth.com/MyChart/Scheduling",
      "https://mychart.trihealth.com/MyChart/Scheduling?*",
      "https://mychart.trihealth.com/MyChart/Scheduling/",
      "https://mychart.trihealth.com/MyChart/Scheduling/?*"
    ] },
    tool: {
      name: "set_appointment_comments",
      description: "Fill the blank required visit comment on the current review page. Does not submit, overwrite text or change preferences. Call preview_appointment before and after filling.",
      inputSchema: object({ comments: { type: "string", minLength: 1, maxLength: 500 } }),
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
      if (!valid("comments") || input.comments.length > 500) return invalid();
      // @xwebmcp-inline lib/mychart-scheduling.js
      const error = requirePage("/mychart/scheduling", "#scheduling-workflow");
      if (error) return error;
      const enabled = node => node && !node.disabled && node.getAttribute("aria-disabled") !== "true";
      const stepNow = () => {
        if (first(".LandingPageReact .ProviderList")) return "provider";
        if (first(".summaryActive .summaryRFV")) return "visit_type";
        if (first(".summaryActive .summaryLocation")) return "location";
        if (first(".summaryActive .summaryTime")) return "time";
        if (first(".summaryActive .summaryConfirmation")) return "review";
        return "other";
      };
      const step = stepNow();
      const selection = () => all(".summaryInfo.summaryComplete").map(node => ({
        label: text(node, ".summarySpan .subtle"), value: text(node, ".selectedItem")
      }));
      const unavailable = () => fail("not_ready", "Check get_scheduling_context for the active step. Wait for loading or handle unsupported questions in MyChart.");
      const stale = tool => fail("stale_reference", `The choice changed. Call ${tool} and use a fresh reference.`);
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-hold.js
      // Only the selection that opened this review can be scheduled. Never persist a hold across documents.
      const holdKey = Symbol.for("xwebmcp.mychart.appointmentHold");
      const hold = document[holdKey];
      // @xwebmcp-end
      // @xwebmcp-inline lib/mychart-appointment.js
      const panel = first("div.confirmationstep");
      if (step !== "review" || !panel || !hold || hold.panel !== panel || hold.attempted) {
        return fail("not_ready", "No active selection from select_slot. If a booking may have been submitted, check Visits before proceeding.");
      }
      const comments = first(".commentssection textarea", panel);
      const schedule = first("a.schedule.completeworkflow", panel);
      const appointment = () => {
        const row = icon => {
          const item = first(`.summaryComplete .summary${icon}`)?.closest(".summaryComplete");
          return item ? text(item, ".selectedItem") : "";
        };
        return {
          provider: row("Provider").split("\n")[0], visit_type: row("RFV"), location: row("Location").split("\n")[0],
          date: text(panel, ".apptDate"), time: row("Time"), timing: text(panel, ".apptTime"),
          details: text(panel, ".apptDetails"), cost: text(panel, ".apptDetails p"),
          instructions: all(".instructionContent", panel).map(node => text(node)),
          hold_notice: text(panel, ".step-header .subtlecolor"),
          comment_prompt: text(panel, ".schedulingReason legend"), comments: comments?.value || ""
        };
      };
      const matchesHold = data => data.provider === hold.slot.provider && data.location === hold.slot.location &&
        data.date === hold.slot.date && data.time === `${hold.slot.date} ${hold.slot.time}` &&
        data.visit_type === hold.visitType && data.timing.includes(`Starts at ${hold.slot.time}`);
      // @xwebmcp-end
      if (!matchesHold(appointment()) || Date.now() >= hold.expires || !enabled(comments) || comments.value || comments.readOnly) return unavailable();
      hold.review = null;
      comments.focus();
      comments.value = input.comments;
      comments.dispatchEvent(new Event("input", { bubbles: true }));
      comments.dispatchEvent(new Event("change", { bubbles: true }));
      comments.blur();
      if (!comments.isConnected || comments.value !== input.comments) return unavailable();
      return { status: "ok", next_step: "Call preview_appointment again to check the exact comment and booking details." };
    }
  }];
})()
