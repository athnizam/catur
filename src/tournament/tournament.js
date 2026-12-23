import { ChessGame } from '../engine/board.js';
import { SearchEngine, AI_LEVELS } from '../engine/search.js';
import { pickOpeningBookMove } from '../engine/openings.js';

export const TOURNAMENT_PRESETS = [
  { id: 'ai-gm', name: 'GM Mikhail', type: 'ai', aiLevel: 6, rating: 2050, avatar: '👑' },
  { id: 'ai-im', name: 'IM Sofia', type: 'ai', aiLevel: 5, rating: 1750, avatar: '⚔️' },
  { id: 'ai-fm', name: 'FM Viktor', type: 'ai', aiLevel: 4, rating: 1450, avatar: '🛡️' },
  { id: 'ai-club1', name: 'Ada (Club)', type: 'ai', aiLevel: 3, rating: 1150, avatar: '♜' },
  { id: 'ai-club2', name: 'Magnus Jr.', type: 'ai', aiLevel: 3, rating: 1120, avatar: '♞' },
  { id: 'ai-cas1', name: 'Casual Leo', type: 'ai', aiLevel: 2, rating: 800, avatar: '♝' },
  { id: 'ai-cas2', name: 'Elena Bot', type: 'ai', aiLevel: 2, rating: 780, avatar: '♟' },
  { id: 'ai-nov', name: 'Novice Pip', type: 'ai', aiLevel: 1, rating: 450, avatar: '🐣' }
];

function standardBracketOrder(size) {
  let order = [0, 1];
  while (order.length < size) {
    const next = [];
    const sum = order.length * 2 - 1;
    for (const seed of order) {
      next.push(seed, sum - seed);
    }
    order = next;
  }
  return order;
}

function nextPowerOf2(n) {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

export class TournamentManager {
  constructor(config = null) {
    if (config) {
      Object.assign(this, config);
    } else {
      this.id = `trn_${Date.now()}`;
      this.name = 'Grandmaster Cup';
      this.format = 'knockout'; // 'knockout' | 'round_robin' | 'swiss'
      this.timeControl = { label: '5+3', initialMs: 300000, incrementMs: 3000 };
      this.participants = [];
      this.rounds = []; // Array of rounds: { roundNumber, name, matches: [...] }
      this.totalRounds = 0;
      this.currentRound = 1;
      this.status = 'setup'; // 'setup' | 'active' | 'completed'
      this.championId = null;
      this.createdAt = Date.now();
    }
  }

  static fromJSON(json) {
    return new TournamentManager(typeof json === 'string' ? JSON.parse(json) : json);
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      format: this.format,
      timeControl: this.timeControl,
      participants: this.participants,
      rounds: this.rounds,
      totalRounds: this.totalRounds,
      currentRound: this.currentRound,
      status: this.status,
      championId: this.championId,
      createdAt: this.createdAt
    };
  }

  create({ name, format, participants, timeControl, swissRounds = 3 }) {
    if (!participants || participants.length < 2) {
      throw new Error('A tournament requires at least 2 participants');
    }

    this.id = `trn_${Date.now()}`;
    this.name = name || 'Grandmaster Invitational';
    this.format = format || 'knockout';
    this.timeControl = timeControl || { label: '5+3', initialMs: 300000, incrementMs: 3000 };
    this.participants = participants.map((p, idx) => ({
      id: p.id || `p_${idx + 1}`,
      name: p.name,
      type: p.type || 'ai',
      aiLevel: p.aiLevel ?? 3,
      rating: p.rating ?? 1200,
      avatar: p.avatar || (p.type === 'human' ? '👤' : '🤖'),
      seed: idx + 1,
      score: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      gamesPlayed: 0,
      colorBalance: 0,
      opponents: [],
      byeReceived: false
    }));

    this.rounds = [];
    this.status = 'active';
    this.championId = null;
    this.currentRound = 1;

    if (this.format === 'knockout') {
      this._buildKnockoutBracket();
    } else if (this.format === 'round_robin') {
      this._buildRoundRobinSchedule();
    } else if (this.format === 'swiss') {
      this.totalRounds = Math.min(swissRounds, Math.max(1, this.participants.length - 1));
      this._generateSwissRound(1);
    } else {
      throw new Error(`Unknown tournament format: ${this.format}`);
    }

    return this;
  }

  getParticipant(id) {
    return this.participants.find(p => p.id === id) || null;
  }

  getMatch(matchId) {
    for (const r of this.rounds) {
      const m = r.matches.find(x => x.id === matchId);
      if (m) return { round: r, match: m };
    }
    return null;
  }

  _buildKnockoutBracket() {
    const sorted = [...this.participants].sort((a, b) => b.rating - a.rating);
    const bracketSize = nextPowerOf2(sorted.length);
    const numRounds = Math.log2(bracketSize);
    this.totalRounds = numRounds;

    const seedOrder = standardBracketOrder(bracketSize);
    const roundNames = (rIdx, total) => {
      const rem = total - rIdx;
      if (rem === 0) return 'Final';
      if (rem === 1) return 'Semifinals';
      if (rem === 2) return 'Quarterfinals';
      return `Round of ${Math.pow(2, rem + 1)}`;
    };

    // Create empty shell for all rounds
    for (let r = 1; r <= numRounds; r++) {
      const matchCount = Math.pow(2, numRounds - r);
      const matches = [];
      for (let i = 0; i < matchCount; i++) {
        matches.push({
          id: `ko_r${r}_m${i + 1}`,
          roundNumber: r,
          slotIndex: i,
          whiteId: null,
          blackId: null,
          status: 'waiting', // 'waiting' | 'pending' | 'active' | 'completed'
          result: null,
          winnerId: null,
          reason: null,
          pgn: null,
          isTiebreak: false,
          nextMatchId: r < numRounds ? `ko_r${r + 1}_m${Math.floor(i / 2) + 1}` : null,
          nextSlotSide: i % 2 === 0 ? 'whiteId' : 'blackId'
        });
      }
      this.rounds.push({
        roundNumber: r,
        name: roundNames(r, numRounds),
        matches
      });
    }

    // Populate Round 1 with seeded participants + byes
    const r1 = this.rounds[0];
    for (let i = 0; i < r1.matches.length; i++) {
      const sA = seedOrder[i * 2];
      const sB = seedOrder[i * 2 + 1];
      const pA = sorted[sA] || null;
      const pB = sorted[sB] || null;
      const match = r1.matches[i];

      // Alternate color nicely
      match.whiteId = pA?.id || null;
      match.blackId = pB?.id || null;

      if (pA && pB) {
        match.status = 'pending';
      } else if (pA && !pB) {
        match.status = 'completed';
        match.result = '1-0';
        match.winnerId = pA.id;
        match.reason = 'Bye';
        this._advanceKnockoutWinner(match);
      } else if (!pA && pB) {
        match.status = 'completed';
        match.result = '0-1';
        match.winnerId = pB.id;
        match.reason = 'Bye';
        this._advanceKnockoutWinner(match);
      }
    }
  }

  _advanceKnockoutWinner(match) {
    if (!match.nextMatchId || !match.winnerId) return;
    const nextInfo = this.getMatch(match.nextMatchId);
    if (!nextInfo) return;
    const nextMatch = nextInfo.match;
    nextMatch[match.nextSlotSide] = match.winnerId;
    if (nextMatch.whiteId && nextMatch.blackId && nextMatch.status === 'waiting') {
      nextMatch.status = 'pending';
    }
  }

  _buildRoundRobinSchedule() {
    const players = [...this.participants];
    const hasBye = players.length % 2 === 1;
    if (hasBye) {
      players.push({ id: '__BYE__', name: 'BYE' });
    }
    const n = players.length;
    const numRounds = n - 1;
    this.totalRounds = numRounds;

    const rotating = players.slice(1);
    const fixed = players[0];

    for (let r = 1; r <= numRounds; r++) {
      const roundList = [fixed, ...rotating];
      const matches = [];
      for (let i = 0; i < n / 2; i++) {
        let p1 = roundList[i];
        let p2 = roundList[n - 1 - i];
        if (p1.id === '__BYE__' || p2.id === '__BYE__') {
          const real = p1.id === '__BYE__' ? p2 : p1;
          matches.push({
            id: `rr_r${r}_m${i + 1}`,
            roundNumber: r,
            whiteId: real.id,
            blackId: null,
            status: 'completed',
            result: '1-0',
            winnerId: real.id,
            reason: 'Bye',
            pgn: null
          });
          continue;
        }
        // Alternate fixed player's color each round and balance others
        if ((i === 0 && r % 2 === 0) || (i > 0 && (r + i) % 2 === 0)) {
          [p1, p2] = [p2, p1];
        }
        matches.push({
          id: `rr_r${r}_m${i + 1}`,
          roundNumber: r,
          whiteId: p1.id,
          blackId: p2.id,
          status: 'pending',
          result: null,
          winnerId: null,
          reason: null,
          pgn: null
        });
      }
      this.rounds.push({
        roundNumber: r,
        name: `Round ${r}`,
        matches
      });
      // Rotate clockwise
      rotating.unshift(rotating.pop());
    }
  }

  _generateSwissRound(roundNum) {
    // Sort players by score desc, then rating desc
    const pool = [...this.participants].sort((a, b) =>
      b.score - a.score || b.rating - a.rating || a.seed - b.seed
    );
    const paired = new Set();
    const matches = [];
    let matchCounter = 1;

    // Handle odd number of players: lowest-ranked player without prior bye gets bye
    if (pool.length % 2 === 1) {
      let byeIdx = pool.length - 1;
      for (let i = pool.length - 1; i >= 0; i--) {
        if (!pool[i].byeReceived) {
          byeIdx = i;
          break;
        }
      }
      const byePlayer = pool.splice(byeIdx, 1)[0];
      byePlayer.byeReceived = true;
      byePlayer.score += 1;
      byePlayer.wins += 1;
      byePlayer.gamesPlayed += 1;
      matches.push({
        id: `sw_r${roundNum}_bye`,
        roundNumber: roundNum,
        whiteId: byePlayer.id,
        blackId: null,
        status: 'completed',
        result: '1-0',
        winnerId: byePlayer.id,
        reason: 'Full-point Bye',
        pgn: null
      });
    }

    // Greedy Swiss pairing avoiding repeat opponents, falling back if unavoidable
    const tryPair = (allowRepeat) => {
      const used = new Set();
      const pairs = [];
      const backtrack = (idx) => {
        while (idx < pool.length && used.has(pool[idx].id)) idx++;
        if (idx >= pool.length) return true;
        const p1 = pool[idx];
        used.add(p1.id);

        for (let j = idx + 1; j < pool.length; j++) {
          const p2 = pool[j];
          if (used.has(p2.id)) continue;
          if (!allowRepeat && p1.opponents.includes(p2.id)) continue;

          used.add(p2.id);
          pairs.push([p1, p2]);
          if (backtrack(idx + 1)) return true;
          pairs.pop();
          used.delete(p2.id);
        }
        used.delete(p1.id);
        return false;
      };
      return backtrack(0) ? pairs : null;
    };

    const pairs = tryPair(false) || tryPair(true) || [];
    for (const [p1, p2] of pairs) {
      // Balance colors
      const p1White = p1.colorBalance <= p2.colorBalance;
      const white = p1White ? p1 : p2;
      const black = p1White ? p2 : p1;
      matches.push({
        id: `sw_r${roundNum}_m${matchCounter++}`,
        roundNumber: roundNum,
        whiteId: white.id,
        blackId: black.id,
        status: 'pending',
        result: null,
        winnerId: null,
        reason: null,
        pgn: null
      });
    }

    this.rounds.push({
      roundNumber: roundNum,
      name: `Swiss Round ${roundNum}`,
      matches
    });
  }

  recordMatchResult(matchId, { result, reason = 'Completed', pgn = null, winnerId = null }) {
    const found = this.getMatch(matchId);
    if (!found) throw new Error(`Match ${matchId} not found`);
    const { round, match } = found;
    if (match.status === 'completed') return match;

    const white = this.getParticipant(match.whiteId);
    const black = this.getParticipant(match.blackId);

    // Knockout games cannot end permanently in a draw — resolve winner or flag tiebreak
    if (this.format === 'knockout' && result === '1/2-1/2' && !winnerId) {
      // In knockout, caller may pass tiebreak winnerId; otherwise break tie by blitz coin/rating or reset for tiebreak
      match.isTiebreak = true;
      // Keep match playable as tiebreak OR auto-resolve if caller requested completion
      winnerId = (white && black && white.rating >= black.rating) ? white.id : black?.id;
      reason = `${reason} (Tiebreak)`;
    }

    match.status = 'completed';
    match.result = result;
    match.reason = reason;
    match.pgn = pgn;

    if (result === '1-0') {
      match.winnerId = match.whiteId;
    } else if (result === '0-1') {
      match.winnerId = match.blackId;
    } else {
      match.winnerId = winnerId || null;
    }

    // Update participant stats
    if (white && black) {
      white.gamesPlayed++;
      black.gamesPlayed++;
      white.colorBalance += 1;
      black.colorBalance -= 1;
      white.opponents.push(black.id);
      black.opponents.push(white.id);

      if (result === '1-0') {
        white.score += 1;
        white.wins += 1;
        black.losses += 1;
      } else if (result === '0-1') {
        black.score += 1;
        black.wins += 1;
        white.losses += 1;
      } else {
        white.score += 0.5;
        black.score += 0.5;
        white.draws += 1;
        black.draws += 1;
      }
    }

    if (this.format === 'knockout') {
      this._advanceKnockoutWinner(match);
      const finalRound = this.rounds[this.rounds.length - 1];
      const finalMatch = finalRound.matches[0];
      if (finalMatch.status === 'completed') {
        this.status = 'completed';
        this.championId = finalMatch.winnerId;
      } else {
        // Advance currentRound tracker
        const activeRound = this.rounds.find(r => r.matches.some(m => m.status === 'pending' || m.status === 'active'));
        if (activeRound) this.currentRound = activeRound.roundNumber;
      }
    } else if (this.format === 'round_robin') {
      const allDone = this.rounds.every(r => r.matches.every(m => m.status === 'completed'));
      if (allDone) {
        this.status = 'completed';
        this.championId = this.getStandings()[0]?.id || null;
      } else {
        const activeRound = this.rounds.find(r => r.matches.some(m => m.status === 'pending' || m.status === 'active'));
        if (activeRound) this.currentRound = activeRound.roundNumber;
      }
    } else if (this.format === 'swiss') {
      const curRoundDone = round.matches.every(m => m.status === 'completed');
      if (curRoundDone) {
        if (this.rounds.length < this.totalRounds) {
          this.currentRound = this.rounds.length + 1;
          this._generateSwissRound(this.currentRound);
        } else {
          this.status = 'completed';
          this.championId = this.getStandings()[0]?.id || null;
        }
      }
    }

    return match;
  }

  getStandings() {
    // Compute Buchholz and Sonneborn-Berger tiebreaks dynamically from completed matches
    const scoreMap = new Map(this.participants.map(p => [p.id, p.score]));
    const sbMap = new Map(this.participants.map(p => [p.id, 0]));
    const buchholzMap = new Map(this.participants.map(p => [p.id, 0]));

    for (const r of this.rounds) {
      for (const m of r.matches) {
        if (m.status !== 'completed' || !m.whiteId || !m.blackId) continue;
        const wOppScore = scoreMap.get(m.blackId) || 0;
        const bOppScore = scoreMap.get(m.whiteId) || 0;
        buchholzMap.set(m.whiteId, buchholzMap.get(m.whiteId) + wOppScore);
        buchholzMap.set(m.blackId, buchholzMap.get(m.blackId) + bOppScore);

        if (m.result === '1-0') {
          sbMap.set(m.whiteId, sbMap.get(m.whiteId) + wOppScore);
        } else if (m.result === '0-1') {
          sbMap.set(m.blackId, sbMap.get(m.blackId) + bOppScore);
        } else if (m.result === '1/2-1/2') {
          sbMap.set(m.whiteId, sbMap.get(m.whiteId) + wOppScore * 0.5);
          sbMap.set(m.blackId, sbMap.get(m.blackId) + bOppScore * 0.5);
        }
      }
    }

    const rows = this.participants.map(p => ({
      ...p,
      buchholz: Number(buchholzMap.get(p.id).toFixed(2)),
      sonnebornBerger: Number(sbMap.get(p.id).toFixed(2)),
      tiebreak: this.format === 'round_robin'
        ? Number(sbMap.get(p.id).toFixed(2))
        : Number(buchholzMap.get(p.id).toFixed(2))
    }));

    rows.sort((a, b) =>
      b.score - a.score ||
      b.tiebreak - a.tiebreak ||
      b.wins - a.wins ||
      b.rating - a.rating
    );

    return rows;
  }

  getNextPlayableHumanMatch() {
    for (const r of this.rounds) {
      for (const m of r.matches) {
        if (m.status !== 'pending') continue;
        const w = this.getParticipant(m.whiteId);
        const b = this.getParticipant(m.blackId);
        if ((w && w.type === 'human') || (b && b.type === 'human')) {
          return m;
        }
      }
    }
    return null;
  }

  // Headless real chess simulation for AI vs AI tournament matches (produces real legal PGN!)
  async simulateMatch(matchId, { maxPlies = 130, fastMode = true } = {}) {
    const found = this.getMatch(matchId);
    if (!found) throw new Error(`Match ${matchId} not found`);
    const { round, match } = found;
    if (match.status === 'completed') return match;

    const white = this.getParticipant(match.whiteId);
    const black = this.getParticipant(match.blackId);
    if (!white || !black) return match;

    match.status = 'active';
    const game = new ChessGame(undefined, {
      Event: this.name,
      Round: String(round.roundNumber),
      White: `${white.name} (${white.rating})`,
      Black: `${black.name} (${black.rating})`,
      TimeControl: this.timeControl.label
    });

    const engineW = new SearchEngine();
    const engineB = new SearchEngine();
    const hashHistory = [];

    for (let ply = 0; ply < maxPlies; ply++) {
      const status = game.getStatus();
      if (status.isOver) break;

      const activePlayer = game.turn === 'w' ? white : black;
      const lvlCfg = AI_LEVELS[activePlayer.aiLevel] || AI_LEVELS[3];
      const engine = game.turn === 'w' ? engineW : engineB;

      // Book move first for varied authentic openings
      const bookPick = pickOpeningBookMove(game.engine, ply, Math.min(8, lvlCfg.bookMaxPly));
      let movePlayed = false;
      if (bookPick) {
        game.makeMove(bookPick.move);
        movePlayed = true;
      } else {
        // Fast simulation depths keep browser UI snappy while respecting Elo skill gaps
        const simDepth = fastMode ? Math.min(3, Math.max(1, Math.ceil(lvlCfg.level / 2))) : lvlCfg.maxDepth;
        const simTime = fastMode ? 45 : Math.min(400, lvlCfg.timeMs);
        const res = engine.search(game.engine, {
          maxDepth: simDepth,
          timeMs: simTime,
          useQuiescence: lvlCfg.qSearch,
          noiseCp: lvlCfg.noiseCp,
          blunderRate: lvlCfg.blunderRate,
          historyHashes: hashHistory
        });
        if (res.bestMove) {
          game.makeMove(res.bestMove.raw);
          movePlayed = true;
        }
      }

      if (!movePlayed) break;
      hashHistory.push(game.engine.getHashKeyBigInt());

      // Yield periodically so browser remains responsive during simulation
      if (ply % 12 === 11) {
        await new Promise(r => setTimeout(r, 0));
      }
    }

    let finalStatus = game.getStatus();
    if (!finalStatus.isOver) {
      // Adjudicate by material/positional eval if game reaches ply cap
      const evalRes = engineW.search(game.engine, { maxDepth: 2, timeMs: 60 });
      const score = evalRes.scoreCp;
      if (score >= 180) {
        game.setOutcome('1-0', 'Adjudication (Advantage)', 'w', `${white.name} wins by adjudication`);
      } else if (score <= -180) {
        game.setOutcome('0-1', 'Adjudication (Advantage)', 'b', `${black.name} wins by adjudication`);
      } else {
        game.agreeDraw('Adjudicated Draw');
      }
      finalStatus = game.getStatus();
    }

    // Knockout draw tiebreak using Elo-weighted blitz playoff if drawn
    let tiebreakWinnerId = null;
    let reason = finalStatus.reason || 'Completed';
    if (this.format === 'knockout' && finalStatus.result === '1/2-1/2') {
      const pWhiteWin = 1 / (1 + Math.pow(10, (black.rating - white.rating) / 400));
      tiebreakWinnerId = Math.random() < pWhiteWin ? white.id : black.id;
      const winPlayer = tiebreakWinnerId === white.id ? white : black;
      reason = `${reason} -> ${winPlayer.name} wins Blitz Armageddon`;
    }

    return this.recordMatchResult(matchId, {
      result: finalStatus.result,
      reason,
      pgn: game.toPGN(),
      winnerId: tiebreakWinnerId
    });
  }
}
