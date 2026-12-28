const dateField = first(".filtersContainer input.daterangeinput");
const team = first(".filtersContainer input.toggleTeams");
const timeModes = all(".filtersContainer input.preferencetype");
const label = field => field?.labels?.[0]?.innerText.trim() || "";
const periods = () => all(".daytimetable .dayofweek").flatMap(day =>
  all(".timerange input", day).map(field => ({ field, name: `${text(day, ".daystring")} ${label(field)}` })));
const filters = () => ({
  start_date: dateField?.value || "", include_team: team ? team.checked : null,
  time_mode: label(timeModes.find(field => field.checked)),
  periods: periods().filter(item => item.field.checked).map(item => item.name)
});
