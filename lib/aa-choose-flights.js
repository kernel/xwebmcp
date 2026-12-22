const aaFail = (status, message) => ({ status, message });
const aaPageFailure = () => {
  if (location.origin !== "https://www.aa.com" && location.origin !== "https://login.aa.com") return aaFail("wrong_page", "Open the outbound choose-flights page on https://www.aa.com first.");
  if (/access denied|challenge validation/i.test(document.title) || document.querySelector('iframe[src*="challenge-assets"]')) return aaFail("blocked", "American is showing a human-verification or access-denied page; no availability conclusion was made.");
  if (/too many requests/i.test(document.title)) return aaFail("rate_limited", "American is showing a rate limit. Do not retry automatically.");
  if (location.origin === "https://login.aa.com" || /\/loyalty\/login/.test(location.pathname)) return aaFail("login_required", "The current page requires manual sign-in. No account data was read.");
  if (location.pathname !== "/booking/choose-flights/1") return aaFail("wrong_page", "Run search_flights or manually open outbound choose-flights results first. This tool never navigates.");
  return null;
};
const aaReadOptions = () => {
  const result = aaReadResults();
  switch (result.kind) {
    case "loading": return { failure: aaFail("loading", "American is updating the results. Wait before reading fares.") };
    case "error": return { failure: aaFail("error", "American reported a search error. No availability conclusion was made.") };
    case "no_results": return { failure: aaFail("no_results", "The site explicitly reports no flight results.") };
    case "unconfirmed_date": return { failure: aaFail("site_changed", "Could not identify the selected departure date.") };
    case "unknown_count": return { failure: aaFail("site_changed", "The results count is missing or unrecognized.") };
    case "missing_rows": return { failure: aaFail("site_changed", "No outbound flight rows have rendered.") };
  }
  const options = result.flights.flatMap(({ row_index, fares }) => fares.map(({ fare_index, option }) => ({
    key: JSON.stringify({ row_index, fare_index, ...option }), option
  })));
  return { ...result, options };
};
const aaOptionId = async ({ key }) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return "aa_" + [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
};
