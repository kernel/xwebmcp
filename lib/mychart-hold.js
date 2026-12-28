// Only the selection that opened this review can be scheduled. Never persist a hold across documents.
const holdKey = Symbol.for("xwebmcp.mychart.appointmentHold");
const hold = document[holdKey];
