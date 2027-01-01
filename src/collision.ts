export type Point = { x: number; y: number };

export function capsuleHit(start: Point, end: Point, center: Point, radius: number): number | undefined {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return;
  const x = start.x - center.x;
  const y = start.y - center.y;
  const t = -(x * dx + y * dy) / lengthSquared;
  const distanceSquared = (x + t * dx) ** 2 + (y + t * dy) ** 2;
  if (distanceSquared > radius * radius) return;
  const halfSpan = Math.sqrt((radius * radius - distanceSquared) / lengthSquared);
  const entry = Math.max(0, t - halfSpan);
  if (entry <= 1 && t + halfSpan >= 0) return entry;
}

export function cutLine(start: Point, end: Point, center: Point, radius: number) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const normal = { x: -dy / length, y: dx / length };
  const offset = normal.x * (start.x - center.x) + normal.y * (start.y - center.y);
  // Keep edge hits away from the outermost triangles, where caps become slivers.
  return { normal, offset: Math.max(-radius * 0.53, Math.min(radius * 0.53, offset)) };
}
