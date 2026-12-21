/**
 * Uuendab elemendi sisu nii, et muutumata nupud ja väljad jäävad samaks elemendiks. Mängu ajal tuleb uus seis mitu
 * korda sekundis: täielik uuesti joonistamine katkestaks klõpsu, kerimise ja klaviatuuri fookuse.
 */
export function morph(el: Element, html: string) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  sync(el, tpl.content);
}

function sync(cur: Node, next: Node) {
  const a = [...cur.childNodes], b = [...next.childNodes];
  b.forEach((n, i) => {
    const o = a[i];
    if (!o) { cur.appendChild(n); return; }
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName || (o as Element).id !== (n as Element).id) { cur.replaceChild(n, o); return; }
    if (o.nodeType !== Node.ELEMENT_NODE) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
    const oe = o as Element, ne = n as Element;
    for (const { name } of [...oe.attributes]) if (!ne.hasAttribute(name)) oe.removeAttribute(name);
    for (const { name, value } of [...ne.attributes]) if (oe.getAttribute(name) !== value) oe.setAttribute(name, value);
    sync(oe, ne);
  });
  for (const o of a.slice(b.length)) o.remove();
}
