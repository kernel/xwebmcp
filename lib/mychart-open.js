const openDetail = (selector, ref, route, listTool) => {
  const link = all(selector).find(node => reference(node) === ref);
  const usable = () => link?.isConnected && visible(link) && link.origin === location.origin &&
    link.pathname.toLowerCase() === route && link.getAttribute("aria-disabled") !== "true";
  if (!usable()) return fail("stale_reference", `Call ${listTool} again and choose a current reference.`);
  const href = link.href;
  setTimeout(() => {
    if (usable() && link.href === href) link.click();
  }, 100);
  return { status: "scheduled", next_step: "Rediscover tools after navigation and call get_page_context to confirm arrival." };
};
