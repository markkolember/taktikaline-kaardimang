/**
 * Kasutajanime vahetus salvestatud andmetes. Õigused ja omanikud käivad konto id järgi ja ei muutu, aga järelarutelu,
 * tulemused ja pooleli mängud hoiavad ka nime ennast. Vana nimi (sageli isiklik e-posti aadress) ei tohi sinna alles jääda.
 */
import { shortName } from './names.js';

/** Nimi salvestuse pealkirjas (vt names.ts): e-posti kujul nimest ainult osa enne @-märki. */
const short = (username: string) => shortName(username).slice(0, 30);
const STAMP = String.raw`\d{8} \d{4}`;

/** Plaani koopia nimi „Algseis ann 20261227 1734“, ka siis, kui see on mängu nime sees. Sama sõna mujal nimes jääb alles. */
export function renameTitle(title: string, old: string, name: string): string {
  // enamikus tekstides nime ei ole: odav kontroll enne regulaaravaldist
  if (!title.includes(` ${short(old)} `)) return title;
  const word = short(old).replace(/[.+]/g, '\\$&');
  return title.replace(new RegExp(` ${word}(?= ${STAMP}(?!\\d))`, 'g'), () => ` ${short(name)}`);
}
/** Mängu salvestuse nimi: lõpus on kuni kuus osalejat ja aeg. Osalejad tulevad plaani nime järel, seega otsitakse lõpust. */
export function renameGame(title: string, old: string, name: string): string {
  const words = renameTitle(title, old, name).split(' '), end = words.length - 2;
  if (!new RegExp(` ${STAMP}$`).test(title)) return title;
  // samanimeline külaline („ann (külaline)“) ei ole see kasutaja; külalise nimes on mitu sõna
  for (let i = end - 1, n = 0; i > 0 && n < 7; i--) {
    if (words[i] === '(külaline)') { i--; n++; continue; }
    if (words[i] === short(old)) { words[i] = short(name); break; }
    n++;
  }
  return words.join(' ');
}

/**
 * Asendab nime seal, kus see on kasutaja nimi: käsu või plaani sammu andja (`by` koos poolega), osalejate loendid
 * `players` ja `names` ning plaani koopia nimi. Muud sama kirjaga tekstid (näiteks üksuse nimi) jäävad puutumata. Tagastab, kas midagi muutus.
 */
export function renameIn(x: any, old: string, name: string): boolean {
  if (!x || typeof x !== 'object') return false;
  let hit = false;
  if (!Array.isArray(x)) {
    if (x.by === old && (x.side === 'b' || x.side === 'r')) { x.by = name; hit = true; }
    if (typeof x.name === 'string') { const n = renameTitle(x.name, old, name); if (n !== x.name) { x.name = n; hit = true; } }
    if (Array.isArray(x.players)) for (const p of x.players) if (p?.name === old) { p.name = name; hit = true; }
    if (Array.isArray(x.names)) x.names.forEach((n: unknown, i: number) => { if (n === old) { x.names[i] = name; hit = true; } });
  }
  for (const v of Object.values(x)) if (v && typeof v === 'object' && renameIn(v, old, name)) hit = true;
  return hit;
}

/** Sama JSON-tekstis. Tagastab uue teksti või null, kui nime seal ei olnud (siis pole vaja midagi kirjutada). */
export function renameJson(json: string, old: string, name: string): string | null {
  if (!json.includes(JSON.stringify(old)) && !json.includes(` ${short(old)} `)) return null;
  const x = JSON.parse(json);
  return renameIn(x, old, name) ? JSON.stringify(x) : null;
}
