const tables = all("activity-orders-app history-table");
const history = tables.length === 1 ? tables[0] : null;
const timeLabel = () => read("filter-by-time button")?.replace(/\s*▾$/, "") || null;
const chips = () => all("filter-by-type fds-activity-chip").filter(e => e.querySelector("input")?.checked).map(text);
const rows = () => all(".ag-center-cols-container .ag-row", history);
const more = () => first('.ag-paging-button[aria-label="Next Page"]', history);
const pageNumber = () => read('[data-ref="lbCurrent"]', history);
const historyReady = () => history && visible(history) && !isLoading() && (rows().length || first(".ag-overlay-no-rows-wrapper", history));
