// Barcode reading from the camera (owner decision 1: iPhone and Android).
// Android Chrome has the browser's own BarcodeDetector; iPhone Safari doesn't, so there we use the
// `barcode-detector` ponyfill (ZXing-C++ compiled to WebAssembly). Its .wasm file is served by our own
// app (bundled by Vite), not fetched from the library's default CDN, so it keeps working offline later.
import type { BarcodeFormat } from 'barcode-detector/ponyfill';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

/** Shop barcodes: EAN-13/8 and UPC on boxes, Code 128 on some supplier labels. */
const FORMATS: BarcodeFormat[] = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];

export type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type DetectorClass = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<readonly string[]>;
};

let detector: Promise<Detector> | undefined;

/** One detector for the app: the browser's own when it reads EAN-13, otherwise the WebAssembly one. */
export function getDetector(): Promise<Detector> {
  detector ??= (async () => {
    const Native = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
    if (Native) {
      try {
        const supported = await Native.getSupportedFormats();
        const formats = FORMATS.filter((f) => supported.includes(f));
        if (formats.includes('ean_13')) return new Native({ formats });
      } catch {
        // fall through to the WebAssembly reader
      }
    }
    const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
    // Load the .wasm now, so a failure shows up here (camera message) instead of silently on every frame.
    await prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
      fireImmediately: true,
    });
    return new BarcodeDetector({ formats: FORMATS });
  })();
  detector.catch(() => (detector = undefined)); // try again next time
  return detector;
}
