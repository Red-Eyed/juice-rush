import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

type Vertex = {
  x: number; y: number; z: number;
  nx: number; ny: number; nz: number;
  u: number; v: number;
  d: number;
};

class Half {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uv: number[] = [];

  add(vertex: Vertex) {
    this.positions.push(vertex.x, vertex.y, vertex.z);
    this.normals.push(vertex.nx, vertex.ny, vertex.nz);
    this.uv.push(vertex.u, vertex.v);
  }

  polygon(points: Vertex[]) {
    for (let i = 1; i < points.length - 1; i++) {
      this.add(points[0]);
      this.add(points[i]);
      this.add(points[i + 1]);
    }
  }

  geometry(shellCount: number) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    geometry.addGroup(0, shellCount, 0);
    geometry.addGroup(shellCount, this.count - shellCount, 1);
    geometry.computeBoundingSphere();
    return geometry;
  }

  get count() { return this.positions.length / 3; }
}

function intersection(a: Vertex, b: Vertex): Vertex {
  const t = a.d / (a.d - b.d);
  const nx = a.nx + (b.nx - a.nx) * t;
  const ny = a.ny + (b.ny - a.ny) * t;
  const nz = a.nz + (b.nz - a.nz) * t;
  const length = Math.hypot(nx, ny, nz) || 1;
  return {
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
    nx: nx / length, ny: ny / length, nz: nz / length,
    u: a.u + (b.u - a.u) * t, v: a.v + (b.v - a.v) * t, d: 0,
  };
}

/** Split a convex, outward-wound fruit hull against a unit local-space plane. */
export function sliceHull(source: BufferGeometry, normal: Vector3, offset: number): [BufferGeometry, BufferGeometry] | undefined {
  const position = source.getAttribute('position');
  const normals = source.getAttribute('normal');
  const uv = source.getAttribute('uv');
  const vertices = Array.from({ length: position.count }, (_, i): Vertex => {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const d = normal.x * x + normal.y * y + normal.z * z - offset;
    return { x, y, z, nx: normals.getX(i), ny: normals.getY(i), nz: normals.getZ(i),
      u: uv.getX(i), v: uv.getY(i), d: Math.abs(d) < 1e-7 ? 0 : d };
  });
  const positive = new Half(), negative = new Half();
  const ring = new Map<string, Vertex>();
  const index = source.index;
  const count = index?.count ?? vertices.length;
  const addRing = (v: Vertex) => ring.set(
    `${Math.round(v.x * 1e5)},${Math.round(v.y * 1e5)},${Math.round(v.z * 1e5)}`, v,
  );
  for (let i = 0; i < count; i += 3) {
    const a = vertices[index?.getX(i) ?? i];
    const b = vertices[index?.getX(i + 1) ?? i + 1];
    const c = vertices[index?.getX(i + 2) ?? i + 2];
    if (a.d === 0) addRing(a);
    if (b.d === 0) addRing(b);
    if (c.d === 0) addRing(c);
    if (a.d >= 0 && b.d >= 0 && c.d >= 0) {
      positive.add(a); positive.add(b); positive.add(c);
    } else if (a.d <= 0 && b.d <= 0 && c.d <= 0) {
      negative.add(a); negative.add(b); negative.add(c);
    } else {
      const triangle = [a, b, c];
      const above: Vertex[] = [], below: Vertex[] = [];
      for (let j = 0; j < 3; j++) {
        const start = triangle[j], end = triangle[(j + 1) % 3];
        if (start.d >= 0) above.push(start);
        if (start.d <= 0) below.push(start);
        if (start.d * end.d < 0) {
          const point = intersection(start, end);
          above.push(point);
          below.push(point);
          addRing(point);
        }
      }
      positive.polygon(above);
      negative.polygon(below);
    }
  }
  if (ring.size < 3 || !positive.count || !negative.count) return;
  const aboveCount = positive.count;
  const belowCount = negative.count;
  const center = new Vector3();
  for (const p of ring.values()) {
    center.x += p.x; center.y += p.y; center.z += p.z;
  }
  center.multiplyScalar(1 / ring.size);
  const axis = Math.abs(normal.z) > 0.85 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
  const right = axis.cross(normal).normalize();
  const up = normal.clone().cross(right);
  const perimeter = Array.from(ring.values(), (point) => {
    const radial = new Vector3(point.x, point.y, point.z).sub(center);
    const angle = Math.atan2(radial.dot(up), radial.dot(right));
    return { point, angle, u: 0.5 + 0.497 * Math.cos(angle), v: 0.5 + 0.497 * Math.sin(angle) };
  }).sort((a, b) => a.angle - b.angle);
  const fill = (half: Half, sign: number) => {
    const facing = { nx: normal.x * sign, ny: normal.y * sign, nz: normal.z * sign };
    const hub = { x: center.x, y: center.y, z: center.z, u: 0.5, v: 0.5, d: 0, ...facing };
    for (let i = 0; i < perimeter.length; i++) {
      const a = perimeter[i], b = perimeter[(i + 1) % perimeter.length];
      const first = sign === 1 ? a : b;
      const second = sign === 1 ? b : a;
      half.add(hub);
      half.add({ ...first.point, u: first.u, v: first.v, ...facing });
      half.add({ ...second.point, u: second.u, v: second.v, ...facing });
    }
  };
  fill(positive, -1);
  fill(negative, 1);
  return [positive.geometry(aboveCount), negative.geometry(belowCount)];
}
