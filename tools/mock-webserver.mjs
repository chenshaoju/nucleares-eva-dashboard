// Local stand-in for the Nucleares Status tablet webserver (localhost:8785),
// used only to verify that the dashboard's live polling path still works.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const samples = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../src/demo/sample-history.json"), "utf8"));
let i = samples.length - 1;
setInterval(() => { i++; }, 1000);

createServer((req, res) => {
  const base = samples[i % samples.length];
  const values = { ...base, TIME_STAMP: base.timestamp + i - (samples.length - 1), CORE_TEMP: base.CORE_TEMP };
  delete values.timestamp;
  res.writeHead(200, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify({ values }));
}).listen(8785, "127.0.0.1", () => console.log("mock webserver on http://localhost:8785"));
