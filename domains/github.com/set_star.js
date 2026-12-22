[{
  kind: "page",
  match: { url_patterns: ["https://github.com/*"] },
  tool: {
    "name": "set_star",
    "title": "Star or unstar a GitHub repository",
    "description": "Star or unstar one repository for the signed-in account by pressing the star button on that repository's page. Open the repository page first (github.com/<owner>/<repo>); otherwise the tool returns wrong_page. Pass starred: true to star and false to unstar; the tool first reads the current state from a fresh request and does nothing when it already matches (changed: false), so previous_starred is always the state before the call. Otherwise it presses the button once, never retries, and confirms the new state with a second fresh request. Signed out it returns login_required without pressing anything. Stars are public. Does not change star lists; if GitHub asks to confirm removing the repository from your lists, the tool reports outcome_unknown and leaves the dialog for the user. If the page's star button still shows the state from before a change made elsewhere, it returns state_changed without pressing; reload the page and call again. After outcome_unknown, read get_star_status before calling again.",
    "inputSchema": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "owner",
        "repo",
        "starred"
      ],
      "properties": {
        "owner": {
          "type": "string",
          "pattern": "^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$"
        },
        "repo": {
          "type": "string",
          "pattern": "^(?!\\.{1,2}$)[A-Za-z0-9._-]{1,100}$"
        },
        "starred": {
          "type": "boolean",
          "description": "Desired state: true stars, false unstars."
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
            "previous_starred",
            "starred",
            "changed",
            "mutation_attempted"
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
            "previous_starred": {
              "type": "boolean"
            },
            "starred": {
              "type": "boolean"
            },
            "changed": {
              "type": "boolean"
            },
            "mutation_attempted": {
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
            "error_message",
            "mutation_attempted"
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
                "unknown",
                "state_changed",
                "busy",
                "outcome_unknown"
              ]
            },
            "error_message": {
              "type": "string",
              "minLength": 1,
              "maxLength": 400
            },
            "mutation_attempted": {
              "type": "boolean"
            }
          }
        }
      ]
    },
    "annotations": {
      "readOnlyHint": false,
      "destructiveHint": false,
      "idempotentHint": true,
      "openWorldHint": true
    }
  },
  execute: async (input, { signal } = {}) => {
    let attempted = false;
    const fail = (kind, message) => ({
      status: "error",
      error_kind: kind,
      error_message: message,
      mutation_attempted: attempted
    });
    const allowedKeys = ["owner", "repo", "starred"];
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return fail("invalid_input", "Input must contain only owner, repo and starred. Nothing was requested.");
    }
    if (Object.keys(input).some(key => !allowedKeys.includes(key))) {
      return fail("invalid_input", "Input must contain only owner, repo and starred. Nothing was requested.");
    }

    const { owner, repo } = input;
    if (
      typeof owner !== "string"
      || !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner)
      || typeof repo !== "string"
      || !/^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/.test(repo)
      || typeof input.starred !== "boolean"
    ) {
      return fail("invalid_input", "Specify a valid owner and repo and a boolean starred. Nothing was requested.");
    }

    const fullName = owner + "/" + repo;
    const url = "https://github.com/" + fullName;
    const onRepoPage = () => {
      return location.origin === "https://github.com"
        && location.pathname.replace(/\/$/, "").toLowerCase() === ("/" + fullName).toLowerCase();
    };
    if (!onRepoPage()) return fail("wrong_page", "Open " + url + " in this tab first. Nothing was changed.");
    if (signal && signal.aborted) return fail("canceled", "Canceled before any request.");

    const localActor = document.querySelector('meta[name="user-login"]')?.getAttribute("content");
    if (localActor === "") return fail("login_required", "Sign in to GitHub to star repositories. Nothing was changed.");
    if (typeof localActor !== "string") {
      return fail("site_changed", "The page does not say which account is signed in. Nothing was changed.");
    }

    const labelFor = starred => ((starred ? "Unstar " : "Star ") + fullName).toLowerCase();
    const lock = "data-xwebmcp-star-busy";
    if (document.documentElement.hasAttribute(lock)) {
      return fail("busy", "Another set_star call is running in this page. Nothing was changed.");
    }
    document.documentElement.setAttribute(lock, "true");

    try {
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
      const meta = (doc, name) => doc.querySelector('meta[name="' + name + '"]')?.getAttribute("content");

      const lookup = async () => {
        const response = await fetch("/" + fullName, { cache: "no-store", signal });
        const finalUrl = new URL(response.url);
        if (response.status === 429) {
          return fail("throttled", "GitHub rate-limited this browser. Do not retry automatically.");
        }
        if (
          response.status === 401
          || (finalUrl.origin === "https://github.com" && /^\/login(\/|$)/.test(finalUrl.pathname))
        ) {
          return fail("login_required", "GitHub requires sign-in to show this repository.");
        }
        if (response.status === 403) return fail("blocked", "GitHub denied this request.");
        if (response.status === 404) return fail("not_found", "Repository not visible to this browser.");
        if (!response.ok) return fail("unknown", "The repository request failed.");
        if (
          finalUrl.origin !== "https://github.com"
          || finalUrl.pathname.replace(/\/$/, "").toLowerCase() !== ("/" + fullName).toLowerCase()
        ) {
          return fail("site_changed", "The repository redirected; use its current owner and name.");
        }

        const doc = new DOMParser().parseFromString(await response.text(), "text/html");
        const routePattern = meta(doc, "route-pattern");
        const canonicalName = meta(doc, "octolytics-dimension-repository_nwo");
        if (
          !["/:user_id/:repository", "/$owner/$repo/"].includes(routePattern)
          || canonicalName?.toLowerCase() !== fullName.toLowerCase()
        ) {
          return fail("site_changed", "GitHub did not return the expected repository page.");
        }

        const actor = meta(doc, "user-login");
        if (actor === "") return fail("login_required", "Sign in to GitHub to star repositories.");
        if (actor !== localActor) {
          return fail("state_changed", "The signed-in account changed since this page loaded; reload the page.");
        }

        const star = readStar(doc);
        if (!star) return fail("site_changed", "GitHub no longer exposes the expected star state.");
        return { ...star, full_name: canonicalName };
      };

      const getPageButton = () => {
        const buttons = Array.from(document.querySelectorAll('button[data-testid="star-button"]'));
        return buttons.length === 1 ? buttons[0] : null;
      };

      const ensureButtonVisible = button => {
        for (let node = button; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          const hidden = node.hasAttribute("hidden") || node.hasAttribute("inert");
          const collapsed = style.display === "none"
            || style.visibility === "hidden"
            || style.visibility === "collapse"
            || Number(style.opacity) === 0;
          if (hidden || collapsed) {
            return fail("site_changed", "The star button is not visible. Nothing was changed.");
          }
        }
        return null;
      };

      const waitForButtonState = async desiredStarred => {
        for (let i = 0; i < 30; i++) {
          await new Promise(resolve => setTimeout(resolve, 100));
          if (signal && signal.aborted) {
            return fail("outcome_unknown", "Canceled after the button was pressed. Read get_star_status before calling again.");
          }
          const current = document.querySelector('button[data-testid="star-button"]');
          if (
            current
            && current.getAttribute("data-loading") === "false"
            && current.getAttribute("aria-label")?.toLowerCase() === labelFor(desiredStarred)
          ) {
            return null;
          }
        }
        return null;
      };

      const initial = await lookup();
      if (initial.status === "error") return initial;

      const canonical = {
        full_name: initial.full_name,
        url: "https://github.com/" + initial.full_name
      };
      if (initial.starred === input.starred) {
        return {
          status: "ok",
          ...canonical,
          previous_starred: initial.starred,
          starred: initial.starred,
          changed: false,
          mutation_attempted: false
        };
      }
      if (!initial.can_star) {
        return fail("blocked", "GitHub says this account cannot star this repository. Nothing was changed.");
      }

      const button = getPageButton();
      // A page loaded before the star changed elsewhere still shows the old button.
      if (button && button.getAttribute("aria-label")?.toLowerCase() === labelFor(!initial.starred)) {
        return fail("state_changed", "The star changed since this page loaded; reload the page. Nothing was changed.");
      }
      const readyLabel = button && button.getAttribute("aria-label")?.toLowerCase() === labelFor(initial.starred);
      const readyButton = button
        && readyLabel
        && !button.disabled
        && button.getAttribute("data-loading") === "false"
        && button.getClientRects().length;
      if (!readyButton) {
        return fail("site_changed", "No single ready star button for this repository on the page. Nothing was changed.");
      }

      const hiddenError = ensureButtonVisible(button);
      if (hiddenError) return hiddenError;
      if (signal && signal.aborted) return fail("canceled", "Canceled before the star button was pressed.");
      if (!onRepoPage()) {
        return fail("state_changed", "The page changed before the button was pressed. Nothing was changed.");
      }

      attempted = true;
      button.click();
      const waitError = await waitForButtonState(input.starred);
      if (waitError) return waitError;

      const final = await lookup();
      if (final.status === "error" || final.starred !== input.starred) {
        return fail("outcome_unknown", "The button was pressed but GitHub does not report the new state. Read get_star_status before calling again.");
      }
      return {
        status: "ok",
        ...canonical,
        previous_starred: initial.starred,
        starred: final.starred,
        changed: true,
        mutation_attempted: true
      };
    } catch {
      return fail(
        attempted ? "outcome_unknown" : signal && signal.aborted ? "canceled" : "unknown",
        attempted
          ? "The star outcome is unknown. Read get_star_status before calling again."
          : "The repository request failed. Nothing was changed."
      );
    } finally {
      document.documentElement.removeAttribute(lock);
    }
  }
}]
