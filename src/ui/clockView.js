// High-resolution game clock supporting Bullet, Blitz, Rapid, Classical, Unlimited, and Custom controls

export const TIME_CONTROLS = [
  { id: '1+0', label: '1+0', category: 'Bullet', initialMs: 60_000, incrementMs: 0 },
  { id: '1+1', label: '1+1', category: 'Bullet', initialMs: 60_000, incrementMs: 1000 },
  { id: '2+1', label: '2+1', category: 'Bullet', initialMs: 120_000, incrementMs: 1000 },
  { id: '3+0', label: '3+0', category: 'Blitz', initialMs: 180_000, incrementMs: 0 },
  { id: '3+2', label: '3+2', category: 'Blitz', initialMs: 180_000, incrementMs: 2000 },
  { id: '5+0', label: '5+0', category: 'Blitz', initialMs: 300_000, incrementMs: 0 },
  { id: '5+3', label: '5+3', category: 'Blitz', initialMs: 300_000, incrementMs: 3000 },
  { id: '10+0', label: '10+0', category: 'Rapid', initialMs: 600_000, incrementMs: 0 },
  { id: '10+5', label: '10+5', category: 'Rapid', initialMs: 600_000, incrementMs: 5000 },
  { id: '15+10', label: '15+10', category: 'Rapid', initialMs: 900_000, incrementMs: 10_000 },
  { id: '30+0', label: '30+0', category: 'Classical', initialMs: 1_800_000, incrementMs: 0 },
  { id: '30+20', label: '30+20', category: 'Classical', initialMs: 1_800_000, incrementMs: 20_000 },
  { id: 'unlimited', label: 'Unlimited', category: 'Casual', initialMs: 0, incrementMs: 0, unlimited: true }
];

export function formatClockMs(ms) {
  if (ms === null || ms === undefined) return '∞';
  const clamped = Math.max(0, ms);
  const totalTenths = Math.ceil(clamped / 100);
  if (clamped < 20_000) {
    const secs = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    const mins = Math.floor(secs / 60);
    const remSec = secs % 60;
    return `${mins}:${String(remSec).padStart(2, '0')}.${tenths}`;
  }
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export class GameClock {
  constructor({ onTick, onFlag } = {}) {
    this.onTick = onTick || (() => {});
    this.onFlag = onFlag || (() => {});

    this.control = TIME_CONTROLS.find(t => t.id === '5+3');
    this.timeMs = { w: 300_000, b: 300_000 };
    this.activeColor = null; // 'w' | 'b' | null
    this.running = false;
    this.paused = false;
    this.started = false;
    this.lastStamp = 0;
    this.timerId = null;
    this.lastLowBeepSec = { w: -1, b: -1 };
  }

  configure(timeControl) {
    this.stop();
    this.control = timeControl || TIME_CONTROLS[6];
    this.timeMs = {
      w: this.control.unlimited ? null : this.control.initialMs,
      b: this.control.unlimited ? null : this.control.initialMs
    };
    this.activeColor = null;
    this.running = false;
    this.paused = false;
    this.started = false;
    this.lastLowBeepSec = { w: -1, b: -1 };
    this.onTick(this.getSnapshot());
  }

  startTurn(color) {
    if (this.control.unlimited) return;
    this.activeColor = color;
    this.started = true;
    this.paused = false;
    this.running = true;
    this.lastStamp = performance.now();
    this._ensureTimer();
    this.onTick(this.getSnapshot());
  }

  // Called when `color` finishes a move: apply Fischer increment and switch active turn
  completeMove(movedColor, nextColor) {
    if (this.control.unlimited) return;
    this._accumulateElapsed();
    if (this.started && this.timeMs[movedColor] > 0) {
      this.timeMs[movedColor] += this.control.incrementMs || 0;
    }
    this.startTurn(nextColor);
  }

  syncRemote(timeMsObj, activeColor) {
    if (this.control.unlimited) return;
    if (typeof timeMsObj?.w === 'number') this.timeMs.w = timeMsObj.w;
    if (typeof timeMsObj?.b === 'number') this.timeMs.b = timeMsObj.b;
    this.lastStamp = performance.now();
    if (activeColor) {
      this.activeColor = activeColor;
      this.running = true;
      this.started = true;
      this._ensureTimer();
    }
    this.onTick(this.getSnapshot());
  }

  pause() {
    if (!this.running || this.control.unlimited) return;
    this._accumulateElapsed();
    this.running = false;
    this.paused = true;
    this._clearTimer();
    this.onTick(this.getSnapshot());
  }

  resume() {
    if (!this.paused || this.control.unlimited || !this.activeColor) return;
    this.paused = false;
    this.running = true;
    this.lastStamp = performance.now();
    this._ensureTimer();
    this.onTick(this.getSnapshot());
  }

  stop() {
    this._accumulateElapsed();
    this.running = false;
    this.paused = false;
    this.activeColor = null;
    this._clearTimer();
    this.onTick(this.getSnapshot());
  }

  _accumulateElapsed() {
    if (!this.running || !this.activeColor || this.control.unlimited) return;
    const now = performance.now();
    const delta = Math.max(0, now - this.lastStamp);
    this.lastStamp = now;
    this.timeMs[this.activeColor] = Math.max(0, this.timeMs[this.activeColor] - delta);
  }

  _ensureTimer() {
    if (this.timerId) return;
    this.timerId = setInterval(() => {
      if (!this.running || !this.activeColor) return;
      this._accumulateElapsed();
      const rem = this.timeMs[this.activeColor];
      this.onTick(this.getSnapshot());

      if (rem <= 0) {
        const flagged = this.activeColor;
        this.stop();
        this.onFlag(flagged);
      }
    }, 100);
  }

  _clearTimer() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  getSnapshot() {
    return {
      unlimited: !!this.control.unlimited,
      label: this.control.label,
      w: this.timeMs.w,
      b: this.timeMs.b,
      activeColor: this.activeColor,
      running: this.running,
      paused: this.paused
    };
  }
}
