import { useEffect } from 'react';

function isTextInput(element: Element | null) {
  return element instanceof HTMLElement && (
    element.isContentEditable ||
    element.matches('textarea, input:not([type]), input[type="search"], input[type="text"], input[type="email"], input[type="password"], input[type="number"], input[type="tel"], input[type="url"]')
  );
}

export function useMobileViewport(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const viewport = window.visualViewport;
    const root = document.documentElement;
    let frame = 0;
    let width = window.innerWidth;
    let restingHeight = viewport?.height ?? window.innerHeight;

    function measure() {
      frame = 0;
      // Keep browser zoom available. The layout follows viewport changes at normal scale.
      if (viewport && Math.abs(viewport.scale - 1) > 0.01) return;
      const height = viewport?.height ?? window.innerHeight;
      const editing = isTextInput(document.activeElement);
      if (Math.abs(window.innerWidth - width) > 40 || !editing) {
        restingHeight = height;
        width = window.innerWidth;
      } else {
        restingHeight = Math.max(height, restingHeight);
      }
      const keyboard = editing && restingHeight - height > 120;
      root.style.setProperty('--konnect-visible-height', Math.round(height) + 'px');
      root.style.setProperty('--konnect-visible-top', Math.round(viewport?.offsetTop ?? 0) + 'px');
      root.toggleAttribute('data-konnect-keyboard', keyboard);
    }

    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(measure);
    }

    measure();
    viewport?.addEventListener('resize', schedule);
    viewport?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      viewport?.removeEventListener('resize', schedule);
      viewport?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('focusin', schedule);
      document.removeEventListener('focusout', schedule);
      root.style.removeProperty('--konnect-visible-height');
      root.style.removeProperty('--konnect-visible-top');
      root.removeAttribute('data-konnect-keyboard');
    };
  }, [enabled]);
}
