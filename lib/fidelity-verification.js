const verificationSent = Symbol.for("xwebmcp.fidelity.verificationSent");
const codeField = first("#dom-totp-security-code-input");
const continueButton = first("#dom-totp-code-continue-button");
const trustDevice = first("#dom-trust-device-checkbox");
const form = codeField?.form;
function verificationReady() {
  return location.pathname === "/prgw/digital/signin/retail" && form && form.action === location.href &&
    !form.hasAttribute("action") && !form.hasAttribute("method") &&
    first("#dom-totp-security-code-input") === codeField && first("#dom-totp-code-continue-button") === continueButton &&
    first("#dom-trust-device-checkbox") === trustDevice &&
    enabled(codeField) && codeField.type === "text" && !codeField.readOnly && codeField.form === form &&
    visible(trustDevice) && trustDevice.type === "checkbox" && trustDevice.form === form && !trustDevice.checked &&
    enabled(continueButton) && continueButton.type === "submit" && continueButton.form === form &&
    !continueButton.hasAttribute("formaction") && !continueButton.hasAttribute("formmethod");
}
