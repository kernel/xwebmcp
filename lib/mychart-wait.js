const waitFor = async predicate => {
  for (let i = 0; i < 40; i++) {
    if (predicate()) return true;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  return false;
};
