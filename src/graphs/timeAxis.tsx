import {useMemo} from "react";
import {scaleTime} from "d3";

function formatMinutesSeconds(date:Date) {
    const m = String(date.getMinutes()).padStart(2, '0');
    const s = String(date.getSeconds()).padStart(2, '0');
    return `${m}:${s}`;
}

/** Sample feeds can span hours (600 sim-minutes); switch to HH:MM so the
    ticks stay legible instead of repeating 00:00 at every hour boundary. */
function formatTick(date: Date, spanSeconds: number) {
    if (spanSeconds > 3600) {
        return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    }
    return formatMinutesSeconds(date);
}

function roundDateToNearestSecond(date:Date) {
    const ms = date.getMilliseconds();
    const rounded = new Date(date.getTime());
    rounded.setMilliseconds(0);
    if (ms >= 500) {
        rounded.setSeconds(rounded.getSeconds() + 1);
    }
    return rounded;
}
export default function TimeAxis(props: { width: number, height: number, domain: Date[], range: number[], y:number }) {
    const domainString = props.domain.map(formatMinutesSeconds).join("-");
    const rangeString = props.range.join("-");
    const spanSeconds = Math.abs(props.domain[1].getTime() - props.domain[0].getTime()) / 1000;
    const ticks = useMemo(() => {
        const xScale = scaleTime()
            .domain(props.domain)
            .range(props.range)
        const maxTicks = Math.min(10, Math.floor(Math.abs(props.range[0] - props.range[1]) / 60));
        const ticks = xScale.ticks(maxTicks).map(roundDateToNearestSecond);
        return Array.from(new Set(ticks))
            .map(value => ({
                value,
                xOffset: xScale(value)
            }))
    }, [
        domainString, rangeString
    ])
    return <svg y={props.y}>
        <path d={[
            "M", props.range[0], 6,
            "v", -6,
            "H", props.range[1],
            "v", 6,
        ].join(" ")}
              fill="none"
              stroke="var(--eu-muted)"
        />
        {ticks.map(({ value, xOffset }, i) => (
            <g
                key={i}
                transform={`translate(${xOffset}, 0)`}
            >
                <line
                    y2="6"
                    stroke="var(--eu-muted)"
                />
                <text
                    style={{
                        fill: "var(--eu-muted)",
                        fontSize: "11px",
                        fontFamily: "var(--eva-mono), monospace",
                        textAnchor: "middle",
                        transform: "translateY(20px)"
                    }}>
                    { formatTick(value, spanSeconds) }
                </text>
            </g>
        ))}
    </svg>
}
