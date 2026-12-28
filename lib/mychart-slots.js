if (step !== "time" || !dateField || first(".slotsContainer .loadingmessage, .slotsContainer [aria-busy=true]")) return unavailable();
const slotNodes = () => all(".slotsData div.day a.slot").filter(enabled);
const loadButton = () => first(".loadanotherbatchbutton");
const slots = slotNodes();
