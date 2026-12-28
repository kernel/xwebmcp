const bookingReady = data => {
  if (location.href !== hold.url || !matchesHold(data) || document[holdKey] !== hold || stepNow() !== "review" || !panel.isConnected ||
      !first('a.header_logo_link[href*="/Home"]') || first('[role="dialog"], [role="alertdialog"], dialog[open]')) return false;
  if (!data.hold_notice.includes("reserved for you until") || !data.visit_type || !data.details || Date.now() >= hold.expires) return false;
  const buttons = all("a.schedule.completeworkflow", panel);
  if (buttons.length !== 1 || buttons[0] !== schedule || !enabled(schedule) || text(schedule) !== "Schedule it") return false;
  const fields = all("input, select, textarea", panel);
  if (!comments || !comments.isConnected || !fields.includes(comments) || comments.readOnly || !data.comments.trim() || data.comments.length > 500 ||
      comments.getAttribute("data-invalid") === "true" || !enabled(comments)) return false;
  // The only optional input observed on this form is the unchecked favorite preference.
  return fields.every(field => field === comments || (field.matches('input.prettycheck[type="checkbox"]') && !field.checked && !field.required)) &&
    !first('[aria-invalid="true"], [role="alert"], .validationmessage', panel);
};
