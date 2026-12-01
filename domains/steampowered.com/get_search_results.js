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
      name: "get_search_results",
      description: "Read Steam Store search results: the search page open in this tab (pass {}), or the results for a term (pass term) from any store page without leaving it, read from the search page's markup as the store serves it to this browser with its default sort and filters. Returns, as the page shows it: the search term, the sort and filters Steam has applied, how many results it reports, and the rendered rows in page order, each with its type (app, package or bundle), id, store url, title, release date, platforms, review summary (\"Very Positive\", percent positive and review count, from the row's review icon) and shown price with any discount. Read-only: never clicks, scrolls to load more rows, changes the sort or filters, or follows a page link; offset and limit only bound this response (next_offset continues it). When more results follow the rendered range, more_results says so and gives a visible next-page link on the open page when available. Fetched pages and infinite-scroll pages have no reliable next-page url; next_steps explains how to continue. For a signed-in account, Steam hides owned, ignored and wishlisted rows by the account's preferences only on the open search page, so the rows read for a term can include ones that page would hide; the message says so. Each row's price and review summary are the ones the search shows for that product (prices for this browser's region, before tax). A row's price is not always the base game's: when an edition is on sale the search can show that edition's lower price, so call get_app with the row's id when you need the base game's own price, the editions or the recent-reviews summary. Without term on a page that is not a search page it returns wrong_page with the actions available there.",
      inputSchema: {
        type: "object", additionalProperties: false,
        properties: {
          term: { type: "string", minLength: 1, maxLength: 200, description: "Read the store's search results for this term from any store page, without leaving it. Omit to read the search page open in this tab." },
          offset: { type: "integer", minimum: 0, default: 0, description: "First rendered row to return (0-based); from next_offset." },
          limit: { type: "integer", minimum: 1, maximum: 100, default: 25, description: "At most this many rows in this response." }
        }
      },
      outputSchema: {
        type: "object",
        oneOf: [
          {
            type: "object", additionalProperties: false,
            required: ["status", "message", "search", "rendered_rows", "offset", "next_offset", "more_results", "results", "registered_tools", "available_actions", "next_steps"],
            properties: {
              status: { enum: ["ok", "no_results"] },
              message: { type: "string" },
              search: {
                type: "object", additionalProperties: false, required: ["term", "sort", "active_filters", "total_results"],
                properties: {
                  term: { type: ["string", "null"] },
                  sort: { type: ["string", "null"], description: "The sort menu's label, for example 'Relevance' or 'Lowest Price'." },
                  active_filters: { type: "array", items: { type: "string" }, description: "Labels of the filters checked in the page's sidebar, for example 'English'." },
                  total_results: { type: ["integer", "null"], description: "The total Steam reports for this search; null when the page does not say." }
                }
              },
              rendered_rows: { type: "integer", minimum: 0, description: "Rows the page has rendered now." },
              offset: { type: "integer", minimum: 0 },
              next_offset: { type: ["integer", "null"], description: "Call again with this offset for more of the rendered rows; null when this response reaches the last rendered row." },
              more_results: {
                type: "object", additionalProperties: false, required: ["available", "next_page_url"],
                properties: {
                  available: { type: "boolean", description: "Steam has results after the currently rendered range." },
                  next_page_url: { type: ["string", "null"], description: "A visible next-page link on the open page when more results remain. Null for fetched pages and infinite scrolling; see next_steps." }
                }
              },
              results: {
                type: "array",
                items: {
                  type: "object", additionalProperties: false,
                  required: ["position", "type", "id", "url", "title", "release_date", "platforms", "review", "price"],
                  properties: {
                    position: { type: "integer", minimum: 1, description: "1-based position among the rendered rows." },
                    type: { enum: ["app", "package", "bundle"] },
                    id: { type: "string", pattern: "^[0-9]+$" },
                    url: { type: "string", description: "The row's store url without tracking parameters." },
                    title: { type: "string", minLength: 1 },
                    release_date: { type: ["string", "null"] },
                    platforms: { type: "array", items: { type: "string" }, description: "Platform icons on the row, for example win, mac, linux." },
                    review: {
                      type: ["object", "null"], additionalProperties: false, required: ["summary", "percent_positive", "review_count"],
                      properties: { summary: { type: "string" }, percent_positive: { type: ["integer", "null"] }, review_count: { type: ["integer", "null"] } }
                    },
                    price: {
                      type: "object", additionalProperties: false, required: ["text", "amount", "original_amount", "discount_percent"],
                      properties: {
                        text: { type: ["string", "null"], description: "As shown, for example '$14.99' or 'Free'; null when the row shows no price." },
                        amount: { type: ["number", "null"] },
                        original_amount: { type: ["number", "null"] },
                        discount_percent: { type: ["integer", "null"] }
                      }
                    }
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
            required: ["status", "message", "page_type", "registered_tools", "available_actions", "next_steps"],
            properties: {
              status: { enum: ["wrong_page", "not_ready", "invalid_input"] },
              message: { type: "string" },
              page_type: { enum: ["app", "age_check", "search", "home", "other"] },
              registered_tools: REGISTERED,
              available_actions: ACTIONS,
              next_steps: { type: "array", items: { type: "string" } }
            }
          }
        ]
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
    },
    execute: async (input) => {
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
      const registered = await steamRegistered("get_search_results");
      const shownTerm = page.type === "search"
        ? (document.querySelector("#term")?.value
            ?? new URLSearchParams(location.search).get("term")) || null
        : null;
      const actions = steamActions(page, registered, shownTerm);
      const nextTool = "get_search_results";
      const nextStepsForPage = () => steamNextSteps(actions, nextTool);
      const notOk = (status, message) => ({
        status,
        message,
        page_type: page.type,
        registered_tools: registered,
        available_actions: actions,
        next_steps: nextStepsForPage()
      });
      const validateInput = rawInput => {
        const allowedKeys = ["term", "offset", "limit"];
        const offset = rawInput?.offset ?? 0;
        const limit = rawInput?.limit ?? 25;
        const hasUnexpectedKeys = Object.keys(rawInput ?? {}).some(
          key => !allowedKeys.includes(key)
        );
        if (hasUnexpectedKeys) {
          return {
            ok: false,
            error: notOk(
              "invalid_input",
              "term must be text, offset an integer of at least 0 and limit an integer from 1 to 100."
            )
          };
        }

        const invalidOffset = !Number.isInteger(offset) || offset < 0;
        const invalidLimit = !Number.isInteger(limit) || limit < 1 || limit > 100;
        if (invalidOffset || invalidLimit) {
          return {
            ok: false,
            error: notOk(
              "invalid_input",
              "term must be text, offset an integer of at least 0 and limit an integer from 1 to 100."
            )
          };
        }

        if (rawInput?.term !== undefined) {
          const invalidTerm = typeof rawInput.term !== "string"
            || !rawInput.term.trim()
            || rawInput.term.length > 200;
          if (invalidTerm) {
            return {
              ok: false,
              error: notOk(
                "invalid_input",
                "term must be 1 to 200 characters of text."
              )
            };
          }
        }

        return { ok: true, offset, limit };
      };

      const validated = validateInput(input);
      if (!validated.ok) return validated.error;
      const { offset, limit } = validated;

      const parseRowIdentity = row => {
        const bundleId = row.getAttribute("data-ds-bundleid");
        if (bundleId) return { type: "bundle", id: bundleId };

        const packageId = row.getAttribute("data-ds-packageid");
        if (packageId) return { type: "package", id: packageId };

        const appIds = row.getAttribute("data-ds-appid") || "";
        const appId = appIds.split(",")[0] || null;
        return appId ? { type: "app", id: appId } : null;
      };

      const parseReviewTooltip = row => {
        const tooltip = row.querySelector(".search_review_summary")?.getAttribute(
          "data-tooltip-html"
        ) || "";
        const [summaryText, detailText = ""] = tooltip.split(/<br\s*\/?>/i);
        return {
          summary: summaryText.trim(),
          detail: detailText
        };
      };

      const parseReviewCount = detailText => {
        // Search rows expose review counts only inside the tooltip text. This is an
        // English wording heuristic, so missing matches degrade to null.
        const reviewCountMatch = /of the ([\d,.]+) user review/.exec(detailText);
        return steamInteger(reviewCountMatch?.[1] || "");
      };

      const parseReview = row => {
        const tooltip = parseReviewTooltip(row);
        if (!tooltip.summary) return null;

        const percentMatch = /(\d{1,3})%/.exec(tooltip.detail);
        return {
          summary: tooltip.summary,
          percent_positive: percentMatch ? Number(percentMatch[1]) : null,
          review_count: parseReviewCount(tooltip.detail)
        };
      };

      const parsePrice = row => {
        const finalText = steamPriceText(row.querySelector(".discount_final_price"));
        const discountText = steamText(row.querySelector(".discount_pct"));
        const originalText = discountText
          ? steamText(row.querySelector(".discount_original_price"))
          : null;
        return {
          text: finalText,
          amount: steamAmount(finalText),
          original_amount: discountText ? steamAmount(originalText) : null,
          discount_percent: discountText ? steamInteger(discountText) : null
        };
      };

      const normalizeRowUrl = row => {
        const href = row.getAttribute("href") || "";
        try {
          const url = new URL(href, STEAM_ORIGIN);
          url.search = "";
          return url.href;
        } catch {
          return "";
        }
      };

      const parsePlatforms = row => [...row.querySelectorAll(
        ".search_platforms .platform_img"
      )]
        .map(platform => platform.className.replace(/\bplatform_img\b/, "").trim())
        .filter(Boolean);

      const readRow = (row, index) => {
        const identity = parseRowIdentity(row);
        if (!identity) return null;

        return {
          position: index + 1,
          type: identity.type,
          id: identity.id,
          url: normalizeRowUrl(row),
          title: steamText(row.querySelector(".title")) || "",
          release_date: steamText(row.querySelector(".search_released")),
          platforms: parsePlatforms(row),
          review: parseReview(row),
          price: parsePrice(row)
        };
      };

      const parseTotalResults = text => {
        // Steam shows either "showing X-Y of N" or "N results match your search".
        const fromOf = /of\s+([\d,.]+)\s*$/.exec(text)?.[1];
        const fromResults = /^([\d,.]+)\s+results?/.exec(text)?.[1];
        return steamInteger(fromOf || fromResults || "");
      };

      const parseRenderedEnd = (paginationText, renderedCount) => {
        // The visible pagination range may lag behind infinite-scroll appends,
        // so use it as a floor and extend it by the rendered row count.
        const range = /showing\s+([\d,.]+)\s*-\s*([\d,.]+)\s+of/i.exec(
          paginationText
        );
        if (!range) return renderedCount;

        const rangeEnd = steamInteger(range[2]);
        const rangeStart = steamInteger(range[1]);
        return Math.max(rangeEnd, rangeStart - 1 + renderedCount);
      };

      const findNextPageLink = docToRead => [...docToRead.querySelectorAll(
        ".search_pagination_right a.pagebtn"
      )].find(link => steamText(link) === ">");

      const nextPageUrl = (link, pageIsFetched) => {
        if (pageIsFetched || !steamVisible(link)) return null;
        try {
          return new URL(link.getAttribute("href"), STEAM_ORIGIN).href;
        } catch {
          return null;
        }
      };

      const activeFilters = docToRead => [...new Set(
        [...docToRead.querySelectorAll(
          ".tab_filter_control_row.checked, .tab_filter_control_include.checked"
        )]
          .map(filter => {
            const label = filter.querySelector(".tab_filter_control_label");
            return steamText(label) || steamText(filter);
          })
          .filter(Boolean)
      )];

      const okMessage = ({
        resultCount,
        term,
        total,
        sort,
        shownCount,
        offset,
        nextOffset,
        source,
        unhidden
      }) => {
        const parts = [];
        if (source) {
          parts.push("Read from " + source + " without leaving this page. ");
        }

        let summary = "Steam shows " + resultCount + " row(s) for " + JSON.stringify(term);
        if (total !== null) {
          summary += " of " + total + " result(s)";
        }
        summary += ", sorted by " + (sort || "the page's default");
        summary += "; returned " + shownCount + " from offset " + offset;
        if (nextOffset !== null) {
          summary += " (next_offset " + nextOffset + ")";
        }
        summary += ".";
        parts.push(summary);

        if (unhidden) {
          parts.push(
            " This account is signed in, and Steam applies its hide owned, ignored and wishlisted preferences only on the open search page, so these rows can include ones that page hides."
          );
        }
        return parts.join("");
      };

      const noResultsMessage = (term, filters) => {
        let message = "Steam shows no results for " + JSON.stringify(term);
        if (filters.length) {
          message += " with filters " + filters.join(", ");
        }
        return message + ".";
      };

      const readRequestedTerm = rawInput => rawInput?.term?.trim();

      const resolveSearchDocument = async rawInput => {
        // A term is searched from the search page's markup, as opening
        // store.steampowered.com/search/?term=... would show it.
        if (rawInput?.term === undefined) {
          if (page.type !== "search") {
            return {
              ok: false,
              error: notOk(
                "wrong_page",
                "This is not the Steam Store search results page; pass term to read a search from here."
              )
            };
          }
          return {
            ok: true,
            doc: document,
            visible: steamVisible,
            term: shownTerm,
            source: null
          };
        }

        if (location.origin !== STEAM_ORIGIN) {
          return {
            ok: false,
            error: notOk(
              "wrong_page",
              "Open any store.steampowered.com page first; get_search_results reads the search page from there."
            )
          };
        }

        const requestedTerm = readRequestedTerm(rawInput);
        const fetched = await steamFetchPage(
          "/search/?term=" + encodeURIComponent(requestedTerm)
        );
        if (fetched.status === 0) {
          return {
            ok: false,
            error: notOk(
              "not_ready",
              "The request for the search page failed; check the connection and call get_search_results again."
            )
          };
        }
        if (fetched.status === 429) {
          return {
            ok: false,
            error: notOk(
              "not_ready",
              "Steam answered 429 Too Many Requests; wait before searching again."
            )
          };
        }
        if (!fetched.doc || steamPage(fetched.url).type !== "search") {
          return {
            ok: false,
            error: notOk(
              "not_ready",
              "Steam did not return its search page (HTTP " + fetched.status + "); try again."
            )
          };
        }

        return {
          ok: true,
          doc: fetched.doc,
          visible: steamShownInMarkup,
          term: requestedTerm,
          source: fetched.url.href
        };
      };

      const resolved = await resolveSearchDocument(input);
      if (!resolved.ok) return resolved.error;

      const { doc, visible, term, source } = resolved;
      const ensureResultsReady = () => {
        const container = doc.querySelector("#search_resultsRows");
        const loading = !source && steamVisible(
          document.querySelector("#search_results_loading")
        );
        const hasSearchContainer = !!doc.querySelector("#search_result_container");
        if (loading || (!container && !hasSearchContainer)) {
          return {
            ok: false,
            error: notOk(
              "not_ready",
              "Steam is still loading search results; call get_search_results again once they show."
            )
          };
        }
        return { ok: true, container };
      };

      const readiness = ensureResultsReady();
      if (!readiness.ok) return readiness.error;
      const { container } = readiness;

      const rows = [...(container?.querySelectorAll("a.search_result_row") ?? [])]
        .filter(visible);
      const all = rows
        .map(readRow)
        .filter(result => result && /^[0-9]+$/.test(result.id) && result.title && result.url);

      const pagination = steamText(doc.querySelector(".search_pagination_left")) || "";
      const countText = steamText(doc.querySelector(".search_results_count")) || pagination;
      const total = parseTotalResults(countText);
      const renderedEnd = parseRenderedEnd(pagination, all.length);
      const nextLink = findNextPageLink(doc);
      const nextUrl = nextPageUrl(nextLink, !!source);
      const shown = all.slice(offset, offset + limit);
      const checked = activeFilters(doc);
      const search = {
        term,
        sort: steamText(doc.querySelector("#sort_by_trigger")),
        active_filters: checked,
        total_results: total
      };
      const hasMore = total !== null ? total > renderedEnd : !!nextLink;
      const more = {
        available: hasMore,
        next_page_url: hasMore ? nextUrl : null
      };
      const nextOffset = offset + limit < all.length ? offset + limit : null;

      // Steam's hide owned/ignored/wishlist preferences run in the live
      // search page's script, so fetched markup keeps those rows.
      const userInfo = document.querySelector("#application_config")?.getAttribute(
        "data-userinfo"
      ) || "";
      const unhidden = !!source && /"logged_in"\s*:\s*true/.test(userInfo);
      const buildContinuationStep = () => {
        if (!hasMore || nextUrl) return null;
        if (source) {
          return "Open " + source + ", list the tools again, then call get_search_results with {} (omit term) to read the live page and its continuation controls."
            + (unhidden
              ? " The open page also applies this account's hide preferences."
              : "");
        }
        return "After reading the remaining rendered rows, scroll down to load more results, then call get_search_results with "
          + JSON.stringify({ offset: all.length })
          + " (omit term) to read the appended rows.";
      };
      const buildHidePreferenceStep = () => {
        if (!unhidden || (hasMore && !nextUrl)) return null;
        return "To see the rows with this account's hide preferences applied, open "
          + source
          + ", list the tools again, then call get_search_results with {} (omit term).";
      };
      const nextSteps = nextStepsForPage();
      const continuationStep = buildContinuationStep();
      if (continuationStep) nextSteps.push(continuationStep);
      const hidePreferenceStep = buildHidePreferenceStep();
      if (hidePreferenceStep) nextSteps.push(hidePreferenceStep);

      return {
        status: all.length ? "ok" : "no_results",
        message: all.length
          ? okMessage({
              resultCount: all.length,
              term,
              total,
              sort: search.sort,
              shownCount: shown.length,
              offset,
              nextOffset,
              source,
              unhidden
            })
          : noResultsMessage(term, checked),
        search,
        rendered_rows: all.length,
        offset,
        next_offset: nextOffset,
        more_results: more,
        results: shown,
        registered_tools: registered,
        available_actions: actions,
        next_steps: nextSteps
      };
    }
  }];
})()
