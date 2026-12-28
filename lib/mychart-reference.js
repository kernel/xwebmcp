// Keep personalized links in the document. A replaced row or a reused node with a new target invalidates the reference.
const key = Symbol.for("xwebmcp.mychart.references");
const references = document[key] ??= new WeakMap();
const reference = node => {
  const target = node.href || node.innerText;
  const old = references.get(node);
  if (old?.target === target) return old.id;
  const id = crypto.randomUUID();
  references.set(node, { target, id });
  return id;
};
