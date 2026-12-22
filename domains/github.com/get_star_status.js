[{
  kind: "page",
  match: { url_patterns: ["https://github.com/*"] },
  tool: {
    "name": "get_star_status",
    "title": "Get GitHub repository star status",
    "description": "Read whether the signed-in account has starred one repository, from a fresh request for the repository page. Returns starred and can_star; use set_star to change it. Signed out it returns login_required. Read-only: does not star, navigate, modify lists or return the account or any token.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "owner",
        "repo"
      ],
      "properties": {
        "owner": {
          "type": "string",
          "pattern": "^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$"
        },
        "repo": {
          "type": "string",
          "pattern": "^(?!\\.{1,2}$)[A-Za-z0-9._-]{1,100}$"
        }
      }
    },
    "outputSchema": {
      "type": "object",
      "oneOf": [
        {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "status",
            "full_name",
            "url",
            "starred",
            "can_star"
          ],
          "properties": {
            "status": {
              "const": "ok"
            },
            "full_name": {
              "type": "string"
            },
            "url": {
              "type": "string"
            },
            "starred": {
              "type": "boolean"
            },
            "can_star": {
              "type": "boolean"
            }
          }
        },
        {
          "type": "object",
          "additionalProperties": false,
          "required": [
            "status",
            "error_kind",
            "error_message"
          ],
          "properties": {
            "status": {
              "const": "error"
            },
            "error_kind": {
              "type": "string",
              "enum": [
                "invalid_input",
                "wrong_page",
                "login_required",
                "not_found",
                "blocked",
                "throttled",
                "site_changed",
                "canceled",
                "unknown"
              ]
            },
            "error_message": {
              "type": "string",
              "minLength": 1,
              "maxLength": 400
            }
          }
        }
      ]
    },
    "annotations": {
      "readOnlyHint": true,
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": true
    }
  },
  execute: async (input, { signal } = {}) => {
    const ALLOWED = ["owner", "repo"];
    const fail = (kind, message) => ({ status: "error", error_kind: kind, error_message: message });
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return fail("invalid_input", "Input must be an object. Nothing was requested.");
    }
    if (Object.keys(input).some(key => !ALLOWED.includes(key))) {
      return fail("invalid_input", "Unrecognized input field. Nothing was requested.");
    }

    const { owner, repo } = input;
    if (
      typeof owner !== "string"
      || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner)
      || typeof repo !== "string"
      || !/^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/.test(repo)
    ) {
      return fail("invalid_input", "owner and repo must identify one GitHub repository. Nothing was requested.");
    }

    const fullName = owner + "/" + repo;
    if (location.origin !== "https://github.com") {
      return fail("wrong_page", "Open github.com in this tab. Nothing was requested.");
    }
    if (signal && signal.aborted) return fail("canceled", "Canceled before any request.");

    const classifyRepositoryResponse = response => {
      const finalUrl = new URL(response.url);
      if (response.status === 429) return fail("throttled", "GitHub rate-limited this browser. Do not retry automatically.");
      if (
        response.status === 401
        || (finalUrl.origin === "https://github.com" && /^\/login(\/|$)/.test(finalUrl.pathname))
      ) {
        return fail("login_required", "GitHub requires sign-in to show this target.");
      }
      if (response.status === 403) return fail("blocked", "GitHub denied this request.");
      if (response.status === 404) return fail("not_found", "Repository not visible to this browser.");
      if (!response.ok) return fail("unknown", "The repository request failed.");
      if (
        finalUrl.origin !== "https://github.com"
        || finalUrl.pathname.replace(/\/$/, "").toLowerCase() !== ("/" + fullName).toLowerCase()
      ) {
        return fail(
          "site_changed",
          "Repository redirected; use its canonical owner and name, then review the target again."
        );
      }
      return null;
    };

    const metaReader = doc => name => doc.querySelector('meta[name="' + name + '"]')?.getAttribute("content");

    const validateRepositoryPage = doc => {
      const meta = metaReader(doc);
      const routePattern = meta("route-pattern");
      const canonical = meta("octolytics-dimension-repository_nwo");
      if (
        !["/:user_id/:repository", "/$owner/$repo/"].includes(routePattern)
        || canonical?.toLowerCase() !== fullName.toLowerCase()
      ) {
        return { error: fail("site_changed", "GitHub did not return the expected repository page.") };
      }

      const actor = meta("user-login");
      if (actor === "") {
        return { error: fail("login_required", "Sign in manually to use repository stars.") };
      }
      if (typeof actor !== "string" || !actor) {
        return { error: fail("site_changed", "The current session account could not be established.") };
      }
      return { canonical };
    };

    const readJsonStar = doc => {
      const script = doc.querySelector('script[data-target="react-app.embeddedData"]');
      if (!script || typeof script.textContent !== "string" || !script.textContent) return null;

      let payload;
      try {
        payload = JSON.parse(script.textContent).payload;
      } catch {
        return null;
      }

      const star = payload && payload.sidebarAbout && payload.sidebarAbout.star;
      if (!star || typeof star.viewerHasStarred !== "boolean" || typeof star.canStar !== "boolean") {
        return null;
      }
      return { starred: star.viewerHasStarred, can_star: star.canStar };
    };

    // GitHub serves two repository pages: the older embeds the star state as JSON, the newer renders the star button.
    const readButtonStar = doc => {
      const buttons = Array.from(doc.querySelectorAll('button[data-testid="star-button"]'));
      const button = buttons.length === 1 ? buttons[0] : null;
      if (!button) return null;

      const label = (button.getAttribute("aria-label") || "").toLowerCase();
      const starLabel = ("star " + fullName).toLowerCase();
      const unstarLabel = ("unstar " + fullName).toLowerCase();
      if (label !== starLabel && label !== unstarLabel) return null;

      return {
        starred: label.startsWith("unstar "),
        can_star: !button.hasAttribute("disabled")
      };
    };

    const readStar = doc => readJsonStar(doc) || readButtonStar(doc);

    try {
      const response = await fetch("/" + fullName, { cache: "no-store", signal });
      const responseError = classifyRepositoryResponse(response);
      if (responseError) return responseError;

      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      const page = validateRepositoryPage(doc);
      if (page.error) return page.error;

      const star = readStar(doc);
      if (!star) return fail("site_changed", "GitHub no longer exposes the expected star state.");
      return {
        status: "ok",
        full_name: page.canonical,
        url: "https://github.com/" + page.canonical,
        starred: star.starred,
        can_star: star.can_star
      };
    } catch {
      return fail(signal && signal.aborted ? "canceled" : "unknown", "The read failed; no action was submitted.");
    }
  }
}]
