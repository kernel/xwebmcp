({
  type: "object", additionalProperties: false, required: ["local_date", "local_time", "time_text", "status", "site_status", "showtime_id", "ticket_preview"],
  properties: {
    local_date: { type: ["string", "null"], description: "YYYY-MM-DD at the theater." },
    local_time: { type: ["string", "null"], description: "HH:MM 24-hour at the theater." },
    time_text: { type: "string", description: "The site's display time, or its 24-hour local time when the display label is missing." },
    status: { enum: ["available", "sold_out", "past", "unavailable", "restricted", "unknown"], description: "unavailable is a showtime the site lists but marks disabled and restricted one it marks restricted; the site gives no reason for either, so do not read restricted as available or unavailable. unknown is any other site word (see site_status)." },
    site_status: { type: ["string", "null"], description: "The site's own status word." },
    showtime_id: { type: ["integer", "null"], description: "Fandango's showtime id; null when the site omits it, which it does for some theaters." },
    ticket_preview: {
      type: "object", additionalProperties: false, required: ["tool", "registered", "reason", "input"],
      properties: {
        tool: { const: "get_ticket_offers" },
        registered: { type: ["boolean", "null"], description: "Whether get_ticket_offers is registered on this page. Null when registration is unknown." },
        reason: { type: ["string", "null"], description: "Why this screening cannot be passed to the preview, or null when an input is available." },
        input: {
          type: ["object", "null"], additionalProperties: false,
          required: ["movie_id", "theater_id", "showing_date", "date", "local_time", "format", "showtime_id"],
          properties: {
            movie_id: { type: "string", pattern: "^\\d{1,9}$" }, theater_id: { type: "string", pattern: "^[A-Z0-9]{3,12}$" },
            showing_date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
            local_time: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" }, format: { type: "string", minLength: 1, maxLength: 100 },
            showtime_id: { type: "integer", minimum: 1, maximum: 999999999999 }
          }
        }
      }
    }
  }
})
