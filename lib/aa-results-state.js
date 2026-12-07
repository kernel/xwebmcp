const aaResultsState = (visible) => {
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
  const count = [...document.querySelectorAll(".result-count")].find(visible);
  return { loading: false, count };
};
