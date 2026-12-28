const submit = first("#loginForm #submit");
const username = first("#loginForm #Login");
const password = first("#loginForm #Password");
const stage = submit?.value === "Continue" && username && !password ? "username" :
  submit?.value === "Log in" && username && password ? "password" : null;
