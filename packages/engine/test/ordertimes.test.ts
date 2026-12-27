import { describe, expect, it } from 'vitest';
import { emptyBrief, eventsInText, orderEvents } from '../src/index.js';

const at = (s: string, start = 600) => eventsInText(s, start).map((e) => [e.start, e.end, e.text]);

describe('sündmused käsu tekstist', () => {
  it('leiab kellaajad ja vahemikud', () => {
    expect(at('Kell 10:30 algab tuleettevalmistus. 1. jagu ületab tee 10:45.')).toEqual([[630, 630, 'algab tuleettevalmistus.'], [645, 645, '1. jagu ületab tee 10:45.']]);
    expect(at('10:30–11:00 luure')).toEqual([[630, 660, 'luure']]);
    expect(at('Valmisolek kell 9.45, rünnak hiljemalt 1015')).toEqual([[585, 585, 'Valmisolek kell 9.45, rünnak hiljemalt 1015'], [615, 615, 'Valmisolek kell 9.45, rünnak hiljemalt 1015']]);
    expect(at('Üleminek DTG 271030, lõpp 271130C').map((x) => x[0])).toEqual([630, 690]);
  });
  it('arvestab aega lahingu alguse ja H-tunni suhtes', () => {
    expect(at('Rühm võtab eesmärgi TAMM hiljemalt 45 minutit pärast lahingu algust.')[0][0]).toBe(645);
    expect(at('Seize TAMM 45 minutes after the battle starts')[0][0]).toBe(645);
    expect(at('Suits H-5, rünnak H+15, reserv H+1:30, tagasi H+2 h').map((x) => x[0]).sort()).toEqual([595, 615, 690, 720]);
    expect(orderEvents({ ...emptyBrief(), text: { order: 'H-tund on 11:00. Rünnak H+10.' } }, 600).map((e) => e.start)).toEqual([660, 670]);
  });
  it('läheb öösel üle kesköö', () => {
    expect(at('Vahetus 02:00', 1320)[0][0]).toBe(1560);
    expect(at('23:30–00:30 vaikus', 1320)[0].slice(0, 2)).toEqual([1410, 1470]);
  });
  it('ei loe ajaks kaugusi, suhteid, kuupäevi ega mõõtkava', () => {
    for (const s of ['Kaugus 1.50 km ja 700 m', 'Jõudude suhe 3:1', 'Kuupäev 27.12', 'Kaart 1:50 000 ja 1:25000', 'Ruut 35VLF 12345 67890', 'Kõrgus 1030', 'kuni 1500 m', '3. jagu 25:70', 'alates 10.5 km']) expect(at(s), s).toEqual([]);
  });
  it('võtab ülesandest üksuse ja jätab korduse ning lahenduskäigu välja', () => {
    const b = { ...emptyBrief(), text: { order: 'Rünnak 10:30', coord: 'Rünnak 10:30', sEnemy: 'VA tuleb 10:50' }, tasks: [{ unit: 'u1', what: 'Kata kell 10:20', with: '', why: '', end: '' }] };
    expect(orderEvents(b, 600)).toEqual([{ start: 620, end: 620, text: 'Kata kell 10:20', unit: 'u1' }, { start: 630, end: 630, text: 'Rünnak 10:30' }]);
  });
});
