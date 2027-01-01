import { clamp } from "@/lib/telemetry";

export type RowStatus = "mint" | "emergency" | "blue" | "muted";

// Vessel capacities (L) from auto_nuke's Vessels module.
export const SG_CAPACITY = 60_000;
export const CONDENSER_CAPACITY = 360_000;
export const RETENTION_TANK_CAPACITY = 2_000;

// Core temperature bands. WARN is the "reactor getting hot" band, LIMIT is the
// alarm/line-chart limit. Both the table and the big chart use these constants.
export const CORE_TEMP_WARN = 330;
export const CORE_TEMP_LIMIT = 340;

export const fillPct = (volume: number, capacity: number) => clamp((volume / capacity) * 100, 0, 100);
export const vacuumPct = (vacuum: number) => clamp(vacuum * 100, 0, 100);

/** Steam generator: 50–70% is the normal band, 65% is the fill target. */
export const sgStatus = (volume: number): RowStatus =>
    volume < SG_CAPACITY * 0.4 ? "emergency"
    : volume < SG_CAPACITY * 0.5 || volume > SG_CAPACITY * 0.7 ? "blue"
    : "mint";

export const condenserStatus = (volume: number): RowStatus =>
    volume < CONDENSER_CAPACITY * 0.3 || volume > CONDENSER_CAPACITY * 0.75 ? "emergency"
    : volume < CONDENSER_CAPACITY * 0.35 || volume > CONDENSER_CAPACITY * 0.65 ? "blue"
    : "mint";

/** Vacuum retention tank is held around 50% (auto_nuke target_fill_ratio 0.5). */
export const retentionStatus = (volume: number): RowStatus =>
    volume < RETENTION_TANK_CAPACITY * 0.15 || volume > RETENTION_TANK_CAPACITY * 0.85 ? "emergency"
    : volume < RETENTION_TANK_CAPACITY * 0.3 || volume > RETENTION_TANK_CAPACITY * 0.7 ? "blue"
    : "mint";

/** Condenser vacuum: 100% is a healthy vacuum, 0% means vacuum lost. */
export const vacuumStatus = (vacuum: number): RowStatus =>
    vacuum < 0.5 ? "emergency" : vacuum < 0.8 ? "blue" : "mint";

/**
 * The game's REACTIVITY gauge and its API variable CORE_STATE_CRITICALITY are
 * the same reading. Internally the game computes it as a 20-sample average of
 * core-temperature change clamped to ±5 (auto_nuke, CMotorReactor.cs:3933);
 * -5 before critical mass. Panel text follows the game's name.
 */
export const criticalityStatus = (v: number, criticalMassReached: boolean): RowStatus =>
    !criticalMassReached ? "muted"
    : Math.abs(v) >= 4.5 ? "emergency"
    : Math.abs(v) >= 2 ? "blue"
    : "mint";

/** Low temperature is normal during a cold shutdown; only high temperature is a fault. */
export const coreTempStatus = (temp: number): RowStatus =>
    temp > CORE_TEMP_LIMIT ? "emergency" : temp > CORE_TEMP_WARN ? "blue" : "mint";

/**
 * GENERATOR_n_BREAKER is true when the breaker is OPEN, i.e. the generator is
 * not connected to the grid (auto_nuke API.Generator.get_is_connected).
 */
export const generatorStatus = (kw: number, breakerOpen?: boolean): RowStatus => {
    if (breakerOpen === true) return kw > 0 ? "blue" : "muted";
    return kw > 0 ? "mint" : "muted";
};

export const isGeneratorConnected = (breakerOpen?: boolean): boolean => breakerOpen !== true;

/** Grid-delivered power: connected generator output minus what the resistor banks absorb. */
export const deliveredPowerMW = (connectedGenerationMW: number, resistorAbsorbedMW: number): number =>
    Math.max(0, connectedGenerationMW - Math.max(0, resistorAbsorbedMW));

export const statusRank: Record<RowStatus, number> = {
    muted: 0,
    mint: 1,
    blue: 2,
    emergency: 3,
};

export const worstStatus = (statuses: RowStatus[]): RowStatus =>
    statuses.reduce<RowStatus>((worst, s) => (statusRank[s] > statusRank[worst] ? s : worst), "muted");

/**
 * Pressurizer pressure bands, in bar, for the standard 160 bar operating point:
 * - Manual: normal operation is 160 bar; the PRV lifts at ~1.2x operating
 *   pressure (192 bar); 155 bar is the saturation edge at 345 C.
 * - auto_nuke: target range 100..190 bar (default 180), spray at target+5,
 *   vent at target+15.
 * The row uses 100/150/180/192 as alarm/warn thresholds. Cold plants that have
 * not been pressurized yet (core < 100 C and < 100 bar) show STANDBY.
 */
export const PRESSURIZER_LOW_ALARM = 100;
export const PRESSURIZER_LOW_WARN = 150;
export const PRESSURIZER_HIGH_WARN = 180;
export const PRESSURIZER_HIGH_ALARM = 192;

export const pressurizerStatus = (pressure: number, coreTemp = 200): RowStatus => {
    if (!Number.isFinite(pressure)) return "muted";
    if (coreTemp < 100 && pressure < PRESSURIZER_LOW_ALARM) return "muted";
    if (pressure < PRESSURIZER_LOW_ALARM || pressure > PRESSURIZER_HIGH_ALARM) return "emergency";
    if (pressure < PRESSURIZER_LOW_WARN || pressure > PRESSURIZER_HIGH_WARN) return "blue";
    return "mint";
};
