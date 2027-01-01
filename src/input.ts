import type { Point } from './collision';

type TrailPoint = Point & { time: number };
type Gesture = { begin: () => void; move: (start: Point, end: Point, time: number, speed: number) => void };

export class Blade {
  private readonly context: CanvasRenderingContext2D;
  private readonly points: TrailPoint[] = [];
  private pointer?: number;
  private last?: TrailPoint;
  private width = 1;
  private height = 1;
  private inkVisible = false;

  constructor(private readonly surface: HTMLElement, private readonly canvas: HTMLCanvasElement, private readonly gesture: Gesture) {
    this.context = canvas.getContext('2d')!;
    surface.addEventListener('pointerdown', this.down);
    surface.addEventListener('pointermove', this.move);
    surface.addEventListener('pointerup', this.up);
    surface.addEventListener('pointercancel', this.cancel);
    surface.addEventListener('lostpointercapture', this.cancel);
    surface.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  resize(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.context.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.reset();
  }

  reset() {
    if (this.pointer !== undefined && this.surface.hasPointerCapture(this.pointer)) {
      this.surface.releasePointerCapture(this.pointer);
    }
    this.pointer = undefined;
    this.last = undefined;
    this.points.length = 0;
    this.context.clearRect(0, 0, this.width, this.height);
    this.inkVisible = false;
  }

  draw(now: number) {
    const context = this.context;
    if (this.inkVisible) context.clearRect(0, 0, this.width, this.height);
    this.inkVisible = false;
    while (this.points.length > 0 && this.points[0].time < now - 135) this.points.shift();
    context.lineCap = 'round';
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1], b = this.points[i];
      if (b.time - a.time > 120) continue;
      this.inkVisible = true;
      const alpha = Math.max(0, 1 - (now - b.time) / 135);
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.lineWidth = 4 + alpha * 8;
      context.strokeStyle = `rgba(255,62,151,${alpha * 0.4})`;
      context.stroke();
      context.lineWidth = 0.8 + alpha * 3.3;
      context.strokeStyle = `rgba(255,246,236,${alpha})`;
      context.stroke();
    }
  }

  private down = (event: PointerEvent) => {
    if (event.button !== 0 || this.pointer !== undefined) return;
    this.pointer = event.pointerId;
    this.surface.setPointerCapture(event.pointerId);
    this.gesture.begin();
    this.points.length = 0;
    this.last = undefined;
    this.add(event, this.surface.getBoundingClientRect());
  };

  private move = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    const rect = this.surface.getBoundingClientRect();
    const samples = event.getCoalescedEvents?.() ?? [];
    for (const sample of samples) this.add(sample, rect);
    this.add(event, rect);
  };

  private up = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    this.add(event, this.surface.getBoundingClientRect());
    this.cancel(event);
  };

  private cancel = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    this.pointer = undefined;
    this.last = undefined;
  };

  private add(event: PointerEvent, rect: DOMRect) {
    const now = performance.now();
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top, time: now };
    if (this.last) {
      if (point.x === this.last.x && point.y === this.last.y) return;
      const distance = Math.hypot(point.x - this.last.x, point.y - this.last.y);
      const speed = distance / Math.max(8, now - this.last.time);
      this.gesture.move(this.last, point, event.timeStamp, speed);
      if (now - this.last.time > 120) {
        this.points.length = 0;
        this.points.push({ ...this.last, time: now });
      }
    }
    this.last = point;
    this.points.push(point);
    if (this.points.length > 48) this.points.shift();
  }
}
