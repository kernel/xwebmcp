function summary({ row, number, ref, selected }) {
  const name = read(".acct-selector__acct-name", row);
  const masked = number.length > 4 ? "••••" + number.slice(-4) : null;
  const group = row.closest(".acct-selector__group");
  const changes = all(".acct-selector__acct-gain-loss span:not(.sr-only)", row);
  return {
    account_ref: ref, selected, group: group && read(".acct-selector__group-name", group),
    display_name: name && name.replaceAll(number, masked || "••••"), masked_number: masked,
    value: read(".acct-selector__acct-balance span:not(.sr-only)", row),
    day_change: text(changes[0]), day_change_percent: text(changes[1])
  };
}
