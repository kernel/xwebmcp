const advance = async (button, arrived) => {
  button.click();
  for (let i = 0; i < 20; i++) {
    if (arrived()) return { status: "ok", next_step: "Call get_message_composer with {} to inspect the current step." };
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return fail("not_ready", "The control was clicked once. Check get_message_composer before taking another action.");
};
