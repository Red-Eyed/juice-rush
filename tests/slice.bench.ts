import { Mesh, Quaternion, SphereGeometry, Vector3 } from 'three';
import { bench, describe } from 'vitest';
import { sliceHull } from '../src/slice';

const axis = new Vector3(1, 0, 0);
const base = new SphereGeometry(0.7, 26, 16);
base.scale(1.1, 0.91, 1);
const cut = new Vector3(0.62, 0.35, 0.7).normalize();
const template = sliceHull(base, axis, 0)!;

describe('two fragments per curved fruit hull', () => {
  bench('runtime clipping and cap generation', () => {
    const halves = sliceHull(base, cut, 0.19)!;
    for (const half of halves) {
      const mesh = new Mesh(half, []);
      mesh.updateMatrix();
      half.dispose();
    }
  });
  bench('cached hemispheres rotated to swipe orientation', () => {
    const rotation = new Quaternion().setFromUnitVectors(axis, cut);
    for (const half of template) {
      const mesh = new Mesh(half, []);
      mesh.quaternion.copy(rotation);
      mesh.updateMatrix();
    }
  });
});
