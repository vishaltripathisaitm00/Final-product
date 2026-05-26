import "@testing-library/jest-dom";
import { vi } from "vitest";

// Mock ResizeObserver
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as any).ResizeObserver = ResizeObserverMock;

// Mock HTMLCanvasElement.prototype.getContext
HTMLCanvasElement.prototype.getContext = vi.fn().mockImplementation(() => {
  return {
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
    putImageData: vi.fn(),
    createImageData: vi.fn(() => []),
    setTransform: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
  };
}) as any;

// Mock xterm
vi.mock("@xterm/xterm", () => {
  return {
    Terminal: class {
      open() {}
      write() {}
      onKey() { return { dispose: () => {} }; }
      onData() { return { dispose: () => {} }; }
      loadAddon() {}
      dispose() {}
    },
  };
});
vi.mock("@xterm/addon-fit", () => {
  return { FitAddon: class { activate() {} fit() {} } };
});
vi.mock("@xterm/addon-search", () => {
  return { SearchAddon: class { activate() {} } };
});
vi.mock("@xterm/addon-web-links", () => {
  return { WebLinksAddon: class { activate() {} } };
});
