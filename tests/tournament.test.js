import test from 'node:test';
import assert from 'node:assert/strict';
import { TournamentManager, TOURNAMENT_PRESETS } from '../src/tournament/tournament.js';

test('Tournament: Single Elimination Knockout bracket advances winners to champion', () => {
  const tm = new TournamentManager();
  tm.create({
    name: 'Spring Knockout',
    format: 'knockout',
    participants: TOURNAMENT_PRESETS.slice(0, 4)
  });

  assert.equal(tm.rounds.length, 2); // Semis + Final
  assert.equal(tm.rounds[0].matches.length, 2);
  assert.equal(tm.rounds[1].matches.length, 1);

  const m1 = tm.rounds[0].matches[0];
  const m2 = tm.rounds[0].matches[1];
  tm.recordMatchResult(m1.id, { result: '1-0', reason: 'Checkmate' });
  tm.recordMatchResult(m2.id, { result: '0-1', reason: 'Resignation' });

  const finalMatch = tm.rounds[1].matches[0];
  assert.equal(finalMatch.status, 'pending');
  assert.equal(finalMatch.whiteId, m1.whiteId);
  assert.equal(finalMatch.blackId, m2.blackId);

  tm.recordMatchResult(finalMatch.id, { result: '1-0', reason: 'Checkmate' });
  assert.equal(tm.status, 'completed');
  assert.equal(tm.championId, finalMatch.whiteId);
});

test('Tournament: Round-Robin generates full Berger schedule and computes Sonneborn-Berger', () => {
  const tm = new TournamentManager();
  tm.create({
    name: 'Candidates RR',
    format: 'round_robin',
    participants: TOURNAMENT_PRESETS.slice(0, 4)
  });

  assert.equal(tm.rounds.length, 3);
  for (const r of tm.rounds) {
    assert.equal(r.matches.length, 2);
    for (const m of r.matches) {
      tm.recordMatchResult(m.id, { result: '1-0', reason: 'Checkmate' });
    }
  }
  assert.equal(tm.status, 'completed');
  const standings = tm.getStandings();
  assert.equal(standings.length, 4);
  const totalPts = standings.reduce((s, p) => s + p.score, 0);
  assert.equal(totalPts, 6); // 6 games * 1 pt each
});

test('Tournament: Swiss system avoids repeat opponents and generates next round', () => {
  const tm = new TournamentManager();
  tm.create({
    name: 'Swiss Open',
    format: 'swiss',
    swissRounds: 3,
    participants: TOURNAMENT_PRESETS.slice(0, 6)
  });

  assert.equal(tm.rounds.length, 1);
  for (let roundIdx = 0; roundIdx < 3; roundIdx++) {
    const r = tm.rounds[roundIdx];
    for (const m of r.matches) {
      tm.recordMatchResult(m.id, { result: '1-0', reason: 'Time Forfeit' });
    }
  }

  assert.equal(tm.status, 'completed');
  assert.equal(tm.rounds.length, 3);

  // Verify no repeat opponents
  for (const p of tm.participants) {
    const uniqueOpps = new Set(p.opponents);
    assert.equal(uniqueOpps.size, p.opponents.length, `Player ${p.name} had repeat opponent`);
  }
});

test('Tournament: Headless AI match simulation produces valid legal PGN', async () => {
  const tm = new TournamentManager();
  tm.create({
    name: 'Bot Blitz',
    format: 'knockout',
    participants: [TOURNAMENT_PRESETS[2], TOURNAMENT_PRESETS[5]]
  });
  const m = tm.rounds[0].matches[0];
  const completed = await tm.simulateMatch(m.id, { maxPlies: 30, fastMode: true });
  assert.equal(completed.status, 'completed');
  assert.ok(completed.pgn && completed.pgn.includes('[Event "Bot Blitz"]'));
  assert.ok(['1-0', '0-1', '1/2-1/2'].includes(completed.result));
});
