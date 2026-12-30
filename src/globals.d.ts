// The Potrace script that the page loads from a CDN
declare const Potrace: {
  setParameter(options: import('./shapes/trace.ts').PotraceOptions): void;
  loadImageFromUrl(url: string): void;
  process(done: () => void): void;
  getSVG(size: number): string;
} | undefined;
