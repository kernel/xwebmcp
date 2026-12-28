const verificationPage = path === "/mychart/authentication/secondaryvalidation" && !signedIn;
const requested = Symbol.for("xwebmcp.mychart.emailRequested");
const submitted = Symbol.for("xwebmcp.mychart.verificationSubmitted");
const emailButton = verificationPage && first("#emailCode");
const codeField = verificationPage && first("#twofactorcode");
const verifyButton = verificationPage && first("#submitSecondaryValidation");
const enabled = node => node && !node.disabled && node.getAttribute("aria-disabled") !== "true";
const verificationStep = () => {
  if (!verificationPage || blocked) return null;
  if (document[submitted]) return "verification_submitted";
  if (codeField && verifyButton) return enabled(codeField) && !codeField.readOnly && !codeField.value ? "enter_code" : null;
  if (document[requested]) return "email_requested";
  if (enabled(emailButton) && text(emailButton) === "Send to my email") return "request_email";
  return null;
};
