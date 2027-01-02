/**
 * Tests fuer frontend/js/sync-merge.js - das Item-Level-Merging des
 * Charakter-/Kampagnen-Syncs. In diesem Modul (und rundherum) lagen die
 * letzten ernsten Sync-Bugs: verlorene Mitspieler-Aenderungen, nicht
 * propagierende Loeschungen, Tombstone-Behandlung. Die Datei ist bewusst
 * plain-JS mit module.exports-Guard gehalten und wird auch vom Backend per
 * require() genutzt (backend/db.js) - hier direkt einbindbar.
 *
 *   node --test backend/test/sync-merge.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const SyncMerge = require('../../frontend/js/sync-merge.js');

// Zeitstempel nahe "jetzt", nicht absolut ab Epoch: purgeTombstones vergleicht
// deletedAt gegen (jetzt - 90 Tage) - ein iso(2000) waere 1970 und wuerde jeden
// Tombstone sofort als "uralt" wegraeumen. Groesserer Offset = spaeter/neuer
// (wie in den Vergleichs-Assertions unten).
const BASE = Date.now() - 3600 * 1000; // eine Stunde zurueck als Nullpunkt
const iso = offset => new Date(BASE + offset * 1000).toISOString();
const item = (id, offset, extra = {}) => ({ id, updatedAt: iso(offset), _deleted: false, deletedAt: null, ...extra });

// ── mergeArray: neuere Version gewinnt, Vereinigung der IDs ───────────────────

test('mergeArray: nur-lokale und nur-remote Items bleiben beide erhalten', () => {
  const local  = [item('a', 1000)];
  const remote = [item('b', 1000)];
  const merged = SyncMerge.mergeArray(local, remote);
  assert.deepStrictEqual(merged.map(i => i.id).sort(), ['a', 'b']);
});

test('mergeArray: bei gleicher id gewinnt die spaetere updatedAt-Version', () => {
  const local  = [item('a', 2000, { v: 'lokal-neu' })];
  const remote = [item('a', 1000, { v: 'remote-alt' })];
  assert.strictEqual(SyncMerge.mergeArray(local, remote)[0].v, 'lokal-neu');
  // Und andersherum, remote neuer:
  const local2  = [item('a', 1000, { v: 'lokal-alt' })];
  const remote2 = [item('a', 2000, { v: 'remote-neu' })];
  assert.strictEqual(SyncMerge.mergeArray(local2, remote2)[0].v, 'remote-neu');
});

test('mergeArray: Gleichstand -> lokale Version gewinnt (>=)', () => {
  const local  = [item('a', 1000, { v: 'lokal' })];
  const remote = [item('a', 1000, { v: 'remote' })];
  assert.strictEqual(SyncMerge.mergeArray(local, remote)[0].v, 'lokal');
});

test('mergeArray: Tombstone (Loeschung) propagiert, weil Loeschen updatedAt bumpt', () => {
  // Geraet A loescht (spaeterer Zeitstempel), Geraet B hat noch die alte Version.
  const deleted = item('a', 3000, { _deleted: true, deletedAt: iso(3000) });
  const stillThere = item('a', 2000, { v: 'da' });
  const merged = SyncMerge.mergeArray([stillThere], [deleted]);
  assert.strictEqual(merged.length, 1);
  assert.strictEqual(merged[0]._deleted, true);
});

test('mergeArray: nicht-Array-Eingaben werden als leer behandelt', () => {
  assert.deepStrictEqual(SyncMerge.mergeArray(null, undefined), []);
  assert.deepStrictEqual(SyncMerge.mergeArray([item('a', 1)], null).map(i => i.id), ['a']);
});

// ── purgeTombstones ──────────────────────────────────────────────────────────

test('purgeTombstones: alte Tombstones fallen weg, frische bleiben', () => {
  const daysAgo = d => new Date(Date.now() - d * 86400000).toISOString();
  const oldDel = { id: 'old', _deleted: true, deletedAt: daysAgo(91) };
  const newDel = { id: 'new', _deleted: true, deletedAt: daysAgo(1) };
  const alive  = { id: 'live', _deleted: false };
  const kept = SyncMerge.purgeTombstones([oldDel, newDel, alive]);
  assert.deepStrictEqual(kept.map(i => i.id).sort(), ['live', 'new']);
});

test('purgeTombstones: lebende Items werden nie entfernt, egal wie alt', () => {
  const ancient = { id: 'x', _deleted: false, updatedAt: new Date(0).toISOString() };
  assert.deepStrictEqual(SyncMerge.purgeTombstones([ancient]), [ancient]);
});

// ── _mergeShip: Feld-Level-Merge, aber ganzes Schiff bei Loeschung ────────────

test('_mergeShip: Skalarfelder lokal-gewinnt, weapons feldweise gemerged', () => {
  const local = {
    id: 's1', name: 'Lokalname', updatedAt: iso(2000),
    weapons: [item('w1', 2000, { name: 'Laser lokal' })],
    finances: { transactions: [item('t1', 2000)] },
  };
  const remote = {
    id: 's1', name: 'Remotename', updatedAt: iso(1000),
    weapons: [item('w2', 1000, { name: 'Sandcaster remote' })],
    finances: { transactions: [item('t2', 1000)] },
  };
  const merged = SyncMerge._mergeShip(local, remote);
  assert.strictEqual(merged.name, 'Lokalname', 'Skalarfeld: lokal gewinnt');
  assert.deepStrictEqual(merged.weapons.map(w => w.id).sort(), ['w1', 'w2'], 'beide Waffen erhalten');
  assert.deepStrictEqual(merged.finances.transactions.map(t => t.id).sort(), ['t1', 't2']);
});

test('_mergeShip: geloeschtes Schiff -> ganzes (neueres) Objekt, keine Feld-Rekursion', () => {
  const localDeleted = { id: 's1', _deleted: true, updatedAt: iso(5000) };
  const remoteAlive  = { id: 's1', name: 'Noch da', updatedAt: iso(4000), weapons: [item('w', 4000)] };
  const merged = SyncMerge._mergeShip(localDeleted, remoteAlive);
  assert.strictEqual(merged._deleted, true);
  assert.strictEqual(merged.weapons, undefined, 'kein Feld-Merge bei Loeschung');
});

// ── mergeCharacter: End-to-End ueber alle Array-Felder ────────────────────────
//
// mergeSpec kommt seit Multi-System Phase 2f als Parameter rein (statt hier
// selbst z.B. per SystemRegistry nachzuschlagen) - sync-merge.js bleibt
// dadurch reines Plain-JS ohne Browser-Globals, siehe Datei-Kopfkommentar
// und den Vertrag in systems/mgt2/manifest.js. Die Tests bilden hier ein
// MGT2-aehnliches mergeSpec direkt nach.
const MGT2_SPEC = {
  arrays: { skills: 'name', training: true, 'career.terms': true, 'career.keyEvents': true },
  ships: true,
};

test('mergeCharacter: Skalarfelder aus local, Skills per name gemerged', () => {
  const local  = { id: 'c', metadata: { name: 'LokalName' }, skills: [{ name: 'Pilot', level: 2, updatedAt: iso(2000) }] };
  const remote = { id: 'c', metadata: { name: 'RemoteName' }, skills: [{ name: 'Gun', level: 1, updatedAt: iso(1000) }] };
  const merged = SyncMerge.mergeCharacter(local, remote, MGT2_SPEC);
  assert.strictEqual(merged.metadata.name, 'LokalName');
  assert.deepStrictEqual(merged.skills.map(s => s.name).sort(), ['Gun', 'Pilot']);
});

test('mergeCharacter: ohne mergeSpec bleiben System-Arrays unangetastet (lokal gewinnt komplett, kein Array-Merge)', () => {
  // Der generische Kern kennt keine MGT2-Feldnamen mehr - ohne mergeSpec
  // verhaelt sich "skills" wie jedes andere unbekannte Top-Level-Feld: die
  // lokale Version gewinnt komplett (ueber den Skalarfeld-Spread), remote
  // wird NICHT hineingemergt. Kein Crash, kein Datenverlust auf der
  // lokalen Seite, aber auch keine Vereinigung.
  const local  = { id: 'c', metadata: { name: 'X' }, skills: [{ name: 'Pilot', level: 2 }] };
  const remote = { id: 'c', metadata: { name: 'Y' }, skills: [{ name: 'Gun', level: 1 }] };
  const merged = SyncMerge.mergeCharacter(local, remote);
  assert.deepStrictEqual(merged.skills, local.skills, 'skills = lokaler Rohzustand, kein Merge');
  assert.strictEqual('ships' in merged, false, 'ships taucht gar nicht erst auf, wenn keine Seite es hat');
});

test('mergeCharacter: mergeSpec.arrays mit gemeinsamem Praefix (career.terms + career.keyEvents) - keiner ueberschreibt den anderen', () => {
  // Regressionstest fuer die Materialisierungs-Falle: wuerde das
  // Zwischenobjekt "career" pro Pfad neu aus {...remote.career,
  // ...local.career} aufgebaut statt nur einmal pro Merge-Lauf, wuerde der
  // zweite Pfad (keyEvents) das bereits gemergte Ergebnis des ersten
  // (terms) mit dem unangetasteten lokalen Rohzustand ueberschreiben.
  const local = {
    id: 'c',
    career: {
      background: { appearance: 'Lokal' },
      terms:     [{ id: 't-local', updatedAt: iso(2000) }],
      keyEvents: [{ id: 'e-local', updatedAt: iso(2000) }],
    },
  };
  const remote = {
    id: 'c',
    career: {
      background: { appearance: 'Remote' },
      terms:     [{ id: 't-remote', updatedAt: iso(1000) }],
      keyEvents: [{ id: 'e-remote', updatedAt: iso(1000) }],
    },
  };
  const merged = SyncMerge.mergeCharacter(local, remote, MGT2_SPEC);
  assert.deepStrictEqual(merged.career.terms.map(t => t.id).sort(),     ['t-local', 't-remote']);
  assert.deepStrictEqual(merged.career.keyEvents.map(e => e.id).sort(), ['e-local', 'e-remote']);
  assert.strictEqual(merged.career.background.appearance, 'Lokal', 'Skalarfeld unter career bleibt local-gewinnt');
});

test('mergeCharacter: mergeSpec.arrays mit keyField true mergt nach "id" (training)', () => {
  const local  = { id: 'c', training: [{ id: 'tr1', skillName: 'Pilot', updatedAt: iso(2000) }] };
  const remote = { id: 'c', training: [{ id: 'tr2', skillName: 'Gunnery', updatedAt: iso(1000) }] };
  const merged = SyncMerge.mergeCharacter(local, remote, MGT2_SPEC);
  assert.deepStrictEqual(merged.training.map(t => t.id).sort(), ['tr1', 'tr2']);
});

// Multi-System Phase 4: erster echter Verwendungsfall fuer dotted paths
// UNTERHALB von systemData (Challenge-Fund T2) - das Universal-Template
// deklariert seine beiden Werte-Listen genau so.
const UNIVERSAL_SPEC = {
  arrays: { 'systemData.attributes': true, 'systemData.skills': true },
};

test('mergeCharacter: mergeSpec.arrays unterhalb von systemData (Universal-Template) mergt granular', () => {
  const local = {
    id: 'c', system: 'universal',
    systemData: {
      attributes: [{ id: 'a-local', name: 'Stärke', value: '12', updatedAt: iso(2000) }],
      skills:     [{ id: 's-local', name: 'Schwertkampf', value: '3', updatedAt: iso(2000) }],
    },
  };
  const remote = {
    id: 'c', system: 'universal',
    systemData: {
      attributes: [{ id: 'a-remote', name: 'Geschick', value: '10', updatedAt: iso(1000) }],
      skills:     [{ id: 's-local', name: 'Schwertkampf', value: '1', updatedAt: iso(1000) }],
    },
  };
  const merged = SyncMerge.mergeCharacter(local, remote, UNIVERSAL_SPEC);
  assert.deepStrictEqual(merged.systemData.attributes.map(a => a.id).sort(), ['a-local', 'a-remote'],
    'unterschiedliche Attribute beider Geraete bleiben beide erhalten');
  assert.strictEqual(merged.systemData.skills.length, 1);
  assert.strictEqual(merged.systemData.skills[0].value, '3',
    'gleiche Fertigkeit auf beiden Seiten -> zeitlich spaetere (lokale) Version gewinnt');
});

test('mergeCharacter: Notizen jeder Kategorie werden vereinigt', () => {
  const local = { id: 'c', notes: {
    sessions:  [item('s1', 2000)], persons: [item('p1', 2000)],
    locations: [], quests: [],
  }};
  const remote = { id: 'c', notes: {
    sessions:  [item('s2', 1000)], persons: [],
    locations: [item('l1', 1000)], quests: [item('q1', 1000)],
  }};
  const merged = SyncMerge.mergeCharacter(local, remote);
  assert.deepStrictEqual(merged.notes.sessions.map(i => i.id).sort(), ['s1', 's2']);
  assert.deepStrictEqual(merged.notes.persons.map(i => i.id), ['p1']);
  assert.deepStrictEqual(merged.notes.locations.map(i => i.id), ['l1']);
  assert.deepStrictEqual(merged.notes.quests.map(i => i.id), ['q1']);
});

test('mergeCharacter: ein von einem Mitspieler geloeschter Eintrag bleibt geloescht', () => {
  // Regressionstest fuer den Kern der Sync-Bugs: fremde Loeschung darf durch
  // den eigenen Merge nicht wiederbelebt werden.
  const local  = { id: 'c', notes: { sessions: [item('s1', 1000, { title: 'alt' })], persons: [], locations: [], quests: [] } };
  const remote = { id: 'c', notes: { sessions: [item('s1', 2000, { _deleted: true, deletedAt: iso(2000) })], persons: [], locations: [], quests: [] } };
  const merged = SyncMerge.mergeCharacter(local, remote);
  assert.strictEqual(merged.notes.sessions[0]._deleted, true);
});

test('mergeCharacter: fehlende Teil-Objekte (leerer Remote-Stand) werfen nicht', () => {
  const local = { id: 'c', metadata: { name: 'X' }, ships: [{ id: 's', updatedAt: iso(1) }] };
  const merged = SyncMerge.mergeCharacter(local, {}, MGT2_SPEC);
  assert.strictEqual(merged.metadata.name, 'X');
  assert.deepStrictEqual(merged.ships.map(s => s.id), ['s']);
  assert.ok(Array.isArray(merged.notes.sessions));
});

// ── Schiffszustand feldweise (Gefechtsstand) ───────────────────────────────

test('_mergeShip: verschiedene Stationen ueberschreiben sich nicht, spaeterer Stempel gewinnt je Feld', () => {
  const base = { id: 's', hullCurrent: 40, critHits: {}, battle: { range: 3 }, fieldTs: {} };
  const a = structuredClone(base), b = structuredClone(base);
  a.hullCurrent = 30; SyncMerge.stampShip(a, base, '2027-01-01T10:00:00.000Z');
  b.battle.sensorLock = true; b.critHits.sensors = [true]; SyncMerge.stampShip(b, base, '2027-01-01T10:00:01.000Z');
  for (const m of [SyncMerge._mergeShip(a, b), SyncMerge._mergeShip(b, a)]) {
    assert.equal(m.hullCurrent, 30);
    assert.equal(m.battle.sensorLock, true);
    assert.equal(m.battle.range, 3);
    assert.deepEqual(m.critHits.sensors, [true]);
  }
});

test('_mergeShip: entfernte Schluessel (Gefecht beendet) setzen sich durch', () => {
  const base = { id: 's', battle: { turn: { round: 2, phase: 1 } }, fieldTs: { 'battle.turn': '2027-01-01T09:00:00.000Z' } };
  const ended = structuredClone(base); delete ended.battle.turn;
  SyncMerge.stampShip(ended, base, '2027-01-01T10:00:00.000Z');
  assert.equal(SyncMerge._mergeShip(base, ended).battle.turn, undefined);
  assert.equal(SyncMerge._mergeShip(ended, base).battle.turn, undefined);
});

test('_mergeShip: ohne Stempel gewinnt lokal (Altbestand)', () => {
  assert.equal(SyncMerge._mergeShip({ id: 's', hullCurrent: 1 }, { id: 's', hullCurrent: 2 }).hullCurrent, 1);
});

test('stampShip: gemergte Werte behalten ihren Stempel, Rueckgaengig stempelt neu', () => {
  const prev = { id: 's', hullCurrent: 40, fieldTs: { hullCurrent: '2027-01-01T10:00:00.000Z' } };
  const merged = { id: 's', hullCurrent: 30, fieldTs: { hullCurrent: '2027-01-01T11:00:00.000Z' } };
  assert.equal(SyncMerge.stampShip(merged, prev, '2027-01-01T12:00:00.000Z'), false);
  assert.equal(merged.fieldTs.hullCurrent, '2027-01-01T11:00:00.000Z');
  const undone = { id: 's', hullCurrent: 40, fieldTs: {} };
  assert.equal(SyncMerge.stampShip(undone, merged, '2027-01-01T12:00:00.000Z'), true);
  assert.equal(undone.fieldTs.hullCurrent, '2027-01-01T12:00:00.000Z');
});

// ── Gemeinsame Fracht, Kasse und Stammdaten ────────────────────────────────

test('_mergeShip: Stammdaten werden feldweise geteilt, isCampaign/imageIndex bleiben lokal', () => {
  const base = { id: 's', name: 'Alt', mDrive: '1G', isCampaign: true, imageIndex: 0, fieldTs: {} };
  const a = structuredClone(base), b = structuredClone(base);
  a.name = 'Neu'; a.imageIndex = 2; SyncMerge.stampShip(a, base, '2027-01-01T10:00:00.000Z');
  b.mDrive = '2G'; SyncMerge.stampShip(b, base, '2027-01-01T10:00:01.000Z');
  const m = SyncMerge._mergeShip(b, a);
  assert.equal(m.name, 'Neu');
  assert.equal(m.mDrive, '2G');
  assert.equal(m.imageIndex, 0);
});

test('_mergeShip: Fracht wird je Eintrag gemerged, Verkauf setzt sich durch', () => {
  const a = { id: 's', cargo: [item('c1', 1000, { name: 'Erz' }), item('c2', 1000, { name: 'Tee' })] };
  const b = { id: 's', cargo: [item('c1', 2000, { name: 'Erz', _deleted: true, deletedAt: new Date().toISOString() }), item('c3', 1500, { name: 'Holz' })] };
  const m = SyncMerge._mergeShip(a, b);
  assert.deepEqual(m.cargo.filter(c => !c._deleted).map(c => c.id).sort(), ['c2', 'c3']);
});

test('mergeCharacter: gleichzeitige Buchungen zaehlen beide im persoenlichen Guthaben', () => {
  // 300 Cr Altbestand ohne Buchung bleiben erhalten
  const start = item('t0', 1000, { amount: 1000 });
  const a = { id: 'c', finances: { cashCredits: 1100, transactions: [start, item('t1', 2000, { amount: -200 })] } };
  const b = { id: 'c', finances: { cashCredits: 1800, transactions: [start, item('t2', 2000, { amount: 500 })] } };
  const ab = SyncMerge.mergeCharacter(a, b);
  assert.equal(ab.finances.cashCredits, 1600);
  assert.equal(SyncMerge.mergeCharacter(b, a).finances.cashCredits, 1600);
  assert.equal(SyncMerge.mergeCharacter(ab, b).finances.cashCredits, 1600);
  b.finances.transactions[0] = { ...start, updatedAt: iso(3000), _deleted: true, deletedAt: new Date().toISOString() };
  assert.equal(SyncMerge.mergeCharacter(a, b).finances.cashCredits, 600);
});

test('mergeCharacter: ausgelagerte Portraits werden nicht durch eingebettete ersetzt', () => {
  const old = { metadata: { name: 'A', portraits: ['data:image/png;base64,AA', 'f1'] } };
  const moved = { metadata: { name: 'B', portraits: ['f0', 'f1'] } };
  assert.deepStrictEqual(SyncMerge.mergeCharacter(old, moved).metadata, { name: 'A', portraits: ['f0', 'f1'] });
  assert.deepStrictEqual(SyncMerge.mergeCharacter(moved, old).metadata, moved.metadata);
  const shorter = { metadata: { portraits: ['f1'] } };
  assert.deepStrictEqual(SyncMerge.mergeCharacter(old, shorter).metadata, old.metadata);
});

// ── Werte ohne Zeitstempel: Abgleich gegen den letzten gemeinsamen Stand ──────
const baseChar = () => ({
  id: 'c', metadata: { name: 'A', age: 30 }, attributes: { strength: { current: 7 } }, radiationDose: 0,
  systemData: { used: { h1: true } }, finances: { cashCredits: 300, transactions: [] },
  ships: [{ id: 's', name: 'X', isCampaign: true, crewRoles: {} }],
});
const mergeB = (l, r, b = baseChar()) => SyncMerge.mergeCharacter(l, r, MGT2_SPEC, SyncMerge.fingerprint(b, MGT2_SPEC));

test('mergeCharacter mit base: jede Seite behaelt ihre eigene Aenderung', () => {
  const l = baseChar(), r = baseChar();
  l.attributes.strength.current = 3; l.ships[0].isCampaign = false;
  r.metadata.age = 31; r.radiationDose = 9; r.finances.cashCredits = 350; delete r.systemData.used.h1;
  for (const m of [mergeB(l, r), mergeB(r, l)]) {
    assert.equal(m.attributes.strength.current, 3);
    assert.equal(m.ships[0].isCampaign, false);
    assert.deepEqual([m.metadata.name, m.metadata.age, m.radiationDose, m.finances.cashCredits], ['A', 31, 9, 350]);
    assert.equal('h1' in m.systemData.used, false);
  }
  assert.equal(SyncMerge.canonical(mergeB(l, r)), SyncMerge.canonical(mergeB(r, l)), 'beide Geraete gleich');
  assert.equal(l.attributes.strength.current, 3, 'Eingabe unveraendert');
});

test('mergeCharacter mit base: beide aendern dasselbe Feld -> eigenes Geraet, danach Einigung', () => {
  const l = baseChar(), r = baseChar();
  l.radiationDose = 1; r.radiationDose = 2;
  const first = mergeB(l, r);
  assert.equal(first.radiationDose, 1);
  assert.equal(mergeB(r, first, r).radiationDose, 1);
});

test('mergeCharacter mit base: gleicher Zeitstempel -> der geaenderte Eintrag gewinnt', () => {
  const b = { id: 'c', equipment: [item('e', 1000, { n: 1 })] };
  const changed = { id: 'c', equipment: [item('e', 1000, { n: 2 })] };
  assert.equal(mergeB(b, changed, b).equipment[0].n, 2);
  assert.equal(mergeB(changed, b, b).equipment[0].n, 2);
});

test('restamp: Rueckgaengig setzt sich gegen den neueren Serverstand durch', () => {
  const old = { id: 'c', equipment: [item('a', 1000, { n: 1 }), item('k', 1000)], ships: [{ id: 's', cargo: [] }] };
  const now = { id: 'c', equipment: [item('a', 2000, { n: 2 }), item('k', 1000), item('neu', 2000)], ships: [{ id: 's', cargo: [item('f', 2000)] }] };
  const undone = JSON.parse(JSON.stringify(old));
  SyncMerge.restamp(undone, now, MGT2_SPEC);
  const m = SyncMerge.mergeCharacter(undone, now, MGT2_SPEC, SyncMerge.fingerprint(now, MGT2_SPEC));
  assert.equal(m.equipment.find(e => e.id === 'a').n, 1);
  assert.equal(m.equipment.find(e => e.id === 'neu')._deleted, true);
  assert.equal(m.equipment.find(e => e.id === 'k').updatedAt, iso(1000), 'Unveraendertes bleibt');
  assert.equal(m.ships[0].cargo[0]._deleted, true);
});

test('_mergeShip: gleichzeitige Buchungen zaehlen beide im Kassenstand', () => {
  const start = item('t0', 1000, { amount: 1000 });
  const a = { id: 's', finances: { cashCredits: 800, transactions: [start, item('t1', 2000, { amount: -200 })] } };
  const b = { id: 's', finances: { cashCredits: 1500, transactions: [start, item('t2', 2000, { amount: 500 })] } };
  assert.equal(SyncMerge._mergeShip(a, b).finances.cashCredits, 1300);
  assert.equal(SyncMerge._mergeShip(b, a).finances.cashCredits, 1300);
  b.finances.transactions[0] = { ...start, updatedAt: iso(3000), _deleted: true, deletedAt: new Date().toISOString() };
  assert.equal(SyncMerge._mergeShip(a, b).finances.cashCredits, 300);
});

test('_mergeShip: ohne Buchungen bleibt ein vorhandener Kassenstand stehen', () => {
  assert.equal(SyncMerge._mergeShip({ id: 's', finances: { cashCredits: 50 } }, { id: 's' }).finances.cashCredits, 50);
});
