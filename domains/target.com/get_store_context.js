[{
  kind: "page",
  match: { url_patterns: ["https://target.com/*", "https://*.target.com/*"] },
  tool: {
    name: "get_store_context",
    description: "Report the shopping context of the Target (target.com) browser session without changing anything: the selected store (id, name, ZIP), the guest location ZIP/state the site uses for shipping estimates, nearby store ids the site uses for availability, and whether the session is a guest or a signed-in account. Prices, pickup and in-store stock returned by search_products and get_product are for this store. Read-only: it never selects a store, changes the address or signs in; if the store is wrong, a person has to change it on target.com.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false, required: ["status", "session_type", "store", "location", "nearby_store_ids"],
          properties: {
            status: { const: "ok" },
            session_type: { enum: ["guest", "registered", "unknown"], description: "guest: anonymous cart tied to this browser; registered: a signed-in Target account." },
            store: { anyOf: [{
          type: "object", additionalProperties: false, required: ["store_id", "name", "postal_code"],
          properties: { store_id: { type: "string", minLength: 1 }, name: { type: ["string", "null"] }, postal_code: { type: ["string", "null"] } },
          description: "The store the browser session has selected on target.com. Prices, pickup and in-store availability are for this store; the tools never change it."
        }, { type: "null" }] },
            location: {
              type: "object", additionalProperties: false, required: ["postal_code", "state", "latitude", "longitude"],
              properties: { postal_code: { type: ["string", "null"] }, state: { type: ["string", "null"] }, latitude: { type: ["string", "null"] }, longitude: { type: ["string", "null"] } },
              description: "The approximate location target.com uses for shipping estimates."
            },
            nearby_store_ids: { type: "array", items: { type: "string" }, description: "Selected store first, then the backup stores the site checks for availability, when the page exposes them." }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
          properties: { status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "challenge", "site_error"] }, error_message: { type: "string", minLength: 1 } }
        }
      ]
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true }
  },
  execute: async (input) => {
    const ORIGIN = "https://www.target.com";
    const CHALLENGE = "Target's bot protection (PerimeterX) is blocking automated requests from this browser. A person has to complete the 'Press & hold' verification on target.com in this browser; wait a few minutes and do not retry automatically.";
    const fail = (kind, message) => ({
      status: "error",
      error_kind: kind,
      error_message: message
    });
    const validateInput = value => {
      if (value === undefined) return null;
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return fail("invalid_input", "This tool takes no input.");
      }
      if (Object.keys(value).length !== 0) {
        return fail("invalid_input", "This tool takes no input.");
      }
      return null;
    };
    const ensureSupportedPage = () => {
      const isCheckout = /^\/checkout(\/|$)|^\/co-/i.test(location.pathname);
      if (location.origin !== ORIGIN || isCheckout) {
        return fail(
          "wrong_page",
          "Open https://www.target.com/ (or any www.target.com page except checkout) in this tab, then call again. Nothing was changed."
        );
      }
      return null;
    };
    const ensureNotBlocked = () => {
      if (
        /access to this page has been denied/i.test(document.title) ||
        document.querySelector("[id^='px-captcha']")
      ) {
        return fail("challenge", CHALLENGE);
      }
      return null;
    };
    const getApiKey = () => {
      const config = window.__CONFIG__ || {};
      return typeof config.defaultServicesApiKey === "string"
        ? config.defaultServicesApiKey
        : null;
    };
    const parseCookies = () => {
      const cookies = {};
      for (const part of document.cookie.split(";")) {
        const equalsAt = part.indexOf("=");
        if (equalsAt < 1) continue;
        const name = part.slice(0, equalsAt).trim();
        let value = part.slice(equalsAt + 1).trim();
        try {
          value = decodeURIComponent(value);
        } catch {
          // Keep the raw cookie value when it is not URI-encoded.
        }
        if (!(name in cookies)) cookies[name] = value;
      }
      return cookies;
    };
    const parseFiats = cookies => {
      const fiats = {};
      for (const part of (cookies.fiatsCookie || "").split("|")) {
        const match = /^(DS[INZ])_(.*)$/.exec(part);
        if (!match) continue;
        fiats[match[1]] = match[2];
      }
      return fiats;
    };
    const readSessionType = cookies => {
      const payload = (cookies.idToken || "").split(".")[1];
      if (!payload) return "unknown";
      let tokenType = null;
      try {
        tokenType = JSON.parse(
          atob(payload.replace(/-/g, "+").replace(/_/g, "/"))
        ).sut || null;
      } catch {
        tokenType = null;
      }
      if (tokenType === "G") return "guest";
      if (tokenType === "R") return "registered";
      return "unknown";
    };
    const readLocation = cookies => {
      const parts = (cookies.GuestLocation || cookies.UserLocation || "").split("|");
      return {
        postal_code: /^\d{5}$/.test(parts[0] || "") ? parts[0] : null,
        latitude: parts[1] || null,
        longitude: parts[2] || null,
        state: parts[3] || null
      };
    };
    const readNearbyStoreIds = storeId => {
      if (!storeId) return [];
      const listed =
        ((window.__TGT_DATA__ || {}).serverLocationVariables || {}).store_ids;
      if (typeof listed !== "string") return [storeId];
      const storeIds = listed.split(",");
      if (storeIds[0] !== storeId) return [storeId];
      return storeIds.filter(id => /^\d+$/.test(id));
    };
    const readSessionContext = () => {
      const pageError = ensureSupportedPage();
      if (pageError) return { error: pageError };
      const challengeError = ensureNotBlocked();
      if (challengeError) return { error: challengeError };

      const apiKey = getApiKey();
      if (!apiKey) {
        return {
          error: fail(
            "site_error",
            "This Target page has not loaded its API configuration; wait for it to finish loading and call again. Nothing was changed."
          )
        };
      }

      const cookies = parseCookies();
      const visitorId = cookies.visitorId || "";
      if (!visitorId) {
        return {
          error: fail(
            "site_error",
            "The Target session has no visitor id yet; load target.com normally and call again. Nothing was changed."
          )
        };
      }

      const fiats = parseFiats(cookies);
      const storeId = /^\d+$/.test(fiats.DSI || "") ? fiats.DSI : null;

      return {
        key: apiKey,
        visitorId,
        sessionType: readSessionType(cookies),
        store: storeId
          ? {
              store_id: storeId,
              name: fiats.DSN || null,
              postal_code: fiats.DSZ || null
            }
          : null,
        location: readLocation(cookies),
        nearby: readNearbyStoreIds(storeId)
      };
    };

    const inputError = validateInput(input);
    if (inputError) return inputError;

    try {
      const context = readSessionContext();
      if (context.error) return context.error;
      return {
        status: "ok",
        session_type: context.sessionType,
        store: context.store,
        location: context.location,
        nearby_store_ids: context.nearby
      };
    } catch (error) {
      return fail(
        "site_error",
        "Request failed: " +
          (error && error.message ? error.message : String(error)) +
          ""
      );
    }
  }
}]
