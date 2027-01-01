import { describe, expect, it } from "vitest";
import {
    CONDENSER_CAPACITY, CORE_TEMP_LIMIT, CORE_TEMP_WARN, RETENTION_TANK_CAPACITY, SG_CAPACITY,
    condenserStatus, coreTempStatus, criticalityStatus, fillPct, generatorStatus, isGeneratorConnected,
    deliveredPowerMW, pressurizerStatus, retentionStatus, sgStatus, vacuumStatus, worstStatus,
} from "@/lib/status";

describe("core temperature status", () => {
    it("does not flag a cold shutdown as CAUTION", () => {
        expect(coreTempStatus(18.7)).toBe("mint");
        expect(coreTempStatus(0)).toBe("mint");
        expect(coreTempStatus(295)).toBe("mint");
    });

    it("warns above 330 and alarms above 340", () => {
        expect(coreTempStatus(CORE_TEMP_WARN)).toBe("mint");
        expect(coreTempStatus(CORE_TEMP_WARN + 0.1)).toBe("blue");
        expect(coreTempStatus(CORE_TEMP_LIMIT + 0.1)).toBe("emergency");
    });
});

describe("vessel status thresholds", () => {
    it("steam generator normal band 50-70%", () => {
        expect(sgStatus(SG_CAPACITY * 0.35)).toBe("emergency");
        expect(sgStatus(SG_CAPACITY * 0.45)).toBe("blue");
        expect(sgStatus(SG_CAPACITY * 0.49)).toBe("blue");
        expect(sgStatus(SG_CAPACITY * 0.6)).toBe("mint");
        expect(sgStatus(SG_CAPACITY * 0.75)).toBe("blue");
    });

    it("condenser and retention tank bands", () => {
        expect(condenserStatus(CONDENSER_CAPACITY * 0.29)).toBe("emergency");
        expect(condenserStatus(CONDENSER_CAPACITY * 0.5)).toBe("mint");
        expect(condenserStatus(CONDENSER_CAPACITY * 0.8)).toBe("emergency");
        expect(retentionStatus(RETENTION_TANK_CAPACITY * 0.1)).toBe("emergency");
        expect(retentionStatus(RETENTION_TANK_CAPACITY * 0.5)).toBe("mint");
        expect(retentionStatus(RETENTION_TANK_CAPACITY * 0.9)).toBe("emergency");
    });

    it("vacuum below 80% is a fault", () => {
        expect(vacuumStatus(0.99)).toBe("mint");
        expect(vacuumStatus(0.6)).toBe("blue");
        expect(vacuumStatus(0.2)).toBe("emergency");
    });

    it("fillPct clamps and never returns NaN for finite values", () => {
        expect(fillPct(0, SG_CAPACITY)).toBe(0);
        expect(fillPct(SG_CAPACITY, SG_CAPACITY)).toBe(100);
        expect(fillPct(-1, SG_CAPACITY)).toBe(0);
    });
});

describe("reactivity and generator semantics", () => {
    it("REACTIVITY is STANDBY before critical mass", () => {
        expect(criticalityStatus(-5, false)).toBe("muted");
        expect(criticalityStatus(0, true)).toBe("mint");
        expect(criticalityStatus(2.1, true)).toBe("blue");
        expect(criticalityStatus(4.6, true)).toBe("emergency");
    });

    it("BREAKER true means open/not connected and does not look NOMINAL", () => {
        expect(isGeneratorConnected(false)).toBe(true);
        expect(isGeneratorConnected(true)).toBe(false);
        expect(generatorStatus(250000, false)).toBe("mint");
        expect(generatorStatus(0, false)).toBe("muted");
        expect(generatorStatus(250000, true)).toBe("blue");
        expect(generatorStatus(0, true)).toBe("muted");
        // legacy points without breaker data still classify by output
        expect(generatorStatus(0, undefined)).toBe("muted");
    });

    it("worstStatus aggregates the most severe row", () => {
        expect(worstStatus(["mint", "blue", "muted"])).toBe("blue");
        expect(worstStatus(["mint", "emergency", "blue"])).toBe("emergency");
        expect(worstStatus([])).toBe("muted");
    });

    it("pressurizer pressure bands and cold standby", () => {
        expect(pressurizerStatus(160.6, 300)).toBe("mint");
        expect(pressurizerStatus(150, 300)).toBe("mint");
        expect(pressurizerStatus(149.9, 300)).toBe("blue");
        expect(pressurizerStatus(180.1, 300)).toBe("blue");
        expect(pressurizerStatus(99.9, 300)).toBe("emergency");
        expect(pressurizerStatus(192.1, 300)).toBe("emergency");
        // A cold, unpressurized plant is STANDBY rather than an emergency.
        expect(pressurizerStatus(1, 20)).toBe("muted");
        // Hot but unpressurized is a real fault.
        expect(pressurizerStatus(1, 300)).toBe("emergency");
        expect(pressurizerStatus(NaN, 300)).toBe("muted");
    });

    it("grid delivery subtracts resistor-bank absorption", () => {
        expect(deliveredPowerMW(475.8, 93.05)).toBeCloseTo(382.75);
        expect(deliveredPowerMW(475.8, 0)).toBeCloseTo(475.8);
        expect(deliveredPowerMW(100, 150)).toBe(0);
    });
});
