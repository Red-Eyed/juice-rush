import { SphereGeometry, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { sliceHull } from '../src/slice';

it('preserves the shell and seals both off-axis halves on the requested plane', () => {
  const sphere = new SphereGeometry(1, 26, 16);
  sphere.scale(1.1, 0.91, 1);
  const plane = new Vector3(0.38, -0.71, 0.59).normalize();
  const cut = 0.22;
  const halves = sliceHull(sphere, plane, cut)!;
  expect(halves).toHaveLength(2);
  for (const [i, geometry] of halves.entries()) {
    const p = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const [shell, cap] = geometry.groups;
    const facing = i === 0 ? -1 : 1;
    expect(shell.count).toBeGreaterThan(0);
    expect(cap.count).toBeGreaterThan(20);
    for (let j = 0; j < p.count; j++) {
      const distance = new Vector3().fromBufferAttribute(p, j).dot(plane) - cut;
      if (j >= cap.start) {
        expect(distance).toBeCloseTo(0, 5);
        expect(new Vector3().fromBufferAttribute(normal, j).dot(plane)).toBeCloseTo(facing, 5);
      } else {
        expect(distance * -facing).toBeGreaterThan(-1e-5);
      }
    }
    geometry.dispose();
  }
});

it('handles a cut through existing vertices and an empty off-mesh cut', () => {
  const sphere = new SphereGeometry(1, 20, 12);
  const normal = new Vector3(0, 1, 0);
  expect(sliceHull(sphere, normal, 0)).toHaveLength(2);
  expect(sliceHull(sphere, normal, 2)).toBeUndefined();
});
