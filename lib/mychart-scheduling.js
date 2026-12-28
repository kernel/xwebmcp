const error = requirePage("/mychart/scheduling", "#scheduling-workflow");
if (error) return error;
const enabled = node => node && !node.disabled && node.getAttribute("aria-disabled") !== "true";
const stepNow = () => {
  if (first(".LandingPageReact .ProviderList")) return "provider";
  if (first(".summaryActive .summaryRFV")) return "visit_type";
  if (first(".summaryActive .summaryLocation")) return "location";
  if (first(".summaryActive .summaryTime")) return "time";
  if (first(".summaryActive .summaryConfirmation")) return "review";
  return "other";
};
const step = stepNow();
const selection = () => all(".summaryInfo.summaryComplete").map(node => ({
  label: text(node, ".summarySpan .subtle"), value: text(node, ".selectedItem")
}));
const unavailable = () => fail("not_ready", "Check get_scheduling_context for the active step. Wait for loading or handle unsupported questions in MyChart.");
const stale = tool => fail("stale_reference", `The choice changed. Call ${tool} and use a fresh reference.`);
