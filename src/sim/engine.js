// Simulation engine. Pure functions: no DOM, no Math.random, no globals.
// Event-based: we only generate "print need" events, never loop
// over every student every minute.

import { createRng, cumulative } from './rng.js';
import {
  CHOICE, createAgents, decide, choiceProbabilities,
  satisfactionScore, updateMemory,
} from './agents.js';

const MIN_PER_DAY = 1440;

// ---------------------------------------------------------------------
// Calendar: one entry per simulated day with its demand factor
// demandFactor = seasonality(month) * (exam ? examMultiplier : 1) * dowFactor
// ---------------------------------------------------------------------
export function buildCalendar(config) {
  const [y, m, d] = config.startDate.split('-').map(Number);
  const start = Date.UTC(y, m - 1, d);
  const end = Date.UTC(y, m - 1 + config.simMonths, d);
  const days = [];
  const seasonOn = config.toggles.seasonality;
  for (let t = start, i = 0; t < end; t += 86400000, i++) {
    const dt = new Date(t);
    const month = dt.getUTCMonth() + 1;
    const dom = dt.getUTCDate();
    const dow = dt.getUTCDay();
    const exam = config.examWeeks.find((e) => e.month === month && dom >= e.from && dom <= e.to);
    const monthIndex = (dt.getUTCFullYear() - y) * 12 + (month - m);
    const factor = seasonOn
      ? config.seasonalityByMonth[month] * (exam ? config.examMultiplier : 1) * config.dayOfWeekFactor[dow]
      : 1;
    days.push({
      index: i,
      date: dt.toISOString().slice(0, 10),
      month, dom, dow, monthIndex,
      isExam: seasonOn && !!exam,
      examLabel: exam ? exam.label : null,
      demandFactor: factor,
    });
  }
  return days;
}


// Arrival times (minutes from day start) for one day, already sorted.
// 8.1 step 3-4: arrivals are a Poisson process whose rate follows hourlyShape,
// with lambda arrivals expected per day (so N_d ~ Poisson(lambda)).
// Trick (time-rescaling): draw points of a rate-1 Poisson process
// (gaps ~ Exponential(1)) on [0, lambda], then map each point back to a
// clock time through the cumulative hourly intensity. Output is sorted
// for free: no sort, no separate Poisson draw.
function arrivalsForDay(lambda, hourShare, rng) {
  const times = [];
  let s = -Math.log(1 - rng.next()); // next point of the rate-1 process
  let massBefore = 0; // expected arrivals before the current hour
  let h = 0;
  while (h < 24) {
    const mass = lambda * hourShare[h]; // expected arrivals in hour h
    if (s < massBefore + mass) {
      times.push(h * 60 + (60 * (s - massBefore)) / mass);
      s += -Math.log(1 - rng.next());
    } else {
      massBefore += mass;
      h++;
    }
  }
  return times;
}

// Hourly shape normalised so the 24 values sum to 1
function normalisedHours(config) {
  const sum = config.hourlyShape.reduce((x, y) => x + y, 0);
  return config.hourlyShape.map((v) => v / sum);
}

// Pages per job ~ lognormal with mean avgPagesPerJob, rounded, at least 1.
// mu is pre-computed once: mu = ln(mean) - sigma^2 / 2
function samplePages(mu, sigma, rng) {
  return Math.max(1, Math.round(Math.exp(mu + sigma * rng.normal())));
}

// ---------------------------------------------------------------------
// Kiosk = one machine with a FIFO queue.
// freeAt: minute when the machine finishes the current queue
// downUntil: machine stopped (jam / refill) until this minute
// ---------------------------------------------------------------------
function createKiosk(config) {
  const inc = config.toggles.incidents;
  return {
    freeAt: 0,
    downUntil: 0,
    paperLeft: inc ? config.paperRefillEveryPages : Infinity,
    tonerLeft: inc ? config.tonerRefillEveryPages : Infinity,
    busyMinutes: 0,
  };
}

// Serve one customer who arrived at minute t (kiosk is up).
// Returns a "visit": outcome ok | balk | network | jam | supply
function serve(kiosk, t, pages, unitPrice, patience, config, rng) {
  const start = Math.max(t, kiosk.freeAt);
  const wait = start - t;
  // Rule 6: queue longer than patience -> leave before paying
  if (wait > patience) return makeVisit('balk', wait, pages, unitPrice, 0, 0);

  const inc = config.toggles.incidents;
  const paid = pages * unitPrice;

  // Rule 7a: network failure after payment -> full refund, nothing printed
  if (inc && rng.next() < config.networkFailProbability) {
    return makeVisit('network', wait, pages, unitPrice, 0, paid);
  }

  // How many pages can physically be printed?
  let printed = Math.min(pages, kiosk.paperLeft, kiosk.tonerLeft);
  let outcome = printed < pages ? 'supply' : 'ok';

  // Rule 7b: paper jam at a random page -> pages before it are printed
  if (inc && rng.next() < config.jamProbabilityPerJob) {
    const jamAtPage = 1 + Math.floor(rng.next() * pages); // 1..pages
    if (jamAtPage - 1 < printed) {
      printed = jamAtPage - 1;
      outcome = 'jam';
    }
  }

  const duration = (printed * config.secondsPerPage) / 60;
  kiosk.freeAt = start + duration;
  kiosk.busyMinutes += duration;
  kiosk.paperLeft -= printed;
  kiosk.tonerLeft -= printed;

  if (outcome === 'jam') {
    kiosk.downUntil = kiosk.freeAt + config.jamDowntimeHours * 60;
    if (kiosk.downLog) kiosk.downLog.push(kiosk.freeAt, kiosk.downUntil);
  }
  // Rule 7c: out of paper/toner -> stop refillDelayHours, then full refill
  if (kiosk.paperLeft <= 0 || kiosk.tonerLeft <= 0) {
    kiosk.downUntil = Math.max(kiosk.downUntil, kiosk.freeAt + config.refillDelayHours * 60);
    if (kiosk.downLog) kiosk.downLog.push(kiosk.freeAt, kiosk.downUntil);
    kiosk.paperLeft = config.paperRefillEveryPages;
    kiosk.tonerLeft = config.tonerRefillEveryPages;
  }
  // Refund exactly the unprinted pages
  return makeVisit(outcome, wait, pages, unitPrice, printed, (pages - printed) * unitPrice);
}

function makeVisit(outcome, wait, pages, unitPrice, printed, refund) {
  return { outcome, wait, pages, unitPrice, printed, revenue: printed * unitPrice, refund, rivalOpen: false };
}

// ---------------------------------------------------------------------
// One full simulation run
// opts.mode: 'simple' | 'agent'
// opts.seed: integer
// opts.diaryAgentId / opts.diaryMonth: record a diary for one agent
// opts.light: skip daily series (used inside Monte Carlo)
// ---------------------------------------------------------------------
export function runSimulation(config, personas, opts = {}) {
  const mode = opts.mode ?? 'agent';
  const rng = createRng(opts.seed ?? 1);
  const days = opts.calendar ?? buildCalendar(config);
  const hourShare = normalisedHours(config);
  const pagesSigma = config.pagesPerJobSigma;
  const pagesMu = Math.log(config.avgPagesPerJob) - (pagesSigma * pagesSigma) / 2;
  const kiosk = createKiosk(config);
  const nMonths = days[days.length - 1].monthIndex + 1;

  // per-month accumulators
  const months = Array.from({ length: nMonths }, (_, i) => ({
    monthIndex: i, pages: 0, jobs: 0, revenue: 0, refunds: 0,
    satSum: 0, satCount: 0, days: 0,
  }));

  const totals = {
    needs: 0, kioskAttempts: 0, served: 0, balks: 0, lostDown: 0,
    waitSum: 0, pages: 0, revenue: 0, refunds: 0, lostDownRevenue: 0,
    jams: 0, networkFails: 0, supplyOuts: 0,
    choice: { kiosk: 0, rival: 0, none: 0 },
    reasons: {}, // reason -> count (why people did NOT get printed at the kiosk)
    satSum: 0, satCount: 0,
  };
  const addReason = (r) => { totals.reasons[r] = (totals.reasons[r] || 0) + 1; };

  const daily = opts.light ? null : [];

  // Optional event log for the 3D crowd (GĐ5): one row per person who walks
  // to the kiosk or to the rival shop. kind: 0 ok, 1 balk, 2 jam,
  // 3 network fail, 4 out of paper/toner, 5 went to the rival shop.
  const ev = opts.recordEvents ? { t: [], kind: [], wait: [], dur: [], who: [] } : null;
  const KIND = { ok: 0, balk: 1, jam: 2, network: 3, supply: 4 };
  const logVisit = (t, visit, who) => {
    if (!ev) return;
    ev.t.push(t); ev.kind.push(KIND[visit.outcome]); ev.wait.push(visit.wait);
    ev.dur.push((visit.printed * config.secondsPerPage) / 60); ev.who.push(who);
  };
  if (ev) kiosk.downLog = [];
  let simpleCounter = 0;
  const diary = [];
  let diaryAgent = null;

  // ---- agent-mode setup ----
  let agents = null;
  let agentCum = null;
  let lambdaBase = 0; // expected needs per normal day (factor 1)
  if (mode === 'agent') {
    agents = createAgents(config, personas, rng);
    if (opts.diaryAgentId != null && agents[opts.diaryAgentId]) {
      diaryAgent = { ...agents[opts.diaryAgentId] }; // profile snapshot at start
    }
    const weight = config.catchmentStudents / config.numAgents; // students per agent
    const rates = agents.map((a) => (a.pagesPerMonth / config.avgPagesPerJob / 30) * weight);
    agentCum = cumulative(rates);
    lambdaBase = agentCum[agentCum.length - 1];
  } else {
    // 8.1 step 1: jobsPerMonth = catchment * adoption * pagesPerUser / avgPagesPerJob
    const jobsPerMonth = (config.catchmentStudents * config.adoptionRate * config.pagesPerUserPerMonth) / config.avgPagesPerJob;
    lambdaBase = jobsPerMonth / 30;
  }

  let currentMonth = -1;
  for (const day of days) {
    const dayStart = day.index * MIN_PER_DAY;
    const mo = months[day.monthIndex];
    mo.days++;

    if (mode === 'agent' && day.monthIndex !== currentMonth) {
      for (const a of agents) a.spentThisMonth = 0; // new budget month
    }
    currentMonth = day.monthIndex;

    // Organic awareness growth (posters, QR on the machine)
    if (mode === 'agent') {
      const newAware = rng.poisson(agents.length * config.dailyAwarenessGrowth);
      for (let k = 0; k < newAware; k++) agents[rng.int(0, agents.length - 1)].aware = true;
    }

    // 8.1 step 2-3: lambda_d = base * seasonality * dow ; N_d ~ Poisson
    const lambda = lambdaBase * day.demandFactor;
    const times = arrivalsForDay(lambda, hourShare, rng);
    let dayPages = 0;
    let dayJobs = 0;

    for (const tod of times) {
      const t = dayStart + tod;
      const hour = Math.floor(tod / 60);
      const pages = samplePages(pagesMu, pagesSigma, rng);
      const isColor = rng.next() < config.colorShare;
      const kioskUnitPrice = isColor ? config.pricePerPageColor : config.pricePerPage;
      totals.needs++;

      let agent = null;
      let rivalOpen = false;
      if (mode === 'agent') {
        agent = agents[rng.pickCumulative(agentCum)];
        rivalOpen = config.toggles.rival && hour >= config.rivalOpensAtHour && hour < config.rivalClosesAtHour;
        const ctx = {
          kioskUp: t >= kiosk.downUntil,
          rivalOpen,
          isExam: day.isExam,
          kioskUnitPrice,
          rivalUnitPrice: isColor ? config.rivalPriceColor : config.rivalPrice,
          perceivedWait: Math.max(0, kiosk.freeAt - t) * rng.lognormalMean(1, config.waitPerceptionNoise),
        };
        const d = decide(agent, ctx, config, rng);
        totals.choice[d.choice]++;
        const isDiary = opts.diaryAgentId === agent.id && day.monthIndex === (opts.diaryMonth ?? 0);
        const diaryEntry = isDiary ? {
          date: day.date, time: fmtTime(tod), pages, color: isColor,
          choice: d.choice, reason: d.reason, pKiosk: d.pK, outcome: null, wait: null, satisfaction: null,
        } : null;

        if (d.choice !== CHOICE.KIOSK) {
          addReason(d.reason);
          // Machine down: estimate revenue lost = P(kiosk | machine up) * job value
          if (!ctx.kioskUp && agent.aware) {
            const pUp = choiceProbabilities(agent, { ...ctx, kioskUp: true }, config).pK;
            totals.lostDownRevenue += pUp * pages * kioskUnitPrice;
            totals.lostDown += pUp;
          }
          if (d.choice === CHOICE.RIVAL) {
            agent.rivalVisits++;
            if (ev) { ev.t.push(t); ev.kind.push(5); ev.wait.push(0); ev.dur.push(0); ev.who.push(agent.id); }
            agent.spentThisMonth += pages * ctx.rivalUnitPrice;
            if (agent.firstChoice === null) agent.firstChoice = CHOICE.RIVAL;
          }
          if (diaryEntry) diary.push(diaryEntry);
          continue;
        }
        // chose kiosk
        if (agent.firstChoice === null) agent.firstChoice = CHOICE.KIOSK;
        else if (agent.firstChoice === CHOICE.RIVAL) agent.switchedToKiosk = true;
        const visit = serve(kiosk, t, pages, kioskUnitPrice, agent.patienceMinutes, config, rng);
        logVisit(t, visit, agent.id);
        visit.rivalOpen = rivalOpen;
        const score = satisfactionScore(agent, visit, config);
        recordVisit(visit, totals, mo, score);
        if (visit.outcome === 'balk') addReason('Bỏ về vì chờ quá lâu');
        agent.kioskVisits++;
        agent.spentThisMonth += visit.revenue;
        agent.lastSatisfaction = score;
        updateMemory(agent, score, visit, agents, config, rng);
        if (diaryEntry) {
          Object.assign(diaryEntry, { outcome: visit.outcome, wait: visit.wait, satisfaction: score });
          diary.push(diaryEntry);
        }
        if (visit.printed > 0) { dayPages += visit.printed; dayJobs++; }
      } else {
        // ---- simple mode: everyone who arrives wants the kiosk ----
        if (t < kiosk.downUntil) {
          totals.lostDown++;
          totals.lostDownRevenue += pages * kioskUnitPrice;
          addReason('Máy đang dừng (sự cố/hết giấy)');
          continue;
        }
        const visit = serve(kiosk, t, pages, kioskUnitPrice, config.patienceMinutes, config, rng);
        logVisit(t, visit, simpleCounter++);
        recordVisit(visit, totals, mo, null);
        if (visit.outcome === 'balk') addReason('Bỏ về vì chờ quá lâu');
        if (visit.printed > 0) { dayPages += visit.printed; dayJobs++; }
      }
    }

    if (daily) {
      daily.push({
        date: day.date, month: day.month, monthIndex: day.monthIndex, isExam: day.isExam,
        examLabel: day.examLabel, demandFactor: day.demandFactor,
        pages: dayPages, jobs: dayJobs,
      });
    }
  }

  const result = summarise(config, mode, days, months, totals, kiosk, agents, daily, diary);
  result.diaryAgent = diaryAgent;
  if (ev) {
    result.events = {
      t: Float64Array.from(ev.t), kind: Uint8Array.from(ev.kind), wait: Float32Array.from(ev.wait),
      dur: Float32Array.from(ev.dur), who: Uint32Array.from(ev.who),
      down: Float64Array.from(kiosk.downLog), // [start, end, start, end, ...] in minutes
    };
  }
  return result;
}

function recordVisit(visit, totals, mo, score) {
  totals.kioskAttempts++;
  if (visit.outcome === 'balk') totals.balks++;
  else {
    totals.served++;
    totals.waitSum += visit.wait;
  }
  if (visit.outcome === 'jam') totals.jams++;
  if (visit.outcome === 'network') totals.networkFails++;
  if (visit.outcome === 'supply') totals.supplyOuts++;
  totals.pages += visit.printed;
  totals.revenue += visit.revenue;
  totals.refunds += visit.refund;
  mo.pages += visit.printed;
  if (visit.printed > 0) mo.jobs++;
  mo.revenue += visit.revenue;
  mo.refunds += visit.refund;
  if (score !== null) {
    totals.satSum += score; totals.satCount++;
    mo.satSum += score; mo.satCount++;
  }
}

function fmtTime(minOfDay) {
  const h = Math.floor(minOfDay / 60);
  const m = Math.floor(minOfDay % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------
// Money (rule 8-9) + summary metrics of one run
// ---------------------------------------------------------------------
function summarise(config, mode, days, months, totals, kiosk, agents, daily, diary) {
  let cumulative = 0;
  let paybackMonth = null;
  const monthly = months.map((m) => {
    const variableCost = m.pages * config.variableCostPerPage; // rule 8: daily, summed
    const revenueShareCost = m.revenue * config.revenueShare; // rule 8: monthly
    const net = m.revenue - variableCost - config.fixedCostPerMonth - revenueShareCost;
    cumulative += net;
    // rule 9: first month where cumulative profit >= capex (1-based)
    if (paybackMonth === null && cumulative >= config.capex) paybackMonth = m.monthIndex + 1;
    return {
      monthIndex: m.monthIndex,
      pages: m.pages, jobs: m.jobs, revenue: m.revenue, refunds: m.refunds,
      variableCost, fixedCost: config.fixedCostPerMonth, revenueShareCost, net,
      cumulative,
      satisfaction: m.satCount ? m.satSum / m.satCount : null,
    };
  });

  const nM = monthly.length;
  const avgNet = monthly.reduce((s, m) => s + m.net, 0) / nM;
  // Not paid back inside the horizon: extrapolate with the average of the
  // last 12 months (a full year includes all seasons). Flagged as estimate.
  let paybackEstimated = false;
  if (paybackMonth === null) {
    const last = monthly.slice(-12);
    const avgLast = last.reduce((s, m) => s + m.net, 0) / last.length;
    if (avgLast > 0) {
      paybackMonth = nM + Math.ceil((config.capex - cumulative) / avgLast);
      paybackEstimated = true;
    } else {
      paybackMonth = Infinity; // never pays back
    }
  }

  const nDays = days.length;
  const summary = {
    mode,
    days: nDays,
    months: nM,
    pagesPerDay: totals.pages / nDays,
    pagesPerMonth30: (totals.pages / nDays) * 30,
    utilization: kiosk.busyMinutes / (nDays * MIN_PER_DAY),
    avgWaitMinutes: totals.served ? totals.waitSum / totals.served : 0,
    revenuePerMonth: totals.revenue / nM,
    netPerMonth: avgNet,
    cumulativeNet: cumulative,
    paybackMonth,
    paybackEstimated,
    isLoss: avgNet <= 0, // operating loss on average -> never pays back
    balkRate: totals.kioskAttempts ? totals.balks / totals.kioskAttempts : 0,
    incidentLossRate: (totals.refunds + totals.lostDownRevenue) / (totals.revenue + totals.refunds + totals.lostDownRevenue || 1),
    satisfactionAvg: totals.satCount ? totals.satSum / totals.satCount : null,
    counts: {
      needs: totals.needs, kioskAttempts: totals.kioskAttempts, served: totals.served,
      balks: totals.balks, lostDown: Math.round(totals.lostDown), jams: totals.jams,
      networkFails: totals.networkFails, supplyOuts: totals.supplyOuts,
      choice: totals.choice,
    },
    topReasons: Object.entries(totals.reasons).sort((a, b) => b[1] - a[1]),
    customer: agents ? customerMetrics(agents) : null,
  };
  return { summary, monthly, daily, diary };
}

// Customer metrics from agent memories (agent mode only)
function customerMetrics(agents) {
  const users = agents.filter((a) => a.kioskVisits > 0);
  const returning = users.filter((a) => a.kioskVisits >= 2).length;
  // Simulated NPS from the last kiosk score: promoter >= 9, detractor <= 6
  let prom = 0; let det = 0;
  for (const a of users) {
    if (a.lastSatisfaction >= 9) prom++;
    else if (a.lastSatisfaction <= 6) det++;
  }
  const startedRival = agents.filter((a) => a.firstChoice === CHOICE.RIVAL);
  const switched = startedRival.filter((a) => a.switchedToKiosk).length;

  // Segments by housing: kiosk visits per agent
  const seg = {};
  for (const a of agents) {
    seg[a.housing] ??= { agents: 0, visits: 0 };
    seg[a.housing].agents++;
    seg[a.housing].visits += a.kioskVisits;
  }
  const segments = Object.entries(seg)
    .map(([housing, v]) => ({ housing, visitsPerAgent: v.visits / v.agents }))
    .sort((x, y) => y.visitsPerAgent - x.visitsPerAgent);

  return {
    usersShare: users.length / agents.length,
    awareShare: agents.filter((a) => a.aware).length / agents.length,
    returnRate: users.length ? returning / users.length : 0,
    nps: users.length ? ((prom - det) / users.length) * 100 : 0,
    switchRate: startedRival.length ? switched / startedRival.length : 0,
    segments,
  };
}

// ---------------------------------------------------------------------
// 8.4 Monte Carlo: many runs with different seeds -> P10 / P50 / P90
// ---------------------------------------------------------------------
export function percentile(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (!Number.isFinite(sorted[lo]) || !Number.isFinite(sorted[hi])) return sorted[hi];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function p10_50_90(values) {
  const s = values.filter((v) => v !== null).sort((a, b) => a - b);
  return { p10: percentile(s, 0.1), p50: percentile(s, 0.5), p90: percentile(s, 0.9) };
}

export function runMonteCarlo(config, personas, opts = {}) {
  const mode = opts.mode ?? 'agent';
  const runs = opts.runs ?? (mode === 'agent' ? config.monteCarloRunsAgent : config.monteCarloRunsSimple);
  const seed = opts.seed ?? 1;
  const summaries = [];
  const cumulativeByMonth = [];
  const satByMonth = [];
  const calendar = buildCalendar(config); // same for every run

  for (let k = 0; k < runs; k++) {
    const r = runSimulation(config, personas, { mode, seed: seed + k * 7919, light: true, calendar });
    summaries.push(r.summary);
    r.monthly.forEach((m, i) => {
      (cumulativeByMonth[i] ??= []).push(m.cumulative);
      if (m.satisfaction !== null) (satByMonth[i] ??= []).push(m.satisfaction);
    });
    if (opts.onProgress && k % 20 === 0) opts.onProgress(k / runs);
  }

  const pick = (key) => p10_50_90(summaries.map((s) => s[key]));
  const paybacks = summaries.map((s) => s.paybackMonth);

  // Payback histogram buckets: 1-12, 13-24, 25-36, 37-48, 49-60, >60/never
  const buckets = [12, 24, 36, 48, 60];
  const hist = new Array(buckets.length + 1).fill(0);
  for (const p of paybacks) {
    const i = buckets.findIndex((b) => p <= b);
    hist[i === -1 ? buckets.length : i]++;
  }

  return {
    mode,
    runs,
    pagesPerDay: pick('pagesPerDay'),
    utilization: pick('utilization'),
    avgWaitMinutes: pick('avgWaitMinutes'),
    revenuePerMonth: pick('revenuePerMonth'),
    netPerMonth: pick('netPerMonth'),
    paybackMonth: p10_50_90(paybacks),
    lossProbability: summaries.filter((s) => s.isLoss).length / runs,
    balkRate: pick('balkRate'),
    incidentLossRate: pick('incidentLossRate'),
    satisfactionAvg: mode === 'agent' ? pick('satisfactionAvg') : null,
    paybackHistogram: {
      labels: ['≤12', '13-24', '25-36', '37-48', '49-60', '>60 / không hoàn vốn'],
      counts: hist,
    },
    cumulativeBand: cumulativeByMonth.map((v) => p10_50_90(v)),
    satisfactionBand: satByMonth.map((v) => p10_50_90(v)),
  };
}
