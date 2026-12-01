[{
  kind: "page",
  match: { url_patterns: ["https://target.com/*", "https://*.target.com/*"] },
  tool: {
    name: "search_products",
    description: "Search the Target (target.com) catalog by keyword and return one page of results in the site's own order, optionally sorted the way the site's Sort menu does: relevance (default), featured, price_low_to_high, price_high_to_low, highest_rated (the site's 'Guest rating' sort, which ranks by average stars and can put an item with a single 5-star review first; rating_count is returned so you can judge), bestselling ('Best selling') or newest. Each result has a tcin (Target's item id), title, brand, price in cents, rating average and count, and a sponsored flag: paid placements are part of the site's grid, so the first result may be sponsored; pass exclude_sponsored to drop them. Keywords alone do not filter: to restrict results to a size, color, brand, material and so on, call once with include_facets true, then call again with the chosen option ids in facet_ids (the site's own filters). Prices are for the store the session has selected (see get_store_context). Use get_product with a tcin for variants and availability, and add_to_cart to buy. Read-only; works as a guest.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["query"],
      properties: {
        query: { type: "string", minLength: 1, maxLength: 200, description: "Keywords as a shopper would type them, e.g. 'queen microfiber sheet set gray'." },
        sort_by: { enum: ["relevance", "featured", "price_low_to_high", "price_high_to_low", "highest_rated", "bestselling", "newest"], default: "relevance", description: "Sort order; these are the only orders target.com offers." },
        page: { type: "integer", minimum: 1, maximum: 20, default: 1, description: "Results page (24 items per site page)." },
        limit: { type: "integer", minimum: 1, maximum: 24, default: 12, description: "Maximum products to return from that page." },
        exclude_sponsored: { type: "boolean", default: false, description: "Drop sponsored placements from the returned list." },
        facet_ids: { type: "array", maxItems: 8, uniqueItems: true, items: { type: "string", pattern: "^[a-z0-9]{3,16}$" }, description: "Filter option ids from a previous include_facets response, e.g. a bed size and a color; results must match all of them." },
        include_facets: { type: "boolean", default: false, description: "Also return the site's filter groups (size, color, brand, price range, rating...) with option ids for facet_ids." }
      }
    },
    outputSchema: {
      type: "object",
      oneOf: [
        {
          type: "object", additionalProperties: false, required: ["status", "query", "sort_by", "page", "total_results", "total_pages", "store", "facet_ids", "facets", "products"],
          properties: {
            status: { const: "ok" }, query: { type: "string" }, sort_by: { type: "string" }, page: { type: "integer", minimum: 1 },
            facets: {
              type: ["array", "null"], description: "Filter groups for this query when include_facets is true, otherwise null.",
              items: {
                type: "object", additionalProperties: false, required: ["name", "options"],
                properties: {
                  name: { type: "string" },
                  options: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "name"], properties: { id: { type: "string" }, name: { type: "string" } } } }
                }
              }
            },
            facet_ids: { type: "array", items: { type: "string" }, description: "Filters applied to these results." },
            total_results: { type: ["integer", "null"], description: "Matches reported by the site across all pages." },
            total_pages: { type: ["integer", "null"] },
            store: {
          type: "object", additionalProperties: false, required: ["store_id", "name", "postal_code"],
          properties: { store_id: { type: "string", minLength: 1 }, name: { type: ["string", "null"] }, postal_code: { type: ["string", "null"] } },
          description: "The store the browser session has selected on target.com. Prices, pickup and in-store availability are for this store; the tools never change it."
        },
            products: {
              type: "array", minItems: 1,
              items: {
                type: "object", additionalProperties: false,
                required: ["rank", "site_position", "tcin", "parent_tcin", "title", "brand", "url", "image_url", "price_cents", "price_text", "price_type", "regular_price_cents", "rating_average", "rating_count", "sponsored", "has_variations", "variation_themes", "is_marketplace"],
                properties: {
                  rank: { type: "integer", minimum: 1, description: "Position in the returned list." },
                  site_position: { type: "integer", minimum: 1, description: "Position in the site's full result order, counting sponsored placements and earlier pages." },
                  tcin: { type: "string", pattern: "^[0-9]+$", description: "Target item id; pass it to get_product or add_to_cart. For items with variations this is the variation the site shows." },
                  parent_tcin: { type: ["string", "null"], description: "The item family id when the product has variations (color, size...)." },
                  title: { type: "string" }, brand: { type: ["string", "null"] }, url: { type: ["string", "null"] }, image_url: { type: ["string", "null"] },
                  price_cents: { type: ["integer", "null"], description: "Current price in US cents; the lowest price when the site shows a range." },
                  price_text: { type: ["string", "null"], description: "The site's price wording, e.g. '$24.99' or '$19.99 - $29.99'." },
                  price_type: { type: ["string", "null"], description: "reg, sale or clearance as the site labels it." },
                  regular_price_cents: { type: ["integer", "null"] },
                  rating_average: { type: ["number", "null"] }, rating_count: { type: ["integer", "null"] },
                  sponsored: { type: "boolean", description: "True for paid placements." },
                  has_variations: { type: "boolean" }, variation_themes: { type: "array", items: { type: "string" } },
                  is_marketplace: { type: "boolean", description: "Sold by a third-party Target Plus partner." }
                }
              }
            }
          }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "query", "sort_by", "page", "total_results", "store", "facet_ids"],
          properties: { status: { const: "no_results" }, query: { type: "string" }, sort_by: { type: "string" }, page: { type: "integer" }, total_results: { type: ["integer", "null"] }, store: {
          type: "object", additionalProperties: false, required: ["store_id", "name", "postal_code"],
          properties: { store_id: { type: "string", minLength: 1 }, name: { type: ["string", "null"] }, postal_code: { type: ["string", "null"] } },
          description: "The store the browser session has selected on target.com. Prices, pickup and in-store availability are for this store; the tools never change it."
        }, facet_ids: { type: "array", items: { type: "string" } } }
        },
        {
          type: "object", additionalProperties: false, required: ["status", "error_kind", "error_message"],
          properties: { status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "no_store", "challenge", "site_error"] }, error_message: { type: "string", minLength: 1 } }
        }
      ]
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true }
  },
  execute: async (input) => {
    const ORIGIN = "https://www.target.com";
    const REDSKY = "https://redsky.target.com/redsky_aggregations/v1/web/";
    const CHALLENGE = "Target's bot protection (PerimeterX) is blocking automated requests from this browser. A person has to complete the 'Press & hold' verification on target.com in this browser; wait a few minutes and do not retry automatically.";
    const SORTS = {
      relevance: "relevance",
      featured: "Featured",
      price_low_to_high: "PriceLow",
      price_high_to_low: "PriceHigh",
      highest_rated: "RatingHigh",
      bestselling: "bestselling",
      newest: "newest"
    };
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
            "Provide query and optionally sort_by, page, limit, exclude_sponsored, facet_ids and include_facets."
          )
        };
      }
      const names = Object.keys(value);
      const allowed = [
        "query",
        "sort_by",
        "page",
        "limit",
        "exclude_sponsored",
        "facet_ids",
        "include_facets"
      ];
      if (names.some(name => !allowed.includes(name))) {
        return {
          error: fail(
            "invalid_input",
            "Provide query and optionally sort_by, page, limit, exclude_sponsored, facet_ids and include_facets."
          )
        };
      }

      const query =
        typeof value.query === "string"
          ? value.query.replace(/\s+/g, " ").trim()
          : "";
      const sortBy = value.sort_by === undefined ? "relevance" : value.sort_by;
      const page = value.page === undefined ? 1 : value.page;
      const limit = value.limit === undefined ? 12 : value.limit;
      const excludeSponsored =
        value.exclude_sponsored === undefined ? false : value.exclude_sponsored;
      const facetIds = value.facet_ids === undefined ? [] : value.facet_ids;
      const includeFacets =
        value.include_facets === undefined ? false : value.include_facets;

      if (!query || query.length > 200) {
        return {
          error: fail("invalid_input", "query must be 1 to 200 characters.")
        };
      }
      if (
        typeof sortBy !== "string" ||
        !Object.prototype.hasOwnProperty.call(SORTS, sortBy)
      ) {
        return {
          error: fail(
            "invalid_input",
            "sort_by must be one of " + Object.keys(SORTS).join(", ") + "."
          )
        };
      }
      if (!Number.isInteger(page) || page < 1 || page > 20) {
        return {
          error: fail("invalid_input", "page must be an integer from 1 to 20.")
        };
      }
      if (!Number.isInteger(limit) || limit < 1 || limit > 24) {
        return {
          error: fail("invalid_input", "limit must be an integer from 1 to 24.")
        };
      }
      if (typeof excludeSponsored !== "boolean") {
        return {
          error: fail(
            "invalid_input",
            "exclude_sponsored must be true or false."
          )
        };
      }
      if (
        !Array.isArray(facetIds) ||
        facetIds.length > 8 ||
        facetIds.some(
          id => typeof id !== "string" || !/^[a-z0-9]{3,16}$/.test(id)
        ) ||
        new Set(facetIds).size !== facetIds.length
      ) {
        return {
          error: fail(
            "invalid_input",
            "facet_ids must be up to 8 distinct option ids from an include_facets response."
          )
        };
      }
      if (typeof includeFacets !== "boolean") {
        return {
          error: fail(
            "invalid_input",
            "include_facets must be true or false."
          )
        };
      }

      return {
        query,
        sortBy,
        page,
        limit,
        excludeSponsored,
        facetIds,
        includeFacets
      };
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
    const readPostalCode = cookies => {
      const parts = (cookies.GuestLocation || cookies.UserLocation || "").split("|");
      return /^\d{5}$/.test(parts[0] || "") ? parts[0] : null;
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
      const fiats = parseFiats(cookies);
      const storeId = /^\d+$/.test(fiats.DSI || "") ? fiats.DSI : null;
      if (!storeId) {
        return {
          error: fail(
            "no_store",
            "No Target store is selected in this browser session. Choose a store on target.com yourself; these tools never change the store or address."
          )
        };
      }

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
        nearby: readNearbyStoreIds(storeId),
        store: {
          store_id: storeId,
          name: fiats.DSN || null,
          postal_code: fiats.DSZ || null
        },
        postalCode: readPostalCode(cookies)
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
    const searchParams = ({ context, query, sortBy, page, facetIds }) => ({
      key: context.key,
      channel: "WEB",
      count: 24,
      default_purchasability_filter: "true",
      include_sponsored: "true",
      keyword: query,
      offset: (page - 1) * 24,
      page: "/s/" + query,
      platform: "desktop",
      pricing_store_id: context.store.store_id,
      store_ids: context.nearby.join(","),
      scheduled_delivery_store_id: context.store.store_id,
      visitor_id: context.visitorId,
      zip: context.postalCode || context.store.postal_code,
      sort_by: SORTS[sortBy],
      faceted_value: facetIds.join("Z")
    });
    const priceFields = price => {
      const priceText =
        typeof price.formatted_current_price === "string"
          ? price.formatted_current_price
          : null;
      const firstAmount = priceText
        ? /\$([\d,]+(?:\.\d{1,2})?)/.exec(priceText)
        : null;
      return {
        price_cents:
          cents(price.current_retail ?? price.current_retail_min) ??
          (firstAmount
            ? Math.round(Number(firstAmount[1].replace(/,/g, "")) * 100)
            : null),
        price_text: priceText,
        price_type: price.formatted_current_price_type || null,
        regular_price_cents: cents(price.reg_retail ?? price.reg_retail_min)
      };
    };
    const variationThemes = product =>
      ((product.variation_summary || {}).themes || [])
        .map(theme => theme && theme.name)
        .filter(name => typeof name === "string");
    const productResult = (product, index, offset, returnedCount) => {
      if (!product || !/^\d+$/.test(String(product.tcin || "")) || !product.item) {
        return null;
      }
      const item = product.item;
      const price = priceFields(product.price || {});
      const rating =
        ((product.ratings_and_reviews ||
          (product.parent || {}).ratings_and_reviews || {}).statistics || {})
          .rating || {};
      const themes = variationThemes(product);
      const enrichment = item.enrichment || {};
      return {
        rank: returnedCount + 1,
        site_position: offset + index + 1,
        tcin: String(product.tcin),
        parent_tcin:
          product.parent && product.parent.tcin
            ? String(product.parent.tcin)
            : null,
        title: decode((item.product_description || {}).title) || "Untitled item",
        brand: decode((item.primary_brand || {}).name) || null,
        url: enrichment.buy_url || null,
        image_url: ((enrichment.image_info || {}).primary_image || {}).url || null,
        price_cents: price.price_cents,
        price_text: price.price_text,
        price_type: price.price_type,
        regular_price_cents: price.regular_price_cents,
        rating_average: typeof rating.average === "number" ? rating.average : null,
        rating_count: Number.isInteger(rating.count) ? rating.count : null,
        sponsored: !!product.is_sponsored_sku,
        has_variations: !!product.parent || themes.length > 0,
        variation_themes: themes,
        is_marketplace: !!(item.fulfillment || {}).is_marketplace
      };
    };
    const productsFrom = (search, offset, limit, excludeSponsored) => {
      const products = [];
      const list = Array.isArray(search.products) ? search.products : [];
      list.forEach((product, index) => {
        const result = productResult(product, index, offset, products.length);
        if (!result) return;
        if (result.sponsored && excludeSponsored) return;
        if (products.length >= limit) return;
        products.push(result);
      });
      return products;
    };
    const facetsFrom = search =>
      ((search.search_response || {}).facet_list || [])
        .filter(
          facet =>
            facet &&
            typeof facet.display_name === "string" &&
            Array.isArray(facet.options)
        )
        .map(facet => ({
          name: decode(facet.display_name),
          options: facet.options
            .filter(option => option && typeof option.id === "string")
            .slice(0, 40)
            .map(option => ({
              id: option.id,
              name: decode(option.display_name || option.value || option.id)
            }))
        }));

    const parsed = validateInput(input);
    if (parsed.error) return parsed.error;

    try {
      const context = readSessionContext();
      if (context.error) return context.error;

      const offset = (parsed.page - 1) * 24;
      const result = await redsky(
        "plp_search_v2",
        searchParams({
          context,
          query: parsed.query,
          sortBy: parsed.sortBy,
          page: parsed.page,
          facetIds: parsed.facetIds
        })
      );
      if (result.error) return result.error;

      const search = result.json && result.json.data && result.json.data.search;
      if (result.status === 404 || (result.status < 300 && !search)) {
        return {
          status: "no_results",
          query: parsed.query,
          sort_by: parsed.sortBy,
          page: parsed.page,
          total_results: 0,
          store: context.store,
          facet_ids: parsed.facetIds
        };
      }
      if (result.status === 400 && parsed.facetIds.length) {
        return fail(
          "invalid_input",
          "Target rejected the search; check that every facet_ids value came from include_facets for this query."
        );
      }
      if (result.status >= 300 || !search) {
        return fail(
          "site_error",
          "Target search answered HTTP " +
            result.status +
            (siteMessage(result.json) ? ": " + siteMessage(result.json) : "") +
            "."
        );
      }

      const metadata = (search.search_response || {}).metadata || {};
      const totalResults = Number.isInteger(metadata.total_results)
        ? metadata.total_results
        : null;
      const products = productsFrom(
        search,
        offset,
        parsed.limit,
        parsed.excludeSponsored
      );
      if (!products.length) {
        return {
          status: "no_results",
          query: parsed.query,
          sort_by: parsed.sortBy,
          page: parsed.page,
          total_results: totalResults,
          store: context.store,
          facet_ids: parsed.facetIds
        };
      }

      return {
        status: "ok",
        query: parsed.query,
        sort_by: parsed.sortBy,
        page: parsed.page,
        total_results: totalResults,
        total_pages: Number.isInteger(metadata.total_pages)
          ? metadata.total_pages
          : null,
        store: context.store,
        facet_ids: parsed.facetIds,
        facets: parsed.includeFacets ? facetsFrom(search) : null,
        products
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
