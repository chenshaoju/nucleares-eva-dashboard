# Nucleares EVA Dashboard

A reactor status board for the **Nucleares** nuclear power plant simulator, restyled as a
1990s Evangelion control-room terminal with [EVA-UI](https://www.ff.bio/ui/evangelion).
It reads the game's Status-tablet webserver, draws the last 600 samples of core and secondary
loop telemetry, and ships as a portable Windows `.exe`.

![Nucleares EVA Dashboard at 1920×1080](docs/screenshot-1920.png)

> Fan project, not affiliated with the creators of Nucleares or Evangelion.
> UI built on [EVA-UI](https://www.ff.bio/ui/evangelion) (MIT) and
> [@ui-sdk/react](https://ui-sdk.dev) (Apache-2.0).

---

## Features

- **Live telemetry** — polls `http://localhost:8785` once a second, keeps the last **600 samples**
  (deduplicated by the game's `TIME_STAMP`), and persists them in `localStorage` across restarts.
  Polls have a 1.5 s deadline and a single in-flight request; malformed snapshots are rejected
  instead of crashing the page, and old stored histories are sanitised on load.
- **EVA control room** — `EvaShell` + `EvaHexField` (A.T. FIELD MONITOR), `EvaLineChart` /
  `EvaAreaChart`, `EvaMeter`, `EvaLevelBars`, `EvaStatTile`, `EvaStatusPlate`, `EvaSevenSegText`,
  plus EVA's data table / badge / alert markup. Three themes: `original`, `modern`, `mono`.
- **Honest scaling** — every chart auto-fits the **min…max of the visible range** (600/180/60),
  with adaptive decimal precision; slow drifts around a large offset stay readable.
- **Game-time clock** — the 7-segment display reads the in-game `TIME` / `TIME_DAY`
  (`DAY 1167 · 00:05`), not wall-clock time; the EVA chart x-axis uses the same game clock.
- **Consistent alarms** — SG/vacuum/condenser/temperature rows aggregate into SYSTEM STATE and
  AL-00; generators honour `GENERATOR_n_BREAKER` (true = breaker open/not connected); the top
  alarm is no longer silent while a sector row is CRITICAL.
- **Demo mode** — with no webserver the dashboard falls back to a bundled 600-point sample
  (or press `D` / `?demo=1`), so the UI can be evaluated offline.
- **Single-file Windows build** — electron-forge + electron-builder portable target.

## Quick start (players)

1. Download [`nucleares-dashboard-0.3.2-portable.exe`](https://github.com/chenshaoju/nucleares-eva-dashboard/releases/download/v0.3.2/nucleares-dashboard-0.3.2-portable.exe) from [Releases](https://github.com/chenshaoju/nucleares-eva-dashboard/releases).
2. In Nucleares, open the **Status tablet → webserver** (default `localhost:8785`).
3. Run the exe. It switches to `LIVE FEED` automatically; without the webserver it shows `DEMO FEED`.
4. Press **F11** for fullscreen. Designed for 1080p and larger.

| Key | Action |
|---|---|
| `F11` | toggle fullscreen |
| `T` / **THEME** | cycle `original → modern → mono` |
| `D` / **DEMO FEED** | force the bundled sample feed |
| **CLEAR DATA** | clear the active history |

## What is shown

| Panel | Source | Notes |
|---|---|---|
| CORE TEMPERATURE | `CORE_TEMP` | auto-scaled line, 600-sample history |
| CORE REACTIVITY | `CORE_STATE_CRITICALITY` | game's REACTIVITY gauge; internally a 20-sample ΔT average clamped ±5, `−5` before critical mass |
| CORE IODINE / XENON | `CORE_IODINE_CUMULATIVE`, `CORE_XENON_CUMULATIVE` | auto-scaled inventory trends |
| PRESSURIZER | `PRESSURIZER_PRESSURE` | 160 bar nominal; see below for the warning bands |
| STEAM GENERATORS 1–3 | `COOLANT_SEC_n_LIQUID_VOLUME` / `_VOLUME` | stacked liquid/vapour history, 60 kL capacity |
| CONDENSER + RETENTION TANK | `CONDENSER_VOLUME`, `CONDENSER_VAPOR_VOLUME`, `VACUUM_RETENTION_TANK_VOLUME` | 360 kL / 2 kL capacities |
| VESSEL FILL / VACUUM | SG fill %, condenser fill %, `CONDENSER_VACUUM` | per-column minimums: 50 / 35 / 80 % |
| SECTOR TELEMETRY | 14 rows | per-vessel status, `STANDBY` before critical mass; includes `PZR-01` |
| A.T. FIELD MONITOR | `CORE_TEMP` driven | standby / active / breach |
| SYNCHRO RATIO | (Σ connected `GENERATOR_n_KW` − `RES_EFFECTIVELY_DERIVED_ENERGY_MW`) / `POWER_DEMAND_MW` | grid-delivered power after resistor-bank absorption; `BREAKER=true` means open/not connected |
| Clock | `TIME`, `TIME_DAY` | in-game world time |

History resets automatically when the in-game clock rewinds (new game / save load), so old-run
data cannot flatten the auto-scale. Stored histories are throttled (at most one write every 2 s),
validated, and flushed when the window closes.

## Build from source

Requirements: **Node.js 22.13+** (required by Electron Forge 8), npm, Windows (for the portable exe).

```bash
npm ci
# npm 11 gates install scripts; approve the ones tailwind/forge need:
npm install-scripts approve @tailwindcss/oxide electron-winstaller   # npm 11 only
# Electron 45 fetches its runtime binary on first use; prefetch it with:
node node_modules/electron/install.js

npm run dev      # Next.js dev server at http://localhost:3000
npm run lint
npm run typecheck
npm test         # Vitest unit tests for chart math, telemetry and status rules
npm run build    # static export to out/
npm run make     # portable exe -> out/make/nucleares-dashboard 0.3.2.exe
```

`forge.config.js` has a `generateAssets` hook: `npm run make` builds the Next.js export and copies
`out/` into `src-electron/nextBuild/` before packaging, so a single command produces a working exe.
`tools/gen-sample.mjs` regenerates the demo feed; `tools/mock-webserver.mjs` fakes `localhost:8785`;
`tools/capture.mjs` takes a real-data screenshot at an exact viewport via Edge CDP.

## Project layout

```
src/app/                 page.tsx, layout, globals, eva-dashboard.css
src/app/useLocalStorageState.ts  validated, throttled persistence hook
src/components/evangelion/  EVA-UI sources (shadcn registry copy, MIT)
src/graphs/              upstream d3 stacked-bar engine (restyled)
src/lib/telemetry.ts     endpoint, DataPoint, snapshot/history validation, palettes, graph configs
src/lib/status.ts        vessel/core/generator thresholds and alarm aggregation
src/lib/chart-math.ts    shared auto-domain / tick-precision helpers
src/lib/*.test.ts        Vitest unit tests
src/demo/                600-point sample feed
src-electron/            Electron main + preload (F11 IPC)
tools/                   demo generator, mock webserver, screenshot helper, local portable Forge maker
```

The EVA-UI sources were installed with
`npx shadcn@latest add https://www.ff.bio/r/eva-all.json` and then patched locally:

- `area-chart.tsx` / `line-chart.tsx`: `autoScale` domain (min…max + padding), adaptive tick
  precision, measured plot height, pointer/tooltip fixes, range-switch hover guard, and an
  area fill baseline that works for negative ranges (REACTIVITY is `-5` before critical mass).
- `level-bars.tsx`: per-column `threshold` with a marker per column.
- `seven-seg.tsx`: `EvaSevenSegText` for arbitrary text such as `19:44`.

## Notes & caveats

- `CORE_STATE_CRITICALITY` is the API name, but the game calls it **REACTIVITY**; it is a 20-sample
  average of core-temperature change clamped to ±5, not physics reactivity. `CORE_FACTOR` is the
  game's actual fission rate if you need it.
- `CONDENSER_VACUUM` is 0…1; 100 % means vacuum held, so the VAC bar is red below 80 %.
- `CORE-01` does not alarm on low temperature: 18.7 °C during a cold shutdown is normal. The
  table uses 330 °C as CAUTION and 340 °C as the alarm/limit line.
- Pressurizer pressure (`PZR-01`, bar) uses the manual's 160 bar operating point:
  150–180 bar is NOMINAL; <150 or >180 is CAUTION; <100 or >192 (1.2 × operating pressure, the
  manual's PRV/overpressure reference) is CRITICAL. auto_nuke's target range is 100–190 bar
  (default 180) and it warns when heaters are off below target − 10. A cold plant (<100 °C core)
  below 100 bar shows STANDBY rather than a false alarm. These are the dashboard's UI bands, not
  the game's internal alarm constants.
- `GENERATOR_n_BREAKER` is **true when the breaker is open**, i.e. not connected to the grid
  (confirmed against `auto_nuke`'s `get_is_connected`). Disconnected or idle generators show
  STANDBY in SECTOR TELEMETRY and are excluded from the delivered-power numerator. The UI shows
  connected (breaker closed) and running (output > 1 MW) counts separately.
- `SYNCHRO RATIO` is **delivered power / grid demand**, not gross generator output / demand:
  `RES_EFFECTIVELY_DERIVED_ENERGY_MW` (resistor-bank absorption, MW) is subtracted from connected
  generator output first. The `GEN OUTPUT` tile still shows gross generator output.
- 1080p+ is the design target; smaller windows compress panels.
- History is per-origin `localStorage`; the portable exe and the web build keep separate stores.
- The bundled exe is unsigned, so Windows SmartScreen may show a warning on first launch.
- `npm install` needs network access for the Google Fonts downloaded by `next/font/google` during
  the build; the built exe itself runs offline.
- Dependency baseline: Next 15.5.31 (pinned, with a `postcss` override to ^8.5.35), React/DOM
  19.3.1, Electron 45.8.3, Electron Forge 8.1.2, electron-builder 26.18.0, Vitest 4.1.12 (test
  runner only), with a `tar` override to ^8.2.5. Next 16 is intentionally handled separately.
- Security hardening: Electron ASAR integrity validation and only-load-app-from-ASAR are enabled;
  the game clock from the local API is constrained to `H:MM`/`HH:MM`. The packager uses an explicit
  runtime allow-list, so only `src-electron/`, `package.json`, `LICENSE` and
  `THIRD_PARTY_NOTICES.md` can enter `app.asar`; local `.env*`, docs, dev trees, build output and
  `node_modules` are never packaged.

## How this was built

This project was built in a **DeepSeek Harness** session, pairing **Hy4** and **DeepSeek** models:
Hy4 drove the initial EVA-UI redesign and implementation, and DeepSeek handled the later iteration,
debugging and release work. Design direction and in-game acceptance testing stayed human-driven.

## License & credits

- Original dashboard: [lassombra/nucleares_dashboard](https://github.com/lassombra/nucleares_dashboard), MIT.
- UI: [EVA-UI](https://www.ff.bio/ui/evangelion), MIT; behaviour primitives
  [@ui-sdk/react / @ui-sdk/core](https://ui-sdk.dev), Apache-2.0.
- API semantics cross-checked against [Synthron/auto_nuke](https://github.com/Synthron/auto_nuke)
  and the game's own variable names.
- This fork's changes © 2026 Chen Shaoju, MIT. See [LICENSE](LICENSE).
- Additional dependency notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
