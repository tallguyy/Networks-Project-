import { writeFile } from "node:fs/promises";
import { cpus, platform, release } from "node:os";
import { runScenario, encodeFrame, sendReceipt } from "../test/mohab-harness.mjs";

const cases = ["Plain ASCII chat sample", "مرحبا | \"quotes\" {example}", "First line\n\tSecond line with literal \\n"];
const rows = [];
for (const protocol of ["json", "compact"]) {
  for (const scenario of ["direct", "group"]) {
    await runScenario(async ({ connect }) => {
      const sender = await connect("Adam", protocol);
      const first = await connect("Yassin", protocol);
      const second = await connect("Mohab", protocol);
      if (scenario === "group") {
        sender.send({ type: "group.create", name: "team", members: ["Yassin", "Mohab"] });
        await sender.next("group.created");
      }
      for (let i = 0; i < 15; i++) {
        const text = cases[i % cases.length];
        const id = `sample-${String(i).padStart(2, "0")}`;
        const event = { type: "message", id, recipient: scenario === "group" ? "group:team" : "Yassin", text,
          timestamp: "2026-12-10T12:00:00.000Z" };
        const start = performance.now();
        sender.send(event);
        const recipients = scenario === "group" ? [first, second] : [first];
        const [ack, ...delivery] = await Promise.all([
          sender.next("ack", value => value.id === id),
          ...recipients.map(peer => peer.next("message", value => value.id === id))
        ]);
        await Promise.all(recipients.map(peer => sendReceipt(peer, id)));
        if (i < 3) continue;
        rows.push({ protocol, scenario, sample: i - 2, payload: ["ASCII", "Arabic", "Multiline"][i % 3],
          textBytes: Buffer.byteLength(text), frameBytes: Buffer.byteLength(encodeFrame(event, protocol)),
          ackMs: ack.at - start, deliveryMs: Math.max(...delivery.map(entry => entry.at)) - start });
      }
    });
  }
}
const result = {
  baseline: "b89d4db", node: process.version, os: `${platform()} ${release()}`, cpu: cpus()[0]?.model,
  network: "localhost TCP loopback (0 m); plain WS; one Node process; three client sessions; JSON file persistence; receipt-capable test clients",
  warmupPerCondition: 3, samplesPerCondition: 12, rows
};
const output = process.argv[2] ?? "mohab-metrics.json";
await writeFile(output, JSON.stringify(result, null, 2) + "\n");
console.log(`Wrote ${rows.length} measured samples to ${output}`);
