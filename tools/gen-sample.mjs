// Generates the offline demo feed: 600 telemetry samples (10 hours / 600 sim-minutes).
// Run: node tools/gen-sample.mjs
import { writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..");
const N = 600;
const STEP = 60; // one sample per simulated minute
const BASE = 1765000000; // fixed epoch so the JSON is reproducible

const rnd = (i, k) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const wave = (i, period, k = 0) => Math.sin((i / period) * Math.PI * 2 + k);
const round = (v, d = 2) => Number(v.toFixed(d));

const samples = [];
for (let i = 0; i < N; i++) {
  // A deliberate transient around sample 400..470 so the alarm states are visible in DEMO.
  const event = Math.exp(-Math.pow((i - 435) / 26, 2));
  const coreTemp = 302 + 7 * wave(i, 173) + 3.2 * wave(i, 47, 1.1) + 34 * event + (rnd(i, 1) - 0.5) * 1.6;
  const criticality = 1.0 + 0.035 * wave(i, 211, 0.6) + 0.18 * event + (rnd(i, 2) - 0.5) * 0.008;
  const iodine = 1180 + i * 0.95 + 46 * wave(i, 97, 0.3) + 9 * (rnd(i, 3) - 0.5);
  const xenon = 840 + i * 0.72 + 92 * wave(i, 263, 2.1) - 140 * event;
  // Steam generator capacity is 60,000 L; 65% (39,000 L) is the game's fill target.
  const sg = (k) => ({
    liquid: 39000 + 900 * wave(i, 137 + k * 13, k) + 450 * (rnd(i, 10 + k) - 0.5) - 6200 * event,
    total: 60000 + 300 * wave(i, 301 + k * 7, k * 0.4),
  });
  const s0 = sg(0), s1 = sg(1), s2 = sg(2);
  const gen = (k) => 275000 + 23000 * wave(i, 181 + k * 29, k * 1.3) + 6000 * (rnd(i, 20 + k) - 0.5) - 38000 * event;
  const demand = 930 + 34 * wave(i, 227, 0.8) + 6 * (rnd(i, 31) - 0.5);
  const genTotalMW = (gen(0) + gen(1) + gen(2)) / 1000;
  const resistorAbsorbed = Math.max(0, genTotalMW - demand);
  const pressurizerPressure = 160 + 3 * wave(i, 151, 0.4) + 30 * event + 0.8 * (rnd(i, 61) - 0.5);
  const totalMin = 19 * 60 + 44 + i;
  const hh = String(Math.floor(totalMin / 60) % 24).padStart(2, "0");
  const mm = String(totalMin % 60).padStart(2, "0");

  samples.push({
    timestamp: BASE + i * STEP,
    CONDENSER_VOLUME: round(180000 + 5200 * wave(i, 157) + 1300 * (rnd(i, 41) - 0.5)),
    CONDENSER_VAPOR_VOLUME: round(2200 + 700 * wave(i, 83, 1.7) + 2600 * event),
    CONDENSER_VACUUM: round(0.995 - 0.12 * rnd(i, 51) - 0.55 * event, 4),
    COOLANT_SEC_0_LIQUID_VOLUME: round(s0.liquid),
    COOLANT_SEC_0_VOLUME: round(s0.total),
    COOLANT_SEC_1_LIQUID_VOLUME: round(s1.liquid),
    COOLANT_SEC_1_VOLUME: round(s1.total),
    COOLANT_SEC_2_LIQUID_VOLUME: round(s2.liquid),
    COOLANT_SEC_2_VOLUME: round(s2.total),
    VACUUM_RETENTION_TANK_VOLUME: round(1000 + 260 * wave(i, 191, 2.4) + 420 * event),
    CORE_TEMP: round(coreTemp),
    CORE_CRITICAL_MASS_REACHED: coreTemp > 100,
    CORE_STATE_CRITICALITY: round(criticality, 4),
    CORE_XENON_CUMULATIVE: round(xenon),
    CORE_IODINE_CUMULATIVE: round(iodine),
    GENERATOR_0_KW: round(gen(0), 0),
    GENERATOR_1_KW: round(gen(1), 0),
    GENERATOR_2_KW: round(gen(2), 0),
    // The game's BREAKER flag is true when the breaker is OPEN (not connected).
    GENERATOR_0_BREAKER: false,
    GENERATOR_1_BREAKER: false,
    GENERATOR_2_BREAKER: false,
    PRESSURIZER_PRESSURE: round(pressurizerPressure, 2),
    POWER_DEMAND_MW: round(demand),
    RES_EFFECTIVELY_DERIVED_ENERGY_MW: round(resistorAbsorbed, 2),
    TIME: `${hh}:${mm}`,
    TIME_DAY: 1166 + Math.floor(totalMin / 1440),
  });
}

const json = JSON.stringify(samples, null, 0) + "\n";
mkdirSync(resolve(repo, "src/demo"), { recursive: true });
mkdirSync(resolve(repo, "public"), { recursive: true });
mkdirSync(resolve(repo, "..", "docs", "reference"), { recursive: true });
writeFileSync(resolve(repo, "src/demo/sample-history.json"), json, "utf8");
copyFileSync(resolve(repo, "src/demo/sample-history.json"), resolve(repo, "public/sample-history.json"));
copyFileSync(resolve(repo, "src/demo/sample-history.json"), resolve(repo, "..", "docs", "reference", "sample-history.json"));
console.log(`wrote ${N} samples -> src/demo/sample-history.json, public/sample-history.json, ../docs/reference/sample-history.json`);
