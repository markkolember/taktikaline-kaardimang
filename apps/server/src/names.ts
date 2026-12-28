/**
 * Salvestuste nimed: algne nimi, kasutajad ja aeg (aasta, kuu, päev, kellaaeg Eesti aja järgi), näiteks „Algseis markko 20261227 1734“.
 * Nii nimetatakse avaliku plaani koopia ja iga mängu salvestus.
 */

/** Kasutajanimi võib olla e-posti aadress: teistele näidatakse ainult osa enne @-märki. */
export const shortName = (username: string) => username.split('@')[0];

export function stamp(now: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Tallinn', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}${p.month}${p.day} ${p.hour}${p.minute}`;
}

export function copyName(name: string, username: string, now: Date): string {
  const tail = ` ${shortName(username).slice(0, 30)} ${stamp(now)}`;
  // koopia koopiast ei kogu nimesid järjest: eelmise avaja nimi ja aeg asendatakse
  return name.replace(/ \S+ \d{8} \d{4}$/, '').slice(0, 80 - tail.length).trimEnd() + tail;
}

/** Mängu salvestuse nimi: plaani nimi, osalejad ja lahingu alguse aeg. Rohkem kui kuue osaleja puhul on ülejäänute arv. */
export function gameName(plan: string, users: string[], now: Date): string {
  const all = users.map((u) => shortName(u).slice(0, 30)), who = all.length > 6 ? [...all.slice(0, 6), `+${all.length - 6}`] : all;
  return [plan.slice(0, 80).trim(), ...who, stamp(now)].join(' ');
}
