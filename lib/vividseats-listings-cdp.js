// A CDP signal stays in the runtime. The page yields before each control change so cancellation
// during a DOM wait cannot leave a pending evaluation that goes on to press the next control.
const vslRunSteps = async (start, input, signal) => {
  signal?.throwIfAborted();
  const key = "__vslSteps_" + Math.random().toString(36).slice(2);
  let step = await js(start, { arg: { input, key } });
  if (step.done) return step.value;
  try {
    while (!step.done) {
      signal?.throwIfAborted();
      step = await js(key => {
        const run = window[key];
        if (!run || location.pathname !== run.path) throw new Error("The event page changed during the action.");
        return run.steps.next();
      }, { arg: key });
    }
    return step.value;
  } finally {
    await js(async key => {
      const run = window[key];
      delete window[key];
      if (run && location.pathname === run.path) await run.steps.return();
    }, { arg: key }).catch(() => {});
  }
};
