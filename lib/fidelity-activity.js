// The grid may reuse a DOM row after paging or filtering. Bind its reference to the rendered transaction too.
const activities = window.__xwebmcpFidelityActivity ??= new WeakMap();
function activity(row) {
  const cell = key => read(`[col-id="${key}"] .ag-cell-value`, row);
  const fields = { date: cell("date"), description: read(".description", row) || cell("description"), amount: cell("amount"), cash_balance: cell("cashBalance") };
  const key = JSON.stringify([input.account_ref, row.getAttribute("row-id"), fields]);
  if (activities.get(row)?.key !== key) activities.set(row, { key, ref: crypto.randomUUID() });
  return { activity_ref: activities.get(row).ref, ...fields };
}
const toggle = row => first('button[aria-label^="Expand"], button[aria-label^="Collapse"]', row);
const expanded = row => !!toggle(row)?.getAttribute("aria-label").startsWith("Collapse");

function detailFields(row) {
  if (!expanded(row)) return [];
  const grid = row.closest("[role=grid]");
  if (!grid || !row.hasAttribute("row-index")) return [];
  // The detail is a full-width grid row immediately after its parent, not a child of it.
  const index = Number(row.getAttribute("row-index")) + 1;
  const details = all(".ag-full-width-container .ag-row", grid).find(e => e.getAttribute("row-index") === String(index));
  if (!details) return [];
  const allowed = [
    "date", "trade date", "settlement date", "amount", "net amount", "price", "price per share", "quantity",
    "symbol", "symbol description", "type", "commission", "fees", "transaction fee", "status", "action",
    "security type", "principal", "interest", "dividend", "reinvestment price"
  ];
  const fields = [];
  for (const term of all("detail-cell .description-list__term", details)) {
    const label = text(term);
    if (!allowed.includes(label?.toLowerCase())) continue;
    const value = read(".description-list__description", term.parentElement);
    if (!value) return [];
    fields.push({ label, value });
  }
  return fields;
}
