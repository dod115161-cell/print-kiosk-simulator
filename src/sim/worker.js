// Web Worker: runs the engine off the main thread so the UI never freezes.
// Messages IN:
//   { type: 'run',   id, config, mode, runs, seed }
//   { type: 'diary', id, config, seed }
// Messages OUT:
//   { type: 'single',   id, result }       one detailed run (charts per day)
//   { type: 'progress', id, p }            Monte Carlo progress 0..1
//   { type: 'mc',       id, mc, feasibility, ms }
//   { type: 'diary',    id, diary, agent, monthIndex }
//   { type: 'error',    id, message }

import personas from '../data/personas.json';
import { runSimulation, runMonteCarlo } from './engine.js';
import { computeFeasibility } from './feasibility.js';
import { createRng } from './rng.js';

self.onmessage = (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'run') handleRun(msg);
    else if (msg.type === 'diary') handleDiary(msg);
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: String(err && err.message ? err.message : err) });
  }
};

function handleRun({ id, config, mode, runs, seed }) {
  // 1) One detailed run first: the dashboard can draw something immediately
  const single = runSimulation(config, personas, { mode, seed, recordEvents: true });
  const ev = single.events;
  // typed arrays are "transferred" (moved, not copied) to the main thread
  self.postMessage(
    { type: 'single', id, result: { summary: single.summary, monthly: single.monthly, daily: single.daily, events: ev } },
    [ev.t.buffer, ev.kind.buffer, ev.wait.buffer, ev.dur.buffer, ev.who.buffer, ev.down.buffer],
  );

  // 2) Monte Carlo, reporting progress
  const t0 = performance.now();
  const mc = runMonteCarlo(config, personas, {
    mode, runs, seed,
    onProgress: (p) => self.postMessage({ type: 'progress', id, p }),
  });
  const feasibility = computeFeasibility(mc, config.feasibilityThresholds);
  self.postMessage({ type: 'mc', id, mc, feasibility, ms: performance.now() - t0 });
}

// Pick a random agent and a random month; retry until the agent actually
// used the kiosk that month, so the diary is interesting to read.
function handleDiary({ id, config, seed }) {
  const pick = createRng(Date.now() >>> 0); // only chooses WHO to show, not the simulation
  const nMonths = config.simMonths;
  let best = null;
  for (let tries = 0; tries < 40; tries++) {
    const agentId = pick.int(0, config.numAgents - 1);
    const monthIndex = pick.int(0, Math.min(nMonths, 12) - 1);
    const r = runSimulation(config, personas, { mode: 'agent', seed, light: true, diaryAgentId: agentId, diaryMonth: monthIndex });
    const usedKiosk = r.diary.some((d) => d.choice === 'kiosk');
    if (!best || (usedKiosk && r.diary.length >= 2)) best = { diary: r.diary, agent: r.diaryAgent, monthIndex };
    if (usedKiosk && r.diary.length >= 2) break;
  }
  self.postMessage({ type: 'diary', id, ...best });
}
