import { runPixels, type PixelJob } from "./pixels";

const scope = self as unknown as { onmessage: ((e: MessageEvent<PixelJob>) => void) | null; postMessage(m: unknown, t?: Transferable[]): void };
scope.onmessage = (e) => {
  const out = runPixels(e.data);
  scope.postMessage(out, out.buffer ? [out.buffer] : []);
};
