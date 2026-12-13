/**
 * Desktop (Mac and Windows) version of the native module. Same calls as the Android
 * Kotlin module, answered by the desktop app's Node side over IPC.
 */
type Bridge = {
  platform: string;
  call: (name: string, ...args: unknown[]) => Promise<any>;
  on: (event: string, cb: (data: any) => void) => () => void;
};

export function desktopBridge(): Bridge | null {
  const w = (globalThis as { swipewipe?: Bridge }).swipewipe;
  return w && typeof w.call === 'function' ? w : null;
}

export function desktopModule(): any {
  const b = desktopBridge();
  if (!b) return null;
  const local: Record<string, (...a: any[]) => any> = {
    addListener(event: string, cb: (e: any) => void) {
      const off = b.on(event, cb);
      return { remove: off };
    },
    async phoneBattery() {
      // The browser side knows the battery. Temperature and health stay hidden on computers.
      const nav = navigator as unknown as { getBattery?: () => Promise<{ level: number; charging: boolean }> };
      const bat = nav.getBattery ? await nav.getBattery().catch(() => null) : null;
      if (!bat) return { percent: -1, temperature: 0, voltage: 0, health: 'Unknown', charging: false, currentMa: 0 };
      return { percent: Math.round(bat.level * 100), temperature: 0, voltage: 0, health: 'Unknown', charging: bat.charging, currentMa: 0 };
    },
  };
  return new Proxy(local, {
    get(target, name: string) {
      if (name in target) return target[name];
      if (name === 'then') return undefined;
      return (...args: unknown[]) => b.call(name, ...args);
    },
  });
}
