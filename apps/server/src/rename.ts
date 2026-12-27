/**
 * Kasutajanime vahetus salvestatud andmetes. Õigused ja omanikud käivad konto id järgi ja ei muutu, aga järelarutelu,
 * tulemused ja pooleli mängud hoiavad ka nime ennast. Vana nimi (sageli isiklik e-posti aadress) ei tohi sinna alles jääda.
 */

/**
 * Asendab nime seal, kus see on kasutaja nimi: käsu või plaani sammu andja (`by` koos poolega), osalejate loendid
 * `players` ja `names`. Muud sama kirjaga tekstid (näiteks üksuse nimi) jäävad puutumata. Tagastab, kas midagi muutus.
 */
export function renameIn(x: any, old: string, name: string): boolean {
  if (!x || typeof x !== 'object') return false;
  let hit = false;
  if (!Array.isArray(x)) {
    if (x.by === old && (x.side === 'b' || x.side === 'r')) { x.by = name; hit = true; }
    if (Array.isArray(x.players)) for (const p of x.players) if (p?.name === old) { p.name = name; hit = true; }
    if (Array.isArray(x.names)) x.names.forEach((n: unknown, i: number) => { if (n === old) { x.names[i] = name; hit = true; } });
  }
  for (const v of Object.values(x)) if (v && typeof v === 'object' && renameIn(v, old, name)) hit = true;
  return hit;
}

/** Sama JSON-tekstis. Tagastab uue teksti või null, kui nime seal ei olnud (siis pole vaja midagi kirjutada). */
export function renameJson(json: string, old: string, name: string): string | null {
  if (!json.includes(JSON.stringify(old))) return null;
  const x = JSON.parse(json);
  return renameIn(x, old, name) ? JSON.stringify(x) : null;
}
