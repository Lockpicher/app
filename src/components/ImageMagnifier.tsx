import { useRef, useState, type PointerEvent } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';

type Point = { x: number; y: number };
const origin = { x: 0, y: 0, zoom: 1 };

export function ImageMagnifier({ src, alt }: { src: string; alt: string }) {
  const viewport = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const [view, setView] = useState(origin);
  const live = useRef(origin);

  function change(zoom: number, point: Point = live.current) {
    const scale = Math.min(4, Math.max(1, zoom));
    const limitX = Math.max(0, ((image.current?.clientWidth ?? 0) * scale - (viewport.current?.clientWidth ?? 0)) / 2);
    const limitY = Math.max(0, ((image.current?.clientHeight ?? 0) * scale - (viewport.current?.clientHeight ?? 0)) / 2);
    const next = {
      zoom: scale,
      x: Math.max(-limitX, Math.min(limitX, point.x)),
      y: Math.max(-limitY, Math.min(limitY, point.y)),
    };
    live.current = next;
    setView(next);
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || pointers.current.size === 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const old = pointers.current.get(event.pointerId);
    if (!old) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, next);
    if (other) {
      const before = Math.hypot(old.x - other.x, old.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before > 0) change(live.current.zoom * after / before);
    } else if (live.current.zoom > 1) {
      change(live.current.zoom, { x: live.current.x + next.x - old.x, y: live.current.y + next.y - old.y });
    }
  }

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-2" onClick={event => event.stopPropagation()}>
      <div ref={viewport}
        className={`grid min-h-0 w-full flex-1 touch-none place-items-center overflow-hidden ${view.zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}`}
        onPointerDown={start}
        onPointerMove={move}
        onLostPointerCapture={event => pointers.current.delete(event.pointerId)}
        onDoubleClick={() => change(view.zoom > 1 ? 1 : 2, origin)}>
        <img ref={image} src={src} alt={alt} draggable={false} decoding="async"
          className="max-h-[70dvh] max-w-full select-none object-contain"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }} />
      </div>
      <div role="group" aria-label="Ampliación de imagen" className="flex shrink-0 items-center gap-2 rounded-xl bg-black/50 p-1 text-white">
        <button type="button" aria-label="Alejar" disabled={view.zoom <= 1} onClick={() => change(view.zoom - 0.25)}
          className="grid size-10 place-items-center rounded-lg hover:bg-white/10 disabled:opacity-40"><ZoomOut className="size-4" /></button>
        <button type="button" aria-label="Restablecer ampliación" onClick={() => change(1, origin)}
          className="min-h-10 min-w-12 rounded-lg text-xs tabular-nums hover:bg-white/10">{Math.round(view.zoom * 100)}%</button>
        <button type="button" aria-label="Acercar" disabled={view.zoom >= 4} onClick={() => change(view.zoom + 0.25)}
          className="grid size-10 place-items-center rounded-lg hover:bg-white/10 disabled:opacity-40"><ZoomIn className="size-4" /></button>
      </div>
    </div>
  );
}
