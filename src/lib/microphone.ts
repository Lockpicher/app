type KonnectNativeBridge = {
  openAppSettings?: () => void;
};

const getNativeBridge = (): KonnectNativeBridge | null => {
  if (typeof window === 'undefined') return null;
  return ((window as unknown as { KonnectNative?: KonnectNativeBridge }).KonnectNative) || null;
};

export const isNativeKonnect = (): boolean => {
  if (typeof window === 'undefined') return false;
  const capacitor = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }).Capacitor;
  return Boolean(capacitor?.isNativePlatform?.() || capacitor?.getPlatform?.() === 'android');
};

export const openKonnectAppSettings = (): boolean => {
  const bridge = getNativeBridge();
  if (typeof bridge?.openAppSettings !== 'function') return false;
  bridge.openAppSettings();
  return true;
};
