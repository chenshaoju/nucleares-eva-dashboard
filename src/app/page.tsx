'use client';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {EvaShell} from "@/components/evangelion/shell";
import {EVA_THEMES, type EvaTheme} from "@/components/evangelion/theme";
import {EvaAreaChart} from "@/components/evangelion/area-chart";
import {EvaLineChart} from "@/components/evangelion/line-chart";
import {EvaHexField} from "@/components/evangelion/hex-field";
import {EvaMeter} from "@/components/evangelion/meter";
import {EvaLevelBars} from "@/components/evangelion/level-bars";
import {EvaStatTile, type EvaStatTone} from "@/components/evangelion/sync/stat-tile";
import {EvaStatusPlate, type EvaStatusTone} from "@/components/evangelion/sync/status-plate";
import {EvaSevenSegText} from "@/components/evangelion/seven-seg";
import {playSfx, setSfxEnabled} from "@/components/evangelion/sfx";
import {BarGraph} from "@/graphs/barGraph";
import useLocalStorageState from "@/app/useLocalStorageState";
import {
    clamp, combineHistory, createD3Graphs, ENDPOINT, EVA_PALETTE, parseSnapshot,
    toAreaData, type DataPoint,
} from "@/lib/telemetry";
import {DEMO_HISTORY, demoPointAt, DEMO_STEP_SECONDS} from "@/demo/sampleHistory";
import "./eva-dashboard.css";

const RANGES = [
    {label: '600', points: 600},
    {label: '180', points: 180},
    {label: '60', points: 60},
];

type RowStatus = 'mint' | 'emergency' | 'blue' | 'muted';
type SectorRow = {code: string; sector: string; value: string; status: RowStatus};

// Vessel capacities (L) as used by the game / auto_nuke's Vessels module.
const SG_CAPACITY = 60_000;
const CONDENSER_CAPACITY = 360_000;
const RETENTION_TANK_CAPACITY = 2_000;
const fillPct = (volume: number, capacity: number) => clamp((volume / capacity) * 100, 0, 100);
const vacuumPct = (vacuum: number) => clamp(vacuum * 100, 0, 100);
/** Steam generator: 50–70% is the normal band, 65% is the fill target. */
const sgStatus = (volume: number): RowStatus =>
    volume < SG_CAPACITY * 0.4 ? 'emergency'
    : volume < SG_CAPACITY * 0.5 || volume > SG_CAPACITY * 0.7 ? 'blue'
    : 'mint';
const condenserStatus = (volume: number): RowStatus =>
    volume < CONDENSER_CAPACITY * 0.3 || volume > CONDENSER_CAPACITY * 0.75 ? 'emergency'
    : volume < CONDENSER_CAPACITY * 0.35 || volume > CONDENSER_CAPACITY * 0.65 ? 'blue'
    : 'mint';
/** Vacuum retention tank is held around 50% (auto_nuke target_fill_ratio 0.5). */
const retentionStatus = (volume: number): RowStatus =>
    volume < RETENTION_TANK_CAPACITY * 0.15 || volume > RETENTION_TANK_CAPACITY * 0.85 ? 'emergency'
    : volume < RETENTION_TANK_CAPACITY * 0.3 || volume > RETENTION_TANK_CAPACITY * 0.7 ? 'blue'
    : 'mint';
/** Condenser vacuum: 100% is a healthy vacuum, 0% means vacuum lost. */
const vacuumStatus = (vacuum: number): RowStatus =>
    vacuum < 0.5 ? 'emergency' : vacuum < 0.8 ? 'blue' : 'mint';
/**
 * The game's REACTIVITY gauge and its API variable CORE_STATE_CRITICALITY are
 * the same reading. Internally the game computes it as a 20-sample average of
 * core-temperature change clamped to ±5 (auto_nuke, CMotorReactor.cs:3933);
 * panel text follows the game's name, the tooltip/caption keeps the ±5 note.
 */
const criticalityStatus = (v: number, criticalMassReached: boolean): RowStatus =>
    !criticalMassReached ? 'muted'
    : Math.abs(v) >= 4.5 ? 'emergency'
    : Math.abs(v) >= 2 ? 'blue'
    : 'mint';

function panelHead(code: string, title: string, jp: string) {
    return (
        <div className="nerv-panel-head">
            <span className="nerv-panel-code">{code}</span>
            <span className="nerv-panel-title">{title}</span>
            <span className="nerv-panel-jp">{jp}</span>
        </div>
    );
}

function buildSectorRows(d: DataPoint | null): SectorRow[] {
    if (!d) return [];
    const ok: RowStatus = 'mint';
    const caution = (v: number, lo: number, hi: number): RowStatus =>
        v > hi ? 'emergency' : v < lo ? 'blue' : ok;
    const kL = (v: number) => `${(v / 1000).toFixed(1)} kL`;
    return [
        {code: 'CORE-01', sector: 'REACTOR CORE', value: `${d.CORE_TEMP.toFixed(1)} °C`, status: caution(d.CORE_TEMP, 275, 330)},
        {code: 'CORE-02', sector: 'REACTIVITY', value: d.CORE_STATE_CRITICALITY.toFixed(3), status: criticalityStatus(d.CORE_STATE_CRITICALITY, d.CORE_CRITICAL_MASS_REACHED)},
        {code: 'CORE-03', sector: 'IODINE / XENON', value: `${d.CORE_IODINE_CUMULATIVE.toFixed(0)} / ${d.CORE_XENON_CUMULATIVE.toFixed(0)}`, status: ok},
        {code: 'SG-01', sector: 'STEAM GEN 1', value: `${kL(d.COOLANT_SEC_0_LIQUID_VOLUME)} · ${fillPct(d.COOLANT_SEC_0_LIQUID_VOLUME, SG_CAPACITY).toFixed(0)}%`, status: sgStatus(d.COOLANT_SEC_0_LIQUID_VOLUME)},
        {code: 'SG-02', sector: 'STEAM GEN 2', value: `${kL(d.COOLANT_SEC_1_LIQUID_VOLUME)} · ${fillPct(d.COOLANT_SEC_1_LIQUID_VOLUME, SG_CAPACITY).toFixed(0)}%`, status: sgStatus(d.COOLANT_SEC_1_LIQUID_VOLUME)},
        {code: 'SG-03', sector: 'STEAM GEN 3', value: `${kL(d.COOLANT_SEC_2_LIQUID_VOLUME)} · ${fillPct(d.COOLANT_SEC_2_LIQUID_VOLUME, SG_CAPACITY).toFixed(0)}%`, status: sgStatus(d.COOLANT_SEC_2_LIQUID_VOLUME)},
        {code: 'CND-01', sector: 'CONDENSER', value: `${kL(d.CONDENSER_VOLUME)} · ${fillPct(d.CONDENSER_VOLUME, CONDENSER_CAPACITY).toFixed(0)}%`, status: condenserStatus(d.CONDENSER_VOLUME)},
        {code: 'CND-02', sector: 'COND VACUUM', value: `${vacuumPct(d.CONDENSER_VACUUM).toFixed(0)}%`, status: vacuumStatus(d.CONDENSER_VACUUM)},
        {code: 'VAC-01', sector: 'RETENTION TANK', value: `${kL(d.VACUUM_RETENTION_TANK_VOLUME)} · ${fillPct(d.VACUUM_RETENTION_TANK_VOLUME, RETENTION_TANK_CAPACITY).toFixed(0)}%`, status: retentionStatus(d.VACUUM_RETENTION_TANK_VOLUME)},
        {code: 'GEN-01', sector: 'TURBO GEN 1', value: `${(d.GENERATOR_0_KW / 1000).toFixed(0)} MW`, status: ok},
        {code: 'GEN-02', sector: 'TURBO GEN 2', value: `${(d.GENERATOR_1_KW / 1000).toFixed(0)} MW`, status: ok},
        {code: 'GEN-03', sector: 'TURBO GEN 3', value: `${(d.GENERATOR_2_KW / 1000).toFixed(0)} MW`, status: ok},
        {code: 'GRID-00', sector: 'POWER DEMAND', value: `${d.POWER_DEMAND_MW.toFixed(0)} MW`, status: ok},
    ];
}

const HistoryGraph: React.FC = () => {
    // Live history keeps the upstream key 'history'; demo history is isolated.
    const [liveHistory, setLiveHistory] = useLocalStorageState<DataPoint[]>('history', []);
    const [demoHistory, setDemoHistory] = useLocalStorageState<DataPoint[]>('history-demo', DEMO_HISTORY);
    const [theme, setTheme] = useLocalStorageState<EvaTheme>('eva-theme', 'original');
    const [connected, setConnected] = useState<boolean>(false);
    const [demoForced, setDemoForced] = useState<boolean>(false);
    const [liveClock, setLiveClock] = useState<{time: string; day: number}>({time: '--:--', day: 0});
    const demoCursor = useRef<number>(DEMO_HISTORY.length);
    const demoActive = demoForced || !connected;

    // ?demo=1 forces the sample feed even when the webserver is up.
    useEffect(() => {
        if (new URLSearchParams(window.location.search).get('demo') === '1') setDemoForced(true);
        setSfxEnabled(true);
    }, []);

    // Unchanged upstream behaviour: poll the Status tablet webserver once a second.
    useEffect(() => {
        let lastTimestamp = 0;
        const fetchData = async () => {
            try {
                const res = await fetch(ENDPOINT);
                if (!res.ok) {
                    setConnected(false);
                } else {
                    const data = await res.json();
                    setConnected(true);
                    setLiveClock({
                        time: String(data.values.TIME ?? '--:--'),
                        day: Number(data.values.TIME_DAY ?? 0),
                    });
                    if (data.values.TIME_STAMP != lastTimestamp) {
                        const point = parseSnapshot(data.values);
                        setLiveHistory(prev => {
                            const last = prev.length ? prev[prev.length - 1].timestamp : 0;
                            // A save load / new game rewinds the in-game clock. Start a fresh
                            // window instead of mixing the old game into the 600-point range,
                            // which would flatten the iodine/xenon auto-scale.
                            if (last > 0 && point.timestamp + 5 < last) return [point];
                            return combineHistory(point)(prev);
                        });
                        lastTimestamp = data.values.TIME_STAMP;
                    }
                }
            } catch {
                setConnected(false);
            }
        };
        fetchData();
        const interval = setInterval(fetchData, 1000);
        return () => clearInterval(interval);
    }, [setLiveHistory]);

    // Demo feed keeps the same 600-point window and 1-second cadence.
    useEffect(() => {
        if (!demoActive) return;
        const interval = setInterval(() => {
            const i = demoCursor.current++;
            setDemoHistory(prev => {
                const lastTs = prev.length
                    ? prev[prev.length - 1].timestamp
                    : DEMO_HISTORY[DEMO_HISTORY.length - 1].timestamp;
                return combineHistory(demoPointAt(i, lastTs + DEMO_STEP_SECONDS))(prev);
            });
        }, 1000);
        return () => clearInterval(interval);
    }, [demoActive, setDemoHistory]);

    const cycleTheme = useCallback(() => {
        playSfx('select');
        setTheme(prev => {
            const i = EVA_THEMES.findIndex(t => t.id === prev);
            return EVA_THEMES[(i + 1) % EVA_THEMES.length].id;
        });
    }, [setTheme]);

    const toggleDemo = useCallback(() => {
        playSfx('confirm');
        setDemoForced(prev => !prev);
    }, []);

    // F11 fullscreen, exactly as upstream (preload whitelists toggle-fullscreen).
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "F11") {
                // @ts-ignore
                if (window?.electron) {
                    e.preventDefault();
                }
                // @ts-ignore
                window?.electron?.ipcRenderer?.send?.("toggle-fullscreen");
            } else if (e.key === 't' || e.key === 'T') {
                cycleTheme();
            } else if (e.key === 'd' || e.key === 'D') {
                toggleDemo();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [cycleTheme, toggleDemo]);

    const clearHistory = useCallback(() => {
        playSfx('cut');
        if (demoActive) {
            demoCursor.current = DEMO_HISTORY.length;
            setDemoHistory(DEMO_HISTORY);
        } else {
            setLiveHistory([]);
        }
    }, [demoActive, setDemoHistory, setLiveHistory]);

    const activeTheme: EvaTheme = EVA_THEMES.some(t => t.id === theme) ? theme : 'original';
    const history = demoActive ? demoHistory : liveHistory;
    const current: DataPoint | null = history.length ? history[history.length - 1] : null;
    const palette = EVA_PALETTE[activeTheme];
    const d3Graphs = useMemo(() => createD3Graphs(palette), [palette]);
    const areaData = useMemo(() => toAreaData(history), [history]);
    const rows = useMemo(() => buildSectorRows(current), [current]);
    // Demo samples advance one in-game minute each; the live feed supplies TIME/TIME_DAY directly.
    const gameClock = useMemo(() => {
        if (!demoActive || !current) return liveClock;
        const minutes = Math.round((current.timestamp - DEMO_HISTORY[0].timestamp) / 60);
        const total = 19 * 60 + 44 + minutes;
        return {
            time: `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`,
            day: 1166 + Math.floor(total / 1440),
        };
    }, [demoActive, current, liveClock]);

    const coreTemp = current?.CORE_TEMP ?? 0;
    const criticality = current?.CORE_STATE_CRITICALITY ?? 0;
    const genMW = current ? (current.GENERATOR_0_KW + current.GENERATOR_1_KW + current.GENERATOR_2_KW) / 1000 : 0;
    const demandMW = current?.POWER_DEMAND_MW ?? 0;
    const syncRatio = demandMW > 0 ? clamp((genMW / demandMW) * 100, 0, 120) : 0;
    const breach = coreTemp > 330;
    // Keep the A.T. field legible when cold (previously it bottomed out at 8%);
    // sqrt lifts the low end while still leaving headroom for a hot core.
    const intensity = clamp(60 + 40 * Math.sqrt(Math.max(0, coreTemp) / 340), 60, 100);

    const feedTone: EvaStatusTone = demoActive ? (connected ? 'warn' : 'alert') : 'ok';
    const feedLabel = demoActive ? (connected ? 'DEMO FEED' : 'LINK LOST') : 'LIVE FEED';
    const readTone: EvaStatTone = breach ? 'alert' : syncRatio < 90 ? 'warn' : 'ok';

    return (
        <EvaShell theme={activeTheme} className="nerv-shell">
            {/* ------------------------------------------------ top bar ---- */}
            <div className="nerv-topbar">
                <div className="nerv-brand">
                    <span className="nerv-brand-mark">NERV</span>
                    <span className="nerv-brand-title">NUCLEARES / REACTOR STATUS BOARD</span>
                    <span className="nerv-brand-jp">原子炉状態監視盤</span>
                </div>
                <div className="nerv-topbar-spacer"/>
                <EvaStatusPlate tone={feedTone} label={feedLabel} labelJp={demoActive ? '模擬入力' : '実データ'}/>
                <div className="nerv-clock-wrap">
                    <div className="nerv-clock">
                        <EvaSevenSegText text={gameClock.time}/>
                    </div>
                    <div className="nerv-clock-meta">DAY {gameClock.day} · SIM TIME</div>
                </div>
                <div className="nerv-keys">F11 FULLSCREEN{'\n'}T THEME · D DEMO</div>
            </div>

            <div className="nerv-body">
                {/* ------------------------------------------- left column ---- */}
                <div className="nerv-col nerv-left">
                    <div className="nerv-panel nerv-atf-holder">
                        {panelHead('AT-01', 'A.T. FIELD MONITOR', '絶対領域')}
                        <div className="nerv-panel-body">
                            <EvaHexField
                                className="nerv-atf"
                                mode={breach ? 'breach' : 'operation'}
                                intensity={intensity}
                                label
                                eyebrow="REACTOR CORE"
                                title={breach ? 'FIELD BREACH' : current?.CORE_CRITICAL_MASS_REACHED ? 'FIELD ACTIVE' : 'FIELD STANDBY'}
                                subtitle={`CORE TEMP ${coreTemp.toFixed(1)} °C · ${current?.CORE_CRITICAL_MASS_REACHED ? 'CRITICAL MASS' : 'STANDBY'}`}
                                nameplate="A.T."
                                tags={[{code: '01', label: 'CORE'}, {code: '02', label: 'SHIELD'}]}
                                alarm={breach ? {line: 'TEMP LIMIT', word: 'BREACH'} : null}
                                interactive={false}
                                ariaLabel="A.T. field monitor driven by core temperature"
                            />
                        </div>
                    </div>

                    <div className="nerv-left-bottom">
                        <div className="nerv-panel nerv-levels-panel">
                            {panelHead('LV-01', 'COOLANT LEVELS', '冷却材水位')}
                            <div className="nerv-panel-body">
                                <EvaLevelBars
                                label="VESSEL FILL / VACUUM %"
                                thresholdLabel="MIN 50/35/80"
                                max={100} segments={10}
                                aria-label="Vessel fill percentages; minimums: steam generators 50, condenser 35, condenser vacuum 80"
                                columns={[
                                    {key: 'sg1', label: 'SG-1', value: fillPct(current?.COOLANT_SEC_0_LIQUID_VOLUME ?? 0, SG_CAPACITY), threshold: 50},
                                    {key: 'sg2', label: 'SG-2', value: fillPct(current?.COOLANT_SEC_1_LIQUID_VOLUME ?? 0, SG_CAPACITY), threshold: 50},
                                    {key: 'sg3', label: 'SG-3', value: fillPct(current?.COOLANT_SEC_2_LIQUID_VOLUME ?? 0, SG_CAPACITY), threshold: 50},
                                    {key: 'cnd', label: 'COND', value: fillPct(current?.CONDENSER_VOLUME ?? 0, CONDENSER_CAPACITY), threshold: 35},
                                    {key: 'vac', label: 'VAC', value: vacuumPct(current?.CONDENSER_VACUUM ?? 0), threshold: 80},
                                ]}
                                />
                            </div>
                        </div>

                        <div className="nerv-panel nerv-status-panel">
                            {panelHead('ST-00', 'SYSTEM STATE', '系統状態')}
                            <div className="nerv-panel-body">
                                <div className="nerv-status-grid">
                                    <EvaStatusPlate tone={breach ? 'alert' : 'ok'} label={breach ? 'ALERT' : 'NOMINAL'} labelJp={breach ? '警報' : '正常'} live={false}/>
                                    <EvaStatusPlate tone={connected ? 'ok' : 'warn'} label={connected ? 'LINK OK' : 'NO LINK'} labelJp="回線" live={false}/>
                                </div>
                                <div className="nerv-status-note">600 SAMPLE WINDOW · 1s POLL · LOCALSTORAGE PERSISTED</div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* ----------------------------------------- center column ---- */}
                <div className="nerv-col nerv-center">
                    <div className="nerv-chart-slot nerv-chart-big">
                        <EvaLineChart
                            data={areaData} xKey="label" height={230}
                            series={[{key: 'temp', label: 'CORE TEMP °C', tone: 'amber'}]}
                            title="CORE TEMPERATURE" titleJp="炉心温度"
                            description="AUTO-SCALE Y · 600 SAMPLE HISTORY · NUCLEARES STATUS TABLET"
                            status={[
                                {label: 'REACTIVITY', value: criticality.toFixed(3), tone: 'mint'},
                                {label: 'SAMPLES', value: String(history.length), tone: 'amber'},
                            ]}
                            limit={340} alarm={['CORE TEMP HIGH', 'DANGER']}
                            legend ticks={6} autoScale
                        />
                    </div>

                    <div className="nerv-chart-row">
                        <div className="nerv-chart-slot">
                            <EvaAreaChart
                                data={areaData} xKey="label" height={96} ranges={RANGES}
                                series={[{key: 'criticality', label: 'REACTIVITY', tone: 'mint'}]}
                                title="CORE REACTIVITY" titleJp="反応度" axes autoScale
                            />
                        </div>
                        <div className="nerv-chart-slot">
                            <EvaAreaChart
                                data={areaData} xKey="label" height={96} ranges={RANGES}
                                series={[{key: 'iodine', label: 'IODINE', tone: 'amber'}]}
                                title="CORE IODINE" titleJp="ヨウ素濃度" axes autoScale
                            />
                        </div>
                        <div className="nerv-chart-slot">
                            <EvaAreaChart
                                data={areaData} xKey="label" height={96} ranges={RANGES}
                                series={[{key: 'xenon', label: 'XENON', tone: 'blue'}]}
                                title="CORE XENON" titleJp="キセノン濃度" axes autoScale
                            />
                        </div>
                    </div>

                    <div className="nerv-d3-grid">
                        {d3Graphs.map((g, i) => (
                            <div className="nerv-panel nerv-d3-panel" key={g.code}>
                                {panelHead(g.code, g.label, g.jp)}
                                <div className="nerv-panel-body">
                                    {history.length > 1 ? (
                                        <BarGraph
                                            history={history.map(g.historyMapper)}
                                            secondaryGraphType={g.secondaryType}
                                            secondaryAxisSource={g.secondaryAxis}
                                            color={g.colors}
                                            label={g.label}
                                        />
                                    ) : <div className="nerv-status-note">AWAITING TELEMETRY…</div>}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* ------------------------------------------ right column ---- */}
                <div className="nerv-col">
                    <div className="eu-sync nerv-phase">
                        <div className="eu-sync-head">
                            <div className="eu-sync-title">SYNCHRONIZATION <span className="eu-sync-title-jp">同期</span></div>
                            <div className="eu-sync-source">
                                <span>NUCLEARES-01 · PHASE MONITOR</span>
                                <span className="eu-sync-meta">3 GEN · REF GRID DEMAND · LIMIT ±10%</span>
                            </div>
                            <EvaStatusPlate tone={readTone === 'alert' ? 'alert' : readTone === 'warn' ? 'warn' : 'ok'}
                                            label={readTone === 'alert' ? 'OUT OF PHASE' : readTone === 'warn' ? 'PHASE DRIFT' : 'IN PHASE'}
                                            labelJp={readTone === 'ok' ? '同期' : '位相偏差'}/>
                        </div>
                        <div className="eu-sync-readouts nerv-readouts">
                            <EvaStatTile label="CORE TEMP" labelJp="炉心温度" value={coreTemp.toFixed(1)} unit="°C" caption="LIMIT 340 °C" tone={breach ? 'alert' : 'default'}/>
                            <EvaStatTile label="REACTIVITY" labelJp="反応度" value={criticality.toFixed(3)} caption="GAME VALUE · ±5"/>
                            <EvaStatTile label="GEN OUTPUT" labelJp="発電出力" value={genMW.toFixed(0)} unit="MW" caption="3 UNITS ONLINE" tone={readTone}/>
                            <EvaStatTile label="POWER DEMAND" labelJp="電力需要" value={demandMW.toFixed(0)} unit="MW" caption="GRID REFERENCE"/>
                        </div>
                    </div>

                    <div className="nerv-panel nerv-meter-panel">
                        {panelHead('SY-00', 'SYNCHRO RATIO', '同調率')}
                        <div className="nerv-panel-body">
                            <EvaMeter
                                value={syncRatio} min={0} max={120} low={90} high={110} optimum={100}
                                label="GEN OUTPUT / GRID DEMAND" showValue ticks segments={20}
                                formatValue={(v) => `${v.toFixed(1)}%`}
                            />
                            <div className="nerv-meter-caption">3 UNITS ONLINE · LIMIT ±10% · {activeTheme.toUpperCase()} THEME</div>
                        </div>
                    </div>

                    <div className="nerv-panel nerv-table-panel">
                        {panelHead('SEC-00', 'SECTOR TELEMETRY', '機体各部監視')}
                        <div className="nerv-panel-body">
                            <div className="eu-table-wrap nerv-table-wrap">
                                <table className="eu-table nerv-table">
                                    <thead>
                                    <tr><th className="c-code">CODE</th><th className="c-sector">SECTOR</th><th className="c-value">VALUE</th><th className="c-status">STATUS</th></tr>
                                    </thead>
                                    <tbody>
                                    {rows.map(r => (
                                        <tr key={r.code}>
                                            <td className="c-code eu-td-mono">{r.code}</td>
                                            <td className="c-sector">{r.sector}</td>
                                            <td className="c-value eu-td-mono">{r.value}</td>
                                            <td className="c-status">
                                                <span className="nerv-mini-badge" data-variant={r.status}>
                                                    {r.status === 'emergency' ? 'CRITICAL' : r.status === 'blue' ? 'CAUTION' : r.status === 'muted' ? 'STANDBY' : 'NOMINAL'}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>

                    <div className="nerv-panel nerv-alert-panel">
                        {panelHead('AL-00', 'ALERT STATUS PLATE', '警報表示')}
                        <div className="nerv-panel-body">
                            <div className="eu-alert nerv-alert" data-variant={!connected ? 'emergency' : 'nominal'}>
                                <div className="eu-alert-rail"/>
                                <div className="eu-alert-body">
                                    <div className="eu-alert-head">
                                        <span className="eu-alert-jp">非常事態</span>
                                        <span className="eu-alert-title">
                                            {!connected ? 'FAILED TO CONNECT TO THE NUCLEARES WEBSERVER'
                                                : demoForced ? 'DEMO FEED ACTIVE'
                                                : 'WEBSERVER LINK ESTABLISHED'}
                                        </span>
                                    </div>
                                    <p className="eu-alert-desc">
                                        {!connected
                                            ? 'Start the webserver from the Status tablet in game. Showing the bundled sample/demo telemetry feed.'
                                            : demoForced
                                                ? 'Forced sample feed (D or DEMO FEED). The webserver is connected; press D to return to live telemetry.'
                                                : 'Status tablet webserver · localhost:8785 · 1s poll · live telemetry.'}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* -------------------------------------------------- footer ---- */}
            <div className="nerv-footer">
                <span className="nerv-feed">FEED <strong>{demoActive ? 'DEMO / SAMPLE' : 'LIVE'}</strong></span>
                <span>· SAMPLES {history.length}/600</span>
                <span>· T+{current ? current.timestamp : 0}</span>
                <span>· THEME {activeTheme.toUpperCase()}</span>
                <div className="nerv-spacer"/>
                <button className="eu-btn" data-variant={demoForced ? 'primary' : undefined} onClick={toggleDemo}>DEMO FEED</button>
                <button className="eu-btn" onClick={cycleTheme}>THEME</button>
                <button className="eu-btn" onClick={clearHistory}>CLEAR DATA</button>
                <span>· F11 FULLSCREEN</span>
            </div>
        </EvaShell>
    );
};

export default HistoryGraph;
