import type { AssetMeta, BoardNode, Graph } from './types';
import { size } from './spatial';

// Mirrors the image card's object-fit:contain box, excluding its caption.
export function imageArea(node: BoardNode, meta?: AssetMeta) {
  const { width, height } = size(node);
  const w = Math.max(1, width - 2),
    h = Math.max(1, height - 38);
  const ratio = meta?.width && meta.height ? meta.width / meta.height : w / h;
  const iw = Math.min(w, h * ratio),
    ih = Math.min(h, w / ratio);
  return {
    x: node.position.x + 1 + (w - iw) / 2,
    y: node.position.y + 1 + (h - ih) / 2,
    width: iw,
    height: ih,
  };
}

export function attachMark(mark: BoardNode, graph: Graph) {
  if (mark.type !== 'ink') return;
  const { width, height } = size(mark);
  const tip = mark.markKind === 'arrow' ? mark.points?.at(-1) : undefined;
  const x = mark.position.x + (tip?.x ?? width / 2),
    y = mark.position.y + (tip?.y ?? height / 2);
  delete mark.markedImage;
  for (let i = graph.nodes.length - 1; i >= 0; i--) {
    const n = graph.nodes[i];
    if (n.type !== 'asset' || !n.assetSlot) continue;
    const area = imageArea(n, graph.assets[n.assetSlot]);
    if (x >= area.x && y >= area.y && x <= area.x + area.width && y <= area.y + area.height) {
      mark.markedImage = n.id;
      return;
    }
  }
}

export function scaleMarks(before: BoardNode, after: BoardNode, graph: Graph) {
  if (!before.assetSlot) return;
  const meta = graph.assets[before.assetSlot];
  const a = imageArea(before, meta),
    b = imageArea(after, meta);
  const dx = b.width / a.width,
    dy = b.height / a.height;
  for (const n of graph.nodes) {
    if (n.type !== 'ink' || n.markedImage !== before.id) continue;
    const { width, height } = size(n);
    n.position = { x: b.x + (n.position.x - a.x) * dx, y: b.y + (n.position.y - a.y) * dy };
    n.width = Math.max(1, width * dx);
    n.height = Math.max(1, height * dy);
    n.points = n.points?.map((p) => ({ x: p.x * dx, y: p.y * dy }));
  }
}

export function markBounds(mark: BoardNode, graph: Graph) {
  if (!mark.markedImage) return;
  const n = graph.nodes.find((v) => v.id === mark.markedImage);
  if (!n?.assetSlot) return;
  const a = imageArea(n, graph.assets[n.assetSlot]);
  const points = mark.points ?? [];
  if (!points.length) return;
  const xs = points.map((p) => p.x + mark.position.x - a.x);
  const ys = points.map((p) => p.y + mark.position.y - a.y);
  const pct = (v: number) => Math.round(1000 * v) / 10;
  const tip = points.at(-1)!;
  return {
    imageId: n.id,
    tipPercent:
      mark.markKind === 'arrow'
        ? [pct((tip.x + mark.position.x - a.x) / a.width), pct((tip.y + mark.position.y - a.y) / a.height)]
        : undefined,
    percentLTRB: [
      pct(Math.min(...xs) / a.width),
      pct(Math.min(...ys) / a.height),
      pct(Math.max(...xs) / a.width),
      pct(Math.max(...ys) / a.height),
    ],
  };
}
