import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useStore } from '@xyflow/react';

// Measure after React Flow lays out the selected objects, including inline editors.
export function Float({
  children,
  details = false,
  review = false,
}: {
  children: ReactNode;
  details?: boolean;
  review?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const view = useStore((s) => review?null:s.transform);
  const nodes = useStore((s) => review?null:s.nodes);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const w = el.offsetWidth,
        h = el.offsetHeight;
      const rects = review?[]:Array.from(
        document.querySelectorAll('.react-flow__node.selected, .react-flow__edge.selected'),
      ).map((n) => n.getBoundingClientRect());
      let x = innerWidth - w - 18,
        y = 72;
      if (!review && rects.length) {
        const l = Math.min(...rects.map((r) => r.left)),
          r = Math.max(...rects.map((r) => r.right));
        const t = Math.min(...rects.map((r) => r.top)),
          b = Math.max(...rects.map((r) => r.bottom));
        if (details) {
          x = r + w + 32 < innerWidth ? r + 18 : l - w - 18;
          if (x < 12) x = innerWidth - w - 16;
          y = (t + b - h) / 2;
        } else {
          x = (l + r - w) / 2;
          y = t - h - 22;
          if (y < 70) y = b + 22;
          if (y + h > innerHeight - 105) y = 70;
        }
      }
      el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x)) + 'px';
      el.style.top = Math.max(62, Math.min(innerHeight - h - 100, y)) + 'px';
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    window.addEventListener('resize', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [view, nodes, details, review]);
  return (
    <div ref={ref} className={details ? 'float detail-float' : 'float action-float'}>
      {children}
    </div>
  );
}
