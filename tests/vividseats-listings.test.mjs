// The vividseats.com listings tools against a simulated event page: list_listings reads what the page shows and never
// changes it; set_ticket_quantity, set_listing_sort, set_listing_filters and show_more_listings press the page's own
// controls once and confirm what the page then shows.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validate } from "./google-flights-dom.mjs";
import { EVENT_PATH, Node, VividPage, listing, invoke, tool } from "./vividseats-listings-page.mjs";

const registry = JSON.parse(readFileSync(new URL("../registry.json", import.meta.url), "utf8"));
const READ = "list_listings";
const ACTIONS = ["set_ticket_quantity", "set_listing_sort", "set_listing_filters", "show_more_listings"];
const OPEN = "open_event_listings";
const EVENT_URL = "https://www.vividseats.com" + EVENT_PATH;

// The cheapest row sells only one ticket, so a quantity of 2 drops it; fillers make the panel load in batches.
const LISTINGS = [
  listing("VB1", "Section 417", "6", 177, { deal: 7.6, label: "Very Good", badges: ["Lowest Price in Section"] }),
  listing("VB2", "Section 414", "7", 178, { deal: 8.7, perks: ["super-seller"] }),
  listing("VB3", "Section 102", "20", 277, { zone: "19995", splits: [2, 3, 4], deal: 9.4, label: "Excellent" }),
  listing("VB4", "Section 222", "3", 150, { zone: "19992", splits: [1] }),
  listing("VB5", "Section 419", "4", 185, { splits: [2, 3, 4], deal: 8.1, perks: ["super-seller"] }),
  ...Array.from({ length: 40 }, (_, i) => listing("VBF" + i, "Section 3" + String(i).padStart(2, "0"), String(i + 1), 200 + i, { zone: i % 2 ? "19992" : "19700", deal: 6 + (i % 4) }))
];
const page = (options = {}) => new VividPage({ listings: LISTINGS, ...options });
// Everything a read must leave alone.
const pageState = p => JSON.stringify({ query: p.query, presses: p.presses, menus: Object.values(p.menus).filter(Boolean).length, loaded: p.loaded, prompt: p.prompt });
const ids = out => out.listings.map(l => [l.listing_id, l.price_per_ticket]);

test("every listings tool is one expression with typed schemas and a matching registry entry", () => {
  for (const name of [READ, ...ACTIONS, OPEN]) {
    const source = readFileSync(new URL(`../domains/vividseats.com/${name}.js`, import.meta.url), "utf8");
    assert.equal(source.trimEnd().endsWith(";"), false);
    assert.equal(/\b(Buffer|require|process)\b/.test(source), false);
    const definition = tool(name);
    const entry = registry.tools.find(t => t.domain === "vividseats.com" && t.tool === name);
    assert.ok(entry, name + " registry entry");
    assert.equal(entry.kind, definition.kind);
    assert.deepEqual(entry.url_patterns, [...definition.match.url_patterns]);
    assert.equal(definition.tool.inputSchema.additionalProperties, false);
    assert.equal(definition.tool.annotations.readOnlyHint, name === READ);
    assert.equal(definition.tool.annotations.destructiveHint, false);
    if (name === OPEN) {
      assert.equal(definition.kind, "cdp");
      continue;
    }
    const body = definition.execute.toString();
    assert.equal(/\b(location\.assign|location\.href\s*=|location\.reload|\.submit\(|requestSubmit|history\.)/.test(body), false, name + " must not navigate");
    assert.equal(/\bfetch\(/.test(body), false, name + " reads the page, not the site's API");
    // cdp only where it is needed: open_event_listings navigates and reads the destination; sort and filters are the
    // documented exception, because the page's analytics navigate cross-origin iframes on those changes.
    if (definition.kind === "cdp") {
      assert.ok(["set_listing_sort", "set_listing_filters"].includes(name));
      assert.match(body, /vslRunSteps/);
      assert.match(entry.notes, /CDP exception/);
    }
  }
});

test("list_listings reads the panel as the page shows it and leaves the page alone", async () => {
  const p = page();
  const before = pageState(p);
  const out = await invoke(p, READ);
  assert.equal(pageState(p), before);
  assert.equal(out.status, "ok");
  assert.deepEqual(ids(out), p.visible());
  assert.deepEqual(out.page, { url: "https://www.vividseats.com/example-band-tickets-springfield-example-hall-10-10-2099/production/6001", production_id: 6001, event_name: "Example Band", venue: "Example Hall", date_text: "Sat, Oct 10 at 7:30pm", quantity_prompt: true });
  assert.equal(out.view.quantity, null);
  assert.equal(out.view.quantity_label, "Any Quantity");
  assert.equal(out.view.sort, "lowest_price");
  assert.deepEqual(out.view.zones.map(z => [z.id, z.name, z.selected]), [["19992", "200 Level - Corner", false], ["19700", "400 Level", false], ["19995", "Floor", false]]);
  assert.deepEqual(out.results, { state: "ready", announced_listings: 45, rendered_rows: 20, skipped_rows: 0, offset: 0, limit: 20, returned_rows: 20, next_offset: null, more_on_page: true });
  assert.equal(out.price_group_id, "416");
  assert.deepEqual(out.listings[0], { position: 1, listing_id: "VB4", section: "Section 222", row: "3", tickets_text: "1 ticket", min_tickets: 1, max_tickets: 1, price_per_ticket: 150, price_text: "$150", fees_included: true, deal_score: 8.5, deal_label: "Great", badges: [] });
  assert.equal(out.listings.find(l => l.listing_id === "VB5").tickets_text, "2–4 tickets");
  assert.match(out.next_steps[0], /How many tickets\?.*set_ticket_quantity/);
  const read = await invoke(p, READ, { offset: 18, limit: 5 });
  assert.deepEqual(read.listings.map(l => l.position), [19, 20]);
  assert.equal(read.results.next_offset, null);
  assert.equal((await invoke(p, READ, { limit: 5 })).results.next_offset, 5);
  assert.equal(pageState(p), before);
});

test("set_ticket_quantity answers the page's prompt; the panel then lists only rows sold together in that quantity", async () => {
  const p = page();
  const out = await invoke(p, "set_ticket_quantity", { quantity: 2 });
  assert.equal(out.status, "changed");
  assert.equal(out.clicked, true);
  assert.deepEqual(p.presses, ["prompt 2"]);
  assert.equal(p.params.get("quantity"), "2");
  assert.equal(out.page.quantity_prompt, false);
  assert.equal(out.view.quantity, 2);
  assert.deepEqual(ids(out), p.visible());
  assert.equal(out.listings.some(l => l.listing_id === "VB4"), false);
  assert.equal(out.listings[0].listing_id, "VB1");
  const again = await invoke(p, "set_ticket_quantity", { quantity: 2 });
  assert.equal(again.status, "unchanged");
  assert.equal(again.clicked, false);
  assert.deepEqual(p.presses, ["prompt 2"]);
});

test("set_ticket_quantity chooses in the quantity menu it opens by hovering and closes it again", async () => {
  const p = page({ query: "quantity=2" });
  const out = await invoke(p, "set_ticket_quantity", { quantity: 3, limit: 5 });
  assert.equal(out.status, "changed");
  assert.deepEqual(p.presses, ["quantity 3"]);
  assert.equal(p.menus.quantity, null);
  assert.equal(out.view.quantity_label, "3 Tickets");
  assert.deepEqual(ids(out), p.visible().slice(0, 5));
  assert.deepEqual(out.listings.map(l => l.listing_id).slice(0, 2), ["VB5", "VB3"]);
});

test("set_listing_sort chooses the page's sort entry, closes the menu and reads the re-ordered panel", async () => {
  const p = page({ query: "quantity=2" });
  const out = await invoke(p, "set_listing_sort", { sort: "highest_price" });
  assert.equal(out.status, "changed");
  assert.deepEqual(p.presses, ["sort highest-price"]);
  assert.equal(p.params.get("sort"), "highest_price");
  assert.equal(p.menus.sort, null);
  assert.equal(out.view.sort, "highest_price");
  assert.deepEqual(ids(out), p.visible());
  const back = await invoke(p, "set_listing_sort", { sort: "lowest_price" });
  assert.equal(back.status, "changed");
  assert.equal(p.params.has("sort"), false);
  assert.equal((await invoke(p, "set_listing_sort", { sort: "lowest_price" })).status, "unchanged");
  assert.deepEqual(p.presses, ["sort highest-price", "sort lowest-price"]);
});

for (const [name, query, input] of [
  ["set_ticket_quantity", "quantity=1", { quantity: 2 }],
  ["set_listing_sort", "quantity=2", { sort: "highest_price" }],
  ["set_listing_filters", "quantity=2", { deal_score_min: 9 }],
]) {
  test(name + " withholds quotes when the controls update but the panel still shows the old rows", async () => {
    const p = page({ query });
    const stale = p.shown();
    p.shown = () => stale;
    const out = await invoke(p, name, { ...input, limit: 1 });
    assert.equal(out.status, "unconfirmed");
    assert.equal(out.clicked, true);
    assert.deepEqual(out.listings, []);
    assert.equal(out.results.returned_rows, 0);
    assert.ok(!out.available_actions.some(a => a.tool === "prepare_ticket_selection" && a.enabled));

    const again = await invoke(p, READ);
    assert.equal(again.status, "not_ready");
    assert.deepEqual(again.listings, []);
  });
}

test("an unchanged one-row panel cannot confirm a new sort", async () => {
  const p = page({ query: "quantity=2", listings: [LISTINGS[0]] });
  const out = await invoke(p, "set_listing_sort", { sort: "highest_price" });
  assert.equal(out.status, "unconfirmed");
  assert.deepEqual(out.listings, []);
});

test("the same listing can confirm quantity when its displayed ticket count changes", async () => {
  const p = page({ query: "quantity=1", listings: [listing("VB1", "Balcony", "A", 177, { splits: [1] })] });
  p.change = () => { p.listings[0].splits = [2]; p.render(); };
  const out = await invoke(p, "set_ticket_quantity", { quantity: 2 });
  assert.equal(out.status, "changed");
  assert.equal(out.listings[0].tickets_text, "2 tickets");
});

test("a stale visible score on an otherwise unreadable row still contradicts a minimum", async () => {
  const p = page({ query: "quantity=2", listings: [
    listing("bad id!", "Balcony", "A", 177, { deal: 7.6 }), LISTINGS[2]
  ] });
  const stale = p.shown();
  p.shown = () => stale;
  const out = await invoke(p, "set_listing_filters", { deal_score_min: 9 });
  assert.equal(out.status, "unconfirmed");
  assert.deepEqual(out.listings, []);
});

test("a different count cannot confirm highest-price order while a cheaper row still leads", async () => {
  const p = page({ query: "quantity=2" });
  const stale = p.shown();
  p.shown = () => p.params.has("sort") ? stale.slice(1) : stale;
  const out = await invoke(p, "set_listing_sort", { sort: "highest_price", limit: 1 });
  assert.equal(out.status, "unconfirmed");
  assert.deepEqual(out.listings, []);
});

test("actions other than set_ticket_quantity refuse while the 'How many tickets?' prompt is open", async () => {
  for (const [name, input] of [["set_listing_sort", { sort: "deal_score" }], ["set_listing_filters", { deal_score_min: 8 }], ["show_more_listings", {}]]) {
    const p = page();
    const out = await invoke(p, name, input);
    assert.equal(out.status, "unavailable", name);
    assert.equal(out.clicked, false);
    assert.match(out.message, /set_ticket_quantity/);
    assert.deepEqual(p.presses, []);
  }
});

test("set_listing_filters drives the zone buttons, price boxes, Deal Score and perks, and confirms each by the page", async () => {
  const p = page({ query: "quantity=2" });
  const out = await invoke(p, "set_listing_filters", { zones: ["400 Level"], max_price: 200, deal_score_min: 8, perks: ["super_seller"] });
  assert.equal(out.status, "changed");
  assert.deepEqual(out.applied, ["zones", "max_price", "deal_score_min", "perks"]);
  assert.deepEqual(out.not_applied, []);
  assert.deepEqual(p.presses, ["zone 400 Level", "maxPrice 200", "deal 8", "perk super-seller"]);
  assert.deepEqual(Object.values(p.menus).filter(Boolean), []);
  assert.deepEqual({ zones: out.view.zones.filter(z => z.selected).map(z => z.name), max: out.view.max_price, deal: out.view.deal_score_min, perks: out.view.perks }, { zones: ["400 Level"], max: 200, deal: 8, perks: ["super_seller"] });
  assert.deepEqual(ids(out), p.visible());
  assert.deepEqual(ids(out), [["VB2", 178], ["VB5", 185]]);
  // Exact sets: no zones and no perks, Any Score, and a minimum.
  const wider = await invoke(p, "set_listing_filters", { zones: [], perks: [], deal_score_min: null, min_price: 180 });
  assert.equal(wider.status, "changed");
  assert.deepEqual(p.presses.slice(4), ["zone 400 Level", "minPrice 180", "deal 0", "perk super-seller"]);
  assert.deepEqual({ min: wider.view.min_price, max: wider.view.max_price, deal: wider.view.deal_score_min, perks: wider.view.perks, zones: wider.view.zones.filter(z => z.selected) }, { min: 180, max: 200, deal: null, perks: [], zones: [] });
  assert.equal((await invoke(p, "set_listing_filters", { min_price: 180, zones: [] })).status, "unchanged");
});

test("each filter waits for its own listings before quoting the final price range", async () => {
  const p = page({ query: "quantity=2" });
  p.change = () => {
    if (!p.params.has("maxPrice")) p.render();
    else p.later(2500, () => p.render());
  };
  const out = await invoke(p, "set_listing_filters", { zones: ["400 Level"], max_price: 185 });
  assert.equal(out.status, "changed");
  assert.deepEqual(ids(out), [["VB1", 177], ["VB2", 178], ["VB5", 185]]);
});

test("a missing final filter refresh withholds the intermediate listings", async () => {
  const p = page({ query: "quantity=2" });
  const shown = p.shown.bind(p);
  let stale;
  p.change = () => {
    if (p.params.has("maxPrice")) p.shown = () => stale;
    else stale = shown();
    p.render();
  };
  const out = await invoke(p, "set_listing_filters", { zones: ["400 Level"], max_price: 185 });
  assert.equal(out.status, "unconfirmed");
  assert.deepEqual(out.listings, []);
  assert.ok(!out.available_actions.some(a => a.tool === "prepare_ticket_selection" && a.enabled));
});

test("non-USD page currency and marked foreign dollars cannot be quoted as USD", async () => {
  const p = page({ query: "quantity=2&currency=CAD" });
  const out = await invoke(p, READ);
  assert.deepEqual(out.listings, []);
  assert.ok(!out.available_actions.some(a => a.tool === "prepare_ticket_selection" && a.enabled));
  const filter = await invoke(p, "set_listing_filters", { max_price: 200 });
  assert.equal(filter.clicked, false);

  const mixed = page({ query: "quantity=2", listings: LISTINGS.slice(0, 3) });
  const [first, second] = mixed.document.querySelectorAll("[data-listingid]");
  first.setAttribute("data-price", "CA$177");
  second.querySelector('[data-testid="listing-price"]').children[1].text = "CA$178";
  const usd = await invoke(mixed, READ);
  assert.deepEqual(ids(usd), [["VB3", 277]]);
});

test("preparation requires the displayed price to agree with the row metadata", async () => {
  const p = page({ query: "quantity=2", listings: [listing("VB1", "Balcony", "A", 177, { displayedPrice: 185 })] });
  const row = p.document.querySelector("[data-listingid]");
  const out = await invoke(p, READ);
  assert.deepEqual(out.listings, []);
  assert.equal(out.results.skipped_rows, 1);
  assert.equal(out.available_actions.find(a => a.tool === "prepare_ticket_selection").input, null);

  row.setAttribute("data-price", "$185.00");
  const matched = await invoke(p, READ);
  assert.equal(matched.listings[0].price_text, "$185");
  assert.equal(matched.available_actions.find(a => a.tool === "prepare_ticket_selection").input.expected_all_in_price_per_ticket, 185);
});

test("an 8+ filter only offers exact-eight preparation for a row that shows that split", async () => {
  const p = page({ query: "quantity=8", listings: [
    listing("TEN", "Balcony", "A", 150, { splits: [10] }),
    listing("SIXORTEN", "Balcony", "B", 160, { splits: [6, 10] }),
    listing("EIGHT", "Balcony", "C", 180, { splits: [8] }),
  ] });
  const action = out => out.available_actions.find(a => a.tool === "prepare_ticket_selection");
  const limited = await invoke(p, READ, { limit: 2 });
  assert.deepEqual(limited.listings.map(r => r.listing_id), ["TEN", "SIXORTEN"]);
  assert.equal(action(limited).input, null);
  assert.equal(action(await invoke(p, READ)).input.listing_id, "EIGHT");
});

test("set_listing_filters refuses a zone the page does not offer before pressing anything", async () => {
  const p = page({ query: "quantity=2" });
  const out = await invoke(p, "set_listing_filters", { zones: ["400 Level", "Upper Deck"], max_price: 200 });
  assert.equal(out.status, "unavailable");
  assert.equal(out.clicked, false);
  assert.match(out.message, /"Upper Deck".*400 Level/);
  assert.deepEqual(p.presses, []);
});

test("Clear resets every filter and the quantity, as the page's own button does", async () => {
  const p = page({ query: "quantity=2&selectedGroups=19700&maxPrice=200&currency=USD&superSeller=true&sort=deal_score" });
  const out = await invoke(p, "set_listing_filters", { clear: true });
  assert.equal(out.status, "changed");
  assert.deepEqual(p.presses, ["clear"]);
  assert.equal(p.query, "?sort=deal_score");
  assert.deepEqual([out.view.quantity, out.view.max_price, out.view.perks, out.results.announced_listings], [null, null, [], 45]);
  assert.equal((await invoke(p, "set_listing_filters", { clear: true })).status, "unchanged");
});

test("show_more_listings scrolls the panel once and returns the rows it loaded", async () => {
  const p = page({ query: "quantity=2" });
  const before = await invoke(p, READ, { limit: 1 });
  assert.equal(before.results.rendered_rows, 20);
  const out = await invoke(p, "show_more_listings", { limit: 50 });
  assert.equal(out.status, "changed");
  assert.equal(out.results.rendered_rows, 36);
  assert.equal(out.results.offset, 20);
  assert.equal(out.listings[0].position, 21);
  assert.deepEqual(ids(out), p.visible().slice(20));
  await invoke(p, "show_more_listings");
  assert.equal(p.loaded, 52);
  const done = await invoke(p, "show_more_listings");
  assert.equal(done.status, "unavailable");
  assert.equal(done.clicked, false);
  assert.equal(done.results.more_on_page, false);
});

test("the panel's bot-protection error is not_ready with the recovery, and no action presses anything", async () => {
  const p = page({ error: true, query: "quantity=2" });
  const out = await invoke(p, READ);
  assert.equal(out.status, "not_ready");
  assert.equal(out.results.state, "error");
  assert.match(out.message, /Sorry, there was an error.*Reload the current page/);
  assert.deepEqual(out.listings, []);
  for (const [name, input] of [["set_ticket_quantity", { quantity: 3 }], ["set_listing_sort", { sort: "deal_score" }], ["set_listing_filters", { clear: true }], ["show_more_listings", {}]]) {
    const refused = await invoke(p, name, input);
    assert.equal(refused.status, "not_ready", name);
    assert.equal(refused.clicked, false);
  }
  assert.deepEqual(p.presses, []);
});

test("off an event page every tool says wrong_page without touching anything", async () => {
  const p = page({ path: "/" });
  for (const [name, input] of [[READ, {}], ["set_ticket_quantity", { quantity: 2 }], ["set_listing_sort", { sort: "deal_score" }], ["set_listing_filters", { clear: true }], ["show_more_listings", {}]]) {
    const out = await invoke(p, name, input);
    assert.equal(out.status, "wrong_page", name);
    assert.deepEqual(out.available_actions, []);
    assert.match(out.message, /production\/<id>/);
  }
  assert.deepEqual(p.presses, []);
});

test("malformed input is refused before anything is pressed", async () => {
  const p = page({ query: "quantity=2" });
  const cases = [[READ, { limit: 0 }], [READ, { offset: -1 }], [READ, { extra: 1 }], ["set_ticket_quantity", { quantity: 9 }], ["set_ticket_quantity", {}],
    ["set_listing_sort", { sort: "cheapest" }], ["set_listing_filters", {}], ["set_listing_filters", { clear: true, zones: [] }], ["set_listing_filters", { clear: false }],
    ["set_listing_filters", { min_price: 300, max_price: 200 }], ["set_listing_filters", { deal_score_min: 5 }], ["set_listing_filters", { perks: ["parking"] }], ["show_more_listings", { limit: 51 }]];
  for (const [name, input] of cases) assert.equal((await invoke(p, name, input)).status, "invalid_input", name + " " + JSON.stringify(input));
  assert.deepEqual(p.presses, []);
});

test("available actions carry inputs that are valid for each tool on this exact state", async () => {
  const p = page({ query: "quantity=2" });
  const out = await invoke(p, READ, { limit: 3 });
  const byTool = Object.fromEntries(out.available_actions.map(a => [a.tool, a]));
  assert.deepEqual(Object.keys(byTool), [READ, ...ACTIONS.slice(0, 3), "show_more_listings", "prepare_ticket_selection"].filter((v, i, a) => a.indexOf(v) === i));
  for (const action of out.available_actions) {
    assert.equal(action.enabled, true, action.tool);
    assert.equal(action.registered, null);
    validate(tool(action.tool).tool.inputSchema, action.input);
  }
  assert.deepEqual(byTool.prepare_ticket_selection.input, { event: out.page.url, listing_id: "VB1", quantity: 2, expected_all_in_price_per_ticket: 177, expected_price_group_id: "416" });
  assert.deepEqual(byTool.list_listings.input, { offset: 3 });
  assert.deepEqual(byTool.set_listing_filters.choices.zones, ["200 Level - Corner", "400 Level", "Floor"]);
  // Before a quantity is chosen there is nothing to prepare.
  const open = await invoke(page(), READ);
  const prepare = open.available_actions.find(a => a.tool === "prepare_ticket_selection");
  assert.equal(prepare.enabled, false);
  assert.equal(prepare.input, null);
});

test("registered_tools is known only when the page's tool registry lists the caller", async () => {
  const known = await invoke(page({ query: "quantity=2", registered: [READ, "set_ticket_quantity"] }), READ, { limit: 1 });
  assert.deepEqual(known.registered_tools, { known: true, names: [READ, "set_ticket_quantity"] });
  assert.equal(known.available_actions.find(a => a.tool === "set_listing_sort").registered, false);
  const unknown = await invoke(page({ query: "quantity=2", registered: ["get_event"] }), READ, { limit: 1 });
  assert.deepEqual(unknown.registered_tools, { known: false, names: [] });
});

test("open_event_listings opens the page's own quantity address and returns its listings in one call", async () => {
  const p = page({ path: "/" });
  const out = await invoke(p, OPEN, { event: EVENT_URL, quantity: 2, limit: 5 });
  assert.equal(out.status, "ok");
  assert.deepEqual(p.navigations, [EVENT_PATH + "?quantity=2"]);
  assert.deepEqual(p.presses, []);
  assert.equal(out.page.quantity_prompt, false);
  assert.equal(out.view.quantity, 2);
  assert.deepEqual(ids(out), p.visible().slice(0, 5));
  assert.equal(out.listings.some(l => l.listing_id === "VB4"), false);
  const prepare = out.available_actions.find(a => a.tool === "prepare_ticket_selection");
  assert.deepEqual(prepare.input, { event: EVENT_URL, listing_id: "VB1", quantity: 2, expected_all_in_price_per_ticket: 177, expected_price_group_id: "416" });
  validate(tool("prepare_ticket_selection").tool.inputSchema, prepare.input);
});

test("open_event_listings without a quantity opens the page as it is, prompt included", async () => {
  const p = page({ path: "/" });
  const out = await invoke(p, OPEN, { event: EVENT_URL + "?quantity=3&sort=deal_score" });
  assert.deepEqual(p.navigations, [EVENT_PATH]);
  assert.equal(out.status, "ok");
  assert.equal(out.page.quantity_prompt, true);
  assert.equal(out.view.quantity, null);
  assert.match(out.next_steps[0], /list its WebMCP tools again/);
  assert.match(out.next_steps[1], /set_ticket_quantity/);
});

test("the page's quantity control, not its URL, says which quantity it lists: it restores a remembered one", async () => {
  const p = page({ path: "/" });
  await invoke(p, OPEN, { event: EVENT_URL, quantity: 3 });
  const again = await invoke(p, OPEN, { event: EVENT_URL });
  assert.deepEqual(p.navigations, [EVENT_PATH + "?quantity=3", EVENT_PATH]);
  assert.equal(p.query, "");
  assert.equal(again.page.quantity_prompt, false);
  assert.equal(again.view.quantity, 3);
  assert.deepEqual(ids(again), p.visible());
  assert.equal((await invoke(p, "set_ticket_quantity", { quantity: 3 })).status, "unchanged");
  assert.deepEqual(p.presses, []);
});

test("open_event_listings reports an unknown event, the panel's error and malformed input", async () => {
  const unknown = page({ path: "/" });
  const missing = await invoke(unknown, OPEN, { event: "https://www.vividseats.com/no-such-event/production/999", quantity: 2 });
  assert.equal(missing.status, "not_found");
  assert.deepEqual([missing.page, missing.price_group_id, missing.available_actions], [null, null, []]);
  assert.match(missing.message, /\/404.*search_events/);
  assert.match(missing.next_steps[0], /list its WebMCP tools again/);
  const stuck = page({ path: "/", error: true });
  const blocked = await invoke(stuck, OPEN, { event: EVENT_URL, quantity: 2 });
  assert.equal(blocked.status, "not_ready");
  assert.deepEqual(stuck.navigations, [EVENT_PATH + "?quantity=2"]);
  assert.deepEqual(blocked.listings, []);
  assert.match(blocked.message, /Reload the current page/);
  assert.match(blocked.next_steps[0], /list its WebMCP tools again/);
  const p = page({ path: "/" });
  for (const input of [{}, { event: "https://example.com" + EVENT_PATH }, { event: "http://www.vividseats.com" + EVENT_PATH }, { event: "https://www.vividseats.com/example/performer/9001" },
    { event: "https://www.vividseats.com/example/production/0" },
    { event: EVENT_URL, quantity: 9 }, { event: EVENT_URL, limit: 0 }, { event: EVENT_URL, extra: true }]) {
    assert.equal((await invoke(p, OPEN, input)).status, "invalid_input", JSON.stringify(input));
  }
  assert.equal(p.navigations, undefined);
});

test("open_event_listings accepts a trailing slash, honors cancellation and survives a transient js() redirect error", async () => {
  const p = page({ path: "/" });
  const out = await invoke(p, OPEN, { event: EVENT_URL + "/", quantity: 2, limit: 3 });
  assert.equal(out.status, "ok");
  assert.deepEqual(p.navigations, [EVENT_PATH + "?quantity=2"]);
  assert.equal(out.page.url, EVENT_URL);

  const ac = new AbortController();
  ac.abort();
  const idle = page({ path: "/" });
  const canceled = await invoke(idle, OPEN, { event: EVENT_URL, quantity: 2 }, { signal: ac.signal });
  assert.equal(canceled.status, "canceled");
  assert.equal(idle.navigations, undefined);

  const mid = page({ path: "/" });
  mid.failJsOnce = true;
  const recovered = await invoke(mid, OPEN, { event: EVENT_URL, quantity: 2, limit: 2 });
  assert.equal(recovered.status, "ok");
  assert.equal(recovered.listings.length, 2);
});

test("set_ticket_quantity and show_more_listings report not_ready when the panel errors after acting", async () => {
  const p = page({ query: "quantity=2" });
  const origChange = p.change.bind(p);
  p.change = () => { p.error = true; origChange(); };
  const qOut = await invoke(p, "set_ticket_quantity", { quantity: 3 });
  assert.equal(qOut.status, "not_ready");
  assert.equal(qOut.clicked, true);
  assert.equal(qOut.results.state, "error");

  const p2 = page({ query: "quantity=2" });
  const marker = p2.document.querySelector('[data-testid="intersection-observer-ref"]');
  marker.on("scrolled", () => p2.later(150, () => { p2.error = true; p2.render(); }));
  const mOut = await invoke(p2, "show_more_listings");
  assert.equal(mOut.status, "not_ready");
  assert.equal(mOut.clicked, true);
  assert.equal(mOut.results.state, "error");
});

test("set_listing_filters handles duplicate perks, non-narrowing filters and unavailable menus cleanly", async () => {
  const p = page({ query: "quantity=2" });
  const dup = await invoke(p, "set_listing_filters", { perks: ["super_seller", "super_seller"] });
  assert.equal(dup.status, "changed");
  assert.deepEqual(dup.applied, ["perks"]);
  assert.deepEqual(dup.not_applied, []);
  assert.deepEqual(dup.view.perks, ["super_seller"]);

  // A ceiling above every listing updates the page filter while leaving the rows and count identical.
  const same = await invoke(p, "set_listing_filters", { max_price: 9999 });
  assert.equal(same.status, "changed");
  assert.equal(same.view.max_price, 9999);
  assert.ok(same.warnings.some(w => /same rows and count/.test(w)));

  // A menu that refuses to open with nothing pressed returns unavailable instead of claiming controls were pressed.
  p.openMenu = () => {};
  const t0 = p.clock.Date.now();
  const closed = await invoke(p, "set_listing_filters", { max_price: 500 });
  assert.equal(closed.status, "unavailable");
  assert.equal(closed.clicked, false);
  assert.ok(p.clock.Date.now() - t0 < 5000, "should not wait 8s when nothing was pressed");
});

test("show_more_listings offsets by readable rows when earlier rows were skipped", async () => {
  const p = page({ query: "quantity=2", listings: [listing("bad id!", "Section 417", "6", 100), ...LISTINGS] });
  const out = await invoke(p, "show_more_listings", { limit: 50 });
  assert.equal(out.status, "changed");
  assert.equal(out.results.skipped_rows, 1);
  assert.equal(out.results.offset, 19);
  assert.equal(out.listings[0].position, 21);
  assert.equal(out.listings[0].listing_id, p.visible()[20][0]);
});

test("prepare actions require a fee-inclusive row in the returned window", async () => {
  const p = page({ query: "quantity=2" });
  p.document.querySelectorAll('[data-testid="fees-included-text"]').forEach(n => n.remove());
  for (const offset of [0, 100]) {
    const out = await invoke(p, READ, { offset, limit: 1 });
    assert.equal(out.available_actions.find(a => a.tool === "prepare_ticket_selection").input, null);
    assert.equal(out.listings.length, offset === 0 ? 1 : 0);
  }
});

test("opening an event confirms the requested quantity and keeps the current filters on a revisit", async () => {
  const p = page({ query: "quantity=2&maxPrice=200&sort=deal_score" });
  const navigate = p.navigate.bind(p);
  p.navigate = address => {
    const url = new URL(address);
    url.searchParams.set("quantity", "1");
    navigate(url.href);
  };
  const out = await invoke(p, OPEN, { event: EVENT_URL, quantity: 2 });
  assert.equal(p.params.get("maxPrice"), "200");
  assert.equal(p.params.get("sort"), "deal_score");
  assert.equal(out.status, "not_ready");
  assert.equal(out.view.quantity, 1);
  assert.deepEqual(out.listings, []);
});

test("a quantity in the destination URL alone cannot confirm a quote", async () => {
  const p = page({ path: "/" });
  const navigate = p.navigate.bind(p);
  p.navigate = address => {
    navigate(address);
    p.document.querySelector('[data-testid="show-quantity-filter-button"]').remove();
  };
  const out = await invoke(p, OPEN, { event: EVENT_URL, quantity: 2 });
  assert.equal(p.params.get("quantity"), "2");
  assert.deepEqual([out.status, out.view.quantity, out.listings], ["not_ready", null, []]);
});

test("a filter which reverts before the final read is unconfirmed", async () => {
  const p = page({ query: "quantity=2" });
  const change = p.change.bind(p);
  p.change = () => {
    change();
    p.later(500, () => { p.setParam("maxPrice", null); p.render(); });
  };
  const out = await invoke(p, "set_listing_filters", { max_price: 400 });
  assert.deepEqual([out.status, out.view.max_price, out.applied, out.not_applied], ["unconfirmed", null, [], ["max_price"]]);
});

test("a remembered quantity without a Clear control stays visible as unavailable", async () => {
  const p = page({ prompt: false });
  p.remembered = "2";
  p.render();
  const out = await invoke(p, "set_listing_filters", { clear: true });
  assert.deepEqual([out.status, out.clicked, out.view.quantity], ["unavailable", false, 2]);
  p.document.querySelector('[data-testid="show-quantity-filter-button"]').remove();
  const unreadable = await invoke(p, "set_listing_filters", { clear: true });
  assert.deepEqual([unreadable.status, unreadable.not_applied], ["unavailable", ["clear"]]);
});

test("a panel still loading after a sort cannot confirm the new order", async () => {
  const p = page({ query: "quantity=2" });
  const render = p.render.bind(p);
  p.render = () => {
    render();
    if (p.params.has("sort")) { p.count.text = ""; p.panel.children = []; }
  };
  const out = await invoke(p, "set_listing_sort", { sort: "deal_score" });
  assert.deepEqual([out.status, out.clicked, out.results.state], ["not_ready", true, "loading"]);
});

test("cancellation stops quantity, scroll, sort and multi-filter actions before their next press", async () => {
  const actions = [["set_ticket_quantity", { quantity: 3 }], ["show_more_listings", {}], ["set_listing_sort", { sort: "deal_score" }], ["set_listing_filters", { min_price: 100 }]];
  for (const [name, input] of actions) {
    const p = page({ query: "quantity=2" });
    const controller = new AbortController();
    p.later(100, () => controller.abort());
    await assert.rejects(invoke(p, name, input, { signal: controller.signal }), { name: "AbortError" });
    assert.deepEqual(p.presses, []);
    assert.equal(p.loaded, p.batch);
  }
  const p = page({ query: "quantity=2" }), controller = new AbortController();
  const change = p.change.bind(p);
  p.change = () => { change(); controller.abort(); };
  await assert.rejects(invoke(p, "set_listing_filters", { zones: ["400 Level"], max_price: 200 }, { signal: controller.signal }), { name: "AbortError" });
  assert.deepEqual(p.presses, ["zone 400 Level"]);
});

test("available_actions reflects absent controls and loading state, and hidden zones are omitted", async () => {
  const p = page({ query: "quantity=2" });
  // Hide all copies of the Floor zone button and remove the Perks and Price buttons.
  for (const b of p.document.querySelectorAll('[data-testid="group-button-19995"]')) b.hidden = true;
  p.controls.children = p.controls.children.filter(box => {
    const id = box.children[0]?.getAttribute("data-testid");
    return id !== "show-type-filter-button" && id !== "show-price-filter-button";
  });
  const out = await invoke(p, READ, { limit: 2 });
  assert.deepEqual(out.view.zones.map(z => z.name), ["200 Level - Corner", "400 Level"]);
  const filterAction = out.available_actions.find(a => a.tool === "set_listing_filters");
  assert.equal(filterAction.enabled, true);
  assert.deepEqual(filterAction.choices.perks, []);
  assert.deepEqual(filterAction.choices.deal_score_min, []);
  assert.deepEqual(filterAction.input, { zones: ["200 Level - Corner"] });
  validate(tool("set_listing_filters").tool.inputSchema, filterAction.input);

  // While loading, set_ticket_quantity must not be advertised as enabled.
  const loading = page({ query: "quantity=2" });
  loading.count.text = "";
  loading.panel.children = [];
  const loadOut = await invoke(loading, READ, { limit: 1 });
  assert.equal(loadOut.results.state, "loading");
  assert.equal(loadOut.available_actions.find(a => a.tool === "set_ticket_quantity").enabled, false);
});

test("hidden and disabled controls offer only usable actions", async () => {
  const p = page({ query: "quantity=2" });
  p.document.querySelector('[data-testid="listing-sort-label"]').hidden = true;
  p.document.querySelector('[data-testid="show-quantity-filter-button"]').setAttribute("disabled", "");
  p.document.querySelector('[data-testid="show-price-filter-button"]').hidden = true;
  p.document.querySelector('[data-testid="show-type-filter-button"]').setAttribute("aria-disabled", "true");
  const out = await invoke(p, READ);
  const action = name => out.available_actions.find(a => a.tool === name);
  assert.equal(action("set_listing_sort").enabled, false);
  assert.equal(action("set_ticket_quantity").enabled, false);
  assert.deepEqual(action("set_listing_filters").choices.deal_score_min, []);
  assert.deepEqual(action("set_listing_filters").choices.perks, []);
  assert.deepEqual(action("set_listing_filters").input, { zones: ["200 Level - Corner"] });
});

test("the quantity prompt offers only its visible, enabled choices", async () => {
  const p = page();
  const buttons = p.dialog.querySelectorAll("button");
  for (const b of buttons) b.hidden = b.textContent !== "3";
  const action = out => out.available_actions.find(a => a.tool === "set_ticket_quantity");
  const offered = action(await invoke(p, READ));
  assert.deepEqual(offered.choices.quantity, [3]);
  assert.deepEqual(offered.input, { quantity: 3 });
  buttons.find(b => b.textContent === "3").setAttribute("disabled", "");
  assert.equal(action(await invoke(p, READ)).enabled, false);
});

test("a hidden duplicate does not mask the visible sort control", async () => {
  const p = page({ query: "quantity=2" });
  const duplicate = new Node("button", { attrs: { "data-testid": "listing-sort-label" }, text: "Hidden", hidden: true });
  p.controls.append(duplicate);
  const read = await invoke(p, READ);
  assert.equal(read.view.sort_label, "Lowest Price");
  assert.equal(read.available_actions.find(a => a.tool === "set_listing_sort").enabled, true);
  const sorted = await invoke(p, "set_listing_sort", { sort: "highest_price" });
  assert.equal(sorted.status, "changed");
  assert.deepEqual(p.presses, ["sort highest-price"]);
});
