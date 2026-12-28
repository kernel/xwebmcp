const pageButton = direction => first(`.ag-paging-button[aria-label="${direction} Page"]`, history);
const searchText = () => first("activity-orders-app filter-by-search input")?.value.trim();
function count(label) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(label)) return null;
  const n = Number(label.replaceAll(",", ""));
  return Number.isSafeInteger(n) ? n : null;
}
function pageRange() {
  const size = rows().length;
  const page = pageNumber();
  const pages = read('[data-ref="lbTotal"]', history);
  if (!page && !pages && !first(".ag-paging-panel", history) && !more()) {
    // Small results have no pager. Don't infer completeness from rendered rows alone.
    const grid = first("[role=grid]", history);
    const rowCount = count(grid?.getAttribute("aria-rowcount"));
    const details = all(".ag-full-width-container .ag-row", history).length;
    const complete = !size || rowCount === size + 1 + details;
    return { page, pages, first_row: size && complete ? 1 : null, last_row: size && complete ? size : null, total_count: complete ? size : null };
  }
  const firstRow = count(read('[data-ref="lbFirstRowOnPage"]', history));
  const lastRow = count(read('[data-ref="lbLastRowOnPage"]', history));
  const total = count(read('[data-ref="lbRecordCount"]', history));
  const current = count(page);
  const last = count(pages);
  if (!current || !last || current > last || !firstRow || !lastRow || !total) return null;
  if (lastRow > total || lastRow - firstRow + 1 !== size) return null;
  if ((current === 1) !== (firstRow === 1) || (current === last) !== (lastRow === total)) return null;
  return { page, pages, first_row: firstRow, last_row: lastRow, total_count: total };
}
