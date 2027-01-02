import { describe, expect, it } from "vitest";
import { combineHistory, parseSnapshot, sanitizeHistory, type DataPoint } from "@/lib/telemetry";

const rawValues = {
    TIME_STAMP: 1688786,
    CONDENSER_VOLUME: 180000,
    CONDENSER_VAPOR_VOLUME: 0,
    CONDENSER_VACUUM: 0.999,
    COOLANT_SEC_0_LIQUID_VOLUME: 39000,
    COOLANT_SEC_0_VOLUME: 60000,
    COOLANT_SEC_1_LIQUID_VOLUME: 39000,
    COOLANT_SEC_1_VOLUME: 60000,
    COOLANT_SEC_2_LIQUID_VOLUME: 39000,
    COOLANT_SEC_2_VOLUME: 60000,
    VACUUM_RETENTION_TANK_VOLUME: 1000,
    CORE_TEMP: 297.34,
    CORE_CRITICAL_MASS_REACHED: true,
    CORE_STATE_CRITICALITY: 0,
    CORE_XENON_CUMULATIVE: 7.8,
    CORE_IODINE_CUMULATIVE: 4.7,
    GENERATOR_0_KW: 249438,
    GENERATOR_1_KW: 0,
    GENERATOR_2_KW: 249446,
    GENERATOR_0_BREAKER: false,
    GENERATOR_1_BREAKER: true,
    GENERATOR_2_BREAKER: false,
    PRESSURIZER_PRESSURE: 160.6,
    POWER_DEMAND_MW: 459.1,
    RES_EFFECTIVELY_DERIVED_ENERGY_MW: 93.05,
    TIME: "18:26",
    TIME_DAY: 1172,
};

describe("parseSnapshot", () => {
    it("accepts the live payload shape (numbers, booleans, TIME string)", () => {
        const p = parseSnapshot(rawValues);
        expect(p).not.toBeNull();
        expect(p!.timestamp).toBe(1688786);
        expect(p!.TIME).toBe("18:26");
        expect(p!.TIME_DAY).toBe(1172);
        expect(p!.CORE_CRITICAL_MASS_REACHED).toBe(true);
        expect(p!.GENERATOR_1_BREAKER).toBe(true);
        expect(p!.CONDENSER_VACUUM).toBe(0.999);
        expect(p!.PRESSURIZER_PRESSURE).toBe(160.6);
        expect(p!.RES_EFFECTIVELY_DERIVED_ENERGY_MW).toBe(93.05);
    });

    it("returns null instead of letting a missing field crash the page", () => {
        const missing = { ...rawValues } as Record<string, unknown>;
        delete missing.CORE_TEMP;
        expect(parseSnapshot(missing)).toBeNull();
        expect(parseSnapshot(null)).toBeNull();
        expect(parseSnapshot({ ...rawValues, TIME_STAMP: "nope" })).toBeNull();
    });

    it("parses numeric strings and True/False strings", () => {
        const p = parseSnapshot({
            ...rawValues,
            CORE_TEMP: "300,5",
            CORE_CRITICAL_MASS_REACHED: "False",
            CONDENSER_VACUUM: "0,99",
        });
        expect(p).not.toBeNull();
        expect(p!.CORE_TEMP).toBe(300.5);
        expect(p!.CORE_CRITICAL_MASS_REACHED).toBe(false);
        expect(p!.CONDENSER_VACUUM).toBe(0.99);
    });

    it("accepts a short game clock but rejects oversized/unexpected TIME text", () => {
        expect(parseSnapshot({ ...rawValues, TIME: "9:05" })!.TIME).toBe("9:05");
        expect(parseSnapshot({ ...rawValues, TIME: "18:26" })!.TIME).toBe("18:26");
        expect(parseSnapshot({ ...rawValues, TIME: "18:26" + "<".repeat(10000) })!.TIME).toBeUndefined();
        expect(parseSnapshot({ ...rawValues, TIME: "not-a-time" })!.TIME).toBeUndefined();
    });
});

describe("sanitizeHistory", () => {
    it("keeps legacy points that lack the newer optional fields", () => {
        const legacy = { ...(rawValues as Record<string, unknown>) };
        delete legacy.CONDENSER_VACUUM;
        delete legacy.CORE_CRITICAL_MASS_REACHED;
        delete legacy.TIME;
        delete legacy.TIME_DAY;
        delete legacy.GENERATOR_0_BREAKER;
        delete legacy.PRESSURIZER_PRESSURE;
        delete legacy.RES_EFFECTIVELY_DERIVED_ENERGY_MW;
        const stored: Record<string, unknown> = { timestamp: rawValues.TIME_STAMP, ...legacy };
        delete stored.TIME_STAMP;
        const history = sanitizeHistory([stored]);
        expect(history).toHaveLength(1);
        expect(history[0].CONDENSER_VACUUM).toBeUndefined();
        expect(history[0].CORE_CRITICAL_MASS_REACHED).toBeUndefined();
        expect(history[0].PRESSURIZER_PRESSURE).toBeUndefined();
        expect(history[0].RES_EFFECTIVELY_DERIVED_ENERGY_MW).toBeUndefined();
    });

    it("drops corrupt points and non-array input", () => {
        expect(sanitizeHistory("nope")).toEqual([]);
        expect(sanitizeHistory([{ timestamp: 1 }, null, "x"])).toEqual([]);
    });
});

describe("combineHistory", () => {
    const point = (timestamp: number): DataPoint => ({
        timestamp,
        CONDENSER_VOLUME: 1, CONDENSER_VAPOR_VOLUME: 1, COOLANT_SEC_0_LIQUID_VOLUME: 1,
        COOLANT_SEC_0_VOLUME: 1, COOLANT_SEC_1_LIQUID_VOLUME: 1, COOLANT_SEC_1_VOLUME: 1,
        COOLANT_SEC_2_LIQUID_VOLUME: 1, COOLANT_SEC_2_VOLUME: 1, VACUUM_RETENTION_TANK_VOLUME: 1,
        CORE_TEMP: 1, CORE_STATE_CRITICALITY: 0, CORE_XENON_CUMULATIVE: 1,
        CORE_IODINE_CUMULATIVE: 1, GENERATOR_0_KW: 1, GENERATOR_1_KW: 1, GENERATOR_2_KW: 1,
        POWER_DEMAND_MW: 1,
    });

    it("dedupes the same timestamp and caps at 600", () => {
        const h = [point(1)];
        expect(combineHistory(point(1))(h)).toBe(h);
        let history: DataPoint[] = [];
        for (let i = 0; i < 605; i++) history = combineHistory(point(i))(history);
        expect(history).toHaveLength(600);
        expect(history[0].timestamp).toBe(5);
    });
});
