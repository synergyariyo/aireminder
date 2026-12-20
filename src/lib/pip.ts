/* Floating always-on-top window (Document Picture-in-Picture, Chrome and Edge on laptops). */

export interface DocumentPiP {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
  window: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPiP;
  }
}

export function pipSupported(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext && !!window.documentPictureInPicture;
}

export async function requestPipWindow(width: number, height: number): Promise<Window> {
  const dp = window.documentPictureInPicture;
  if (!dp) throw new Error('The floating window is not supported in this browser.');
  return dp.requestWindow({ width, height });
}
