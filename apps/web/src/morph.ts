/**
 * Uuendab elemendi sisu nii, et muutumata nupud ja väljad jäävad samaks elemendiks. Mängu ajal tuleb uus seis mitu
 * korda sekundis: täielik uuesti joonistamine katkestaks klõpsu, kerimise ja klaviatuuri fookuse.
 * Elemendi `data-keep` sisu täidab keegi teine, seda siin ei muudeta.
 */
export function morph(el: Element, html: string) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  sync(el, tpl.content);
}

function sync(cur: Node, next: Node) {
  // i-tähed lisab väljadele fieldhelp.ts: võrdlusest jäävad need välja
  const a = [...cur.childNodes].filter((x) => !(x instanceof Element && x.hasAttribute('data-auto'))), b = [...next.childNodes];
  b.forEach((n, i) => {
    const o = a[i];
    if (!o) { cur.appendChild(n); return; }
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName || (o as Element).id !== (n as Element).id) { cur.replaceChild(n, o); return; }
    if (o.nodeType !== Node.ELEMENT_NODE) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
    const oe = o as Element, ne = n as Element;
    // kasutaja avatud <details> jääb avatuks
    for (const { name } of [...oe.attributes]) if (!ne.hasAttribute(name) && !(name === 'open' && oe.nodeName === 'DETAILS')) oe.removeAttribute(name);
    for (const { name, value } of [...ne.attributes]) if (oe.getAttribute(name) !== value) oe.setAttribute(name, value);
    if (ne.hasAttribute('data-keep')) return;
    // tekstivälja sisu on tema väärtus: tekstisõlme ümber tõstmine teeks uue välja tühjaks ja kopeeritud tekst ei paistaks
    if (oe.nodeName !== 'TEXTAREA') sync(oe, ne);
    syncValue(oe, ne);
  });
  for (const o of a.slice(b.length)) o.remove();
}

/** Välja väärtus ei järgi atribuuti pärast seda, kui kasutaja on seda muutnud. Poolelioleva välja teksti ei puututa. */
function syncValue(o: Element, n: Element) {
  if (o === document.activeElement) return;
  if (o instanceof HTMLInputElement && (o.type === 'checkbox' || o.type === 'radio')) o.checked = (n as HTMLInputElement).checked;
  else if ((o instanceof HTMLInputElement || o instanceof HTMLTextAreaElement || o instanceof HTMLSelectElement) && o.value !== (n as HTMLInputElement).value) o.value = (n as HTMLInputElement).value;
}
