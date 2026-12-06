// Agent logic: create agents from personas, decide where to print,
// score satisfaction, update memory. Pure functions, no DOM.

export const CHOICE = { KIOSK: 'kiosk', RIVAL: 'rival', NONE: 'none' };

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// ---------------------------------------------------------------------
// 1) Create N agents by sampling personas WITH noise (never exact copies)
// ---------------------------------------------------------------------
export function createAgents(config, personas, rng) {
  const n = config.numAgents;
  const noise = config.personaNoise;
  const housings = Object.keys(config.walkMinutes);
  const agents = new Array(n);

  for (let i = 0; i < n; i++) {
    const p = personas[rng.int(0, personas.length - 1)];
    // ~10% of agents get a random housing so groups are not identical
    const housing = rng.next() < 0.1 ? housings[rng.int(0, housings.length - 1)]
      : (config.walkMinutes[p.housing] ? p.housing : housings[0]);
    agents[i] = {
      id: i,
      personaId: p.id,
      personaName: p.name,
      major: p.major,
      housing,
      pagesPerMonth: Math.max(1, p.pagesPerMonth * rng.lognormalMean(1, noise)),
      budget: Math.max(5000, p.budget * rng.lognormalMean(1, noise)),
      maxPricePerPage: Math.max(300, p.maxPricePerPage * rng.lognormalMean(1, noise * 0.6)),
      patienceMinutes: Math.max(2, (p.patienceMinutes ?? config.patienceMinutes) * rng.lognormalMean(1, noise)),
      techLevel: clamp(p.techLevel + rng.int(-1, 1), 1, 5),
      wouldUse: p.wouldUse,
      aware: rng.next() < config.initialAwareness,
      memory: 0, // utility bonus/penalty from past kiosk visits
      // statistics
      spentThisMonth: 0,
      kioskVisits: 0,
      rivalVisits: 0,
      firstChoice: null, // first paid choice: 'kiosk' or 'rival'
      switchedToKiosk: false,
      lastSatisfaction: null,
    };
  }
  return agents;
}

// ---------------------------------------------------------------------
// 2) Utility + choice (multinomial logit)
//
// U_kiosk = ascK (+/-ascKioskWouldUse)
//         + bPrice * (1 - priceK / maxPrice)
//         - bOverPrice * max(0, priceK / maxPrice - 1)
//         - bWalk * walkK / 10
//         - bWait * perceivedWait / patience
//         + bTech * (techLevel - 3)
//         + memory
//         - bBudget * spentThisMonth / budget
// U_rival = ascRival + same price/walk terms with rival values
//         - bWait * rivalWaitMinutes / patience - bBudget * spent/budget
//         (removed from the choice set when the shop is closed)
// U_none  = ascNone - (isExam ? examUrgency : 0)
// P(option) = exp(U) / sum(exp(U))
// ---------------------------------------------------------------------
export function choiceProbabilities(agent, ctx, config) {
  const u = config.utility;
  const maxP = agent.maxPricePerPage;
  const walk = config.walkMinutes[agent.housing];
  const budgetTerm = u.bBudget * (agent.spentThisMonth / agent.budget);

  const priceTerms = (price) =>
    u.bPrice * (1 - price / maxP) - u.bOverPrice * Math.max(0, price / maxP - 1);

  const kioskAvailable = agent.aware && ctx.kioskUp;
  const rivalAvailable = ctx.rivalOpen;

  let uK = -Infinity;
  if (kioskAvailable) {
    uK = u.ascKiosk + (agent.wouldUse ? u.ascKioskWouldUse : -u.ascKioskWouldUse)
      + priceTerms(ctx.kioskUnitPrice)
      - u.bWalk * walk.kiosk / 10
      - u.bWait * ctx.perceivedWait / agent.patienceMinutes
      + u.bTech * (agent.techLevel - 3)
      + agent.memory
      - budgetTerm;
  }
  let uR = -Infinity;
  if (rivalAvailable) {
    uR = u.ascRival + priceTerms(ctx.rivalUnitPrice)
      - u.bWalk * walk.rival / 10
      - u.bWait * config.rivalWaitMinutes / agent.patienceMinutes
      - budgetTerm;
  }
  const uN = u.ascNone - (ctx.isExam ? u.examUrgency : 0);

  // softmax (subtract max for numeric stability)
  const m = Math.max(uK, uR, uN);
  const eK = Math.exp(uK - m);
  const eR = Math.exp(uR - m);
  const eN = Math.exp(uN - m);
  const s = eK + eR + eN;
  return { pK: eK / s, pR: eR / s, pN: eN / s };
}

// Sample one choice from the probabilities above.
export function decide(agent, ctx, config, rng) {
  const { pK, pR } = choiceProbabilities(agent, ctx, config);
  const x = rng.next();
  const choice = x < pK ? CHOICE.KIOSK : x < pK + pR ? CHOICE.RIVAL : CHOICE.NONE;
  return { choice, pK, pR, reason: explain(choice, agent, ctx, config) };
}

// Human-readable reason (Vietnamese, shown in the agent diary / dashboard)
function explain(choice, agent, ctx, config) {
  const maxP = agent.maxPricePerPage;
  if (choice === CHOICE.KIOSK) {
    if (!ctx.rivalOpen) return 'Tiệm đã đóng, kiosk là lựa chọn duy nhất';
    if (ctx.kioskUnitPrice <= ctx.rivalUnitPrice) return 'Kiosk rẻ và gần hơn';
    if (config.walkMinutes[agent.housing].kiosk < config.walkMinutes[agent.housing].rival) return 'Kiosk gần chỗ ở hơn';
    return 'Thích tự in, không cần gửi file';
  }
  // not kiosk: why?
  if (!agent.aware) return 'Chưa biết đến kiosk';
  if (!ctx.kioskUp) return 'Máy đang dừng (sự cố/hết giấy)';
  if (ctx.kioskUnitPrice > maxP) return 'Giá kiosk cao hơn mức chấp nhận';
  if (ctx.perceivedWait > agent.patienceMinutes * 0.5) return 'Thấy hàng chờ kiosk dài';
  if (choice === CHOICE.RIVAL) {
    return ctx.rivalUnitPrice < ctx.kioskUnitPrice ? 'Tiệm rẻ hơn và đang mở' : 'Quen in ở tiệm';
  }
  return 'Không gấp, để in sau';
}

// ---------------------------------------------------------------------
// 3) Satisfaction of one kiosk visit, 0..10
//
// S = base
//   - waitMax  * min(1, wait / patience)
//   - min(priceMax, 2*priceMax * max(0, price/maxPrice - 0.5))
//   - (jam | networkFail | outOfSupply penalty)
//   + noAlternativeBonus if the shop was closed
// clamp to [0, 10]. A visitor who leaves the queue gets "balked" score.
// ---------------------------------------------------------------------
export function satisfactionScore(agentLike, visit, config) {
  const s = config.satisfaction;
  if (visit.outcome === 'balk') return s.balked;
  let score = s.base;
  score -= s.waitMax * Math.min(1, visit.wait / agentLike.patienceMinutes);
  score -= Math.min(s.priceMax, 2 * s.priceMax * Math.max(0, visit.unitPrice / agentLike.maxPricePerPage - 0.5));
  if (visit.outcome === 'jam') score -= s.jam;
  else if (visit.outcome === 'network') score -= s.networkFail;
  else if (visit.outcome === 'supply') score -= s.outOfSupply;
  if (!visit.rivalOpen) score += s.noAlternativeBonus;
  return clamp(score, 0, 10);
}

// ---------------------------------------------------------------------
// 4) Memory + word of mouth
// Bad visit  -> memory += ln(1 - penalty): kiosk odds multiplied by 0.7
// Good visit -> memory += ln(1 + boost) and, with probability
//               wordOfMouthFactor, one unaware friend becomes aware.
// ---------------------------------------------------------------------
export function updateMemory(agent, score, visit, agents, config, rng) {
  const s = config.satisfaction;
  const bad = visit.outcome !== 'ok' || score < s.badThreshold;
  let recruited = false;
  if (bad) {
    agent.memory += Math.log(1 - config.badExperienceReturnPenalty);
  } else if (score >= s.goodThreshold) {
    agent.memory += Math.log(1 + config.goodExperienceBoost);
    if (rng.next() < config.wordOfMouthFactor) {
      const friend = agents[rng.int(0, agents.length - 1)];
      if (!friend.aware) {
        friend.aware = true;
        recruited = true;
      }
    }
  }
  agent.memory = clamp(agent.memory, config.memoryMin, config.memoryMax);
  return recruited;
}
