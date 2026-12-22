import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { Document } from "./etsy-dom.mjs";

// Fabricated pages that follow the markup x.com rendered on 2026-12-22. No live account, network or page state is used.
const names = ["draft_post", "get_post", "get_profile", "search_posts"];
const sources = Object.fromEntries(names.map(name => [name, readFileSync(new URL(`../domains/x.com/${name}.js`, import.meta.url), "utf8")]));
const ID = "2135098332821311956";
const PATH = `/example_public/status/${ID}`;
const URL_ = "https://x.com" + PATH;
const plain = value => JSON.parse(JSON.stringify(value));

const body = (text, more = "") => `<div class="whitespace-pre-wrap" dir="auto" lang="en"><span>${text}</span>${more}</div>`;
const showMore = ' <button type="button">Show more</button>';
function card({ handle = "example_public", name = "Example Public", id = ID, content = body("A fabricated post."), quote = "" } = {}) {
  return `<article><div><div><a href="/${handle}"><div><img alt="@${handle}"></div></a><a href="/${handle}"><div dir="auto">${name}</div></a><a href="/${handle}"><span dir="ltr">@${handle}</span></a></div>${content}${quote}<a href="/${handle}/status/${id}/photo/1"></a><a href="/${handle}/status/${id}">Dec 21</a></div></article>`;
}
const quoted = `<article><div role="link"><div><div dir="auto">Quoted Author</div></div>${body("QUOTED TEXT")}</div></article>`;
const page = (content, head = "") => `<html><head><title>X</title>${head}</head><body><main>${content}</main></body></html>`;
const profile = ({ handle = "example_public", name = "Example Public", bio = "Fabricated bio.", followers = "verified_followers" } = {}) => page(`<div><div><h1 dir="auto">${name}</h1><span dir="ltr">@${handle}</span></div>${bio && `<div dir="auto"><span>${bio}</span></div>`}<div><a href="/${handle}/following"><div><span>115</span> <span>Following</span></div></a><a href="/${handle}/${followers}"><div><span>92M</span> <span>Followers</span></div></a></div></div>${card()}`);
const login = path => "https://x.com/i/jf/onboarding/web?redirect_after_login=" + encodeURIComponent(path) + "&mode=login";

function conforms(schema, value) {
  if ("const" in schema && value !== schema.const) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type && ![schema.type].flat().some(type => type === "null" ? value === null : type === "integer" ? Number.isInteger(value) : type === "array" ? Array.isArray(value) : type === "object" ? value !== null && typeof value === "object" && !Array.isArray(value) : typeof value === type)) return false;
  if (schema.oneOf && schema.oneOf.filter(branch => conforms(branch, value)).length !== 1) return false;
  if (typeof value === "string" && (value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? Infinity) || (schema.pattern && !new RegExp(schema.pattern).test(value)))) return false;
  if (typeof value === "number" && (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity))) return false;
  if (Array.isArray(value) && (value.length < (schema.minItems ?? 0) || value.length > (schema.maxItems ?? Infinity) || (schema.items && !value.every(item => conforms(schema.items, item))))) return false;
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    if (schema.required?.some(key => !Object.hasOwn(value, key))) return false;
    if (schema.additionalProperties === false && Object.keys(value).some(key => !(key in schema.properties))) return false;
    if (schema.properties && Object.entries(schema.properties).some(([key, child]) => key in value && !conforms(child, value[key]))) return false;
  }
  return true;
}
// after: [n, html] replaces the page after n waits, as X does when it renders late.
function harness(name, { url = "https://x.com/example_other", html = page(""), after, signal } = {}) {
  const assigned = [];
  let waits = 0;
  const at = new URL(url);
  const sandbox = {
    URL, URLSearchParams, document: new Document(html),
    location: { origin: at.origin, pathname: at.pathname, search: at.search, href: at.href, assign: value => assigned.push(value) },
    setTimeout(fn) { if (++waits === after?.[0]) sandbox.document = new Document(after[1]); queueMicrotask(fn); },
    fetch() { throw new Error("x.com tools must not send requests"); }
  };
  const [definition] = runInNewContext(`(${sources[name]})`, sandbox);
  // Rebuild execute from its source, as the page runtime does, so an outer closure would fail here.
  const execute = runInNewContext(`(${definition.execute.toString()})`, sandbox);
  return {
    definition, assigned, get waits() { return waits; },
    async run(input) {
      const output = plain(await execute(input, { signal }));
      assert.ok(conforms(plain(definition.tool.outputSchema), output), JSON.stringify(output));
      return output;
    }
  };
}
const readPost = (html, options = {}) => harness("get_post", { url: URL_, html, ...options }).run({ post_url: options.post_url ?? URL_ });

test("no tool sends requests, and only draft_post navigates", () => {
  for (const name of names) {
    assert.doesNotMatch(sources[name], /\bfetch\s*\(|XMLHttpRequest|sendBeacon|\.click\(|scroll(?:To|By|IntoView)\(/);
    assert.equal(/location\.assign/.test(sources[name]), name === "draft_post");
    const { definition } = harness(name);
    assert.equal(definition.kind, "page");
    assert.equal(definition.tool.annotations.readOnlyHint, name !== "draft_post");
    assert.equal(definition.tool.annotations.destructiveHint, false);
  }
});
test("invalid input is refused before anything else", async () => {
  const cases = {
    draft_post: [{ text: " " }, { text: "x".repeat(4001) }, { text: "x\u0000" }, { text: "\ud800" }, { text: "日".repeat(1000) }, { text: "x", publish: true }, { text: "x", reply_to_url: URL_ + "?s=20" }, { text: "x", reply_to_url: "https://x.com/i/chat" }],
    get_post: [{ post_url: URL_ + "?s=20" }, { post_url: URL_ + "\n" }, { post_url: URL_.replace("https:", "http:") }, { post_url: URL_.replace("x.com/", "x.com.evil/") }, { post_url: "https://x.com/example_public/status/0" }, { post_url: URL_, extra: 1 }],
    get_profile: [{ handle: "home" }, { handle: "../messages" }, { handle: "a".repeat(16) }, { handle: "example_public\n" }, { handle: "example_public", extra: 1 }],
    search_posts: [{ query: " " }, { query: "x\n" }, { query: "\ud800" }, { query: "x".repeat(201) }, { query: "x", limit: 0 }, { query: "x", limit: 21 }, { query: "x", limit: 1.5 }, { query: "x", mode: "people" }, { query: "x", extra: 1 }]
  };
  for (const name of names) for (const input of [undefined, null, [], {}, { unknown: "x" }, ...cases[name]]) {
    const h = harness(name);
    assert.equal((await h.run(input)).error_kind, "invalid_input", `${name} ${JSON.stringify(input)}`);
    assert.equal(h.waits, 0);
    assert.deepEqual(h.assigned, []);
  }
});

test("draft_post opens X's composer and does not claim more than that", async () => {
  const h = harness("draft_post");
  const out = await h.run({ text: "Hi & bye 🚀\nSecond line." });
  assert.equal(out.status, "navigation_scheduled");
  assert.match(out.next_step, /sign-in page when signed out/);
  assert.equal(out.action, "post");
  assert.equal(out.character_count, 23);
  assert.deepEqual(h.assigned, [out.compose_url]);
  const compose = new URL(out.compose_url);
  assert.equal(compose.origin + compose.pathname, "https://x.com/intent/post");
  assert.equal(compose.searchParams.get("text"), "Hi & bye 🚀\nSecond line.");
  assert.equal(compose.searchParams.has("in_reply_to"), false);
});
test("draft_post passes the reply target", async () => {
  const out = await harness("draft_post").run({ text: "Hello", reply_to_url: URL_ });
  assert.equal(out.action, "reply");
  assert.equal(new URL(out.compose_url).searchParams.get("in_reply_to"), ID);
});
test("draft_post opens nothing when canceled", async () => {
  const h = harness("draft_post", { signal: AbortSignal.abort() });
  assert.equal((await h.run({ text: "Hello" })).error_kind, "canceled");
  assert.deepEqual(h.assigned, []);
});

test("get_post reads the open post, not the posts around it", async () => {
  const parent = card({ handle: "parent", name: "Parent", id: "2135000000000000000", content: body("PARENT") });
  const reply = card({ handle: "replier", name: "Replier", id: "2135100000000000000", content: body("REPLY") });
  const out = await readPost(page(parent + card() + reply));
  assert.deepEqual(out, { status: "ok", post: { post_id: ID, url: URL_, author_handle: "example_public", author_name: "Example Public", text: "A fabricated post.", text_truncated: false, published_at: "2026-12-21T19:41:25.410Z" } });
});
test("get_post never returns quoted text as the post's own", async () => {
  assert.equal((await readPost(page(card({ quote: quoted })))).post.text, "A fabricated post.");
  assert.equal((await readPost(page(card({ content: "", quote: quoted })))).post.text, "");
  const flat = `<div role="link">${body("QUOTED TEXT")}</div>`;
  assert.equal((await readPost(page(card({ content: "", quote: flat })))).post.text, "");
});
test("get_post keeps emoji images, drops Show more and reports shortened text", async () => {
  const out = await readPost(page(card({ content: body('Hi <img alt="🚀">', showMore) })));
  assert.equal(out.post.text, "Hi 🚀");
  assert.equal(out.post.text_truncated, true);
  const long = await readPost(page(card({ content: body("x".repeat(5000)) })));
  assert.equal(long.post.text.length, 4000);
  assert.equal(long.post.text_truncated, true);
});
test("get_post handles a display name equal to the handle", async () => {
  assert.equal((await readPost(page(card({ name: "@example_public" })))).post.author_name, "@example_public");
});
test("get_post takes the time of an old post from the page's own metadata", async () => {
  const url = "https://x.com/example_public/status/20";
  const head = canonical => `<meta property="og:url" content="${canonical}"><meta property="article:published_time" content="2006-03-21T20:50:14.000Z">`;
  const read = canonical => harness("get_post", { url, html: page(card({ id: "20" }), head(canonical)) }).run({ post_url: url });
  assert.equal((await read(url)).post.published_at, "2006-03-21T20:50:14.000Z");
  assert.equal((await read(URL_)).post.published_at, null);
});
test("get_post follows X's own handle correction", async () => {
  const out = await readPost(page(card()), { post_url: `https://x.com/i/status/${ID}` });
  assert.equal(out.post.url, URL_);
});
test("get_post waits for a late render, then gives up", async () => {
  const late = harness("get_post", { url: URL_, after: [3, page(card())] });
  assert.equal((await late.run({ post_url: URL_ })).status, "ok");
  assert.equal(late.waits, 3);
  const never = harness("get_post", { url: URL_ });
  assert.equal((await never.run({ post_url: URL_ })).error_kind, "site_changed");
  assert.equal(never.waits, 50);
});
test("get_post reports a missing post, and a post on another page", async () => {
  assert.equal((await readPost(page("<span>Hmm...this page doesn’t exist. Try searching for something else.</span>"))).error_kind, "not_found");
  assert.deepEqual(await readPost(page(card()), { url: "https://x.com/example_public" }), { status: "wrong_page", entry_url: URL_ });
});

test("get_profile reads the open profile", async () => {
  const out = await harness("get_profile", { url: "https://x.com/Example_Public", html: profile() }).run({ handle: "@EXAMPLE_public" });
  assert.deepEqual(out, { status: "ok", profile: { handle: "example_public", url: "https://x.com/example_public", display_name: "Example Public", bio: "Fabricated bio.", bio_truncated: false, followers_text: "92M", following_text: "115" } });
});
test("get_profile handles no bio, a long bio and the other followers link", async () => {
  const read = options => harness("get_profile", { url: "https://x.com/example_public", html: profile(options) }).run({ handle: "example_public" });
  assert.equal((await read({ bio: "" })).profile.bio, "");
  const long = (await read({ bio: "b".repeat(1200) })).profile;
  assert.equal(long.bio.length, 1000);
  assert.equal(long.bio_truncated, true);
  assert.equal((await read({ followers: "followers" })).profile.followers_text, "92M");
});
test("get_profile reports missing, mismatched and unopened profiles", async () => {
  const url = "https://x.com/example_public";
  const read = options => harness("get_profile", { url, ...options }).run({ handle: "example_public" });
  assert.equal((await read({ html: page("<span>This account doesn't exist</span>") })).error_kind, "not_found");
  assert.equal((await read({ html: profile({ handle: "example_other" }) })).error_kind, "site_changed");
  assert.deepEqual(await read({ url: "https://x.com/home" }), { status: "wrong_page", entry_url: url });
});

const results = [1, 2, 3].map(n => card({ id: `213509833282131195${n}`, content: body(`Result ${n}`) })).join("");
test("search_posts reads loaded results up to limit", async () => {
  const h = harness("search_posts", { url: "https://x.com/search?q=example%20query&src=typed_query&f=live", html: page(results) });
  const out = await h.run({ query: "example query", mode: "latest", limit: 2 });
  assert.deepEqual(out.posts.map(post => post.text), ["Result 1", "Result 2"]);
  assert.equal(out.loaded_count, 3);
});
test("search_posts returns the search to open when the tab shows something else", async () => {
  for (const url of ["https://x.com/home", "https://x.com/search?q=other", "https://x.com/search?q=a%20%26%20b", "https://x.com/search?q=a%20%26%20b&f=media"]) {
    const out = await harness("search_posts", { url, html: page(results) }).run({ query: "a & b", mode: "latest" });
    assert.equal(out.status, "wrong_page");
    const entry = new URL(out.entry_url);
    assert.equal(entry.searchParams.get("q"), "a & b");
    assert.equal(entry.searchParams.get("f"), "live");
  }
  const longest = await harness("search_posts").run({ query: "日".repeat(200), mode: "latest" });
  assert.equal(longest.status, "wrong_page");
});
test("search_posts separates no results from a page that did not render", async () => {
  const read = html => harness("search_posts", { url: "https://x.com/search?q=example", html }).run({ query: "example" });
  assert.equal((await read(page("<span>No results for \"example\"</span>"))).status, "no_results");
  assert.equal((await read(page(""))).error_kind, "site_changed");
});

test("reads report login_required only when X asked for sign-in instead of that page", async () => {
  for (const [name, input, path] of [["get_post", { post_url: URL_ }, PATH], ["get_profile", { handle: "example_public" }, "/example_public"], ["search_posts", { query: "example" }, "/search?q=example"]]) {
    assert.equal((await harness(name, { url: login(path) }).run(input)).error_kind, "login_required");
    assert.equal((await harness(name, { url: login("/explore") }).run(input)).status, "wrong_page");
  }
});
test("reads stop when canceled", async () => {
  for (const [name, input, url] of [["get_post", { post_url: URL_ }, URL_], ["get_profile", { handle: "example_public" }, "https://x.com/example_public"], ["search_posts", { query: "example" }, "https://x.com/search?q=example"]]) {
    assert.equal((await harness(name, { url, signal: AbortSignal.abort() }).run(input)).error_kind, "canceled");
  }
});
