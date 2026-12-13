export function waitForCanvasStability() {
  return new Promise((resolve) => {
    let previous = "";
    let stableFrames = 0;
    function check() {
      const current =
        document
          .querySelector(".react-flow__viewport")
          ?.getAttribute("style") ?? "";
      stableFrames = current === previous ? stableFrames + 1 : 0;
      previous = current;
      if (stableFrames >= 12) resolve(true);
      else requestAnimationFrame(check);
    }
    requestAnimationFrame(check);
  });
}
export function isDarkTheme() {
  return document.documentElement.dataset.bsTheme === "dark";
}
export function hasNeighborhoodNodes() {
  return document.querySelectorAll(".react-flow__node").length === 3;
}
export function elementTransform(element) {
  return element.style.transform;
}
export function foregroundColor(element) {
  return getComputedStyle(element).color;
}
export function backgroundColor(element) {
  return getComputedStyle(element).backgroundColor;
}
export function hasHorizontalOverflow() {
  return document.documentElement.scrollWidth > window.innerWidth;
}
export function setTextScale(scale) {
  document.documentElement.style.fontSize = scale;
}
export function hasStoredTestPassword() {
  return Object.values(localStorage).join(" ").includes("browser-disposable");
}
export function sessionStorageSize() {
  return sessionStorage.length;
}
