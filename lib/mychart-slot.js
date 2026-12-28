// Bind a slot to its displayed details, not an index that can be reused by a new search.
const slotRefs = document[Symbol.for("xwebmcp.mychart.slots")] ??= new WeakMap();
const ancestorText = (node, ancestor, selector) => {
  const root = node.closest(ancestor);
  return root ? text(root, selector) : "";
};
const details = node => ({
  date: ancestorText(node, "div.day", ".dayheader"),
  time: text(node).split("\n")[0].trim(),
  provider: ancestorText(node, ".providersection", ".providerBioLink"),
  location: ancestorText(node, ".departmentSlots", ".locationheader h5")
});
const search = JSON.stringify([selection(), filters()]);
const slotKey = (node, slot) => JSON.stringify([search, slot, node.getAttribute("data-model-id")]);
