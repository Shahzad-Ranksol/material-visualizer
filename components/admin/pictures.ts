// Pictures drawn on a canvas for the command center (as on fencing-visualiser): a logo badge per
// lead source and an illustrated crew member (hard hat, hi-vis vest) per crew. The 3D world uses
// them as sprites; the Live Stats drawer and the Jump-to row as images.

import { ADMIN } from './adminTheme';

export type SourceId = 'google' | 'facebook' | 'instagram' | 'referral' | 'direct';

type Ctx = CanvasRenderingContext2D;

export function drawLogo(g: Ctx, s: number, id: SourceId) {
  const r = s / 2;
  const disc = (fill: string | CanvasGradient) => {
    g.beginPath();
    g.arc(r, r, r - s * 0.02, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  g.save();
  if (id === 'facebook') {
    disc('#1877F2');
    g.clip();
    g.fillStyle = '#fff';
    g.font = `700 ${s * 0.8}px Helvetica, Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillText('f', r + s * 0.07, s * 1.02);
  } else if (id === 'google') {
    disc('#fff');
    const R = s * 0.27;
    const lw = s * 0.12;
    const seg = (a0: number, a1: number, col: string) => {
      g.beginPath();
      g.arc(r, r, R, a0 * Math.PI, a1 * Math.PI);
      g.strokeStyle = col;
      g.lineWidth = lw;
      g.stroke();
    };
    seg(-0.02, 0.27, '#4285F4');
    seg(0.25, 0.78, '#34A853');
    seg(0.76, 1.24, '#FBBC05');
    seg(1.22, 1.76, '#EA4335');
    g.fillStyle = '#4285F4';
    g.fillRect(r - s * 0.01, r - lw / 2, R + lw / 2 + s * 0.01, lw);
  } else if (id === 'instagram') {
    const gr = g.createLinearGradient(0, s, s, 0);
    ([['#FEDA75', 0], ['#FA7E1E', 0.25], ['#D62976', 0.55], ['#962FBF', 0.8], ['#4F5BD5', 1]] as const).forEach(([c, o]) => gr.addColorStop(o, c));
    disc(gr);
    g.strokeStyle = '#fff';
    g.lineWidth = s * 0.065;
    const q = s * 0.26;
    g.beginPath();
    g.roundRect(r - q, r - q, q * 2, q * 2, s * 0.12);
    g.stroke();
    g.beginPath();
    g.arc(r, r, s * 0.11, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(r + s * 0.155, r - s * 0.155, s * 0.03, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
  } else if (id === 'direct') {
    disc(ADMIN.pictures.direct);
    g.strokeStyle = ADMIN.pictures.directInk;
    g.lineWidth = s * 0.04;
    const R = s * 0.27;
    g.beginPath();
    g.arc(r, r, R, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.ellipse(r, r, R * 0.45, R, 0, 0, Math.PI * 2);
    g.stroke();
    for (const y of [-0.45, 0, 0.45]) {
      const w = Math.sqrt(1 - y * y) * R;
      g.beginPath();
      g.moveTo(r - w, r + y * R);
      g.lineTo(r + w, r + y * R);
      g.stroke();
    }
  } else {
    // referrals: two people
    disc(ADMIN.pictures.referral);
    g.fillStyle = '#fff';
    for (const [x, k] of [[-0.12, 0.85], [0.12, 1]] as const) {
      g.globalAlpha = k;
      g.beginPath();
      g.arc(r + x * s, r - s * 0.1, s * 0.085 * k, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.ellipse(r + x * s, r + s * 0.17, s * 0.15 * k, s * 0.12 * k, 0, Math.PI, 0);
      g.fill();
    }
  }
  g.restore();
}

export function drawAvatar(g: Ctx, s: number, i: number) {
  const r = s / 2;
  const skin = ['#F1C7A5', '#8D5A3B', '#E0AC84', '#C68863'][i % 4];
  const hat = ['#F2B705', '#FFFFFF', '#F26B1D', '#F2B705'][i % 4];
  const bg = ADMIN.pictures.crews[i % 4];
  const hair = ['#4A3020', '#1C1410', '#7A4A24', '#2A1C12'][i % 4];
  g.save();
  g.beginPath();
  g.arc(r, r, r - s * 0.02, 0, Math.PI * 2);
  g.fillStyle = bg;
  g.fill();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,.18)';
  g.fillRect(0, 0, s, s * 0.5);
  g.fillStyle = skin;
  g.fillRect(r - s * 0.06, s * 0.62, s * 0.12, s * 0.12); // neck
  g.fillStyle = '#F07A1E';
  g.beginPath();
  g.ellipse(r, s * 1.02, s * 0.4, s * 0.3, 0, Math.PI, 0); // hi-vis vest
  g.fill();
  g.fillStyle = '#D9DDE0';
  g.fillRect(r - s * 0.25, s * 0.78, s * 0.07, s * 0.3);
  g.fillRect(r + s * 0.18, s * 0.78, s * 0.07, s * 0.3);
  g.fillRect(r - s * 0.4, s * 0.9, s * 0.8, s * 0.05);
  g.fillStyle = '#2B2B2B';
  g.beginPath();
  g.moveTo(r - s * 0.07, s * 0.72);
  g.lineTo(r, s * 0.84);
  g.lineTo(r + s * 0.07, s * 0.72);
  g.fill();
  if (i % 2) {
    g.fillStyle = hair;
    g.beginPath();
    g.ellipse(r, s * 0.46, s * 0.2, s * 0.22, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = skin;
  g.beginPath();
  g.ellipse(r, s * 0.5, s * 0.17, s * 0.19, 0, 0, Math.PI * 2); // face
  g.fill();
  g.beginPath();
  g.arc(r - s * 0.17, s * 0.5, s * 0.035, 0, Math.PI * 2);
  g.arc(r + s * 0.17, s * 0.5, s * 0.035, 0, Math.PI * 2);
  g.fill();
  if (i === 0 || i === 2) {
    g.fillStyle = hair;
    g.beginPath();
    g.ellipse(r, s * 0.6, s * 0.15, s * 0.1, 0, 0, Math.PI); // beard
    g.fill();
  }
  g.fillStyle = '#1B1A17';
  g.beginPath();
  g.arc(r - s * 0.06, s * 0.49, s * 0.018, 0, Math.PI * 2);
  g.arc(r + s * 0.06, s * 0.49, s * 0.018, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#7A3A2A';
  g.lineWidth = s * 0.014;
  g.beginPath();
  g.arc(r, s * 0.54, s * 0.05, 0.2 * Math.PI, 0.8 * Math.PI);
  g.stroke();
  g.fillStyle = hat;
  g.beginPath();
  g.arc(r, s * 0.41, s * 0.19, Math.PI, 0); // hard hat
  g.fill();
  g.fillRect(r - s * 0.25, s * 0.39, s * 0.5, s * 0.045);
  g.fillStyle = 'rgba(0,0,0,.12)';
  g.fillRect(r - s * 0.02, s * 0.23, s * 0.04, s * 0.17);
  g.restore();
  g.strokeStyle = '#fff';
  g.lineWidth = s * 0.035;
  g.beginPath();
  g.arc(r, r, r - s * 0.035, 0, Math.PI * 2);
  g.stroke();
}

const canvasOf = (size: number, draw: (g: Ctx, s: number) => void) => {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  return c;
};

/** The picture of a crew or a lead source, as a canvas (null for the others). */
export function pictureFor(node: { type: string; pic?: number | SourceId }, size = 64): HTMLCanvasElement | null {
  if (node.type === 'source') return canvasOf(size, (g, s) => drawLogo(g, s, node.pic as SourceId));
  if (node.type === 'crew') return canvasOf(size, (g, s) => drawAvatar(g, s, node.pic as number));
  return null;
}

const urls = new Map<string, string>();
/** The same as a data URL, cached. */
export function pictureUrl(node: { id: string; type: string; pic?: number | SourceId }, size = 64): string | undefined {
  const key = `${node.id}:${size}`;
  if (!urls.has(key)) {
    const c = pictureFor(node, size);
    if (!c) return undefined;
    urls.set(key, c.toDataURL());
  }
  return urls.get(key);
}
