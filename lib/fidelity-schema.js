const string = { type: "string" };
const optionalText = { type: ["string", "null"] };
const boolean = { type: "boolean" };
const accountRef = { type: "string", format: "uuid", description: "Opaque account_ref from list_accounts in this document. Not an account number." };
const object = (properties, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, properties, required });
const array = items => ({ type: "array", items });
const result = (fields, status = "ok") => ({
  type: "object", oneOf: [
    object({ status: { const: status }, ...fields }),
    object({ status: { const: "error" }, error_kind: { enum: ["invalid_input", "wrong_page", "not_ready", "wrong_account", "unavailable", "stale_reference", "outcome_unknown"] }, next_step: string })
  ]
});
