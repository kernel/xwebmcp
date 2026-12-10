[{
  kind: "page",
  match: { url_patterns: ["https://target.com/*", "https://*.target.com/*"] },
  tool: {
    name: "remove_cart_item",
    description: "Remove one line from this browser session's Target (target.com) cart, identified by the cart_item_id from get_cart or add_to_cart, and confirm it is gone. Returns what was removed (tcin, quantity, fulfillment) so it can be re-added. Only remove lines you added yourself unless the user asked otherwise; other lines are never touched. Never opens checkout.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["cart_item_id"],
      properties: { cart_item_id: { type: "string", pattern: "^[A-Za-z0-9-]{8,64}$", description: "The cart line to remove." } }
    },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false, required: ["status", "cart_id", "removed", "items_quantity"],
          properties: {
            status: { const: "ok" }, cart_id: { type: "string" },
            removed: {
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
            },
            items_quantity: { type: "integer", minimum: 0, description: "Total units left in the cart." }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
          properties: { status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "not_found", "challenge", "site_error"] }, error_message: { type: "string", minLength: 1 } }
        }
      ]
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }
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
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return { error: fail("invalid_input", "Provide cart_item_id only.") };
      }
      const names = Object.keys(value);
      if (names.some(name => name !== "cart_item_id")) {
        return { error: fail("invalid_input", "Provide cart_item_id only.") };
      }
      const cartItemId =
        typeof value.cart_item_id === "string" ? value.cart_item_id.trim() : "";
      if (!/^[A-Za-z0-9-]{8,64}$/.test(cartItemId)) {
        return {
          error: fail(
            "invalid_input",
            "cart_item_id must be the id returned by get_cart or add_to_cart."
          )
        };
      }
      return { cartItemId };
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

      return { key: apiKey };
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
    const formatCartHttpError = result => {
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
        return { error: fail("site_error", formatCartHttpError(result)) };
      }
      return { cart: parseCart(result.json) };
    };
    const countUnits = cart =>
      cart.lines.reduce((sum, line) => sum + line.quantity, 0);
    const findLine = (cart, cartItemId) =>
      cart.lines.find(line => line.cart_item_id === cartItemId) || null;
    const deleteUrl = (context, cartItemId) =>
      CARTS +
      "cart_items/" +
      encodeURIComponent(cartItemId) +
      "?cart_type=REGULAR&" +
      CART_FIELDS +
      "&key=" +
      encodeURIComponent(context.key);
    const removeRemoteLine = async (context, cartItemId) => {
      const result = await call(deleteUrl(context, cartItemId), "DELETE");
      if (blocked(result)) {
        return {
          error: fail(
            "challenge",
            CHALLENGE +
              " The removal may not have been applied; read the cart with get_cart before trying again."
          )
        };
      }
      if (result.status >= 400 && result.status !== 404) {
        return {
          error: fail(
            "site_error",
            "Target refused the removal (HTTP " +
              result.status +
              (siteMessage(result.json) ? ": " + siteMessage(result.json) : "") +
              "). Read the cart with get_cart before retrying."
          )
        };
      }
      return {
        cart: result.json && result.json.cart_id ? parseCart(result.json) : null
      };
    };
    const verifyRemoval = async (context, cartItemId, removeResult) => {
      let cart = removeResult.cart;
      if (!cart) {
        const reread = await readCart(context);
        if (reread.error) return reread;
        cart = reread.cart;
      }
      if (findLine(cart, cartItemId)) {
        return {
          error: fail(
            "site_error",
            "Target accepted the request but line " +
              cartItemId +
              " is still in the cart. Inspect the cart with get_cart before retrying."
          )
        };
      }
      return { cart };
    };

    const parsed = validateInput(input);
    if (parsed.error) return parsed.error;

    try {
      const context = readSessionContext();
      if (context.error) return context.error;

      const before = await readCart(context);
      if (before.error) return before.error;

      const current = findLine(before.cart, parsed.cartItemId);
      if (!current) {
        return fail(
          "not_found",
          "The cart has no line " +
            parsed.cartItemId +
            "; read it with get_cart. Nothing was changed."
        );
      }

      const removeResult = await removeRemoteLine(context, parsed.cartItemId);
      if (removeResult.error) return removeResult.error;

      const verified = await verifyRemoval(
        context,
        parsed.cartItemId,
        removeResult
      );
      if (verified.error) return verified.error;

      return {
        status: "ok",
        cart_id: verified.cart.id || before.cart.id || "unknown",
        removed: current,
        items_quantity: countUnits(verified.cart)
      };
    } catch (error) {
      return fail(
        "site_error",
        "Request failed: " +
          (error && error.message ? error.message : String(error)) +
          ". Read the cart with get_cart before retrying."
      );
    }
  }
}]
