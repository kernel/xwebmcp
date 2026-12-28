function tabControl(key) {
  return all("a.new-tab__tab").find(a => enabled(a) && read(".tab-label", a) === tabNames[key] &&
    a.origin === location.origin && a.pathname === portfolio + key);
}
function accountControl(row) {
  const a = row?.closest("a");
  return enabled(a) && a.origin === location.origin && a.pathname === portfolio + "summary" ? a : null;
}
