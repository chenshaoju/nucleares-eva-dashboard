import { describe, expect, it } from "vitest";
import { adaptiveFormatY, autoDomain, niceMax } from "@/lib/chart-math";

describe("chart math", () => {
    it("autoDomain keeps a negative range negative (REACTIVITY before critical mass)", () => {
        const d = autoDomain([-5, -5]);
        expect(d.min).toBeLessThan(-5);
        expect(d.max).toBeGreaterThan(-5);
        expect(d.min).toBeLessThan(d.max);
    });

    it("autoDomain pads a drifting window and handles empty input", () => {
        const d = autoDomain([1000, 1010]);
        expect(d.min).toBeLessThan(1000);
        expect(d.max).toBeGreaterThan(1010);
        expect(autoDomain([])).toEqual({ min: 0, max: 1 });
        expect(autoDomain([NaN, Infinity])).toEqual({ min: 0, max: 1 });
    });

    it("adaptiveFormatY picks enough decimals for tiny spans", () => {
        expect(adaptiveFormatY([4.7301, 4.7302])(4.7301)).toBe("4.73010");
        expect(adaptiveFormatY([1000, 1200])(1100)).toBe("1100.0");
        expect(adaptiveFormatY([-5, -5])(-5)).toBe("-5.000");
    });

    it("niceMax rounds up to a readable Ceiling", () => {
        expect(niceMax(0)).toBe(1);
        expect(niceMax(4.9)).toBe(5);
        expect(niceMax(120)).toBe(200);
    });
});
