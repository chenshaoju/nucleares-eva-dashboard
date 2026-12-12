import { color, type RGBColor } from "d3";
import { ColorOptions, HistoryDataPoint, SecondaryAxisSource, SecondaryGraphType } from "@/graphs/barGraph";
import type { EvaTheme } from "@/components/evangelion/theme";

/** One snapshot from the Nucleares Status tablet webserver. Field names are the game's own. */
export type DataPoint = {
    timestamp: number;
    CONDENSER_VOLUME: number;
    CONDENSER_VAPOR_VOLUME: number;
    /** 0..1; 1 = full vacuum held. The in-game VACUUM gauge reads this * 100. */
    CONDENSER_VACUUM: number;
    COOLANT_SEC_0_LIQUID_VOLUME: number;
    COOLANT_SEC_0_VOLUME: number;
    COOLANT_SEC_1_LIQUID_VOLUME: number;
    COOLANT_SEC_1_VOLUME: number;
    COOLANT_SEC_2_LIQUID_VOLUME: number;
    COOLANT_SEC_2_VOLUME: number;
    VACUUM_RETENTION_TANK_VOLUME: number;
    CORE_TEMP: number;
    /** True once the fuel has reached critical mass; CORE_STATE_CRITICALITY is -5 before that. */
    CORE_CRITICAL_MASS_REACHED: boolean;
    CORE_STATE_CRITICALITY: number;
    CORE_XENON_CUMULATIVE: number;
    CORE_IODINE_CUMULATIVE: number;
    GENERATOR_0_KW: number;
    GENERATOR_1_KW: number;
    GENERATOR_2_KW: number;
    POWER_DEMAND_MW: number;
};

/** Unchanged from the upstream dashboard. */
export const ENDPOINT = 'http://localhost:8785/?variable=WEBSERVER_BATCH_GET&value=*condenser_*,*coolant_sec*,VACUUM*,*core*,*time*,POWER_*,GENERATOR_*_KW';
export const HISTORY_LIMIT = 600;

/** Unchanged semantics: dedupe by TIME_STAMP, keep the last 600 samples. */
export function combineHistory(param: DataPoint) {
    return (history: DataPoint[]) => {
        if (history.length !== 0 && history[history.length - 1].timestamp === param.timestamp) {
            return history;
        }
        return [...history, param].slice(-HISTORY_LIMIT);
    };
}

export function parseSnapshot(values: Record<string, number>): DataPoint {
    return {
        timestamp: values.TIME_STAMP,
        CONDENSER_VOLUME: values.CONDENSER_VOLUME,
        CONDENSER_VAPOR_VOLUME: values.CONDENSER_VAPOR_VOLUME,
        CONDENSER_VACUUM: values.CONDENSER_VACUUM ?? 0,
        COOLANT_SEC_0_LIQUID_VOLUME: values.COOLANT_SEC_0_LIQUID_VOLUME,
        COOLANT_SEC_0_VOLUME: values.COOLANT_SEC_0_VOLUME,
        COOLANT_SEC_1_LIQUID_VOLUME: values.COOLANT_SEC_1_LIQUID_VOLUME,
        COOLANT_SEC_1_VOLUME: values.COOLANT_SEC_1_VOLUME,
        COOLANT_SEC_2_LIQUID_VOLUME: values.COOLANT_SEC_2_LIQUID_VOLUME,
        COOLANT_SEC_2_VOLUME: values.COOLANT_SEC_2_VOLUME,
        VACUUM_RETENTION_TANK_VOLUME: values.VACUUM_RETENTION_TANK_VOLUME,
        CORE_TEMP: values.CORE_TEMP,
        CORE_CRITICAL_MASS_REACHED: Boolean(values.CORE_CRITICAL_MASS_REACHED),
        CORE_STATE_CRITICALITY: values.CORE_STATE_CRITICALITY,
        CORE_XENON_CUMULATIVE: values.CORE_XENON_CUMULATIVE,
        CORE_IODINE_CUMULATIVE: values.CORE_IODINE_CUMULATIVE,
        GENERATOR_0_KW: values.GENERATOR_0_KW,
        GENERATOR_1_KW: values.GENERATOR_1_KW,
        GENERATOR_2_KW: values.GENERATOR_2_KW,
        POWER_DEMAND_MW: values.POWER_DEMAND_MW,
    };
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

/** 600 history samples -> a labelled x field for the EVA chart components. */
export function toAreaData(history: DataPoint[]) {
    return history.map((d, i) => ({
        label: `T-${String(history.length - 1 - i).padStart(3, '0')}`,
        temp: d.CORE_TEMP,
        criticality: d.CORE_STATE_CRITICALITY,
        iodine: d.CORE_IODINE_CUMULATIVE,
        xenon: d.CORE_XENON_CUMULATIVE,
    }));
}
