const aaSearchNotice = (visible) => {
  let empty = false;
  for (const el of document.querySelectorAll("[role=alert],.error,.error-message,.message,.no-results h2")) {
    if (!visible(el)) continue;
    const text = el.textContent.trim();
    if (!text) continue;
    if (/our system is having trouble|something went wrong|unable to process|invalid (?:airport|date)/i.test(text)) return "error";
    if (/no flights (are |were )?(available|found)|could(n.t| not) find (any )?flights|no results/i.test(text)) empty = true;
    else if (el.matches(".error,.error-message")) return "error";
  }
  return empty ? "empty" : null;
};
const aaResultsState = (visible, countPattern) => {
  const loading = (root) => {
    const markers = root.querySelectorAll('agc-loading, app-loader-overlay, [aria-busy="true"], .loading-spinner, .busy-overlay');
    for (const marker of markers) {
      if (!visible(marker)) continue;
      const { width, height } = marker.getBoundingClientRect();
      if (width > 0 && height > 0) return true;
    }
    return [...root.querySelectorAll("*")].some(e => e.shadowRoot && loading(e.shadowRoot));
  };
  if (document.readyState !== "complete" || loading(document)) return { loading: true };
  const counts = [...document.querySelectorAll(".result-count")].filter(visible).map(e => {
    const match = e.textContent.trim().match(countPattern);
    return match ? Number(match[1].replaceAll(",", "")) : null;
  });
  const total = counts[0] ?? null;
  if (counts.some(n => n !== total)) return { loading: true };
  if (total === 0) {
    const offered = 'button.btn-flight:not([disabled]):not([aria-disabled="true"]) .per-pax-amount';
    const prices = document.querySelectorAll(`.flight-row ${offered}, .slice-details ${offered}`);
    if ([...prices].some(e => visible(e) && e.textContent.trim())) return { loading: true };
  }
  return { loading: false, total };
};
