export type Device = 'windows' | 'mac' | 'ipad' | 'other';
export type Browser = 'chrome' | 'edge' | 'safari' | 'other';

/** A guess from the browser's own description, used only to open the matching steps first. */
export function detect(userAgent: string, touchPoints: number): { device: Device; browser: Browser } {
  const ua = userAgent;
  // iPadOS Safari describes itself as a Mac; only the touch screen tells them apart.
  const device: Device = /iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1) ? 'ipad' : /Windows/.test(ua) ? 'windows' : /Macintosh/.test(ua) ? 'mac' : 'other';
  const browser: Browser = /Edg\//.test(ua) ? 'edge' : /Chrome\//.test(ua) && !/OPR\//.test(ua) ? 'chrome' : /Safari\//.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS/.test(ua) ? 'safari' : 'other';
  return { device, browser };
}
