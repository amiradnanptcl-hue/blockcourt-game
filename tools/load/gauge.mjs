// Runs inside the match server while tools/load.mjs measures it, and says once a second how hard it is working.
import { monitorEventLoopDelay } from "node:perf_hooks";

const waits = monitorEventLoopDelay({ resolution: 2 });
waits.enable();
let spent = process.cpuUsage();
let at = performance.now();
setInterval(() => {
  const now = performance.now();
  const cpu = process.cpuUsage(spent);
  process.send?.({ busy: (cpu.user + cpu.system) / 1000 / (now - at), system: cpu.system / 1000 / (now - at), half: waits.percentile(50) / 1e6, most: waits.percentile(99) / 1e6, worst: waits.max / 1e6, memory: process.memoryUsage().rss / 1e6 });
  waits.reset();
  spent = process.cpuUsage();
  at = now;
}, 1000);
