// Validate the encoded URL segment while keeping the site's original spelling for record lookups.
const vsPageId = (pathname, kind) => {
  const match = /^\/([A-Za-z0-9._~%-]{1,300})\/(production|venue)\/([1-9]\d{0,11})\/?$/.exec(pathname);
  if (!match || match[2] !== kind) return null;
  try {
    const slug = decodeURIComponent(match[1]);
    if (slug === "." || slug === ".." || /[/\\?#%\u0000-\u001f\u007f]/.test(slug)) return null;
  } catch { return null; }
  return Number(match[3]);
};
