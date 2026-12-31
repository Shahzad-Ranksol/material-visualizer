"""The paint app's texture finishes (npm run paint:textures): one tileable grey map each, drawn here from
noise, no photo. 128 leaves the shade as it is; darker multiplies it down, lighter lifts it toward white
(services/renderer/materialPreprocess.ts), so every shade works with every texture.

A map covers `realWidthMm` of wall (scenes/paintTextures.ts), about 2 mm a pixel.
"""
import sys
from multiprocessing import Pool
import numpy as np
from PIL import Image

N = 1536
OUT = sys.argv[1] if len(sys.argv) > 1 else 'public/materials'
fx, fy = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N)  # cycles per tile: every noise tiles


def noise(seed, power=2.0, low=1, high=N / 2, sx=1.0, sy=1.0):
    """Gaussian noise with a 1/f^power spectrum between `low` and `high` cycles a tile, stretched by sx, sy."""
    r = np.sqrt((fx * sx) ** 2 + (fy * sy) ** 2)
    amp = np.where((r >= low) & (r <= high), 1 / np.maximum(r, 1) ** (power / 2 + 0.5), 0)
    a = np.fft.ifft2(np.fft.fft2(np.random.default_rng(seed).standard_normal((N, N))) * amp).real
    return (a - a.mean()) / a.std()


def warp(a, dx, dy):
    """`a` read at a displaced point (bilinear, wrapping)."""
    y, x = np.mgrid[0:N, 0:N].astype(float)
    x, y = x + dx, y + dy
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    u, v = x - i, y - j
    at = lambda jj, ii: a[jj % N, ii % N]
    return (at(j, i) * (1 - u) + at(j, i + 1) * u) * (1 - v) + (at(j + 1, i) * (1 - u) + at(j + 1, i + 1) * u) * v


def emboss(a, k=1):
    """A height map lit from the upper left."""
    e = np.roll(a, (k, k), (0, 1)) - np.roll(a, (-k, -k), (0, 1))
    return -e / e.std()


def marbella():
    """Marble: soft clouds along a diagonal, with veins that wander across the wall and never close into loops."""
    y, x = np.mgrid[0:N, 0:N] / N
    bend, fine = noise(1, 2.8, 1, 40), noise(2, 2.2, 2, 90)

    def veins(kx, ky, sway, width, seed):
        t = np.sin(np.pi * 2 * (kx * x + ky * y) + sway * bend + 0.45 * fine + seed)
        w = width * (0.35 + np.clip(noise(50 + seed, 2.6, 1, 10) + 0.6, 0, 2))
        return np.exp(-np.abs(t) / w) * np.clip(noise(60 + seed, 2.8, 1, 8) * 0.5 + 0.5, 0, 1)

    clouds = np.sin(np.pi * 2 * (x + y) + 1.6 * bend + 0.5 * fine) * 0.6 + noise(3, 2.6, 1, 30) * 0.5
    return 0.05 * clouds - 0.16 * veins(1, 2, 2.2, 0.035, 1) - 0.09 * veins(2, 3, 2.6, 0.03, 2) + 0.14 * veins(1, 1, 2.4, 0.05, 3) - 0.06 * veins(1, 2, 2.2, 0.3, 1)


def nimbus():
    """Clouds: broad soft patches rubbed on in arcs."""
    dx, dy = noise(11, 2.8, 1, 30) * 40, noise(12, 2.8, 1, 30) * 40
    soft = warp(noise(13, 2.5, 2, 60), dx, dy)
    return 0.085 * np.tanh(soft * 0.9) + 0.02 * noise(14, 1.4, 20, 300)


def linea():
    """Combed: fine upright lines, a little uneven, dragged through wet paint."""
    lines = warp(noise(21, 0.4, 60, 260, 1, 60), noise(22, 2.6, 1, 8) * 3, 0)
    return 0.075 * np.tanh(lines) + 0.03 * noise(23, 2.4, 2, 12, 1, 6) + 0.012 * noise(24, 1, 100, 600)


def lustre():
    """Metallic: brushed patches catching the light, with a fine fleck."""
    a, b = noise(31, 1.6, 12, 260, 3.2, 1), noise(32, 1.6, 12, 260, 1, 3.2)
    m = 1 / (1 + np.exp(-2.5 * noise(33, 2.6, 2, 14)))
    fleck = np.clip(noise(34, 0, 250, 768) - 2.1, 0, 1.2)
    return 0.075 * (a * m + b * (1 - m)) + 0.03 * noise(35, 2.4, 4, 14) + 0.22 * fleck


def velour():
    """Suede: short soft brush marks crossing each other."""
    m = 1 / (1 + np.exp(-3 * noise(43, 2.2, 5, 26)))
    marks = directional(41, 0.9) * m + directional(42, -0.7) * (1 - m)
    return 0.06 * marks + 0.03 * noise(44, 2.6, 2, 16) + 0.012 * emboss(noise(45, 1, 60, 500))


def directional(seed, angle):
    c, s = np.cos(angle), np.sin(angle)
    along, across = fx * c + fy * s, -fx * s + fy * c
    r = np.sqrt((along * 4) ** 2 + across ** 2)
    amp = np.where((r >= 14) & (r <= 300), 1 / np.maximum(r, 1) ** 1.2, 0)
    a = np.fft.ifft2(np.fft.fft2(np.random.default_rng(seed).standard_normal((N, N))) * amp).real
    return (a - a.mean()) / a.std()


def draw(make):
    a = make()
    a -= np.median(a)
    Image.fromarray((128 * (1 + np.clip(a, -0.6, 0.6)) - 0.5).round().astype('uint8')).save(f'{OUT}/paint_{make.__name__}.jpg', quality=85)
    return f'{make.__name__}: sd {a.std():.3f}'


if __name__ == '__main__':
    with Pool(5) as pool:
        print('\n'.join(pool.map(draw, [marbella, nimbus, linea, lustre, velour])))
