/**
 * Pure chart-domain helpers shared by the EVA chart patches. Kept outside the
 * React component so they can be unit-tested without a DOM.
 */

export const niceMax = (v: number) => {
    if (v <= 0) return 1;
    const e = Math.pow(10, Math.floor(Math.log10(v)));
    const f = v / e;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
};

/** A padded min..max domain over the visible values (the d3 `extent` idea). */
export function autoDomain(values: number[]): { min: number; max: number } {
    let lo = Infinity, hi = -Infinity;
    for (const v of values) {
        if (!Number.isFinite(v)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
    }
    if (!Number.isFinite(lo)) return { min: 0, max: 1 };
    const span = hi - lo;
    const pad = span > 1e-9 ? span * 0.12 : Math.max(Math.abs(hi) * 0.05, 1e-3);
    return { min: lo - pad, max: hi + pad };
}

/** Enough decimals that five auto-scaled tick labels don't all read the same. */
export function adaptiveFormatY(values: number[]): (v: number) => string {
    let lo = Infinity, hi = -Infinity;
    for (const v of values) {
        if (!Number.isFinite(v)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
    }
    const span = Number.isFinite(lo) ? hi - lo : 0;
    const d = span <= 1e-9 ? 3
        : span >= 1000 ? 0
        : span >= 100 ? 1
        : span >= 1 ? 2
        : span >= 0.01 ? 3
        : span >= 0.001 ? 4
        : 5;
    return (v: number) => v.toFixed(d);
}
