import "@testing-library/jest-dom";
import { TextEncoder } from "util";

Object.assign(globalThis, { TextEncoder });

// Recharts measures its container; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.assign(globalThis, { ResizeObserver: globalThis.ResizeObserver ?? ResizeObserverStub });
