// =====================================================================
// CONFIG: every assumption of the simulator lives HERE and only here.
// "GIẢ ĐỊNH" = assumed / not verified with real market data yet.
// The UI will read ASSUMED_KEYS to show the "GIẢ ĐỊNH" badge next to numbers.
// =====================================================================

export const CONFIG = {
  // ---------- Market ----------
  catchmentStudents: 3000, // GIẢ ĐỊNH: students living near the kiosk (KTX)
  adoptionRate: 0.15, // GIẢ ĐỊNH: only used in "simple" mode
  pagesPerUserPerMonth: 30, // GIẢ ĐỊNH: mean, lognormal (simple mode)
  avgPagesPerJob: 10, // GIẢ ĐỊNH
  pagesPerJobSigma: 0.6, // GIẢ ĐỊNH: spread of pages/job (sigma of log)
  colorShare: 0.1, // GIẢ ĐỊNH: share of jobs printed in color

  // ---------- Prices & costs (VND) ----------
  pricePerPage: 1000, // GIẢ ĐỊNH
  pricePerPageColor: 3000, // GIẢ ĐỊNH
  variableCostPerPage: 350, // GIẢ ĐỊNH: paper, toner, wear, payment fee
  fixedCostPerMonth: 5000000, // GIẢ ĐỊNH: rent/electricity/internet/maintenance
  capex: 75000000, // GIẢ ĐỊNH: printer ~56M + kiosk hardware
  revenueShare: 0, // GIẢ ĐỊNH: share paid to the site owner (try 0, 0.10, 0.15)

  // ---------- Rival (photo shop at the gate) ----------
  rivalPrice: 800, // GIẢ ĐỊNH
  rivalPriceColor: 2500, // GIẢ ĐỊNH
  rivalClosesAtHour: 21, // GIẢ ĐỊNH
  rivalOpensAtHour: 7, // GIẢ ĐỊNH
  rivalWaitMinutes: 8, // GIẢ ĐỊNH: typical queue at the shop

  // ---------- Machine ----------
  secondsPerPage: 3, // GIẢ ĐỊNH
  patienceMinutes: 10, // GIẢ ĐỊNH: default if persona has none
  jamProbabilityPerJob: 0.02, // GIẢ ĐỊNH
  jamDowntimeHours: 1, // GIẢ ĐỊNH: time until someone clears the jam (very sensitive!)
  networkFailProbability: 0.01, // GIẢ ĐỊNH: paid but print command lost -> refund
  paperRefillEveryPages: 2500, // GIẢ ĐỊNH
  tonerRefillEveryPages: 8000, // GIẢ ĐỊNH
  refillDelayHours: 8, // GIẢ ĐỊNH

  // ---------- Mode A demo (one customer) ----------
  a3PriceMultiplier: 2, // GIẢ ĐỊNH: A3 costs 2x A4
  demoDocPages: 5, // demo file has 5 pages ("Đang in 3/5 trang")
  demoPhotoPages: 2, // demo photo: 2 sheets on the glass
  demoMsPerPage: 1200, // animation speed only (real machine: secondsPerPage)
  webhookDelayMs: 2000, // simulated "paid" webhook arrives after 2 s

  // ---------- Mode B 3D crowd (display only, no effect on numbers) ----------
  crowdUehShare: 0.4, // GIẢ ĐỊNH: share of figures wearing UEH shirts (dorm shared by 2 schools)
  crowdSpeed: 30, // default replay speed: sim minutes per real second

  // ---------- Calendar ----------
  startDate: '2026-09-01', // simulation starts at the new school year
  simMonths: 12, // 12..24

  // Month of year (1..12) -> demand factor. GIẢ ĐỊNH
  seasonalityByMonth: {
    1: 0.6, // Tết
    2: 1.0, 3: 1.0, 4: 1.0, 5: 1.0,
    6: 0.28, 7: 0.28, 8: 0.28, // summer break
    9: 1.0, 10: 1.0, 11: 1.0, 12: 1.0,
  },
  examMultiplier: 2.5, // GIẢ ĐỊNH: demand x2.5 in exam weeks
  // Exam weeks (month, fromDay..toDay). GIẢ ĐỊNH, confirmed by user as placeholder.
  examWeeks: [
    { month: 11, from: 8, to: 14, label: 'Thi giữa kỳ HK1' },
    { month: 1, from: 1, to: 14, label: 'Thi cuối kỳ HK1' },
    { month: 4, from: 8, to: 14, label: 'Thi giữa kỳ HK2' },
    { month: 5, from: 18, to: 31, label: 'Thi cuối kỳ HK2' },
  ],
  // JS getUTCDay(): 0 = Sunday (CN), 1 = Monday (T2) ... 6 = Saturday (T7). GIẢ ĐỊNH
  dayOfWeekFactor: [0.6, 1.0, 1.0, 1.0, 1.0, 1.0, 0.8],
  // Relative arrivals per hour 0h..23h (normalised in code). Peak 20h-24h, low 2h-6h. GIẢ ĐỊNH
  hourlyShape: [
    6, 3, 1, 0.5, 0.5, 0.5, 1, 4, 5, 4, 3, 3,
    4, 4, 3, 3, 3, 4, 5, 6, 9, 10, 10, 9,
  ],

  // ---------- Agent behaviour (agent mode) ----------
  numAgents: 3000, // each agent represents catchment/numAgents students
  wordOfMouthFactor: 0.05, // GIẢ ĐỊNH: chance a happy user makes a friend aware
  badExperienceReturnPenalty: 0.3, // GIẢ ĐỊNH: kiosk odds x(1-0.3) after a bad visit
  goodExperienceBoost: 0.1, // GIẢ ĐỊNH: kiosk odds x(1+0.1) after a good visit
  memoryMin: -3.0, // GIẢ ĐỊNH: lowest memory value (utility units)
  memoryMax: 1.0, // GIẢ ĐỊNH: highest memory value (utility units)
  initialAwareness: 0.4, // GIẢ ĐỊNH: share of students who know the kiosk on day 1
  dailyAwarenessGrowth: 0.003, // GIẢ ĐỊNH: posters/QR seen per day
  personaNoise: 0.25, // GIẢ ĐỊNH: sigma of lognormal noise when sampling personas
  waitPerceptionNoise: 0.4, // GIẢ ĐỊNH: people misjudge the queue

  // Walking minutes from each housing type to the kiosk / to the rival. GIẢ ĐỊNH
  walkMinutes: {
    'KTX': { kiosk: 2, rival: 10 },
    'Nhà trọ gần trường': { kiosk: 8, rival: 5 },
    'Nhà người thân': { kiosk: 20, rival: 15 },
  },

  // Utility weights (see sim/agents.js for the full formula). All GIẢ ĐỊNH
  utility: {
    ascKiosk: 0.0,
    ascKioskWouldUse: 0.5, // + if persona said they would use it, - if not
    ascRival: 0.3, // habit: people already know the shop
    ascNone: -1.5, // "skip printing / print later"
    examUrgency: 1.5, // in exam weeks skipping is costlier: ascNone - 1.5
    bPrice: 2.0, // value for money: price / maxPricePerPage
    bOverPrice: 4.0, // extra penalty when price > maxPricePerPage
    bWalk: 1.0, // per 10 minutes of walking
    bWait: 2.0, // per (waitMinutes / patienceMinutes)
    bTech: 0.3, // per techLevel point above 3 (scale 1..5)
    bBudget: 1.0, // per (spentThisMonth / monthlyBudget)
  },

  // Satisfaction 0..10 per kiosk visit (see sim/agents.js). All GIẢ ĐỊNH
  satisfaction: {
    base: 10,
    waitMax: 3, // up to -3 when wait reaches patience
    priceMax: 4, // up to -4 when price is far above maxPrice
    jam: 4,
    networkFail: 3,
    outOfSupply: 3, // out of paper/toner mid-job
    noAlternativeBonus: 1, // +1 when the shop is closed (kiosk saved the night)
    balked: 2, // score recorded when someone leaves because the queue was too long
    goodThreshold: 7,
    badThreshold: 5,
  },

  // ---------- Feasibility card ----------
  feasibilityThresholds: {
    greenPaybackMonths: 24, // GIẢ ĐỊNH
    redPaybackMonths: 48, // GIẢ ĐỊNH
    maxLossProbability: 0.3, // GIẢ ĐỊNH
    minSatisfaction: 6, // GIẢ ĐỊNH
  },

  // ---------- Monte Carlo ----------
  monteCarloRunsSimple: 1000,
  monteCarloRunsAgent: 100, // reduced from 1000: agent mode ~80ms/run (see notes)

  // ---------- Switches (for testing) ----------
  toggles: {
    seasonality: true, // off => month, exam AND day-of-week factors = 1
    incidents: true, // off => no jam, no network fail, infinite paper/toner
    rival: true, // off => shop never available (agent mode only)
  },
};

// Keys whose values are assumptions -> UI shows "GIẢ ĐỊNH" next to them.
export const ASSUMED_KEYS = [
  'catchmentStudents', 'adoptionRate', 'pagesPerUserPerMonth', 'avgPagesPerJob',
  'pagesPerJobSigma', 'colorShare', 'pricePerPage', 'pricePerPageColor',
  'variableCostPerPage', 'fixedCostPerMonth', 'capex', 'revenueShare',
  'rivalPrice', 'rivalPriceColor', 'rivalClosesAtHour', 'rivalOpensAtHour',
  'rivalWaitMinutes', 'secondsPerPage', 'patienceMinutes', 'jamProbabilityPerJob',
  'jamDowntimeHours', 'a3PriceMultiplier', 'networkFailProbability', 'paperRefillEveryPages',
  'tonerRefillEveryPages', 'refillDelayHours', 'seasonalityByMonth',
  'examMultiplier', 'examWeeks', 'dayOfWeekFactor', 'hourlyShape',
  'wordOfMouthFactor', 'badExperienceReturnPenalty', 'goodExperienceBoost',
  'initialAwareness', 'dailyAwarenessGrowth', 'walkMinutes', 'utility',
  'satisfaction', 'feasibilityThresholds',
];

// Deep copy + override helper, so sliders/tests never mutate CONFIG.
export function makeConfig(overrides = {}) {
  const c = structuredClone(CONFIG);
  for (const [k, v] of Object.entries(overrides)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && c[k] && typeof c[k] === 'object') {
      c[k] = { ...c[k], ...v };
    } else {
      c[k] = v;
    }
  }
  return c;
}
