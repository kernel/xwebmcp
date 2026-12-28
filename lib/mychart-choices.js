const selectors = {
  provider: ".ProviderList .SchedulingOption:not(.addItem) button.action",
  visit_type: ".reasonForVisitListContainer a.card",
  location: ".locationlist a.card"
};
const choiceRefs = document[Symbol.for("xwebmcp.mychart.choices")] ??= new WeakMap();
const choiceRef = node => {
  const target = JSON.stringify([step, text(node), node.getAttribute("data-model-id"), selection()]);
  if (choiceRefs.get(node)?.target !== target) choiceRefs.set(node, { target, ref: crypto.randomUUID() });
  return choiceRefs.get(node).ref;
};
const choices = selectors[step] ? all(selectors[step]).filter(enabled).map(node => ({
  node, option_ref: choiceRef(node), label: text(node, step === "provider" ? ".optionTitle" : "h3.name"),
  details: text(node), selected: node.getAttribute("aria-pressed") === "true"
})).filter(choice => choice.label) : [];
