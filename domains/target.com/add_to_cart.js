[{
  kind: "page",
  match: { url_patterns: ["https://target.com/*", "https://*.target.com/*"] },
  tool: {
    name: "add_to_cart",
    description: "Add an orderable Target (target.com) item to this browser session's cart by tcin, for shipping (default) or for order pickup at the store the session has already selected. Before writing it checks that the tcin exists, is one orderable variation (not an item family), is available for the chosen method, and that the cart would stay within the item's purchase limit; nothing is added otherwise. Calling it twice adds twice. Works as a guest (the cart belongs to this browser) or signed in. It never changes the store, address or account, and never opens checkout or pays; undo with remove_cart_item or update_cart_item using the returned cart_item_id.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["tcin"],
      properties: {
        tcin: { type: "string", pattern: "^[0-9]{5,12}$", description: "Orderable item id from search_products or get_product (a variant tcin, not an item family)." },
        quantity: { type: "integer", minimum: 1, maximum: 10, default: 1, description: "Units to add." },
        fulfillment: { enum: ["ship", "pickup"], default: "ship", description: "ship: standard shipping; pickup: order pickup at the session's selected store (get_store_context). Use get_product's add_to_cart_fulfillments to choose." }
      }
    },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false,
          required: ["status", "cart_id", "cart_item_id", "tcin", "title", "fulfillment", "store_id", "previous_quantity", "quantity", "unit_price_cents", "items_quantity"],
          properties: {
            status: { const: "ok" }, cart_id: { type: "string", minLength: 1 },
            cart_item_id: { type: "string", minLength: 1, description: "The cart line; pass it to remove_cart_item to undo." },
            tcin: { type: "string" }, title: { type: ["string", "null"] }, fulfillment: { enum: ["ship", "pickup"] },
            store_id: { type: ["string", "null"], description: "Pickup store, or null for shipping." },
            previous_quantity: { type: "integer", minimum: 0, description: "Units of this item with this fulfillment in the cart before the call." },
            quantity: { type: "integer", minimum: 1, description: "Units on the line after the call, as confirmed by the site." },
            unit_price_cents: { type: ["integer", "null"] }, items_quantity: { type: "integer", minimum: 1, description: "Total units in the cart after the call." }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
          properties: { status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "not_found", "variant_required", "unavailable", "quantity_limit", "no_store", "challenge", "site_error"] }, error_message: { type: "string", minLength: 1 } }
        }
      ]
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false }
  },
  execute: async (input) => {
    const ORIGIN = "https://www.target.com";
    const REDSKY = "https://redsky.target.com/redsky_aggregations/v1/web/";
    const CARTS = "https://carts.target.com/web_checkouts/v1/";
    const CART_FIELDS = "field_groups=CART%2CCART_ITEMS%2CSUMMARY";
    const CHALLENGE = "Target's bot protection (PerimeterX) is blocking automated requests from this browser. A person has to complete the 'Press & hold' verification on target.com in this browser; wait a few minutes and do not retry automatically.";
    const AVAILABLE = /^(IN_STOCK|LIMITED_STOCK|PRE_ORDER_SELLABLE)$/;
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
        return {
          error: fail(
            "invalid_input",
            "Provide tcin and optionally quantity and fulfillment."
          )
        };
      }
      const names = Object.keys(value);
      if (names.some(name => !["tcin", "quantity", "fulfillment"].includes(name))) {
        return {
          error: fail(
            "invalid_input",
            "Provide tcin and optionally quantity and fulfillment."
          )
        };
      }
      const tcin = typeof value.tcin === "string" ? value.tcin.trim() : "";
      const quantity = value.quantity === undefined ? 1 : value.quantity;
      const fulfillment = value.fulfillment === undefined ? "ship" : value.fulfillment;
      if (!/^[0-9]{5,12}$/.test(tcin)) {
        return { error: fail("invalid_input", "tcin must be 5 to 12 digits.") };
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        return {
          error: fail("invalid_input", "quantity must be an integer from 1 to 10.")
        };
      }
      if (fulfillment !== "ship" && fulfillment !== "pickup") {
        return {
          error: fail("invalid_input", "fulfillment must be ship or pickup.")
        };
      }
      return { tcin, quantity, fulfillment };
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
    const parseFiats = cookies => {
      const fiats = {};
      for (const part of (cookies.fiatsCookie || "").split("|")) {
        const match = /^(DS[INZ])_(.*)$/.exec(part);
        if (!match) continue;
        fiats[match[1]] = match[2];
      }
      return fiats;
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
    const readSessionContext = requireStore => {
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

      const fiats = parseFiats(cookies);
      const storeId = /^\d+$/.test(fiats.DSI || "") ? fiats.DSI : null;
      if (requireStore && !storeId) {
        return {
          error: fail(
            "no_store",
            "No Target store is selected in this browser session. Choose a store on target.com yourself; these tools never change the store or address."
          )
        };
      }

      return {
        key: apiKey,
        visitorId,
        nearby: readNearbyStoreIds(storeId),
        store: storeId
          ? {
              store_id: storeId,
              name: fiats.DSN || null,
              postal_code: fiats.DSZ || null
            }
          : null,
        location: readLocation(cookies)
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
    const redsky = async (path, params) => {
      const url = new URL(REDSKY + path);
      for (const [name, value] of Object.entries(params)) {
        if (value === null || value === undefined || value === "") continue;
        url.searchParams.set(name, String(value));
      }
      const result = await call(url.toString());
      if (blocked(result)) return { error: fail("challenge", CHALLENGE) };
      return result;
    };
    const formatServiceError = (label, result) => {
      const message = siteMessage(result.json);
      return (
        "Target's " +
        label +
        " service answered HTTP " +
        result.status +
        (message ? ": " + message : "") +
        "."
      );
    };
    const statusOrNull = value =>
      typeof value === "string" ? value : null;
    const isAvailable = value => AVAILABLE.test(value || "");
    const baseShippingService = services => {
      const list = Array.isArray(services) ? services : [];
      return list.find(service => service && service.is_base_shipping_method) ||
        list[0] ||
        {};
    };
    const aisleText = position => {
      if (!position || position.aisle === undefined) return null;
      return String(position.aisle) + (position.block ? position.block : "");
    };
    const availabilityParams = (context, tcin) => ({
      key: context.key,
      channel: "WEB",
      tcin,
      store_id: context.store.store_id,
      zip: context.location.postal_code || context.store.postal_code,
      state: context.location.state,
      latitude: context.location.latitude,
      longitude: context.location.longitude,
      scheduled_delivery_store_id: context.store.store_id,
      required_store_id: context.store.store_id,
      paid_membership: "false",
      base_membership: "false",
      card_membership: "false",
      visitor_id: context.visitorId
    });
    const productParams = (context, tcin) => ({
      key: context.key,
      channel: "WEB",
      tcin,
      is_bot: "false",
      store_id: context.store.store_id,
      pricing_store_id: context.store.store_id,
      has_pricing_store_id: "true",
      has_financing_options: "true",
      include_obsolete: "true",
      visitor_id: context.visitorId,
      skip_personalized: "true",
      skip_variation_hierarchy: "false",
      page: "/p/A-" + tcin,
      zip: context.location.postal_code || context.store.postal_code,
      state: context.location.state,
      latitude: context.location.latitude,
      longitude: context.location.longitude
    });
    const collectLeaves = hierarchy => {
      const leaves = [];
      const walk = (nodes, attributes) => {
        for (const node of Array.isArray(nodes) ? nodes : []) {
          if (!node || typeof node.name !== "string") continue;
          const nextAttributes = Object.assign({}, attributes, {
            [node.name]: String(node.value)
          });
          if (node.tcin) {
            leaves.push({
              tcin: String(node.tcin),
              attributes: nextAttributes,
              url: node.buy_url || null,
              availability: node.availability || node.fulfillment || {}
            });
          }
          walk(node.variation_hierarchy, nextAttributes);
        }
      };
      walk(hierarchy, {});
      return leaves;
    };
    const priceOf = entry => {
      const price = (entry && entry.price) || {};
      const text =
        typeof price.formatted_current_price === "string"
          ? price.formatted_current_price
          : null;
      const firstAmount = text
        ? /\$([\d,]+(?:\.\d{1,2})?)/.exec(text)
        : null;
      const parsedCurrent = firstAmount
        ? Math.round(Number(firstAmount[1].replace(/,/g, "")) * 100)
        : null;
      return {
        current_cents:
          cents(price.current_retail ?? price.current_retail_min) ??
          parsedCurrent,
        regular_cents: cents(price.reg_retail ?? price.reg_retail_min),
        text,
        type: price.formatted_current_price_type || null,
        is_range: !!text && text.indexOf("-") !== -1
      };
    };
    const purchaseLimitOf = fulfillment =>
      fulfillment && Number.isInteger(fulfillment.purchase_limit)
        ? fulfillment.purchase_limit
        : null;
    const buildThemes = variants => {
      const themes = [];
      for (const variant of variants) {
        for (const [name, value] of Object.entries(variant.attributes)) {
          let theme = themes.find(entry => entry.name === name);
          if (!theme) {
            theme = { name, values: [] };
            themes.push(theme);
          }
          if (!theme.values.includes(value)) theme.values.push(value);
        }
      }
      return themes;
    };
    const highlightsFrom = (familyItem, selectedItem) => {
      const familyBullets = (familyItem.product_description || {}).soft_bullets || {};
      const selectedBullets =
        (selectedItem.product_description || {}).soft_bullets || {};
      const bulletList = familyBullets.bullets || selectedBullets.bullets;
      const bullets = Array.isArray(bulletList) ? bulletList : [];
      return bullets
        .filter(bullet => typeof bullet === "string")
        .slice(0, 6)
        .map(bullet => decode(bullet.replace(/<[^>]+>/g, "")).slice(0, 300));
    };
    const fulfillmentFor = async (context, tcin) => {
      const result = await redsky(
        "product_fulfillment_v1",
        availabilityParams(context, tcin)
      );
      if (result.error) return result;

      const product = result.json && result.json.data && result.json.data.product;
      const fulfillment = product && product.fulfillment;
      if (result.status === 404) {
        return {
          error: fail("not_found", "Target has no item with tcin " + tcin + ".")
        };
      }
      if (result.status >= 300 || !fulfillment) {
        return {
          error: fail(
            "site_error",
            formatServiceError("availability", result)
          )
        };
      }

      const storeOption =
        (fulfillment.store_options || []).find(
          option => String(option.location_id) === context.store.store_id
        ) || {};
      const shippingOptions = fulfillment.shipping_options || {};
      const baseShipping = baseShippingService(shippingOptions.services);
      const storePosition = ((product.store_positions || [])[0]) || null;

      return {
        fulfillment: {
          store: context.store,
          sold_out: !!fulfillment.sold_out,
          shipping: {
            status: statusOrNull(shippingOptions.availability_status),
            available: isAvailable(shippingOptions.availability_status),
            min_delivery_date: baseShipping.min_delivery_date || null,
            max_delivery_date: baseShipping.max_delivery_date || null
          },
          pickup: {
            status: statusOrNull(
              (storeOption.order_pickup || {}).availability_status
            ),
            available: isAvailable(
              (storeOption.order_pickup || {}).availability_status
            ),
            pickup_date: (storeOption.order_pickup || {}).pickup_date || null
          },
          in_store: {
            status: statusOrNull(
              (storeOption.in_store_only || {}).availability_status
            ),
            available: isAvailable(
              (storeOption.in_store_only || {}).availability_status
            ),
            aisle: aisleText(storePosition)
          },
          same_day_delivery: {
            status: statusOrNull(
              (fulfillment.scheduled_delivery || {}).availability_status
            ),
            available: isAvailable(
              (fulfillment.scheduled_delivery || {}).availability_status
            )
          }
        }
      };
    };
    const productFor = async (context, tcin) => {
      const result = await redsky("pdp_client_v1", productParams(context, tcin));
      if (result.error) return result;

      const product = result.json && result.json.data && result.json.data.product;
      if (result.status === 404 || (result.status < 300 && !product)) {
        return {
          error: fail("not_found", "Target has no item with tcin " + tcin + ".")
        };
      }
      if (result.status >= 300 || !product) {
        return {
          error: fail("site_error", formatServiceError("product", result))
        };
      }

      const children = Array.isArray(product.children) ? product.children : [];
      const leaves = collectLeaves(product.variation_hierarchy);
      const isParent =
        String(product.tcin) === tcin &&
        (children.length > 0 || leaves.length > 0);
      const selected =
        String(product.tcin) === tcin
          ? product
          : children.find(child => child && String(child.tcin) === tcin);
      if (!selected) {
        return {
          error: fail(
            "not_found",
            "Target returned item " +
              product.tcin +
              " for tcin " +
              tcin +
              " but not that variation."
          )
        };
      }

      const selectedItem = selected.item || {};
      const familyItem = product.item || {};
      const variants = leaves.map(leaf => {
        const child =
          children.find(entry => entry && String(entry.tcin) === leaf.tcin) || {};
        const availability = leaf.availability;
        return {
          tcin: leaf.tcin,
          attributes: leaf.attributes,
          price_cents: priceOf(child).current_cents,
          orderable:
            !availability.is_sold_out &&
            !!(
              availability.is_shipping_available ||
              availability.is_primary_store_available ||
              availability.is_backup_store_available ||
              availability.is_scheduled_delivery_available
            )
        };
      });
      const selectedLeaf = leaves.find(leaf => leaf.tcin === tcin);
      const rating =
        ((product.ratings_and_reviews || {}).statistics || {}).rating || {};

      return {
        product: {
          tcin,
          parent_tcin:
            String(product.tcin) !== tcin || isParent
              ? String(product.tcin)
              : null,
          is_variation_parent: isParent,
          title:
            decode((selectedItem.product_description || {}).title) ||
            decode((familyItem.product_description || {}).title) ||
            "Untitled item",
          brand:
            decode((selectedItem.primary_brand || familyItem.primary_brand || {}).name) ||
            null,
          url:
            (selectedItem.enrichment || {}).buy_url ||
            (familyItem.enrichment || {}).buy_url ||
            null,
          image_url:
            (((selectedItem.enrichment || familyItem.enrichment || {}).image_info || {})
              .primary_image || {}).url || null,
          price: priceOf(selected),
          rating_average:
            typeof rating.average === "number" ? rating.average : null,
          rating_count: Number.isInteger(rating.count) ? rating.count : null,
          purchase_limit:
            purchaseLimitOf(selectedItem.fulfillment) ??
            purchaseLimitOf(familyItem.fulfillment),
          is_marketplace:
            !!((selectedItem.fulfillment || familyItem.fulfillment || {})
              .is_marketplace),
          highlights: highlightsFrom(familyItem, selectedItem),
          selected_variation: (selectedLeaf || {}).attributes || {},
          variation_themes: buildThemes(variants),
          variants
        }
      };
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
          error: fail(
            "site_error",
            "Target's cart service answered HTTP " +
              result.status +
              (siteMessage(result.json)
                ? ": " + siteMessage(result.json)
                : "") +
              ". Nothing was changed."
          )
        };
      }
      return { cart: parseCart(result.json) };
    };
    const cartUnits = cart =>
      cart.lines.reduce((sum, line) => sum + line.quantity, 0);
    const addBody = (tcin, quantity, method, storeId) => {
      const body = {
        cart_item: { item_channel_id: "10", tcin, quantity },
        cart_type: "REGULAR",
        channel_id: "10",
        shopping_context: "DIGITAL"
      };
      if (method === "pickup") {
        body.fulfillment = {
          type: "PICKUP",
          location_id: Number(storeId),
          ship_method: "STORE_PICKUP"
        };
      }
      return body;
    };
    const matchesLine = (line, tcin, method, storeId) =>
      line.tcin === tcin &&
      (method === "ship"
        ? line.fulfillment.type === "SHIP"
        : line.fulfillment.type === "PICKUP" &&
          line.fulfillment.location_id === storeId);
    const linesForMethod = (cart, tcin, method, storeId) =>
      cart.lines.filter(line => matchesLine(line, tcin, method, storeId));
    const quantitySum = lines =>
      lines.reduce((sum, line) => sum + line.quantity, 0);
    const pickChangedLine = (lines, existing) =>
      lines.find(
        line =>
          !existing.some(
            current =>
              current.cart_item_id === line.cart_item_id &&
              current.quantity === line.quantity
          )
      ) || lines[0];

    const parsed = validateInput(input);
    if (parsed.error) return parsed.error;

    try {
      const context = readSessionContext(true);
      if (context.error) return context.error;

      const found = await productFor(context, parsed.tcin);
      if (found.error) return found.error;
      const product = found.product;

      if (product.is_variation_parent) {
        const sample = product.variants
          .filter(variant => variant.orderable)
          .slice(0, 5)
          .map(
            variant =>
              variant.tcin +
              " (" +
              Object.values(variant.attributes).join(", ") +
              ")"
          )
          .join("; ");
        return fail(
          "variant_required",
          parsed.tcin +
            " is an item family; choose one variation tcin with get_product" +
            (sample ? ", e.g. " + sample : "") +
            ". Nothing was added."
        );
      }

      const fulfillmentResult = await fulfillmentFor(context, parsed.tcin);
      if (fulfillmentResult.error) return fulfillmentResult.error;

      const methodOption =
        parsed.fulfillment === "ship"
          ? fulfillmentResult.fulfillment.shipping
          : fulfillmentResult.fulfillment.pickup;
      if (fulfillmentResult.fulfillment.sold_out || !methodOption.available) {
        return fail(
          "unavailable",
          product.title +
            " is not available for " +
            (parsed.fulfillment === "ship"
              ? "shipping"
              : "pickup at store " + context.store.store_id) +
            " (site status " +
            (methodOption.status || "unknown") +
            "). Nothing was added."
        );
      }

      const before = await readCart(context);
      if (before.error) return before.error;

      const existing = linesForMethod(
        before.cart,
        parsed.tcin,
        parsed.fulfillment,
        context.store.store_id
      );
      const previousQuantity = quantitySum(existing);
      const totalInCart = quantitySum(
        before.cart.lines.filter(line => line.tcin === parsed.tcin)
      );
      if (
        product.purchase_limit !== null &&
        totalInCart + parsed.quantity > product.purchase_limit
      ) {
        return fail(
          "quantity_limit",
          "Target allows at most " +
            product.purchase_limit +
            " of " +
            product.title +
            " per order and the cart already holds " +
            totalInCart +
            ". Nothing was added."
        );
      }

      const addResult = await call(
        CARTS +
          "cart_items?" +
          CART_FIELDS +
          "&key=" +
          encodeURIComponent(context.key),
        "POST",
        addBody(
          parsed.tcin,
          parsed.quantity,
          parsed.fulfillment,
          context.store.store_id
        )
      );
      if (blocked(addResult)) {
        return fail(
          "challenge",
          CHALLENGE +
            " The add may not have been applied; read the cart with get_cart before trying again."
        );
      }
      if (addResult.status >= 400) {
        return fail(
          addResult.status === 400 || addResult.status === 422
            ? "unavailable"
            : "site_error",
          "Target refused the add (HTTP " +
            addResult.status +
            (siteMessage(addResult.json)
              ? ": " + siteMessage(addResult.json)
              : "") +
            "). Read the cart with get_cart before retrying."
        );
      }

      let after =
        addResult.json && Array.isArray(addResult.json.cart_items)
          ? parseCart(addResult.json)
          : null;
      if (
        !after ||
        !after.lines.some(line =>
          matchesLine(
            line,
            parsed.tcin,
            parsed.fulfillment,
            context.store.store_id
          )
        )
      ) {
        const reread = await readCart(context);
        if (reread.error) return reread.error;
        after = reread.cart;
      }

      const matchingLines = linesForMethod(
        after,
        parsed.tcin,
        parsed.fulfillment,
        context.store.store_id
      );
      const totalQuantity = quantitySum(matchingLines);
      if (totalQuantity !== previousQuantity + parsed.quantity) {
        return fail(
          "site_error",
          "Target accepted the request but the cart shows " +
            totalQuantity +
            " of " +
            product.title +
            " for " +
            parsed.fulfillment +
            " instead of " +
            (previousQuantity + parsed.quantity) +
            ". Inspect the cart with get_cart before retrying."
        );
      }

      const targetLine = pickChangedLine(matchingLines, existing);
      return {
        status: "ok",
        cart_id: after.id || before.cart.id || "unknown",
        cart_item_id: targetLine.cart_item_id,
        tcin: parsed.tcin,
        title: targetLine.title || product.title,
        fulfillment: parsed.fulfillment,
        store_id:
          parsed.fulfillment === "pickup" ? context.store.store_id : null,
        previous_quantity: previousQuantity,
        quantity: targetLine.quantity,
        unit_price_cents: targetLine.unit_price_cents,
        items_quantity: cartUnits(after)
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
