import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom implements neither of these, and both are load-bearing in the app:
// matchMedia drives the colour-scheme watch, ResizeObserver backs every chart.
if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// No test reaches the network. Assigned rather than stubbed, so that
// vi.unstubAllGlobals() restores this and not the real thing: a request started
// at the end of one test used to bring live PSE figures into the next.
globalThis.fetch = () => Promise.reject(new TypeError('no network in tests'));

afterEach(() => {
  cleanup();
});
