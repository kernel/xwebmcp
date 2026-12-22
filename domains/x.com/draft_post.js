[{
  kind: "page",
  match: { url_patterns: ["https://x.com/*"] },
  tool: {
    name: "draft_post",
    description: "Open X's own composer in this tab with the text filled in, as a post or, with reply_to_url, a reply. It never publishes: the user reviews the text and presses Post. The tab leaves its current page just after this returns, so the result only says that opening was scheduled; check the page afterwards. Signed out, X asks for sign-in first. X applies its own length limit; character_count is Unicode code points.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["text"],
      properties: {
        text: { type: "string", minLength: 1, maxLength: 4000 },
        reply_to_url: { type: "string", maxLength: 100, pattern: "^https://x\\.com/[A-Za-z0-9_]{1,15}/status/[1-9][0-9]{0,24}$" }
      }
    },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false,
          required: ["status", "action", "text", "reply_to_url", "character_count", "compose_url", "next_step"],
          properties: {
            status: { const: "navigation_scheduled" },
            action: { enum: ["post", "reply"] },
            text: { type: "string", minLength: 1, maxLength: 4000 },
            reply_to_url: { type: ["string", "null"], maxLength: 100 },
            character_count: { type: "integer", minimum: 1, maximum: 4000 },
            compose_url: { type: "string", maxLength: 9000 },
            next_step: { type: "string", maxLength: 240 }
          }
        },
        {
          type: "object", additionalProperties: false,
          required: ["status", "error_kind", "error_message"],
          properties: {
            status: { const: "error" },
            error_kind: { enum: ["invalid_input", "canceled"] },
            error_message: { type: "string", maxLength: 240 }
          }
        }
      ]
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  execute: async (input, { signal } = {}) => {
    const fail = (error_kind, error_message) => ({ status: "error", error_kind, error_message });
    const { text, reply_to_url = null, ...unknown } = input ?? {};
    if (typeof text !== "string" || !text.trim() || text.length > 4000 || !text.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text) || Object.keys(unknown).length) return fail("invalid_input", "Provide nonempty text up to 4000 characters and optionally reply_to_url; no other fields are accepted.");
    const reply = reply_to_url === null ? null : /^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}\/status\/([1-9][0-9]{0,24})$/.exec(reply_to_url);
    if (reply_to_url !== null && !reply) return fail("invalid_input", "reply_to_url must be https://x.com/<handle>/status/<id> without a query or fragment.");
    if (signal?.aborted) return fail("canceled", "Canceled. The composer was not opened.");
    const compose_url = `https://x.com/intent/post?text=${encodeURIComponent(text)}${reply ? "&in_reply_to=" + reply[1] : ""}`;
    // X answers 503 to very long links; 9,031 characters still opened.
    if (compose_url.length > 9000) return fail("invalid_input", "This text is too long to pass to X's composer in a link. Shorten it or paste it into the composer.");
    // Navigate only after this result is delivered, because the page and this function end with it.
    setTimeout(() => location.assign(compose_url), 100);
    return {
      status: "navigation_scheduled", action: reply ? "reply" : "post", text, reply_to_url, character_count: [...text].length, compose_url,
      next_step: "Look at the tab. X shows its composer with this text, or its sign-in page when signed out. Nothing is posted until the user presses Post."
    };
  }
}]
