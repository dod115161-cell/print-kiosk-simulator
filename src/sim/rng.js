// Seeded RNG utilities. Never use Math.random() in the simulation:
// same seed must always give the same result (acceptance test #3).

// Mulberry32: tiny, fast 32-bit PRNG. Returns a function -> float in [0, 1).
export function createRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let spareNormal = null; // Box-Muller makes 2 values, keep one for later

  const rng = {
    next,

    // Uniform float in [min, max)
    uniform(min, max) {
      return min + (max - min) * next();
    },

    // Integer in [min, max] inclusive
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },

    // Standard normal N(0,1) via Box-Muller
    normal() {
      if (spareNormal !== null) {
        const v = spareNormal;
        spareNormal = null;
        return v;
      }
      let u = 0;
      while (u === 0) u = next(); // avoid log(0)
      const v = next();
      const r = Math.sqrt(-2 * Math.log(u));
      spareNormal = r * Math.sin(2 * Math.PI * v);
      return r * Math.cos(2 * Math.PI * v);
    },

    // Lognormal parameterised by its MEAN (not mu) and sigma of log.
    // mu = ln(mean) - sigma^2/2 so that E[X] = mean.
    lognormalMean(mean, sigma) {
      const mu = Math.log(mean) - (sigma * sigma) / 2;
      return Math.exp(mu + sigma * rng.normal());
    },

    // Poisson(lambda). Knuth's method is exact but underflows for big lambda,
    // so we split lambda into chunks <= 30 and sum (sum of Poissons is Poisson).
    poisson(lambda) {
      let total = 0;
      let remaining = lambda;
      while (remaining > 0) {
        const l = Math.min(remaining, 30);
        remaining -= l;
        const L = Math.exp(-l);
        let k = 0;
        let p = 1;
        do {
          k++;
          p *= next();
        } while (p > L);
        total += k - 1;
      }
      return total;
    },

    // Pick an index from a CUMULATIVE weight array (binary search)
    pickCumulative(cum) {
      const x = next() * cum[cum.length - 1];
      let lo = 0;
      let hi = cum.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] > x) hi = mid;
        else lo = mid + 1;
      }
      return lo;
    },
  };
  return rng;
}

// Build a cumulative array from weights, e.g. [1,2,1] -> [1,3,4]
export function cumulative(weights) {
  const out = new Float64Array(weights.length);
  let s = 0;
  for (let i = 0; i < weights.length; i++) {
    s += weights[i];
    out[i] = s;
  }
  return out;
}
