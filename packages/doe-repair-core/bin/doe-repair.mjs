#!/usr/bin/env node
// Zero-dependency CLI for doe-repair-core: plan, diagnose, repair, seal, audit.

import { readFileSync } from "node:fs";
import {
  generateFactorialPlan,
  proposeRepairStrategies,
  createPublicProtocolEnvelope,
  auditExecutionAgainstProtocol,
  analyzeExperiment,
} from "../src/index.mjs";

const [cmd, ...rest] = process.argv.slice(2);

function getFlag(name, fallback = null) {
  const idx = rest.indexOf(name);
  if (idx === -1 || idx + 1 >= rest.length) return fallback;
  return rest[idx + 1];
}

function usage() {
  console.log(`doe-repair — Deterministic DoE design, partial run repair, and protocol audit CLI

Commands:
  plan     --factors 7 --fraction 3 [--blocks 1] [--seed my-seed]
  repair   --plan <plan.json> --drop R03,R11 [--shift R05:2]
  seal     --plan <plan.json> --id FL-001 [--title "Protocol"]
  audit    --protocol <envelope.json> --runs <runs.json>
  analyze  --plan <plan.json> --runs <runs.json>
`);
}

if (!cmd || cmd === "--help" || cmd === "-h") {
  usage();
  process.exit(0);
}

try {
  if (cmd === "plan") {
    const factors = Number(getFlag("--factors", "3"));
    const fractionPower = Number(getFlag("--fraction", "0"));
    const blocks = Number(getFlag("--blocks", "1"));
    const replicates = Number(getFlag("--replicates", "1"));
    const seed = getFlag("--seed", "fisherlab-cli");
    const plan = generateFactorialPlan({ factors, fractionPower, blocks, replicates, seed });
    console.log(JSON.stringify(plan, null, 2));
  } else if (cmd === "repair") {
    const planPath = getFlag("--plan");
    if (!planPath) throw new Error("Missing --plan <plan.json>");
    const plan = JSON.parse(readFileSync(planPath, "utf8"));
    const dropSet = new Set((getFlag("--drop", "") || "").split(",").map((s) => s.trim()).filter(Boolean));
    const shiftPairs = (getFlag("--shift", "") || "").split(",").map((s) => s.trim()).filter(Boolean);
    const shiftMap = new Map(shiftPairs.map((pair) => {
      const [id, blk] = pair.split(":");
      return [id, Number(blk)];
    }));
    const known = new Set(plan.runs.map((r) => r.runId));
    const unknown = [...dropSet, ...shiftMap.keys()].filter((id) => !known.has(id));
    if (unknown.length) throw new Error(`Unknown run ID(s): ${unknown.join(", ")}. This plan uses ${[...known][0]} to ${[...known].at(-1)}.`);
    const currentRuns = plan.runs.map((r) => ({
      ...r,
      status: dropSet.has(r.runId) ? "spoiled" : r.status,
      block: shiftMap.has(r.runId) ? shiftMap.get(r.runId) : r.block,
    }));
    const result = proposeRepairStrategies(plan, currentRuns);
    console.log(JSON.stringify(result, null, 2));
  } else if (cmd === "seal") {
    const planPath = getFlag("--plan");
    if (!planPath) throw new Error("Missing --plan <plan.json>");
    const plan = JSON.parse(readFileSync(planPath, "utf8"));
    const envelope = await createPublicProtocolEnvelope(plan, {
      protocolId: getFlag("--id", "FL-CLI-001"),
      publicTitle: getFlag("--title", plan.title),
    });
    console.log(JSON.stringify(envelope, null, 2));
  } else if (cmd === "audit") {
    const protoPath = getFlag("--protocol");
    const runsPath = getFlag("--runs");
    if (!protoPath || !runsPath) throw new Error("Missing --protocol or --runs");
    const envelope = JSON.parse(readFileSync(protoPath, "utf8"));
    const runs = JSON.parse(readFileSync(runsPath, "utf8"));
    const report = await auditExecutionAgainstProtocol(envelope, Array.isArray(runs) ? runs : runs.runs);
    console.log(JSON.stringify(report, null, 2));
  } else if (cmd === "analyze") {
    const planPath = getFlag("--plan");
    const runsPath = getFlag("--runs");
    if (!planPath || !runsPath) throw new Error("Missing --plan or --runs");
    const plan = JSON.parse(readFileSync(planPath, "utf8"));
    const runs = JSON.parse(readFileSync(runsPath, "utf8"));
    const report = analyzeExperiment(Array.isArray(runs) ? runs : runs.runs, plan.factorCodes);
    console.log(JSON.stringify(report, null, 2));
  } else {
    throw new Error(`Unknown command: ${cmd}`);
  }
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
