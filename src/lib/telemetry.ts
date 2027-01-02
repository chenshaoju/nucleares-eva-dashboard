import { color, type RGBColor } from "d3";
import { ColorOptions, HistoryDataPoint, SecondaryAxisSource, SecondaryGraphType } from "@/graphs/graphTypes";
import type { EvaTheme } from "@/components/evangelion/theme";

/** One snapshot from the Nucleares Status tablet webserver. Field names are the game's own. */
export type DataPoint = {
    timestamp: number;
    CONDENSER_VOLUME: number;
    CONDENSER_VAPOR_VOLUME: number;
    /** 0..1; 1 = full vacuum held. The in-game VACUUM gauge reads this * 100. */
    CONDENSER_VACUUM?: number;
    COOLANT_SEC_0_LIQUID_VOLUME: number;
    COOLANT_SEC_0_VOLUME: number;
    COOLANT_SEC_1_LIQUID_VOLUME: number;
    COOLANT_SEC_1_VOLUME: number;
    COOLANT_SEC_2_LIQUID_VOLUME: number;
    COOLANT_SEC_2_VOLUME: number;
    VACUUM_RETENTION_TANK_VOLUME: number;
    CORE_TEMP: number;
    /** True once the fuel has reached critical mass; CORE_STATE_CRITICALITY is -5 before that. */
    CORE_CRITICAL_MASS_REACHED?: boolean;
    CORE_STATE_CRITICALITY: number;
    CORE_XENON_CUMULATIVE: number;
    CORE_IODINE_CUMULATIVE: number;
    GENERATOR_0_KW: number;
    GENERATOR_1_KW: number;
    GENERATOR_2_KW: number;
    POWER_DEMAND_MW: number;
    /** Power absorbed by the resistor banks, MW. Delivered grid power = connected generation - this. */
    RES_EFFECTIVELY_DERIVED_ENERGY_MW?: number;
    /** Breaker state as exposed by the game: true = breaker OPEN (generator not connected). */
    GENERATOR_0_BREAKER?: boolean;
    GENERATOR_1_BREAKER?: boolean;
    GENERATOR_2_BREAKER?: boolean;
    /** Pressurizer pressure in bar (PRESSURIZER_PRESSURE); optional for legacy stored points. */
    PRESSURIZER_PRESSURE?: number;
    /** In-game clock string, e.g. "19:44". */
    TIME?: string;
    /** In-game day counter. */
    TIME_DAY?: number;
};

/** Unchanged from the upstream dashboard, plus the generator breaker flags. */
export const ENDPOINT = 'http://localhost:8785/?variable=WEBSERVER_BATCH_GET&value=*condenser_*,*coolant_sec*,VACUUM*,*core*,*time*,POWER_*,GENERATOR_*_KW,GENERATOR_*_BREAKER,PRESSURIZER_PRESSURE,RES_EFFECTIVELY_DERIVED_ENERGY_MW';
export const HISTORY_LIMIT = 600;

type Raw = Record<string, unknown>;

function toFinite(value: unknown): number | null {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string" && value.trim() !== "") {
        const n = Number(value.replace(",", "."));
        return Number.isFinite(n) ? n : null;
    }
    return null;
}

/** Accepts real booleans, 0/1 and the "True"/"False" strings the single-key API returns. */
function toBool(value: unknown): boolean | undefined {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value !== 0;
    if (typeof value === "string") {
        const s = value.trim().toLowerCase();
        if (s === "true" || s === "1") return true;
        if (s === "false" || s === "0") return false;
    }
    return undefined;
}

/** Only the short game-clock shape is accepted; unbounded server text must not reach the SVG. */
function toTimeString(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const time = value.trim();
    return /^\d{1,2}:\d{2}$/.test(time) ? time : undefined;
}

/** Build a DataPoint from either a webserver `values` object or a stored history point. */
function readPoint(raw: Raw, timestamp: number): DataPoint | null {
    const nums = {
        CONDENSER_VOLUME: toFinite(raw.CONDENSER_VOLUME),
        CONDENSER_VAPOR_VOLUME: toFinite(raw.CONDENSER_VAPOR_VOLUME),
        COOLANT_SEC_0_LIQUID_VOLUME: toFinite(raw.COOLANT_SEC_0_LIQUID_VOLUME),
        COOLANT_SEC_0_VOLUME: toFinite(raw.COOLANT_SEC_0_VOLUME),
        COOLANT_SEC_1_LIQUID_VOLUME: toFinite(raw.COOLANT_SEC_1_LIQUID_VOLUME),
        COOLANT_SEC_1_VOLUME: toFinite(raw.COOLANT_SEC_1_VOLUME),
        COOLANT_SEC_2_LIQUID_VOLUME: toFinite(raw.COOLANT_SEC_2_LIQUID_VOLUME),
        COOLANT_SEC_2_VOLUME: toFinite(raw.COOLANT_SEC_2_VOLUME),
        VACUUM_RETENTION_TANK_VOLUME: toFinite(raw.VACUUM_RETENTION_TANK_VOLUME),
        CORE_TEMP: toFinite(raw.CORE_TEMP),
        CORE_STATE_CRITICALITY: toFinite(raw.CORE_STATE_CRITICALITY),
        CORE_XENON_CUMULATIVE: toFinite(raw.CORE_XENON_CUMULATIVE),
        CORE_IODINE_CUMULATIVE: toFinite(raw.CORE_IODINE_CUMULATIVE),
        GENERATOR_0_KW: toFinite(raw.GENERATOR_0_KW),
        GENERATOR_1_KW: toFinite(raw.GENERATOR_1_KW),
        GENERATOR_2_KW: toFinite(raw.GENERATOR_2_KW),
        POWER_DEMAND_MW: toFinite(raw.POWER_DEMAND_MW),
    };
    if (Object.values(nums).some((v) => v === null)) return null;
    const numeric = nums as { [K in keyof typeof nums]: number };
    return {
        timestamp,
        ...numeric,
        CONDENSER_VACUUM: toFinite(raw.CONDENSER_VACUUM) ?? undefined,
        CORE_CRITICAL_MASS_REACHED: toBool(raw.CORE_CRITICAL_MASS_REACHED),
        GENERATOR_0_BREAKER: toBool(raw.GENERATOR_0_BREAKER),
        GENERATOR_1_BREAKER: toBool(raw.GENERATOR_1_BREAKER),
        GENERATOR_2_BREAKER: toBool(raw.GENERATOR_2_BREAKER),
        PRESSURIZER_PRESSURE: toFinite(raw.PRESSURIZER_PRESSURE) ?? undefined,
        RES_EFFECTIVELY_DERIVED_ENERGY_MW: toFinite(raw.RES_EFFECTIVELY_DERIVED_ENERGY_MW) ?? undefined,
        TIME: toTimeString(raw.TIME),
        TIME_DAY: toFinite(raw.TIME_DAY) ?? undefined,
    };
}

/** Unchanged semantics: dedupe by TIME_STAMP, keep the last 600 samples. */
export function combineHistory(param: DataPoint) {
    return (history: DataPoint[]) => {
        if (history.length !== 0 && history[history.length - 1].timestamp === param.timestamp) {
            return history;
        }
        return [...history, param].slice(-HISTORY_LIMIT);
    };
}

/**
 * Parse one webserver snapshot. Returns null when required fields are missing
 * or non-finite, so a partially updated game cannot crash the dashboard.
 */
export function parseSnapshot(values: unknown): DataPoint | null {
    if (!values || typeof values !== "object" || Array.isArray(values)) return null;
    const raw = values as Raw;
    const timestamp = toFinite(raw.TIME_STAMP);
    if (timestamp === null) return null;
    return readPoint(raw, timestamp);
}

/**
 * Validate/migrate persisted history. Older releases did not store
 * CONDENSER_VACUUM / CORE_CRITICAL_MASS_REACHED / TIME; those points are still
 * valid for the original charts and get undefined for the new optional fields.
 * Points missing one of the original numeric fields are dropped.
 */
export function sanitizeHistory(input: unknown): DataPoint[] {
    if (!Array.isArray(input)) return [];
    const result: DataPoint[] = [];
    for (const item of input) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const raw = item as Raw;
        const timestamp = toFinite(raw.timestamp);
        if (timestamp === null) continue;
        const point = readPoint(raw, timestamp);
        if (point) result.push(point);
    }
    return result.slice(-HISTORY_LIMIT);
}

export type EvaPalette = {
    amber: string;
    mint: string;
    red: string;
    blue: string;
    ink: string;
    muted: string;
    border: string;
    surface: string;
};

/** EVA-UI tokens mirrored for the d3 SVG engine, which cannot read CSS custom properties. */
export const EVA_PALETTE: Record<EvaTheme, EvaPalette> = {
    original: {
        amber: '#f08724', mint: '#5ee39b', red: '#e31c18', blue: '#4c96ff',
        ink: '#f4e8dc', muted: 'rgba(244,232,220,0.62)', border: 'rgba(240,135,36,0.5)', surface: '#0b0607',
    },
    modern: {
        amber: '#d5b465', mint: '#55f0b1', red: '#e0361c', blue: '#5a69c4',
        ink: '#fafafa', muted: '#9f9fa9', border: 'rgba(255,255,255,0.15)', surface: '#18181b',
    },
    mono: {
        amber: '#e9e9e9', mint: '#b4b4b4', red: '#ffffff', blue: '#7a7a7a',
        ink: '#ffffff', muted: '#9c9c9c', border: 'rgba(255,255,255,0.16)', surface: '#171717',
    },
};

export type D3GraphConfig = {
    secondaryAxis: SecondaryAxisSource;
    secondaryType: SecondaryGraphType;
    colors: ColorOptions;
    historyMapper: (dataPoint: DataPoint) => HistoryDataPoint;
    label: string;
    code: string;
    jp: string;
};

/** The four stacked-volume history panels keep the original d3 engine (mixed strategy C). */
export function createD3Graphs(p: EvaPalette): D3GraphConfig[] {
    const d3color = (hex: string) => color(hex) as RGBColor;
    return [
        {
            code: 'SG-01', jp: '蒸気発生器 1', label: 'STEAM GENERATOR 1 CONTENTS',
            secondaryType: SecondaryGraphType.StackedBar, secondaryAxis: SecondaryAxisSource.None,
            colors: { mainColor: d3color(p.blue), secondaryColor: d3color(p.mint) },
            historyMapper: (d) => ({
                secondsSinceStart: d.timestamp,
                data: d.COOLANT_SEC_0_LIQUID_VOLUME / 1000,
                data2: (d.COOLANT_SEC_0_VOLUME - d.COOLANT_SEC_0_LIQUID_VOLUME) / 1000,
            }),
        },
        {
            code: 'SG-02', jp: '蒸気発生器 2', label: 'STEAM GENERATOR 2 CONTENTS',
            secondaryType: SecondaryGraphType.StackedBar, secondaryAxis: SecondaryAxisSource.None,
            colors: { mainColor: d3color(p.blue), secondaryColor: d3color(p.mint) },
            historyMapper: (d) => ({
                secondsSinceStart: d.timestamp,
                data: d.COOLANT_SEC_1_LIQUID_VOLUME / 1000,
                data2: (d.COOLANT_SEC_1_VOLUME - d.COOLANT_SEC_1_LIQUID_VOLUME) / 1000,
            }),
        },
        {
            code: 'SG-03', jp: '蒸気発生器 3', label: 'STEAM GENERATOR 3 CONTENTS',
            secondaryType: SecondaryGraphType.StackedBar, secondaryAxis: SecondaryAxisSource.None,
            colors: { mainColor: d3color(p.blue), secondaryColor: d3color(p.mint) },
            historyMapper: (d) => ({
                secondsSinceStart: d.timestamp,
                data: d.COOLANT_SEC_2_LIQUID_VOLUME / 1000,
                data2: (d.COOLANT_SEC_2_VOLUME - d.COOLANT_SEC_2_LIQUID_VOLUME) / 1000,
            }),
        },
        {
            code: 'CND-01', jp: '復水器', label: 'CONDENSER + RETENTION TANK',
            secondaryType: SecondaryGraphType.StackedBar, secondaryAxis: SecondaryAxisSource.None,
            colors: { mainColor: d3color(p.blue), secondaryColor: d3color(p.mint), tertiaryColor: d3color(p.amber) },
            historyMapper: (d) => ({
                secondsSinceStart: d.timestamp,
                data: d.CONDENSER_VOLUME / 1000,
                data2: d.CONDENSER_VAPOR_VOLUME / 1000,
                data3: d.VACUUM_RETENTION_TANK_VOLUME / 1000,
            }),
        },
    ];
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** History samples -> labelled rows for the EVA charts (game clock when available). */
export function toAreaData(history: DataPoint[]) {
    return history.map((d, i) => ({
        label: d.TIME || `T-${String(history.length - 1 - i).padStart(3, '0')}`,
        temp: d.CORE_TEMP,
        criticality: d.CORE_STATE_CRITICALITY,
        iodine: d.CORE_IODINE_CUMULATIVE,
        xenon: d.CORE_XENON_CUMULATIVE,
    }));
}
