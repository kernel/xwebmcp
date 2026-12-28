// Only these branches lead to the inspected message flow. Other choices can launch separate services.
const topics = new Map([
  ["New message", ["Ask a medical question", "Ask a customer service question"]],
  ["Customer service question", ["Compliments", "Complaints", "Billing Concerns/Questions", "Itemized Statement Request", "Website Issues"]]
]);
const title = text(panel, ".titleBar .title");
const consent = first(".DisclaimerStep", panel);
const choices = [];
if (drawer && !consent && !first(".MessageComposer", panel)) {
  for (const button of all(".workflowStep .SelectionList button.Topic.selectionOption:not(.aiTopic)", panel)) {
    const label = text(button, ".displayName");
    if (!topics.get(title)?.includes(label) || button.form || button.disabled || button.getAttribute("aria-disabled") === "true") continue;
    choices.push({ button, label, option_ref: reference(button) });
  }
}
