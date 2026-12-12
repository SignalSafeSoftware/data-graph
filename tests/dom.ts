import { register } from "node:module";
import { after } from "node:test";
import { JSDOM } from "jsdom";

register("./assets-loader.mjs", import.meta.url);
export const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
  pretendToBeVisual: true,
});
const browser = dom.window;
for (const name of [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "HTMLSelectElement",
  "HTMLButtonElement",
  "HTMLAnchorElement",
  "Element",
  "Node",
  "SVGElement",
  "Document",
  "DocumentFragment",
  "ShadowRoot",
  "FormData",
  "File",
  "Event",
  "CustomEvent",
  "MouseEvent",
  "KeyboardEvent",
  "FocusEvent",
  "StorageEvent",
  "MutationObserver",
  "DOMParser",
  "localStorage",
  "sessionStorage",
  "getComputedStyle",
] as const) {
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value: browser[name],
  });
}
Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
  configurable: true,
  writable: true,
  value: true,
});
Object.defineProperty(globalThis, "requestAnimationFrame", {
  configurable: true,
  writable: true,
  value: browser.requestAnimationFrame.bind(browser),
});
Object.defineProperty(globalThis, "cancelAnimationFrame", {
  configurable: true,
  writable: true,
  value: browser.cancelAnimationFrame.bind(browser),
});
browser.matchMedia = (media: string): MediaQueryList => ({
  matches: false,
  media,
  onchange: null,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: () => false,
});
Object.defineProperty(globalThis, "matchMedia", {
  configurable: true,
  value: browser.matchMedia,
});

// jsdom has no layout engine. Tests set dimensions, then explicitly signal resizes.
export class TestResizeObserver implements ResizeObserver {
  static readonly observers = new Set<TestResizeObserver>();
  readonly targets = new Set<Element>();
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    this.targets.add(target);
    TestResizeObserver.observers.add(this);
  }
  unobserve(target: Element) {
    this.targets.delete(target);
    if (!this.targets.size) TestResizeObserver.observers.delete(this);
  }
  disconnect() {
    this.targets.clear();
    TestResizeObserver.observers.delete(this);
  }
  static resize() {
    for (const observer of [...TestResizeObserver.observers])
      observer.callback(
        [...observer.targets].map((target) => ({
          target,
          contentRect: new browser.DOMRect(
            0,
            0,
            target instanceof HTMLElement ? target.offsetWidth : 0,
            target instanceof HTMLElement ? target.offsetHeight : 0,
          ),
          borderBoxSize: [],
          contentBoxSize: [],
          devicePixelContentBoxSize: [],
        })),
        observer,
      );
  }
}
Object.defineProperty(globalThis, "ResizeObserver", {
  configurable: true,
  writable: true,
  value: TestResizeObserver,
});
Object.defineProperty(browser, "ResizeObserver", {
  configurable: true,
  value: TestResizeObserver,
});

// Supply the canvas viewport and measured cards that jsdom cannot calculate.
for (const [property, fallback] of [
  ["offsetWidth", 800],
  ["offsetHeight", 600],
  ["clientWidth", 800],
  ["clientHeight", 600],
] as const) {
  Object.defineProperty(browser.HTMLElement.prototype, property, {
    configurable: true,
    get(this: HTMLElement) {
      if (
        ["react-flow", "react-flow__renderer", "react-flow__pane"].some(
          (name) => this.classList.contains(name),
        )
      )
        return fallback;
      if (this.classList.contains("react-flow__node"))
        return property.endsWith("Width") ? 260 : 160;
      return 0;
    },
  });
}

// React Flow reads only the vertical scale from this browser geometry API.
class TestDOMMatrixReadOnly {
  readonly m22: number;
  constructor(transform: string) {
    const scale = /scale\(([^)]+)\)/.exec(transform)?.[1];
    const matrix = /matrix\(([^)]+)\)/.exec(transform)?.[1];
    this.m22 = Number(
      scale?.split(",")[1] ?? scale ?? matrix?.split(",")[3] ?? 1,
    );
  }
}
Object.defineProperty(browser, "DOMMatrixReadOnly", {
  configurable: true,
  value: TestDOMMatrixReadOnly,
});

const originalBounds = browser.HTMLElement.prototype.getBoundingClientRect;
browser.HTMLElement.prototype.getBoundingClientRect = function () {
  if (
    [
      "react-flow",
      "react-flow__renderer",
      "react-flow__pane",
      "react-flow__node",
    ].some((name) => this.classList.contains(name))
  )
    return new browser.DOMRect(0, 0, this.offsetWidth, this.offsetHeight);
  return originalBounds.call(this);
};

// Browser cache GC remains scheduled, but must not keep a Node test process alive.
const { timeoutManager } = await import("@tanstack/react-query");
const { CACHE_POLICY } = await import("@signalsafe/data-table/query");
timeoutManager.setTimeoutProvider({
  setTimeout: (callback, delay) => {
    const timer = setTimeout(callback, delay);
    if (delay >= CACHE_POLICY.gcTime) timer.unref();
    return timer;
  },
  clearTimeout: (timer) => clearTimeout(timer),
  setInterval: (callback, delay) => setInterval(callback, delay),
  clearInterval: (timer) => clearInterval(timer),
});

after(async () => {
  // Let pending canvas transitions release their timers before closing the window.
  await new Promise<void>((resolve) => setTimeout(resolve, 250));
  dom.window.close();
});
