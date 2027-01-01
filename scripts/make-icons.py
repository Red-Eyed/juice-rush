"""Rasterize the original citrus app mark into the PWA's three icon sizes."""
import math
import struct
import zlib
from pathlib import Path


def chunk(kind, data):
    return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))


def icon(size, maskable=False):
    rows = bytearray()
    scale = 0.80 if maskable else 1
    for py in range(size):
        rows.append(0)
        for px in range(size):
            color = [0, 0, 0]
            for sx, sy in ((.25, .25), (.75, .25), (.25, .75), (.75, .75)):
                x, y = ((px + sx) / size - .5) / scale, ((py + sy) / size - .5) / scale
                angle = math.atan2(y, x) - .4
                radius = math.hypot(x, y)
                wedge = abs((angle + math.pi / 6) % (math.pi / 3) - math.pi / 6)
                slash = abs(x + y + .01) < .019
                if (.265 < radius < .327 or .034 < radius <= .25 and wedge > .044) and not slash:
                    sample = (217, 252, 90)
                else:
                    glow = max(0, .7 - radius)
                    sample = (int(17 + glow * 34), int(11 + glow * 15), int(24 + glow * 39))
                for i in range(3):
                    color[i] += sample[i]
            rows.extend(channel // 4 for channel in color)
    header = struct.pack('!2I5B', size, size, 8, 2, 0, 0, 0)
    filename = 'icon-maskable.png' if maskable else f'icon-{size}.png'
    Path('public', filename).write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) +
                                       chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))


if __name__ == '__main__':
    icon(192)
    icon(512)
    icon(512, True)
