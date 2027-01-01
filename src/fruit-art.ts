import { CanvasTexture, MeshStandardMaterial, SphereGeometry, IcosahedronGeometry, SRGBColorSpace, Vector3 } from 'three';
import { seededRandom } from './game';
import { fruitShape } from './rules';
import type { Kind } from './rules';

const palettes = {
  orange: { peel: [229, 102, 16], flesh: [255, 155, 36], pith: [255, 221, 144], rind: [237, 116, 20] },
  lime: { peel: [109, 166, 20], flesh: [167, 213, 59], pith: [236, 247, 155], rind: [104, 156, 30] },
  melon: { peel: [44, 124, 58], flesh: [239, 63, 98], pith: [219, 239, 157], rind: [49, 127, 57] },
  plum: { peel: [153, 41, 115], flesh: [255, 145, 118], pith: [243, 111, 131], rind: [146, 36, 110] },
};

function texture(kind: keyof typeof palettes, inside: boolean) {
  const canvas = document.createElement('canvas');
  const size = 256;
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(size, size);
  const random = seededRandom(710 + kind.charCodeAt(1));
  const { peel, flesh, pith, rind } = palettes[kind];
  const citrus = kind === 'lime' || kind === 'orange';
  const segments = kind === 'orange' ? 11 : 9;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x + 0.5) / size * 2 - 1;
      const fy = (y + 0.5) / size * 2 - 1;
      const radius = Math.hypot(fx, fy);
      const angle = Math.atan2(fy, fx);
      const noise = (random() - 0.5) * 25;
      let color = peel;
      let shade = noise;
      if (inside) {
        const sector = ((angle / (Math.PI * 2) + 0.5) * segments + 0.13 * radius) % 1;
        const membrane = Math.min(sector, 1 - sector) * radius < 0.021;
        if (radius > 0.956) color = rind;
        else if (radius > (kind === 'melon' ? 0.85 : 0.91) || (citrus && (membrane || radius < 0.082))) color = pith;
        else {
          color = flesh;
          shade += citrus ? Math.sin(angle * 174 + radius * 39) * 8 + Math.sin(radius * 122) * 4 : Math.cos(radius * 22 + angle * 6) * 5;
        }
      } else {
        shade += Math.sin(fx * Math.PI * 4 + Math.sin(fy * 6)) * 5;
        if (kind === 'melon') {
          const stripe = Math.sin(fx * Math.PI * 9 + Math.sin(fy * 10) * 0.6 + Math.sin(fx * 37) * 0.35);
          shade += stripe > 0.05 ? 35 : -28;
        }
        if (kind === 'plum') shade += Math.sin(fx * Math.PI * 2 + fy * 2) * 31;
      }
      const i = (y * size + x) * 4;
      image.data[i] = color[0] + shade;
      image.data[i + 1] = color[1] + shade;
      image.data[i + 2] = color[2] + shade;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  if (inside && kind === 'melon') {
    for (let i = 0; i < 15; i++) {
      const angle = i * 2.39996;
      const r = (0.36 + random() * 0.36) * size / 2;
      context.save();
      context.translate(size / 2 + Math.cos(angle) * r, size / 2 + Math.sin(angle) * r);
      context.rotate(angle);
      context.fillStyle = '#481925';
      context.beginPath();
      context.ellipse(0, 0, 4.5, 2, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#f09795';
      context.fillRect(-2, -1, 2.5, 0.7);
      context.restore();
    }
  }
  if (inside && kind === 'plum') {
    const pit = context.createRadialGradient(124, 119, 2, 128, 128, 27);
    pit.addColorStop(0, '#d08c56');
    pit.addColorStop(0.86, '#713340');
    pit.addColorStop(1, '#f4aa86');
    context.fillStyle = pit;
    context.beginPath();
    context.ellipse(128, 128, 23, 27, 0.53, 0, Math.PI * 2);
    context.fill();
  }
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace;
  result.anisotropy = 4;
  return result;
}

export function fruitAssets(kind: Kind) {
  const radius = fruitShape[kind].radius;
  if (kind === 'thorn') {
    const geometry = new IcosahedronGeometry(radius, 1);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const vertex = new Vector3().fromBufferAttribute(position, i);
      const spiked = Math.sin(vertex.x * 101 + vertex.y * 39 + vertex.z * 31) > 0.38;
      vertex.multiplyScalar(spiked ? 1.32 : 0.85);
      position.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }
    geometry.computeVertexNormals();
    const skin = new MeshStandardMaterial({ color: 0x45215d, roughness: 0.37, metalness: 0.38, emissive: 0x451662, emissiveIntensity: 0.48, flatShading: true });
    return { geometry, materials: [skin, skin] };
  }
  const geometry = new SphereGeometry(radius, 26, 16);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const latitude = y / radius;
    const profile = 1 + (kind === 'plum' ? latitude * 0.12 : Math.cos(latitude * 5) * 0.025);
    position.setXYZ(i, x * profile * (kind === 'melon' ? 1.12 : 1), y * (kind === 'lime' ? 1.1 : 0.93), z * profile);
  }
  // Experimentally compare against reusable center-cut halves in the benchmark.
  // Keep smooth sphere normals to avoid a lighting seam at the texture wrap.
  const skin = texture(kind, false);
  const interior = texture(kind, true);
  return {
    geometry,
    materials: [
      new MeshStandardMaterial({ map: skin, bumpMap: skin, bumpScale: 0.026, roughness: 0.42 }),
      new MeshStandardMaterial({ map: interior, roughness: 0.36, metalness: 0.02, emissive: fruitShape[kind].juice, emissiveIntensity: 0.05 }),
    ],
  };
}
