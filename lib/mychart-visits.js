const cards = all(".upcomingvisits .card, .pastvisits .pastvisit");
const visit = card => ({
  appointment_ref: reference(card),
  section: card.closest(".upcomingvisits") ? "upcoming" : "past",
  date: text(card, ".date"),
  visit_type: text(card, ".visit-type"),
  summary: text(card, ".info") || text(card)
});
