const string = { type: "string" };
const boolean = { type: "boolean" };
const array = items => ({ type: "array", items });
const object = properties => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
const result = fields => ({
  type: "object",
  oneOf: [
    object(fields),
    object({ status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "not_ready", "sign_in_required", "stale_reference"] }, next_step: string })
  ]
});
