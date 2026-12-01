[{
  kind: "page",
  match: { url_patterns: ["https://target.com/*", "https://*.target.com/*"] },
  tool: {
    name: "get_product",
    description: "Get one Target (target.com) item by tcin (from search_products): title, brand, price in cents, rating, purchase limit, its variations (color, size... each with its own tcin, price and whether it can be ordered; up to 100, narrow large families with variant_filter) and, for an orderable item, availability at the session's selected store and for shipping: shipping status and delivery dates, order-pickup status at the store, in-store stock and aisle, and same-day delivery status. add_to_cart_fulfillments lists the methods add_to_cart can use right now. When the tcin is an item family (is_variation_parent true), pick a variant tcin before adding to cart. Read-only; works as a guest.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["tcin"],
      properties: {
        tcin: { type: "string", pattern: "^[0-9]{5,12}$", description: "Target item id, e.g. from search_products or a target.com/p/.../A-<tcin> URL." },
        variant_filter: { type: "object", maxProperties: 4, additionalProperties: { type: "string", minLength: 1, maxLength: 60 }, description: "Only list variations whose attributes contain these values (case-insensitive substring), e.g. {\"Size\": \"Queen\", \"Color\": \"gray\"}. Theme names come from variation_themes." }
      }
    },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false,
          required: ["status", "tcin", "parent_tcin", "is_variation_parent", "title", "brand", "url", "image_url", "price", "rating_average", "rating_count", "purchase_limit", "is_marketplace", "highlights", "selected_variation", "variation_themes", "variants", "variants_total", "variants_truncated", "fulfillment", "add_to_cart_fulfillments"],
          properties: {
            status: { const: "ok" }, tcin: { type: "string" }, parent_tcin: { type: ["string", "null"] },
            is_variation_parent: { type: "boolean", description: "True when the tcin names a family of variations rather than one orderable item." },
            title: { type: "string" }, brand: { type: ["string", "null"] }, url: { type: ["string", "null"] }, image_url: { type: ["string", "null"] },
            price: {
              type: "object", additionalProperties: false, required: ["current_cents", "regular_cents", "text", "type", "is_range"],
              properties: { current_cents: { type: ["integer", "null"] }, regular_cents: { type: ["integer", "null"] }, text: { type: ["string", "null"] }, type: { type: ["string", "null"] }, is_range: { type: "boolean" } }
            },
            rating_average: { type: ["number", "null"] }, rating_count: { type: ["integer", "null"] },
            purchase_limit: { type: ["integer", "null"], description: "Most units one order may contain." },
            is_marketplace: { type: "boolean" }, highlights: { type: "array", items: { type: "string" } },
            selected_variation: { type: "object", additionalProperties: { type: "string" }, description: "Variation values of this tcin, e.g. {color: 'white', size: 'queen'}." },
            variation_themes: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "values"], properties: { name: { type: "string" }, values: { type: "array", items: { type: "string" } } } } },
            variants: {
              type: "array",
              items: {
                type: "object", additionalProperties: false, required: ["tcin", "attributes", "price_cents", "orderable"],
                properties: {
                  tcin: { type: "string" }, attributes: { type: "object", additionalProperties: { type: "string" } },
                  price_cents: { type: ["integer", "null"] }, orderable: { type: "boolean", description: "The site reports it can be shipped or picked up somewhere nearby." }
                }
              }
            },
            variants_total: { type: "integer", minimum: 0, description: "Variations in the family before variant_filter." },
            variants_truncated: { type: "boolean", description: "True when more than 100 variations matched; narrow with variant_filter." },
            fulfillment: {
              anyOf: [{ type: "null" }, {
                type: "object", additionalProperties: false, required: ["store", "sold_out", "shipping", "pickup", "in_store", "same_day_delivery"],
                properties: {
                  store: {
          type: "object", additionalProperties: false, required: ["store_id", "name", "postal_code"],
          properties: { store_id: { type: "string", minLength: 1 }, name: { type: ["string", "null"] }, postal_code: { type: ["string", "null"] } },
          description: "The store the browser session has selected on target.com. Prices, pickup and in-store availability are for this store; the tools never change it."
        }, sold_out: { type: "boolean" },
                  shipping: { type: "object", additionalProperties: false, required: ["status", "available", "min_delivery_date", "max_delivery_date"], properties: { status: { type: ["string", "null"] }, available: { type: "boolean" }, min_delivery_date: { type: ["string", "null"] }, max_delivery_date: { type: ["string", "null"] } } },
                  pickup: { type: "object", additionalProperties: false, required: ["status", "available", "pickup_date"], properties: { status: { type: ["string", "null"] }, available: { type: "boolean" }, pickup_date: { type: ["string", "null"] } }, description: "Order pickup at the selected store." },
                  in_store: { type: "object", additionalProperties: false, required: ["status", "available", "aisle"], properties: { status: { type: ["string", "null"] }, available: { type: "boolean" }, aisle: { type: ["string", "null"] } } },
                  same_day_delivery: { type: "object", additionalProperties: false, required: ["status", "available"], properties: { status: { type: ["string", "null"] }, available: { type: "boolean" } } }
                }
              }],
              description: "Null for an item family; availability belongs to its variants."
            },
            add_to_cart_fulfillments: { type: "array", items: { enum: ["ship", "pickup"] }, description: "Values add_to_cart accepts for this tcin right now." }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
          properties: { status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "not_found", "no_store", "challenge", "site_error"] }, error_message: { type: "string", minLength: 1 } }
        }
      ]
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true }
  },
  execute: async (input) => {
    const ORIGIN = "https://www.target.com";
    const REDSKY = "https://redsky.target.com/redsky_aggregations/v1/web/";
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
            "Provide tcin and optionally variant_filter."
          )
        };
      }
      const names = Object.keys(value);
      if (names.some(name => !["tcin", "variant_filter"].includes(name))) {
        return {
          error: fail(
            "invalid_input",
            "Provide tcin and optionally variant_filter."
          )
        };
      }
      const tcin = typeof value.tcin === "string" ? value.tcin.trim() : "";
      if (!/^[0-9]{5,12}$/.test(tcin)) {
        return { error: fail("invalid_input", "tcin must be 5 to 12 digits.") };
      }
      const variantFilter =
        value.variant_filter === undefined ? {} : value.variant_filter;
      const filterValues = Object.values(variantFilter || {});
      const invalidFilter =
        !variantFilter ||
        typeof variantFilter !== "object" ||
        Array.isArray(variantFilter) ||
        Object.keys(variantFilter).length > 4 ||
        filterValues.some(
          entry => typeof entry !== "string" || !entry.trim() || entry.length > 60
        );
      if (invalidFilter) {
        return {
          error: fail(
            "invalid_input",
            "variant_filter must map up to 4 variation theme names to non-empty text."
          )
        };
      }
      return { tcin, variantFilter };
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
        sessionType: readSessionType(cookies),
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
    const matchesVariantFilter = (attributes, wanted) =>
      wanted.every(([name, value]) =>
        Object.entries(attributes).some(
          ([attributeName, attributeValue]) =>
            attributeName.toLowerCase() === name &&
            attributeValue.toLowerCase().indexOf(value) !== -1
        )
      );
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
      const rating =
        ((product.ratings_and_reviews || {}).statistics || {}).rating || {};
      const selectedLeaf = leaves.find(leaf => leaf.tcin === tcin);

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
    const addToCartFulfillments = fulfillment => {
      const options = [];
      if (fulfillment && !fulfillment.sold_out && fulfillment.shipping.available) {
        options.push("ship");
      }
      if (fulfillment && !fulfillment.sold_out && fulfillment.pickup.available) {
        options.push("pickup");
      }
      return options;
    };

    const parsed = validateInput(input);
    if (parsed.error) return parsed.error;

    try {
      const context = readSessionContext(true);
      if (context.error) return context.error;

      const found = await productFor(context, parsed.tcin);
      if (found.error) return found.error;

      const product = found.product;
      const wanted = Object.entries(parsed.variantFilter).map(
        ([name, value]) => [name.trim().toLowerCase(), value.trim().toLowerCase()]
      );
      const matching = product.variants.filter(variant =>
        matchesVariantFilter(variant.attributes, wanted)
      );
      const variantsTotal = product.variants.length;
      product.variants = matching.slice(0, 100);
      product.variants_total = variantsTotal;
      product.variants_truncated = matching.length > 100;

      let fulfillment = null;
      if (!product.is_variation_parent) {
        const fulfillmentResult = await fulfillmentFor(context, parsed.tcin);
        if (fulfillmentResult.error) return fulfillmentResult.error;
        fulfillment = fulfillmentResult.fulfillment;
      }

      return Object.assign({ status: "ok" }, product, {
        fulfillment,
        add_to_cart_fulfillments: addToCartFulfillments(fulfillment)
      });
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
