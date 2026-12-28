// Keep references in the document, not in URLs, cookies or storage. A reordered list must not change their meaning.
const refs = window.__xwebmcpFidelityAccounts ??= new Map();
function accounts() {
  return all(".acct-selector__acct-wrapper").map(row => {
    const number = read(".acct-selector__acct-num", row);
    if (number && !refs.has(number)) refs.set(number, crypto.randomUUID());
    return { row, number, ref: refs.get(number), selected: row.classList.contains("selected-hint") };
  });
}
function selectedAccount() {
  const list = accounts();
  const selected = list.filter(a => a.selected);
  if (selected.length !== 1) return null;
  const account = selected[0];
  const title = read("h1.portfolio-dashboard__container-content--title span:not(.sr-only)");
  if (!account.number || location.hash !== "#" + account.number || !title || title !== read(".acct-selector__acct-name", account.row)) return null;
  return list.filter(a => a.ref === account.ref).length === 1 ? account : null;
}
function currentTab() {
  const selected = read(".new-tab-root.selected .tab-label");
  return Object.keys(tabNames).find(key => selected === tabNames[key] && location.pathname === portfolio + key) || null;
}
function checkAccount(tab) {
  if (!onPortfolio() || (tab && currentTab() !== tab)) return fail("wrong_page", "Use navigate_to_page to open " + (tab || "the portfolio") + " and check get_page_context.");
  if (isLoading() || Date.now() < window.__xwebmcpFidelityWaitUntil) return fail("not_ready", "Wait for get_page_context to settle.");
  if (selectedAccount()?.ref !== input.account_ref) return fail("wrong_account", "Call list_accounts and select one account with navigate_to_page before reading it.");
}
