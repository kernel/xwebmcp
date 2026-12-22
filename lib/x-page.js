// x.com page model shared by the x.com read tools. It reads what the open page already shows and never requests,
// clicks, scrolls or navigates. Selectors use links, roles and attributes, because X's styling classes change.
const xHandle = "[A-Za-z0-9_]{1,15}";
const xPostPath = new RegExp(`^/(${xHandle})/status/([1-9][0-9]{0,24})$`);
const xFail = (error_kind, error_message) => ({ status: "error", error_kind, error_message });
// True on X's sign-in page when X sent the tab there instead of showing path.
const xLoginInsteadOf = path => /^\/(?:login|i\/flow\/login|i\/jf\/onboarding)(?:\/|$)/.test(location.pathname)
  && (new URLSearchParams(location.search).get("redirect_after_login") ?? "").toLowerCase().startsWith(path.toLowerCase());
const xMainText = () => document.querySelector("main")?.textContent ?? "";
// Visible text, without the "Show more" button X puts inside a shortened post.
const xText = node => {
  if (!node) return "";
  if (node.nodeType === 3) return node.data;
  if (node.localName === "button") return "";
  if (node.localName === "img") return node.getAttribute("alt") ?? "";
  return [...node.childNodes].map(xText).join("");
};
// A post ID holds its creation time in milliseconds; IDs from before November 2010 do not.
const xPublishedAt = id => {
  const value = BigInt(id);
  return value < 29700859247n ? null : new Date(Number((value >> 22n) + 1288834974657n)).toISOString();
};
// One post card, or null when the card has no permalink. A quoted post is a nested article inside role="link".
const xPost = article => {
  const own = selector => [...article.querySelectorAll(selector)].filter(node => node.closest("article") === article && !node.closest('[role="link"]'));
  const permalink = own('a[href*="/status/"]').find(link => xPostPath.test(link.getAttribute("href")));
  if (!permalink) return null;
  const [path, handle, post_id] = xPostPath.exec(permalink.getAttribute("href"));
  // The author's links show an avatar, the display name and the @handle; a display name can equal the @handle.
  const names = own(`a[href="/${handle}"]`).map(link => xText(link).trim()).filter(Boolean);
  if (!names.length) return null;
  const name = names.find(value => value !== "@" + handle) ?? names[0];
  const body = own('div[dir="auto"][lang]').find(node => !node.closest("a"));
  const text = xText(body).trim();
  return {
    post_id,
    url: "https://x.com" + path,
    author_handle: handle,
    author_name: name.slice(0, 200),
    text: text.slice(0, 4000),
    text_truncated: text.length > 4000 || !!body?.querySelector("button"),
    published_at: xPublishedAt(post_id)
  };
};
const xPosts = () => [...document.querySelectorAll("main article")]
  .filter(article => !article.parentElement.closest("article"))
  .map(xPost)
  .filter(Boolean);
// X renders after load, so wait up to five seconds for read() to return something.
const xWait = async (read, signal) => {
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) return xFail("canceled", "The read was canceled.");
    const value = read();
    if (value || attempt === 50) return value || null;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
};
