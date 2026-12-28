/**
 * KIHT: FRONTEND. Punktmärgid kaardil (tulepositsioon, punktsihtmärk, lühendiga punkt). Need on pildid, mitte jooned meetrites,
 * et need oleksid igas suumis sama suured. Pilt joonistatakse siis, kui kaart seda esimest korda küsib (mapview.ts).
 * Kujud on lihtsustatud, mitte täpsed APP-6 märgid.
 */
export const pointIconId = (kind: string, color: string, selected: boolean, label: string) => ['pm', kind, color, selected ? 1 : 0, label].join('|');

export function pointImage(id: string): ImageData | null {
  const [pm, kind, color, sel, ...rest] = id.split('|');
  if (pm !== 'pm') return null;
  const label = rest.join('|'), r = 2, font = `700 ${12 * r}px Arial, sans-serif`;
  const c = document.createElement('canvas'), probe = c.getContext('2d')!;
  probe.font = font;
  const text = Math.ceil(probe.measureText(label).width) + 10 * r;
  c.width = Math.max(36 * r, text);
  // märk on pildi keskel, et see istuks täpselt oma koordinaadil; kiri on all
  c.height = 68 * r;
  const x = c.width / 2, y = c.height / 2, g = c.getContext('2d')!;
  g.lineJoin = 'round';
  const stroke = (path: () => void) => {
    for (const [w, s] of [[sel === '1' ? 9 : 6, sel === '1' ? '#f2b631' : '#ffffff'], [2.5, color]] as const) { g.lineWidth = w * r; g.strokeStyle = s; g.beginPath(); path(); g.stroke(); }
  };
  if (kind === 'tgt') stroke(() => { g.moveTo(x - 11 * r, y); g.lineTo(x + 11 * r, y); g.moveTo(x, y - 11 * r); g.lineTo(x, y + 11 * r); });
  if (kind === 'firepos') stroke(() => { g.arc(x, y, 12 * r, 0, Math.PI * 2); g.moveTo(x, y - 8 * r); g.lineTo(x + 7 * r, y + 5 * r); g.lineTo(x - 7 * r, y + 5 * r); g.closePath(); });
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (kind === 'point') {
    const w = Math.max(24 * r, text), h = 20 * r;
    g.fillStyle = '#ffffff'; g.fillRect(x - w / 2 + r, y - h / 2, w - 2 * r, h);
    stroke(() => g.rect(x - w / 2 + 2 * r, y - h / 2, w - 4 * r, h));
    g.fillStyle = color; g.fillText(label, x, y);
  } else if (label) {
    g.lineWidth = 3 * r; g.strokeStyle = '#ffffff'; g.strokeText(label, x, y + 22 * r);
    g.fillStyle = color; g.fillText(label, x, y + 22 * r);
  }
  return g.getImageData(0, 0, c.width, c.height);
}
