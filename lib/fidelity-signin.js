function signInState() {
  if (first("#dom-totp-security-code-input")) return "authenticator_required";
  if (first("#dom-username-input") && first("#dom-pswd-input") && first("#dom-login-button")) {
    return /incorrect username or password/i.test(document.body.innerText) ? "credentials_rejected" : "login";
  }
  return onPortfolio() ? "signed_in" : "unknown";
}
