const panel = first("div.confirmationstep");
if (step !== "review" || !panel || !hold || hold.panel !== panel || hold.attempted) {
  return fail("not_ready", "No active selection from select_slot. If a booking may have been submitted, check Visits before proceeding.");
}
const comments = first(".commentssection textarea", panel);
const schedule = first("a.schedule.completeworkflow", panel);
const appointment = () => {
  const row = icon => {
    const item = first(`.summaryComplete .summary${icon}`)?.closest(".summaryComplete");
    return item ? text(item, ".selectedItem") : "";
  };
  return {
    provider: row("Provider").split("\n")[0], visit_type: row("RFV"), location: row("Location").split("\n")[0],
    date: text(panel, ".apptDate"), time: row("Time"), timing: text(panel, ".apptTime"),
    details: text(panel, ".apptDetails"), cost: text(panel, ".apptDetails p"),
    instructions: all(".instructionContent", panel).map(node => text(node)),
    hold_notice: text(panel, ".step-header .subtlecolor"),
    comment_prompt: text(panel, ".schedulingReason legend"), comments: comments?.value || ""
  };
};
const matchesHold = data => data.provider === hold.slot.provider && data.location === hold.slot.location &&
  data.date === hold.slot.date && data.time === `${hold.slot.date} ${hold.slot.time}` &&
  data.visit_type === hold.visitType && data.timing.includes(`Starts at ${hold.slot.time}`);
