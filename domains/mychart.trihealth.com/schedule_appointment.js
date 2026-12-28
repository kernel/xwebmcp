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
      name: "schedule_appointment",
      description: "Schedule one press of Schedule it for an explicitly approved preview_appointment. Check upcoming visits for duplicates first. Requires the current review_ref and confirm_booking: true. No consent or retries. Verify a new matching appointment in Visits after submission; the acknowledgment does not confirm a booking.",
      inputSchema: object({ review_ref: string, confirm_booking: { const: true } }),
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
          typeof input.review_ref !== "string" || !input.review_ref.trim() || input.confirm_booking !== true) return invalid();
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
      // @xwebmcp-inline lib/mychart-booking.js
      const bookingReady = data => {
        if (location.href !== hold.url || !matchesHold(data) || document[holdKey] !== hold || stepNow() !== "review" || !panel.isConnected ||
            !first('a.header_logo_link[href*="/Home"]') || first('[role="dialog"], [role="alertdialog"], dialog[open]')) return false;
        if (!data.hold_notice.includes("reserved for you until") || !data.visit_type || !data.details || Date.now() >= hold.expires) return false;
        const buttons = all("a.schedule.completeworkflow", panel);
        if (buttons.length !== 1 || buttons[0] !== schedule || !enabled(schedule) || text(schedule) !== "Schedule it") return false;
        const fields = all("input, select, textarea", panel);
        if (!comments || !comments.isConnected || !fields.includes(comments) || comments.readOnly || !data.comments.trim() || data.comments.length > 500 ||
            comments.getAttribute("data-invalid") === "true" || !enabled(comments)) return false;
        // The only optional input observed on this form is the unchecked favorite preference.
        return fields.every(field => field === comments || (field.matches('input.prettycheck[type="checkbox"]') && !field.checked && !field.required)) &&
          !first('[aria-invalid="true"], [role="alert"], .validationmessage', panel);
      };
      // @xwebmcp-end
      const review = hold.review;
      const unchanged = () => {
        const data = appointment();
        return review && review.schedule === schedule && review.comments === comments &&
          bookingReady(data) && JSON.stringify(data) === review.content;
      };
      if (!review || review.ref !== input.review_ref || !unchanged()) return stale("preview_appointment");
      hold.attempted = true;
      setTimeout(() => {
        if (hold.review === review && unchanged()) schedule.click();
      }, 100);
      return {
        status: "scheduled", outcome: "unknown",
        next_step: "Rediscover tools, check the site's result, then verify the matching upcoming visit via list_appointments. Never retry an uncertain booking."
      };
    }
  }];
})()
