export const context2d = (canvas: HTMLCanvasElement, settings?: CanvasRenderingContext2DSettings) =>
  canvas.getContext('2d', settings) as CanvasRenderingContext2D;
export function newCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return c;
}
