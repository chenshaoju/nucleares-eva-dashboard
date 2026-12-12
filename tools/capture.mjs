// Capture a screenshot at an exact viewport with a real (non-virtual) wait,
// so a live webserver has time to accumulate real samples.
// usage: node tools/capture.mjs <url> <out.png> [waitMs] [width] [height]
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const [url = "http://127.0.0.1:8931/", out = "capture.png", waitMs = "60000", width = "1280", height = "1024"] = process.argv.slice(2);
const port = 9333 + Math.floor(Math.random() * 200);
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const profile = `D:/TEMP/edge-cdp-${port}`;

const child = spawn(edge, [
  "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run",
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function wsUrl() {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error("devtools endpoint not ready");
}

const ws = new WebSocket(await wsUrl());
let seq = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
};
const send = (method, params = {}) => new Promise((resolve) => {
  const id = ++seq;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
await new Promise((r) => (ws.onopen = r));

await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width: Number(width), height: Number(height), deviceScaleFactor: 1, mobile: false,
});
await send("Page.navigate", { url });
await sleep(Number(waitMs));

const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(out, Buffer.from(shot.result.data, "base64"));
console.log(`captured ${width}x${height} -> ${out}`);
ws.close();
child.kill();
