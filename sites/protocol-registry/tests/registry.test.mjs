// Unit tests for FisherLab Protocol Registry (Origin B) store, bridge actions, and confirmation rules.
import test from "node:test";
import assert from "node:assert/strict";
import { RegistryStore } from "../js/registry-store.js";
import { RegistryPage } from "../js/registry-page.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";

test("Protocol Registry seeds 4 verified SHA-256 protocols including doe-paper 2^(7-3) and polymer 2^(4-1)", async () => {
  const store = new RegistryStore({ useStorage: false });
  await store.ensureReady();
  const list = store.listProtocols();
  assert.equal(list.ok, true);
  assert.equal(list.count, 4);
  const ids = list.protocols.map((p) => p.protocolId);
  assert.ok(ids.includes("FL-COFFEE-2026"));
  assert.ok(ids.includes("FL-SCREEN-73"));
  assert.ok(ids.includes("FL-LLM-EVAL-2026"));
  assert.ok(ids.includes("FL-POLYMER-2026"));

  const unknown = await store.auditExecution({ protocolId: "UNREGISTERED" });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.verdict, "PROTOCOL_NOT_FOUND");

  // Polymer 2^(4-1) must be full-rank 6/6 and separate run compliance from model estimability
  const polyClean = await store.auditExecution({ protocolId: "FL-POLYMER-2026" });
  assert.equal(polyClean.verdict, "VERIFIED_COMPLETE");
  assert.equal(polyClean.modelStatus, "FULL_RANK");
  assert.equal(polyClean.statisticalImpact.reportedRank, 6);
  assert.equal(polyClean.statisticalImpact.requiredRank, 6);
  assert.equal(polyClean.statisticalImpact.reportedDEfficiency, 100);

  // Empty Block 2 (R05-R08 dropped) on FL-COFFEE-2026 must preserve locked 5-column model (rank 4/5, N/A D-eff)
  const emptyBlock = await store.auditExecution({
    protocolId: "FL-COFFEE-2026",
    droppedRunIds: ["R05", "R06", "R07", "R08"],
  });
  assert.equal(emptyBlock.verdict, "MISSING_RUNS_DETECTED");
  assert.equal(emptyBlock.modelStatus, "MODEL_RANK_DEFICIENT");
  assert.equal(emptyBlock.statisticalImpact.reportedRank, 4);
  assert.equal(emptyBlock.statisticalImpact.requiredRank, 5);
  assert.equal(emptyBlock.statisticalImpact.dEfficiencyComparable, false);
  assert.ok(emptyBlock.statisticalImpact.unestimableTerms.includes("Block(2 vs 1)"));

  const screen = store.getProtocol("FL-SCREEN-73");
  assert.equal(screen.ok, true);
  assert.equal(screen.protocol.resolution, 4);
  assert.equal(screen.protocol.plannedRuns.length, 16);
});

test("Protocol Registry detects dropped run R03, block drift on R07, and 1-byte SHA-256 tampering", async () => {
  const store = new RegistryStore({ useStorage: false });
  await store.ensureReady();

  const clean = await store.auditExecution({ protocolId: "FL-COFFEE-2026" });
  assert.equal(clean.verdict, "VERIFIED_COMPLETE");

  const dropped = await store.auditExecution({
    protocolId: "FL-COFFEE-2026",
    droppedRunIds: ["R03"],
    shiftedRuns: [{ runId: "R07", actualBlock: 2 }],
  });
  assert.equal(dropped.verdict, "MISSING_RUNS_DETECTED");
  assert.equal(dropped.missingRuns.length, 1);
  assert.equal(dropped.missingRuns[0].runId, "R03");

  const proto = store.getProtocol("FL-COFFEE-2026").protocol;
  const badHash = proto.commitmentSha256.slice(0, -1) + (proto.commitmentSha256.endsWith("0") ? "1" : "0");
  const tampered = await store.auditExecution({
    protocolId: "FL-COFFEE-2026",
    reportedSha256: badHash,
  });
  assert.equal(tampered.verdict, "TAMPERED_PROTOCOL");
});

test("Protocol Registry enforces expectedVersion on irreversible lock_protocol and refuses stale versions", async () => {
  const store = new RegistryStore({ useStorage: false });
  await store.ensureReady();

  const stale = await store.lockProtocol({
    protocolId: "FL-NEW-01",
    title: "Anonymous Test Trial",
    factors: 4,
    fractionPower: 1,
    blocks: 1,
    expectedVersion: 99,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.field, "expectedVersion");

  const locked = await store.lockProtocol({
    protocolId: "FL-NEW-01",
    title: "Anonymous Test Trial",
    factors: 4,
    fractionPower: 1,
    blocks: 1,
    expectedVersion: 1,
  });
  assert.equal(locked.ok, true);
  assert.equal(locked.integrityVerified, true);
  assert.equal(locked.registryVersion, 2);

  // Duplicate ID must be refused
  const dup = await store.lockProtocol({
    protocolId: "FL-NEW-01",
    title: "Duplicate Attempt",
    factors: 4,
    fractionPower: 1,
    blocks: 1,
    expectedVersion: 2,
  });
  assert.equal(dup.ok, false);
});

test("Bridge exposes 4 read-only public actions with callerOrigins ['*']", async () => {
  const registered = [];
  registerBridge({ register: (def) => registered.push(def) });
  assert.equal(registered.length, 4);
  for (const def of registered) {
    assert.equal(def.effect, "read");
    assert.equal(def.availability, "bridge");
    assert.deepEqual(def.callerOrigins, ["*"]);
  }
  const auditDef = registered.find((d) => d.name === "audit_execution");
  const res = await auditDef.execute({ protocolId: "FL-COFFEE-2026", droppedRunIds: ["R03"] });
  assert.equal(res.verdict, "MISSING_RUNS_DETECTED");
});


test("Registry assistant audits cannot replace the selected simulator or its replication CSV", async () => {
  const page = new RegistryPage();
  await page.store.ensureReady();
  const rendered = [];
  page.renderAuditOutput = (...args) => rendered.push(args);
  page.lastReplicationSheet = page.store.buildReplicationSheet("FL-COFFEE-2026", "local-rep");
  page.droppedIds.add("R03");
  const report = await page.auditExecution({ protocolId: "FL-SCREEN-73" });
  assert.equal(report.protocolId, "FL-SCREEN-73");
  assert.equal(page.selectedProtocolId, "FL-COFFEE-2026");
  assert.equal(page.lastReplicationSheet.protocolId, "FL-COFFEE-2026");
  assert.deepEqual([...page.droppedIds], ["R03"]);
  assert.equal(rendered[0][1], "#assistant-audit-output");
  assert.equal(rendered[0][2], "FL-SCREEN-73");
});

test("Registry Block 2 simulation never invents a block or clears a separate audit", async () => {
  const page = new RegistryPage();
  await page.store.ensureReady();
  page.selectedProtocolId = "FL-LLM-EVAL-2026";
  page.droppedIds.add("R01");
  assert.equal(page.isPlannedBlockAvailable(2), false);
  assert.equal(page.simulatePlannedBlockLoss(2), false);
  assert.deepEqual([...page.droppedIds], ["R01"]);
  page.selectedProtocolId = "FL-POLYMER-2026";
  assert.equal(page.simulatePlannedBlockLoss(2), true);
  assert.deepEqual([...page.droppedIds], ["R05","R06","R07","R08"]);
  const report = await page.runSelectedAudit();
  assert.equal(report.statisticalImpact.reportedRank, 3);
  assert.equal(report.statisticalImpact.requiredRank, 6);
});

test("Registry simulator discards late visual results from a different protocol", async () => {
  const page = new RegistryPage();
  await page.store.ensureReady();
  const pending = new Map();
  const output = [];
  page.store.auditExecution = ({protocolId}) => new Promise((resolve) => pending.set(protocolId, resolve));
  page.renderAuditOutput = (report) => output.push(report.protocolId);
  const first = page.runSelectedAudit();
  page.selectedProtocolId = "FL-POLYMER-2026";
  const second = page.runSelectedAudit();
  pending.get("FL-POLYMER-2026")({protocolId: "FL-POLYMER-2026"});
  await second;
  pending.get("FL-COFFEE-2026")({protocolId: "FL-COFFEE-2026"});
  await first;
  assert.deepEqual(output, ["FL-POLYMER-2026"]);
});

test("SEC-05: RegistryStore verifies schema and SHA-256 of localStorage locked protocols and recovers cleanly from tampered or malformed entries", async () => {
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };

  // Lock one genuine protocol first so we have a valid SHA-256 record in storage
  const writer = new RegistryStore({ storage: mockStorage, useStorage: true });
  await writer.ensureReady();
  const locked = await writer.lockProtocol({
    proposalSlug: "FL-VALID-LOCK",
    title: "Anonymous 2^3 Valid Locked Protocol",
    factors: 3,
    fractionPower: 0,
    blocks: 2,
    seed: "sec05-seed",
    expectedVersion: 1,
  });
  assert.equal(locked.ok, true);

  const persisted = JSON.parse(mockStorage.getItem("fisherlab_protocol_registry_v1"));
  assert.equal(persisted.locked.length, 1);
  const validEntry = persisted.locked[0];

  // Inject malformed, tampered, and extra-property records alongside the valid entry
  const missingPlannedRuns = { protocolId: "FL-CRASH-DOS", title: "Malformed DoS Entry" };
  const tamperedTitle = { ...structuredClone(validEntry), protocolId: "FL-TAMPER-TITLE", title: "Tampered Title!" };
  const tamperedRunLevel = structuredClone(validEntry);
  tamperedRunLevel.protocolId = "FL-TAMPER-RUN";
  tamperedRunLevel.plannedRuns[0].plannedLevels.A *= -1;
  const badHexHash = { ...structuredClone(validEntry), protocolId: "FL-BAD-HASH", commitmentSha256: "z".repeat(64) };

  mockStorage.setItem("fisherlab_protocol_registry_v1", JSON.stringify({
    version: 9,
    locked: [missingPlannedRuns, tamperedTitle, tamperedRunLevel, badHexHash, { ...validEntry, injectedExtra: "dropped" }],
  }));

  const reader = new RegistryStore({ storage: mockStorage, useStorage: true });
  await reader.ensureReady();
  const listed = reader.listProtocols();
  assert.equal(listed.ok, true);
  const ids = listed.protocols.map((p) => p.protocolId);
  assert.ok(ids.includes("FL-VALID-LOCK"), "Valid SHA-256 verified protocol must be preserved");
  assert.ok(!ids.includes("FL-CRASH-DOS"));
  assert.ok(!ids.includes("FL-TAMPER-TITLE"));
  assert.ok(!ids.includes("FL-TAMPER-RUN"));
  assert.ok(!ids.includes("FL-BAD-HASH"));
  assert.equal(Object.hasOwn(reader.getProtocol("FL-VALID-LOCK").protocol, "injectedExtra"), false);
});

test("RegistryStore reports rejected storage and removes it only on request, keeping verified locks", async () => {
  const KEY = "fisherlab_protocol_registry_v1";
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  const open = async () => new RegistryStore({ storage, useStorage: true }).ensureReady();

  const writer = await open();
  assert.equal(writer.storageIssue, null, "Empty storage is not an issue");
  await writer.lockProtocol({ proposalSlug: "FL-KEEP", title: "Anonymous kept protocol", factors: 3, fractionPower: 0, blocks: 2, expectedVersion: 1 });
  const saved = JSON.parse(mem.get(KEY));
  saved.locked.push({ protocolId: "FL-BROKEN" }, { ...saved.locked[0], protocolId: "FL-TAMPER" });
  mem.set(KEY, JSON.stringify(saved));

  const reader = await open();
  assert.deepEqual(reader.storageIssue, { kind: "rejected", count: 2 });
  assert.equal(JSON.parse(mem.get(KEY)).locked.length, 3, "Loading must not delete anything by itself");
  assert.equal(reader.discardRejectedStorage(), true);
  assert.deepEqual(JSON.parse(mem.get(KEY)).locked.map((p) => p.protocolId), ["FL-KEEP"]);
  assert.equal(reader.discardRejectedStorage(), false);
  assert.equal((await open()).storageIssue, null);

  mem.set(KEY, "{not json");
  const unreadable = await open();
  assert.equal(unreadable.storageIssue.kind, "unreadable");
  assert.equal(unreadable.listProtocols().count, 4);
});
