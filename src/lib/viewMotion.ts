import { flushSync } from 'react-dom';

export function transitionView(update: () => void, tile?: HTMLElement) {
  if (document.visibilityState !== 'visible' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    update();
    return;
  }
  if (!document.startViewTransition) {
    update();
    requestAnimationFrame(() => {
      document.querySelector('.konnect-main')?.animate?.([{ opacity: 0.82 }, { opacity: 1 }], {
        duration: 150, easing: 'ease-out',
      });
    });
    return;
  }
  if (tile?.isConnected) {
    const previous = document.querySelector<HTMLElement>('[style*="view-transition-name: konnect-note-shared"]');
    if (previous && previous !== tile) previous.style.removeProperty('view-transition-name');
    tile.style.setProperty('view-transition-name', 'konnect-note-shared');
  }
  const transition = document.startViewTransition(() => {
    flushSync(update);
    tile?.style.removeProperty('view-transition-name');
  });
  // A browser can skip the animation and still commit the view change.
  void transition.ready.catch(() => {});
  void transition.finished.catch(() => {});
}
