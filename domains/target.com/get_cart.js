[{
  kind: "page",
  match: { url_patterns: ["https://target.com/*", "https://*.target.com/*"] },
  tool: {
    name: "get_cart",
    description: "Read the Target (target.com) shopping cart of this browser session: every line with its cart_item_id, tcin, title, quantity, unit price in cents, fulfillment (SHIP or PICKUP and the store), stock status and per-item purchase limit, plus the site's product subtotal and estimated total. Works for a guest cart or a signed-in account's cart; saved-for-later items are not included. Use it before and after changing the cart, and pass a cart_item_id to update_cart_item or remove_cart_item. Read-only; never opens checkout.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false, required: ["status", "session_type", "cart_id", "items_quantity", "lines", "product_total_cents", "estimated_total_cents"],
          properties: {
            status: { const: "ok" }, session_type: { enum: ["guest", "registered", "unknown"] },
            cart_id: { type: ["string", "null"], description: "Null when this session has never had a cart." },
            items_quantity: { type: "integer", minimum: 0, description: "Total units across all lines." },
            lines: { type: "array", items: {
              type: "object", additionalProperties: false,
              required: ["cart_item_id", "tcin", "title", "quantity", "unit_price_cents", "list_price_cents", "fulfillment", "availability_status", "max_purchase_quantity"],
              properties: {
                cart_item_id: { type: "string", minLength: 1, description: "Pass to update_cart_item or remove_cart_item." },
                tcin: { type: "string" }, title: { type: ["string", "null"] }, quantity: { type: "integer", minimum: 1 },
                unit_price_cents: { type: ["integer", "null"], description: "Current price per unit in US cents." },
                list_price_cents: { type: ["integer", "null"], description: "The site's list (pre-discount) price in US cents, when it gives one." },
                fulfillment: {
                  type: "object", additionalProperties: false, required: ["type", "ship_method", "location_id", "location_name"],
                  properties: { type: { type: ["string", "null"], description: "SHIP, PICKUP or another site value." }, ship_method: { type: ["string", "null"] }, location_id: { type: ["string", "null"] }, location_name: { type: ["string", "null"] } }
                },
                availability_status: { type: ["string", "null"] }, max_purchase_quantity: { type: ["integer", "null"] }
              }
            } },
            product_total_cents: { type: ["integer", "null"] },
            estimated_total_cents: { type: ["integer", "null"], description: "The site's estimate including shipping and tax for its default location; the real total is only known at checkout." }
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
    const CARTS = "https://carts.target.com/web_checkouts/v1/";
    const CART_FIELDS = "field_groups=CART%2CCART_ITEMS%2CSUMMARY";
    const CHALLENGE = "Target's bot protection (PerimeterX) is blocking automated requests from this browser. A person has to complete the 'Press & hold' verification on target.com in this browser; wait a few minutes and do not retry automatically.";
    const fail = (kind, message) => ({
      status: "error",
      error_kind: kind,
      error_message: message
    });
    const cents = value =>
      typeof value === "number" && isFinite(value)
        ? Math.round(value * 100)
        : null;
    const decode = text =>
      typeof text !== "string"
        ? null
        : text
            .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
            .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
              String.fromCharCode(parseInt(n, 16))
            )
            .replace(/&quot;/g, "\"")
            .replace(/&apos;/g, "'")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&reg;/g, "\u00ae")
            .replace(/&trade;/g, "\u2122")
            .replace(/&nbsp;/g, " ")
            .replace(/&ndash;/g, "–")
            .replace(/&mdash;/g, "—")
            .replace(/&amp;/g, "&")
            .replace(/\s+/g, " ")
            .trim();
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
    const readSessionContext = () => {
      const pageError = ensureSupportedPage();
      if (pageError) return { error: pageError };
      const challengeError = ensureNotBlocked();
      if (challengeError) return { error: challengeError };

      const config = window.__CONFIG__ || {};
      const apiKey =
        typeof config.defaultServicesApiKey === "string"
          ? config.defaultServicesApiKey
          : null;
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

      return {
        key: apiKey,
        visitorId,
        sessionType: readSessionType(cookies)
      };
    };
    const call = async (url, method, body) => {
      const headers = { accept: "application/json" };
      if (body !== undefined) headers["content-type"] = "application/json";
      if (url.indexOf("https://carts.target.com/") === 0) {
        headers["x-application-name"] = "web";
      }
      const response = await fetch(url, {
        method: method || "GET",
        credentials: "include",
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const text = await response.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      return {
        status: response.status,
        json,
        challenge:
          json === null &&
          /access to this page has been denied|perimeterx|px-captcha/i.test(text)
      };
    };
    const blocked = result =>
      result.challenge ||
      result.status === 435 ||
      result.status === 429 ||
      (result.status === 403 && !result.json);
    const siteMessage = json => {
      if (!json || typeof json !== "object") return null;
      const messages = []
        .concat(json.errors || [], json.alerts || [])
        .map(entry =>
          entry &&
          (entry.message ||
            entry.alert_message ||
            entry.code ||
            entry.alert_code)
        )
        .filter(message => typeof message === "string");
      if (messages.length) return messages.join("; ").slice(0, 300);
      return typeof json.message === "string"
        ? json.message.slice(0, 300)
        : null;
    };
    const formatHttpError = result => {
      const message = siteMessage(result.json);
      return (
        "Target's cart service answered HTTP " +
        result.status +
        (message ? ": " + message : "") +
        ". Nothing was changed."
      );
    };
    const toLine = item => {
      const fulfillment = item.fulfillment || {};
      const attributes = item.item_attributes || {};
      return {
        cart_item_id: String(item.cart_item_id),
        tcin: String(item.tcin),
        title: decode(attributes.description) || null,
        quantity: item.quantity,
        unit_price_cents: cents(item.current_price ?? item.unit_price),
        list_price_cents: cents(item.list_price) || null,
        fulfillment: {
          type: fulfillment.type || null,
          ship_method: fulfillment.ship_method || null,
          location_id: fulfillment.location_id
            ? String(fulfillment.location_id)
            : null,
          location_name: fulfillment.location_name || null
        },
        availability_status:
          (item.inventory_info || {}).availability_status || null,
        max_purchase_quantity: Number.isInteger(attributes.max_purchase_quantity)
          ? attributes.max_purchase_quantity
          : null
      };
    };
    const parseCart = json => {
      const items = Array.isArray(json.cart_items) ? json.cart_items : [];
      return {
        id: json.cart_id ? String(json.cart_id) : null,
        lines: items
          .filter(
            item =>
              item &&
              item.cart_item_id &&
              item.tcin &&
              Number.isInteger(item.quantity) &&
              item.quantity > 0
          )
          .map(toLine),
        summary: json.summary || null
      };
    };
    const emptyCart = () => ({ id: null, lines: [], summary: null });
    const readCart = async context => {
      const url =
        CARTS +
        "cart?cart_type=REGULAR&" +
        CART_FIELDS +
        "&key=" +
        encodeURIComponent(context.key);
      const result = await call(url);
      if (blocked(result)) return { error: fail("challenge", CHALLENGE) };
      if (result.status === 204) return { cart: emptyCart() };
      if (result.status === 404 && !siteMessage(result.json)) {
        return { cart: emptyCart() };
      }
      if (result.status !== 200 || !result.json) {
        return {
          error: fail("site_error", formatHttpError(result))
        };
      }
      return { cart: parseCart(result.json) };
    };
    const countUnits = cart =>
      cart.lines.reduce((sum, line) => sum + line.quantity, 0);

    const inputError = validateInput(input);
    if (inputError) return inputError;

    try {
      const context = readSessionContext();
      if (context.error) return context.error;

      const current = await readCart(context);
      if (current.error) return current.error;

      const summary = current.cart.summary || {};
      const hasLines = current.cart.lines.length > 0;
      return {
        status: "ok",
        session_type: context.sessionType,
        cart_id: current.cart.id,
        items_quantity: countUnits(current.cart),
        lines: current.cart.lines,
        product_total_cents: hasLines ? cents(summary.total_product_amount) : 0,
        estimated_total_cents: hasLines ? cents(summary.grand_total) : 0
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
