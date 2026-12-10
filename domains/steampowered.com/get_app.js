(() => {
  const ACTIONS = {
    type: "array",
    items: {
      type: "object", additionalProperties: false,
      required: ["tool", "enabled", "registered", "changes_page", "input", "note"],
      properties: {
        tool: { type: "string" },
        enabled: { type: "boolean", description: "The page offers this action now." },
        registered: { type: ["boolean", "null"], description: "Whether the tool is registered on this page; null when the page's tool registry could not be read." },
        changes_page: { type: "boolean" },
        input: { type: ["object", "null"], description: "A valid input for this exact state; null when the action is not available or needs a value the page does not suggest (see note)." },
        note: { type: "string" }
      }
    }
  };
  const REGISTERED = { type: "object", additionalProperties: false, required: ["known", "names"], properties: { known: { type: "boolean" }, names: { type: "array", items: { type: "string" } } } };
  return [{
    kind: "page",
    match: { url_patterns: ["https://store.steampowered.com/*"] },
    tool: {
      name: "get_app",
      description: "Read a Steam Store app page: the one open in this tab (pass {}), or any app by id or store URL (pass app) from any store page without leaving it, read from that page's markup as the store serves it to this browser. Returns, as the page shows it: the app's name, release date, developers, publishers and genres; every purchase option in the Buy area (the game itself, editions and bundles) with its title, shown price, original price and discount; the store currency; and the review summaries Steam shows next to the header, such as Recent Reviews and All or English Reviews, each with its summary (\"Very Positive\"), percent positive and review count. Read-only: never clicks, scrolls, opens a bundle or changes the review language. Prices are the store's prices for this browser's region, before tax, and are not a quote for checkout. An age-gated app returns status age_check: Steam wants a birth date entered in its own form first, which this tool does not do. An app Steam shows only to signed-in accounts (adult-only content) returns sign_in_required. An unknown app id returns not_found. Without app on a page that is not an app page it returns wrong_page with the actions available there.",
      inputSchema: {
        type: "object", additionalProperties: false,
        properties: { app: { type: "string", minLength: 1, maxLength: 300, description: "An app id such as '413150' or a store.steampowered.com/app/<id>/ URL, to read that app's page from any store page without leaving it. Omit to read the app page open in this tab." } }
      },
      outputSchema: {
        type: "object",
        oneOf: [
          {
            type: "object", additionalProperties: false,
            required: ["status", "message", "app", "currency", "purchase_options", "reviews", "registered_tools", "available_actions", "next_steps"],
            properties: {
              status: { const: "ok" },
              message: { type: "string" },
              app: {
                type: "object", additionalProperties: false,
                required: ["app_id", "name", "url", "release_date", "coming_soon", "developers", "publishers", "genres"],
                properties: {
                  app_id: { type: "string", pattern: "^[0-9]+$" },
                  name: { type: "string", minLength: 1, maxLength: 300 },
                  url: { type: "string", description: "The store's canonical URL for this app." },
                  release_date: { type: ["string", "null"], description: "As the page shows it, for example 'Feb 26, 2016' or 'Coming soon'." },
                  coming_soon: { type: "boolean", description: "The page says the app is not released yet." },
                  developers: { type: "array", items: { type: "string" } },
                  publishers: { type: "array", items: { type: "string" } },
                  genres: { type: "array", items: { type: "string" } }
                }
              },
              currency: { type: ["string", "null"], description: "ISO currency of the shown prices, from the page's offer data; null when the page has none." },
              purchase_options: {
                type: "array", maxItems: 30,
                description: "The Buy area's options in page order. Empty when the page offers none (unreleased, delisted or region-locked).",
                items: {
                  type: "object", additionalProperties: false,
                  required: ["title", "kind", "package_id", "bundle_id", "price_text", "price", "original_price", "discount_percent", "button", "promotion"],
                  properties: {
                    title: { type: "string", description: "The option's heading, for example 'Buy Stardew Valley'." },
                    kind: { enum: ["package", "bundle", "other"], description: "package: a single purchasable package (the game or an edition); bundle: a set of products; other: free-to-play and similar entries." },
                    package_id: { type: ["string", "null"] },
                    bundle_id: { type: ["string", "null"] },
                    price_text: { type: ["string", "null"], description: "The price as shown, for example '$14.99' or 'Free To Play'." },
                    price: { type: ["number", "null"], description: "price_text as a number in the store currency; null when it is not an amount." },
                    original_price: { type: ["number", "null"], description: "The struck-through price when discounted." },
                    discount_percent: { type: ["integer", "null"] },
                    button: { type: ["string", "null"], description: "The option's button label, such as 'Add to Cart' or 'Bundle info'. This tool never presses it." },
                    promotion: { type: ["string", "null"], description: "Sale text shown with the option, for example when the discount ends." }
                  }
                }
              },
              reviews: {
                type: "array", maxItems: 4,
                description: "The review summaries shown in the page header, in page order.",
                items: {
                  type: "object", additionalProperties: false,
                  required: ["label", "summary", "percent_positive", "review_count", "description"],
                  properties: {
                    label: { type: "string", description: "For example 'Recent Reviews', 'All Reviews' or 'English Reviews'." },
                    summary: { type: ["string", "null"], description: "For example 'Overwhelmingly Positive' or 'No user reviews'." },
                    percent_positive: { type: ["integer", "null"] },
                    review_count: { type: ["integer", "null"] },
                    description: { type: ["string", "null"] }
                  }
                }
              },
              registered_tools: REGISTERED,
              available_actions: ACTIONS,
              next_steps: { type: "array", items: { type: "string" } }
            }
          },
          {
            type: "object", additionalProperties: false,
            required: ["status", "message", "page_type", "app_id", "registered_tools", "available_actions", "next_steps"],
            properties: {
              status: { enum: ["age_check", "sign_in_required", "wrong_page", "not_ready", "not_found", "invalid_input"] },
              message: { type: "string" },
              page_type: { enum: ["app", "age_check", "search", "home", "other"] },
              app_id: { type: ["string", "null"] },
              registered_tools: REGISTERED,
              available_actions: ACTIONS,
              next_steps: { type: "array", items: { type: "string" } }
            }
          }
        ]
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
    },
    execute: async (input = {}) => {
      // @xwebmcp-inline lib/steam-store.js
      // Steam Store page model shared by the steampowered.com tools: which store page this is, the shown prices and
      // review summaries, the header search box, and the actions the caller can take next. Reading never clicks anything.
      const STEAM_ORIGIN = "https://store.steampowered.com";
      const STEAM_TOOLS = ["get_app", "get_search_results", "search_store"];
      const steamText = (node, max = 300) => {
        const value = (node?.textContent ?? "").replace(/\s+/g, " ").trim();
        return value ? value.slice(0, max) : null;
      };
      // A shown price without the "Your Price:" label Steam puts inside discounted bundle prices.
      const steamPriceText = node => {
        if (!node) return null;
        const parts = [...node.childNodes]
          .filter(child => !(child.nodeType === 1 && child.matches(".your_price_label")))
          .map(child => child.textContent);
        const value = parts.join(" ").replace(/\s+/g, " ").trim();
        return value || null;
      };
      const steamVisible = node => {
        if (!node) return false;
        return typeof node.checkVisibility === "function" ? node.checkVisibility() : true;
      };
      // "$1,299.99", "14,99€", "¥ 1,480", "R$ 32,99" -> a number; "Free To Play" and other words -> null.
      const steamAmount = value => {
        const digits = typeof value === "string" ? value.replace(/[^\d.,]/g, "") : "";
        if (!/\d/.test(digits)) return null;
        const decimal = /[.,](\d{2})$/.exec(digits);
        const whole = (decimal ? digits.slice(0, -3) : digits).replace(/[.,]/g, "");
        const amount = Number(whole + (decimal ? "." + decimal[1] : ""));
        return Number.isFinite(amount) ? amount : null;
      };
      const steamInteger = value => {
        const digits = typeof value === "string" ? value.replace(/[^\d]/g, "") : "";
        return digits ? Number(digits) : null;
      };
      // Which store page a URL (or this tab's location) is.
      const steamPage = (at = location) => {
        if (at.origin !== STEAM_ORIGIN) return { type: "other", app_id: null };
        const app = /^\/app\/(\d+)(?:\/|$)/.exec(at.pathname);
        if (app) return { type: "app", app_id: app[1] };
        const gate = /^\/agecheck\/app\/(\d+)(?:\/|$)/.exec(at.pathname);
        if (gate) return { type: "age_check", app_id: gate[1] };
        if (/^\/search\/?$/.test(at.pathname)) return { type: "search", app_id: null };
        return { type: at.pathname === "/" ? "home" : "other", app_id: null };
      };
      // Loads another store page's markup from this one, with this tab's session, as opening it would: the store renders
      // app pages and the first search results on the server. Nothing in it runs, so visibility comes from the markup.
      // status is 0 when the request itself failed.
      const steamFetchPage = async path => {
        const fallback = { status: 0, url: new URL(path, STEAM_ORIGIN), doc: null };
        let response;
        try {
          response = await fetch(path, {
            credentials: "same-origin",
            headers: { accept: "text/html" }
          });
        } catch {
          return fallback;
        }

        const url = new URL(response.url || path, STEAM_ORIGIN);
        const doc = response.ok
          ? new DOMParser().parseFromString(await response.text(), "text/html")
          : null;
        return { status: response.status, url, doc };
      };
      const steamShownInMarkup = node => {
        for (let e = node; e; e = e.parentElement) {
          const style = e.getAttribute("style") || "";
          if (e.hasAttribute("hidden") || /display:\s*none/i.test(style)) return false;
        }
        return true;
      };
      // The header's "Search the store" box, present on every store page.
      const steamSearchBox = () => {
        const searchForms = [...document.querySelectorAll("form")];
        const form = searchForms.find(candidate => {
          if (candidate.id === "advsearchform") return false;
          if (!/\/search\/?$/.test(candidate.getAttribute("action") || "")) return false;

          const input = candidate.querySelector('input[name="term"]');
          return !!input && steamVisible(input);
        });
        if (!form) return null;

        return {
          form,
          input: form.querySelector('input[name="term"]'),
          button: form.querySelector('button[type="submit"], input[type="submit"]')
        };
      };
      // Tool names registered on this page; known is false when the page's tool registry cannot be read.
      const steamRegistered = async self => {
        const unknown = { known: false, names: [] };
        try {
          const registry = document.modelContext || navigator.modelContext;
          if (!registry?.getTools) return unknown;

          const tools = await registry.getTools();
          const names = [...new Set(tools
            .map(tool => String(tool?.name ?? tool).split(".").pop())
            .filter(name => STEAM_TOOLS.includes(name)))].sort();
          return names.includes(self) ? { known: true, names } : unknown;
        } catch {
          return unknown;
        }
      };
      // The actions the caller can take on this page, with an input valid for each tool's schema right now.
      const steamActions = (page, registered, example_term) => {
        const isRegistered = tool => {
          if (!registered.known) return null;
          return registered.names.includes(tool);
        };
        const add = (tool, enabled, changes_page, input, note) => ({
          tool,
          enabled,
          registered: isRegistered(tool),
          changes_page,
          input: enabled ? input : null,
          note
        });
        const box = steamSearchBox();
        const store = location.origin === STEAM_ORIGIN;

        const getAppInput = page.type === "app" ? {} : null;
        const getAppNote = page.type === "app"
          ? "Read this app's prices and review summaries."
          : page.type === "age_check"
            ? "Steam asks for a birth date first; enter it in the page's own form and press View Page, then call get_app."
            : "Pass app, an app id or store URL (for example a result's id from get_search_results), to read that app's page without leaving this one.";

        const getSearchInput = page.type === "search"
          ? {}
          : example_term
            ? { term: example_term }
            : null;
        const getSearchNote = page.type === "search"
          ? "Read the results this search page shows, or pass term to read another search's results."
          : "Pass term to read the store's search results for it without leaving this page.";

        const searchStoreInput = example_term ? { term: example_term } : null;
        const searchStoreNote = box
          ? "Type a term into the header's Search the store box and submit it; the tab navigates to the results page."
            + (example_term ? "" : " Needs the term to search for.")
          : "This page has no store search box.";

        return [
          add("get_app", store, false, getAppInput, getAppNote),
          add("get_search_results", store, false, getSearchInput, getSearchNote),
          add("search_store", !!box, true, searchStoreInput, searchStoreNote)
        ];
      };
      // One line per action the caller can take next, other than calling the same tool again.
      const steamNextSteps = (actions, self) => actions
        .filter(action => action.enabled && action.registered !== false && action.tool !== self)
        .map(action => action.tool + (action.input ? " " + JSON.stringify(action.input) : "") + ": " + action.note);
      // @xwebmcp-end
      const page = steamPage();
      const registered = await steamRegistered("get_app");
      const exampleTerm = steamText(
        document.querySelector(page.type === "age_check" ? "title" : "#appHubAppName")
      );
      const actions = steamActions(page, registered, exampleTerm);
      const nextTool = "get_app";
      const nextStepsForPage = () => steamNextSteps(actions, nextTool);
      const notOk = (status, message, appId = page.app_id) => ({
        status,
        message,
        page_type: page.type,
        app_id: appId,
        registered_tools: registered,
        available_actions: actions,
        next_steps: nextStepsForPage()
      });

      const invalidInput = message => notOk("invalid_input", message);
      if (
        input === null
        || typeof input !== "object"
        || Array.isArray(input)
        || Object.keys(input).some(key => key !== "app")
      ) {
        return invalidInput(
          "The only input is app, an app id or store URL; pass {} to read the app page open in this tab."
        );
      }

      const parseAppInput = value => {
        if (value === undefined) return null;

        const given = typeof value === "string" ? value.trim() : "";
        if (/^\d{1,10}$/.test(given)) {
          return given;
        }

        let url = null;
        try {
          const normalized = /^store\.steampowered\.com\//i.test(given)
            ? "https://" + given
            : given;
          url = new URL(normalized, STEAM_ORIGIN);
        } catch {
          return null;
        }

        const isSteamUrl = /^https?:$/.test(url.protocol)
          && url.hostname === "store.steampowered.com";
        if (!isSteamUrl) return null;

        return /^\/app\/(\d{1,10})(?:\/|$)/.exec(url.pathname)?.[1] ?? null;
      };

      const wanted = parseAppInput(input.app);
      if (input.app !== undefined && !wanted) {
        return notOk(
          "invalid_input",
          "app must be a Steam app id such as '413150' or a store.steampowered.com/app/<id>/ URL.",
          null
        );
      }

      const signInRedirectTarget = fetched => {
        const landed = steamPage(fetched.url);
        if (landed.type !== "other" || !/^\/login\/?$/.test(fetched.url.pathname)) {
          return null;
        }
        return new URL(fetched.url.searchParams.get("redir") || "/", STEAM_ORIGIN);
      };

      const fetchedStatusError = (wantedAppId, fetched) => {
        if (fetched.status === 0) {
          return notOk(
            "not_ready",
            "The request for app " + wantedAppId + "'s page failed; check the connection and call get_app again.",
            wantedAppId
          );
        }
        if (fetched.status === 429) {
          return notOk(
            "not_ready",
            "Steam answered 429 Too Many Requests for app " + wantedAppId + "; wait before calling again.",
            wantedAppId
          );
        }
        if (!fetched.doc && ![404, 410].includes(fetched.status)) {
          return notOk(
            "not_ready",
            "Steam did not return app " + wantedAppId + "'s page (HTTP " + fetched.status + "); try again later.",
            wantedAppId
          );
        }
        return null;
      };

      // The open app page is read as shown; another app is read from its page's markup
      // without leaving this one.
      let doc = document;
      let visible = steamVisible;
      let appId = page.app_id;
      let source = null;
      if (wanted && wanted !== page.app_id) {
        if (location.origin !== STEAM_ORIGIN) {
          return notOk(
            "wrong_page",
            "Open any store.steampowered.com page first; get_app reads the app's page from there.",
            wanted
          );
        }

        const fetched = await steamFetchPage("/app/" + wanted + "/");
        const fetchError = fetchedStatusError(wanted, fetched);
        if (fetchError) return fetchError;

        const landed = steamPage(fetched.url);
        // Adult-only apps send signed-out visitors to the sign-in page, which returns
        // to the app's age check.
        const signInTarget = signInRedirectTarget(fetched);
        const signInTargetAppId = /^\/(?:agecheck\/)?app\/(\d+)(?:\/|$)/.exec(
          signInTarget?.pathname || ""
        )?.[1] || null;
        if (fetched.doc && signInTarget?.origin === STEAM_ORIGIN && signInTargetAppId === wanted) {
          return notOk(
            "sign_in_required",
            "Steam shows app " + wanted + " only to signed-in accounts and sent this request to its sign-in page. This tool does not sign in; once the tab is signed in to an account allowed to see it, call get_app again.",
            wanted
          );
        }
        if (fetched.doc && landed.type === "age_check") {
          return notOk(
            "age_check",
            "Steam asks for a birth date before showing app " + wanted + ". Open store.steampowered.com/app/" + wanted + "/, enter the date in the page's own form and press View Page, then call get_app with {} there.",
            wanted
          );
        }
        if (!fetched.doc || landed.type !== "app" || landed.app_id !== wanted) {
          return notOk(
            "not_found",
            "Steam has no store page for app " + wanted + " (it answered HTTP " + fetched.status + " at " + fetched.url.pathname + ").",
            wanted
          );
        }

        doc = fetched.doc;
        visible = steamShownInMarkup;
        appId = wanted;
        source = fetched.url.href;
      } else {
        if (page.type === "age_check") {
          return notOk(
            "age_check",
            "Steam shows an age check for app " + page.app_id + " instead of its store page. Enter a birth date in the page's own form and press View Page, then call get_app again."
          );
        }
        if (page.type !== "app") {
          return notOk(
            "wrong_page",
            "This is not a Steam Store app page; pass app (an id or store URL) to read one from here."
          );
        }
      }

      const readAppName = docToRead => steamText(docToRead.querySelector("#appHubAppName"));
      const name = readAppName(doc);
      if (!name) {
        return source
          ? notOk(
              "not_found",
              "The page for app " + appId + " has no app name; Steam may have changed it.",
              appId
            )
          : notOk(
              "not_ready",
              "The app page has not rendered its name yet; wait for the page to load and call get_app again."
            );
      }

      const details = doc.querySelector("#genresAndManufacturer");
      const detailRows = [...(details?.querySelectorAll(".dev_row") ?? [])];

      const detailRowLinks = label => detailRows
        .filter(row => {
          const heading = steamText(row.querySelector("b")) || "";
          return heading.replace(/:$/, "").trim().toLowerCase() === label;
        })
        .flatMap(row => [...row.querySelectorAll("a")].map(link => steamText(link)))
        .filter(Boolean);

      const genres = [...(details?.querySelectorAll('a[href*="/genre/"]') ?? [])]
        .map(link => steamText(link))
        .filter(Boolean);

      const readOptionTitle = block => {
        const heading = block.querySelector("h1, h2");
        if (!heading) return null;
        return [...heading.childNodes]
          .filter(node => !(node.nodeType === 1 && node.matches(".bundle_label")))
          .map(node => node.textContent)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
      };

      const parsePurchaseOption = block => {
        const bundleId = block.querySelector('input[name="bundleid"]')?.getAttribute("value")
          || null;
        const packageId = block.querySelector('input[name="subid"]')?.getAttribute("value")
          || null;
        const discountedPrice = block.querySelector(".discount_final_price");
        const fallbackPrice = block.querySelector(".game_purchase_price");
        const priceText = steamPriceText(discountedPrice || fallbackPrice);
        const discountText = steamText(block.querySelector(".discount_pct"));
        const originalPriceText = discountedPrice
          ? steamText(block.querySelector(".discount_original_price"))
          : null;
        return {
          title: readOptionTitle(block) || "",
          kind: bundleId ? "bundle" : packageId ? "package" : "other",
          package_id: packageId,
          bundle_id: bundleId,
          price_text: priceText,
          price: steamAmount(priceText),
          original_price: discountedPrice ? steamAmount(originalPriceText) : null,
          discount_percent: discountText ? steamInteger(discountText) : null,
          button: steamText(block.querySelector(".btn_addtocart a, .btn_addtocart")),
          promotion: steamText(
            block.querySelector(
              ".game_purchase_discount_countdown, .game_purchase_discount_quantity"
            )
          )
        };
      };

      const reviewDescription = row => {
        const visibleDescription = steamText(
          row.querySelector(".responsive_reviewdesc")
        )?.replace(/^-\s*/, "");
        return visibleDescription || row.getAttribute("data-tooltip-html") || null;
      };

      const parseReviewRow = row => {
        const description = reviewDescription(row);
        const percentMatch = /(\d{1,3})%/.exec(description || "");
        const hiddenCount = steamInteger(
          steamText(row.querySelector(".responsive_hidden")) || ""
        );
        const descriptionCount = steamInteger(
          /of the ([\d,.]+) user reviews/.exec(description || "")?.[1] || ""
        );
        return {
          label: (steamText(row.querySelector(".subtitle")) || "").replace(/:$/, ""),
          summary: steamText(row.querySelector(".game_review_summary"))
            || steamText(row.querySelector(".summary")),
          percent_positive: percentMatch ? Number(percentMatch[1]) : null,
          review_count: hiddenCount ?? descriptionCount,
          description
        };
      };

      const releaseDate = steamText(doc.querySelector(".release_date .date"));
      const canonicalUrl = doc.querySelector('link[rel="canonical"]')?.getAttribute("href")
        || doc.querySelector('meta[property="og:url"]')?.getAttribute("content");
      const purchaseOptions = [...doc.querySelectorAll(
        "#game_area_purchase .game_area_purchase_game"
      )]
        .filter(visible)
        .slice(0, 30)
        .map(parsePurchaseOption)
        .filter(option => option.title);
      const reviews = [...doc.querySelectorAll("#userReviews .user_reviews_summary_row")]
        .filter(visible)
        .slice(0, 4)
        .map(parseReviewRow)
        .filter(review => review.label);

      const app = {
        app_id: appId,
        name,
        url: canonicalUrl && canonicalUrl.startsWith(STEAM_ORIGIN + "/app/")
          ? canonicalUrl
          : STEAM_ORIGIN + "/app/" + appId + "/",
        release_date: releaseDate,
        coming_soon: !!doc.querySelector(".game_area_comingsoon")
          || /coming soon|to be announced/i.test(releaseDate || ""),
        developers: detailRowLinks("developer"),
        publishers: detailRowLinks("publisher"),
        genres
      };

      const purchaseSummary = purchaseOptions.length
        ? purchaseOptions.length + " purchase option(s)"
        : "no purchase options shown";
      const reviewSummary = reviews.length
        ? reviews.map(review => review.label + " " + (review.summary || "none")).join(", ")
        : "no review summary shown";
      const message = (source ? "Read from " + source + " without leaving this page. " : "")
        + name
        + ": "
        + purchaseSummary
        + "; "
        + reviewSummary
        + ".";

      return {
        status: "ok",
        message,
        app,
        currency: doc.querySelector('meta[itemprop="priceCurrency"]')?.getAttribute("content") || null,
        purchase_options: purchaseOptions,
        reviews,
        registered_tools: registered,
        available_actions: actions,
        next_steps: nextStepsForPage()
      };
    }
  }];
})()
