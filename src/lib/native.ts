import { Capacitor, registerPlugin } from '@capacitor/core';

interface LiveModeBridge {
  start(): Promise<void>;
  stop(): Promise<void>;
}

const LiveMode = registerPlugin<LiveModeBridge>('LiveMode');

/** True when the app runs inside the Android app, not in a browser. */
export function isAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Ask Android to keep Live mode running in the background, like a music app. */
export function startLiveBackground(): void {
  if (!isAndroidApp()) return;
  void LiveMode.start().catch(() => undefined);
}

/** Remove the background notice when Live mode ends. */
export function stopLiveBackground(): void {
  if (!isAndroidApp()) return;
  void LiveMode.stop().catch(() => undefined);
}
