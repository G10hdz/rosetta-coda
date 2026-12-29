// Run on the served home page at 320px and desktop width after it loads.
(() => {
  const find = (selector) => document.querySelector(selector);
  const issues = [];
  const checkInset = (selector, property) => {
    const value = parseFloat(getComputedStyle(find(selector))[property]);
    if (value < 8) issues.push(`${selector} ${property} is ${value}px`);
  };

  for (const section of [".dec-listen", ".dec-result"]) checkInset(section, "paddingBottom");
  for (const side of ["Top", "Right", "Bottom", "Left"]) checkInset(".instrument", "padding" + side);
  if (parseFloat(getComputedStyle(find(".evidence")).borderRightWidth)) {
    checkInset(".evidence", "paddingRight");
  }
  checkInset(".hypo", "paddingLeft");

  const label = find("#hypo-origin");
  const sample = label.cloneNode();
  sample.textContent = "Preview · no live model call yet";
  label.replaceWith(sample);
  try {
    const right = sample.parentElement.getBoundingClientRect().right;
    const overflow = sample.getBoundingClientRect().right - right;
    if (overflow > 1 || sample.scrollWidth > sample.clientWidth + 1) {
      issues.push("Hypothesis status exceeds the panel heading");
    }
  } finally {
    sample.replaceWith(label);
  }
  if (document.documentElement.scrollWidth > innerWidth) issues.push("Page scrolls horizontally");
  if (issues.length) throw new Error(issues.join(", "));
  return { width: innerWidth, passed: true };
})()
