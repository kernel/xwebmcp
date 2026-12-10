const vslEmptyEnvelope = (status, message, { offset = 0, limit = 0, next_steps = [] } = {}) => ({
  status, message, page: null, view: null,
  results: { state: "loading", announced_listings: null, rendered_rows: 0, skipped_rows: 0, offset, limit, returned_rows: 0, next_offset: null, more_on_page: false },
  listings: [], price_group_id: null, warnings: [], registered_tools: { known: false, names: [] }, available_actions: [], next_steps
});
