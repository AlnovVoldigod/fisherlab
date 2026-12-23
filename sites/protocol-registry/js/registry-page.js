// Page controller for FisherLab Protocol Registry (Origin B).
// Exports App.page so both the HTML controls and site-actions.js share one state object.

import { RegistryStore } from "./registry-store.js";

export class RegistryPage {
  constructor() {
    this.store = new RegistryStore();
    this.selectedProtocolId = "FL-COFFEE-2026";
    this.droppedIds = new Set();
    this.shiftedBlocks = new Map();
    this.tamperByte = false;
    this.lastReplicationSheet = null;
    this.simulatorAuditSequence = 0;
  }

  async init() {
    await this.store.ensureReady();
    this.bindEvents();
    this.render();
    this.clearReplicationPreview(this.selectedProtocolId);
    await this.runSelectedAudit();
  }

  getPageFacts() {
    const doc = typeof document !== "undefined" ? document : null;
    const benchLink = doc?.querySelector("#bench-partner-link")?.href || "";
    const policyText = doc?.querySelector("#registry-policy")?.textContent.trim()
      || "Stores anonymous coded design matrices and SHA-256 commitments only. Never stores personal names, reagent formulas, or raw experimental hypotheses.";
    return {
      siteName: "FisherLab Protocol Registry",
      benchLink,
      policyText,
      today: new Date().toISOString().slice(0, 10),
    };
  }

  getState() {
    const listed = this.store.listProtocols();
    return {
      ...listed,
      selectedProtocolId: this.selectedProtocolId,
      lastAudit: this.store.lastAudit,
      lastLockReceipt: this.store.lastLockReceipt,
      pageFacts: this.getPageFacts(),
    };
  }

  getProtocol(protocolId) {
    return this.store.getProtocol(protocolId);
  }

  async auditExecution(args = {}) {
    // An assistant's read-only audit is not the visitor's interactive simulation.
    const result = await this.store.auditExecution(args);
    this.renderAuditOutput(result, "#assistant-audit-output", result.protocolId ?? args.protocolId);
    return result;
  }

  compareReplication(args) {
    return this.store.compareReplication(args);
  }

  checkLockProtocol(args) {
    return this.store.checkLockProtocol(args);
  }

  async lockProtocol(args) {
    const res = await this.store.lockProtocol(args);
    if (res.ok) {
      this.selectedProtocolId = res.protocolId;
      this.droppedIds.clear();
      this.shiftedBlocks.clear();
      this.tamperByte = false;
      this.clearReplicationPreview(res.protocolId);
      this.clearLockError();
      this.render();
      this.renderLockReceipt(res);
    }
    return res;
  }

  clearLockError() {
    const el = document.querySelector("#lock-error");
    if (el) el.textContent = "";
  }

  clearReplicationPreview(protocolId) {
    this.lastReplicationSheet = null;
    const out = document.querySelector("#replication-sheet-output");
    if (!out) return;
    out.replaceChildren();
    if (protocolId) {
      const p = document.createElement("p");
      p.className = "meta-sub";
      p.textContent = `No replication CSV generated for ${protocolId} yet. Generate a blinded CSV above.`;
      out.append(p);
    }
  }

  isPlannedBlockAvailable(block) {
    const p = this.store.getProtocol(this.selectedProtocolId);
    return p.ok && p.protocol.plannedRuns.some((run) => run.plannedBlock === block);
  }

  simulatePlannedBlockLoss(block) {
    const p = this.store.getProtocol(this.selectedProtocolId);
    const runs = p.ok ? p.protocol.plannedRuns.filter((run) => run.plannedBlock === block) : [];
    if (!runs.length) return false;
    this.droppedIds = new Set(runs.map((run) => run.runId));
    this.shiftedBlocks.clear();
    this.tamperByte = false;
    return true;
  }

  async selectProtocol(protocolId, { focusAudit = false } = {}) {
    if (!this.store.getProtocol(protocolId).ok) return;
    if (protocolId !== this.selectedProtocolId) {
      this.selectedProtocolId = protocolId;
      this.droppedIds.clear();
      this.shiftedBlocks.clear();
      this.tamperByte = false;
      this.clearReplicationPreview(protocolId);
      this.renderProtocolList();
      this.renderRunChecklist();
    }
    const target = focusAudit ? "#auditor-heading" : "#protocol-list .active";
    document.querySelector(target)?.focus({ preventScroll: !focusAudit });
    return this.runSelectedAudit();
  }

  focusRunAction(runId, action) {
    const buttons = document.querySelectorAll("#audit-run-rows button[data-run-id]");
    [...buttons].find((button) => button.dataset.runId === runId && button.dataset.runAction === action)
      ?.focus({ preventScroll: true });
  }

  bindEvents() {
    if (typeof document === "undefined") return;

    document.querySelector("#btn-storage-discard")?.addEventListener("click", () => {
      const removed = this.store.discardRejectedStorage();
      this.renderStorageNotice(removed
        ? "Rejected data removed from this browser. Verified protocols are unchanged."
        : "This browser did not allow the change. The rejected data is still ignored.");
      if (removed) document.querySelector("#ledger-heading")?.focus({ preventScroll: true });
    });

    document.querySelector("#btn-open-polymer-audit")?.addEventListener("click", () => {
      this.selectProtocol("FL-POLYMER-2026", { focusAudit: true });
    });

    document.querySelector("#btn-drop-r03")?.addEventListener("click", async () => {
      this.droppedIds.clear();
      this.shiftedBlocks.clear();
      this.tamperByte = false;
      const proto = this.store.getProtocol(this.selectedProtocolId);
      if (proto.ok && proto.protocol.plannedRuns.length >= 3) {
        this.droppedIds.add(proto.protocol.plannedRuns[2].runId);
      }
      this.renderRunChecklist();
      await this.runSelectedAudit();
    });

    document.querySelector("#btn-drop-and-shift")?.addEventListener("click", async () => {
      this.droppedIds.clear();
      this.shiftedBlocks.clear();
      this.tamperByte = false;
      const proto = this.store.getProtocol(this.selectedProtocolId);
      if (proto.ok && proto.protocol.plannedRuns.length >= 7) {
        this.droppedIds.add(proto.protocol.plannedRuns[2].runId);
        const r7 = proto.protocol.plannedRuns[6];
        this.shiftedBlocks.set(r7.runId, r7.plannedBlock === 1 ? 2 : 1);
      }
      this.renderRunChecklist();
      await this.runSelectedAudit();
    });

    document.querySelector("#btn-drop-block2")?.addEventListener("click", async () => {
      if (!this.simulatePlannedBlockLoss(2)) return;
      this.renderRunChecklist();
      await this.runSelectedAudit();
    });

    document.querySelector("#btn-tamper-hash")?.addEventListener("click", async () => {
      this.tamperByte = !this.tamperByte;
      this.renderRunChecklist();
      await this.runSelectedAudit();
    });

    document.querySelector("#btn-reset-audit")?.addEventListener("click", async () => {
      this.droppedIds.clear();
      this.shiftedBlocks.clear();
      this.tamperByte = false;
      this.renderRunChecklist();
      await this.runSelectedAudit();
    });

    document.querySelector("#btn-gen-replication")?.addEventListener("click", () => {
      const seedInput = document.querySelector("#rep-seed-input");
      const seed = seedInput?.value.trim() || `lab-b-${Date.now().toString(36)}`;
      const sheet = this.store.buildReplicationSheet(this.selectedProtocolId, seed);
      if (sheet.ok) {
        this.lastReplicationSheet = sheet;
        this.renderReplicationSheet(sheet);
      }
    });

    document.querySelector("#lock-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const errEl = document.querySelector("#lock-error");
      if (errEl) errEl.textContent = "";
      const payload = {
        protocolId: form.elements.protocolId.value.trim().toUpperCase(),
        title: form.elements.title.value.trim(),
        domainTag: form.elements.domainTag.value.trim() || "custom-experiment",
        factors: Number(form.elements.factors.value),
        fractionPower: Number(form.elements.fractionPower.value),
        blocks: Number(form.elements.blocks.value),
        seed: form.elements.seed.value.trim() || undefined,
        expectedVersion: this.store.version,
      };
      const check = this.checkLockProtocol(payload);
      if (!check.ok) {
        if (errEl) errEl.textContent = check.reason;
        return;
      }
      const res = await this.lockProtocol(payload);
      if (!res.ok) {
        if (errEl) errEl.textContent = res.reason;
      } else {
        form.reset();
      }
    });
  }

  async runSelectedAudit() {
    const protoRes = this.store.getProtocol(this.selectedProtocolId);
    if (!protoRes.ok) return;
    const proto = protoRes.protocol;
    let reportedSha256 = proto.commitmentSha256;
    if (this.tamperByte) {
      const flippedChar = reportedSha256.endsWith("0") ? "1" : "0";
      reportedSha256 = reportedSha256.slice(0, -1) + flippedChar;
    }
    // Same shape a partner site sends: the rows that were done. Dropped rows are simply absent.
    const reportedRuns = proto.plannedRuns.filter((r) => !this.droppedIds.has(r.runId)).map((r) => ({
      runId: r.runId,
      block: this.shiftedBlocks.get(r.runId) ?? r.plannedBlock,
      status: "completed",
      levels: proto.factorCodes.map((c) => r.plannedLevels[c]),
    }));
    const seq = ++this.simulatorAuditSequence;
    const target = typeof document === "undefined" ? null : document.querySelector("#audit-verdict-box");
    target?.setAttribute("aria-busy", "true");
    try {
      const report = await this.store.auditExecution({
        protocolId: proto.protocolId,
        reportedRuns,
        reportedSha256,
      });
      if (seq === this.simulatorAuditSequence && this.selectedProtocolId === proto.protocolId) {
        this.renderAuditOutput(report);
      }
      return report;
    } finally {
      if (seq === this.simulatorAuditSequence) target?.setAttribute("aria-busy", "false");
    }
  }

  render() {
    if (typeof document === "undefined") return;
    this.renderStorageNotice();
    this.renderProtocolList();
    this.renderRunChecklist();
  }

  /** Says when saved records were refused at load, instead of dropping them silently. */
  renderStorageNotice(message = "") {
    const box = document.querySelector("#storage-notice");
    const text = document.querySelector("#storage-notice-text");
    const discard = document.querySelector("#btn-storage-discard");
    if (!box || !text || !discard) return;
    const issue = this.store.storageIssue;
    box.hidden = !issue && !message;
    discard.hidden = !issue;
    if (message) text.textContent = message;
    else if (issue?.kind === "rejected") {
      text.textContent = `${issue.count} saved ${issue.count === 1 ? "record" : "records"} failed SHA-256 or format checks and ${issue.count === 1 ? "was" : "were"} not loaded. Every protocol listed below is verified.`;
    } else if (issue) {
      text.textContent = "Saved records in this browser could not be read and were not loaded. The built-in protocols below are verified.";
    }
  }

  /** Copies the full commitment, or selects it when the clipboard is unavailable. */
  async copyCommitment(sha256, source, notice) {
    try {
      await navigator.clipboard.writeText(sha256);
      notice.textContent = "Copied full SHA-256.";
    } catch {
      window.getSelection()?.selectAllChildren(source);
      notice.textContent = "Clipboard unavailable. The hash is selected; copy it manually.";
    }
  }

  renderProtocolList() {
    const host = document.querySelector("#protocol-list");
    if (!host) return;
    const { protocols, registryVersion } = this.store.listProtocols();
    const verBadge = document.querySelector("#registry-version-badge");
    if (verBadge) verBadge.textContent = `Ledger v${registryVersion}, ${protocols.length} locked protocols`;

    host.replaceChildren();
    for (const p of protocols) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `proto-card${p.protocolId === this.selectedProtocolId ? " active" : ""}`;
      card.dataset.protocolId = p.protocolId;
      card.setAttribute("aria-pressed", String(p.protocolId === this.selectedProtocolId));

      const title = document.createElement("span");
      title.className = "proto-title";
      title.textContent = p.title;
      const facts = document.createElement("span");
      facts.textContent = `${p.designFamily}, ${p.plannedRunCount} runs`;
      const idLine = document.createElement("span");
      idLine.textContent = p.protocolId;

      const hash = document.createElement("span");
      hash.className = "proto-hash";
      hash.textContent = `SHA-256: ${p.commitmentSha256.slice(0, 12)}…${p.commitmentSha256.slice(-8)}`;
      hash.title = p.commitmentSha256;

      card.append(title, facts, idLine, hash);
      card.addEventListener("click", () => this.selectProtocol(p.protocolId));
      host.append(card);
    }
  }

  renderRunChecklist() {
    const tbody = document.querySelector("#audit-run-rows");
    const header = document.querySelector("#selected-protocol-meta");
    if (!tbody || !header) return;
    const protoRes = this.store.getProtocol(this.selectedProtocolId);
    if (!protoRes.ok) return;
    const p = protoRes.protocol;
    const block2Button = document.querySelector("#btn-drop-block2");
    const block2Hint = document.querySelector("#registry-block2-hint");
    const hasBlock2 = this.isPlannedBlockAvailable(2);
    if (block2Button) block2Button.disabled = !hasBlock2;
    if (block2Hint) block2Hint.hidden = hasBlock2;

    header.replaceChildren();
    const metaTitle = document.createElement("strong");
    metaTitle.textContent = `${p.title}, ${p.protocolId}`;
    const metaLine = document.createElement("div");
    metaLine.className = "meta-sub";
    metaLine.textContent = `Defining relation: ${p.definingRelation}`;
    const hashRow = document.createElement("div");
    hashRow.className = "hash-row";
    const hashText = document.createElement("code");
    hashText.className = "hash-full";
    hashText.textContent = p.commitmentSha256;
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "mini-btn";
    copyBtn.textContent = "Copy SHA-256";
    const copyNotice = document.createElement("span");
    copyNotice.className = "hint";
    copyNotice.setAttribute("role", "status");
    copyBtn.addEventListener("click", () => this.copyCommitment(p.commitmentSha256, hashText, copyNotice));
    hashRow.append(hashText, copyBtn, copyNotice);
    header.append(metaTitle, metaLine, hashRow);

    tbody.replaceChildren();
    for (const r of p.plannedRuns) {
      const tr = document.createElement("tr");
      const isDropped = this.droppedIds.has(r.runId);
      const actualBlock = this.shiftedBlocks.get(r.runId) ?? r.plannedBlock;
      if (isDropped) tr.className = "row-missing";
      else if (actualBlock !== r.plannedBlock) tr.className = "row-shifted";

      const tdId = document.createElement("th");
      tdId.scope = "row";
            tdId.textContent = r.runId;

      const levels = p.factorCodes.map((c) => (r.plannedLevels[c] > 0 ? "+" : "−")).join(" ");
      const spoken = p.factorCodes.map((c) => `${c}:${r.plannedLevels[c] > 0 ? "+" : ""}${r.plannedLevels[c]}`).join(" ");
      const tdPlan = document.createElement("td");
      tdPlan.className = "mono";
      tdPlan.title = spoken;
      tdPlan.textContent = `Block ${r.plannedBlock}  ${levels}`;
      const tdReport = document.createElement("td");
      tdReport.className = "mono reported";
      tdReport.textContent = isDropped ? "Not reported" : `Block ${actualBlock}  ${levels}`;

      const tdAct = document.createElement("td");
      const dropBtn = document.createElement("button");
      dropBtn.type = "button";
      dropBtn.className = "mini-btn";
      dropBtn.textContent = isDropped ? "Restore run" : "Drop run";
      dropBtn.dataset.runId = r.runId;
      dropBtn.dataset.runAction = "drop";
      dropBtn.setAttribute("aria-label", dropBtn.textContent + " " + r.runId);
      dropBtn.addEventListener("click", async () => {
        if (this.droppedIds.has(r.runId)) this.droppedIds.delete(r.runId);
        else this.droppedIds.add(r.runId);
        this.renderRunChecklist();
        this.focusRunAction(r.runId, "drop");
        await this.runSelectedAudit();
      });
            const shiftBtn = document.createElement("button");
      shiftBtn.type = "button";
      shiftBtn.className = "mini-btn";
      shiftBtn.disabled = isDropped;
      shiftBtn.textContent = actualBlock === r.plannedBlock ? "Shift block" : "Reset block";
      shiftBtn.dataset.runId = r.runId;
      shiftBtn.dataset.runAction = "shift";
      shiftBtn.setAttribute("aria-label", shiftBtn.textContent + " for " + r.runId);
      shiftBtn.addEventListener("click", async () => {
        if (this.shiftedBlocks.has(r.runId)) this.shiftedBlocks.delete(r.runId);
        else this.shiftedBlocks.set(r.runId, r.plannedBlock === 1 ? 2 : 1);
        this.renderRunChecklist();
        this.focusRunAction(r.runId, "shift");
        await this.runSelectedAudit();
      });
      tdAct.append(dropBtn, shiftBtn);

      tr.append(tdId, tdPlan, tdReport, tdAct);
      tbody.append(tr);
    }
  }

  renderAuditOutput(report, destination = "#audit-verdict-box", requestedProtocolId = report?.protocolId) {
    if (typeof document === "undefined") return;
    const box = document.querySelector(destination);
    if (!box || !report) return;
    box.replaceChildren();
    box.hidden = false;
    const clean = report.verdict === "VERIFIED_COMPLETE" || report.verdict === "CONSISTENT_WITH_SUPPLIED_PLAN";
    box.classList.toggle("verdict-state-clean", clean);
    box.classList.toggle("verdict-state-review", !clean);

    if (destination === "#assistant-audit-output") {
      const heading = document.createElement("h3");
      heading.textContent = "Assistant audit: " + (requestedProtocolId ?? "Unknown protocol");
      const separate = document.createElement("p");
      separate.className = "meta-sub";
      separate.textContent = "This separate result does not change the simulation or its replication CSV above.";
      box.append(heading, separate);
    }

    const headline = document.createElement("p");
    headline.className = "verdict-headline";
    headline.textContent = {
      VERIFIED_COMPLETE: "The report matches the plan",
      CONSISTENT_WITH_SUPPLIED_PLAN: "The report matches the supplied plan",
      TAMPERED_PROTOCOL: "The plan itself was changed",
    }[report.verdict] ?? (report.missingRuns ? "The report does not match the plan" : "Nothing was verified");

    const pillRow = document.createElement("div");
    pillRow.className = "verdict-row";

    const runPill = document.createElement("div");
    const isRunClean = report.verdict === "VERIFIED_COMPLETE";
    runPill.className = `verdict-pill ${isRunClean ? "verdict-ok" : "verdict-alert"}`;
    if (report.planSource === "supplied" && report.verdict === "CONSISTENT_WITH_SUPPLIED_PLAN") runPill.className = "verdict-pill verdict-ok";
    runPill.textContent = report.runComplianceStatus
      ? `Runs: ${report.runComplianceStatus} (${report.verdict})`
      : `Runs: ${report.verdict}`;
    pillRow.append(runPill);

    if (report.modelEstimabilityStatus) {
      const modelPill = document.createElement("div");
      const isModelClean = report.modelStatus === "FULL_RANK";
      modelPill.className = `verdict-pill ${isModelClean ? "verdict-ok" : "verdict-alert"}`;
      modelPill.textContent = `Model: ${report.modelEstimabilityStatus.replace(/^Model /, "")}`;
      pillRow.append(modelPill);
    }

    const summary = document.createElement("p");
    summary.className = "verdict-summary";
    summary.textContent = report.summary ?? report.reason ?? "No audit details available.";

    box.append(headline, summary, pillRow);

    if (report.statisticalImpact) {
      const s = report.statisticalImpact;
      const lockedDenom = s.requiredRank ?? s.baselineRank;
      const dEffText = s.dEfficiencyComparable && s.reportedDEfficiency !== null
        ? `${s.reportedDEfficiency}%${s.dEfficiencyDrop !== null && s.dEfficiencyDrop > 0 ? ` (drop ${s.dEfficiencyDrop}%)` : ""}`
        : (s.unplannedBlocks?.length
            ? "N/A (unplanned block)"
            : "N/A (rank lost)");
      const stats = document.createElement("div");
      stats.className = "stat-strip";
      const pairs = [
        ["Locked Model Rank", `${s.reportedRank} / ${lockedDenom}${s.fullRank ? " (Full)" : " (LOST)"}`],
        ["D-Efficiency per Run", dEffText],
        ["Max |cos(X₁)|", `${s.maxPrimaryCorr}`],
        ["Missing Runs", `${report.missingRuns.length}`],
      ];
      for (const [k, v] of pairs) {
        const item = document.createElement("div");
        item.className = "stat-cell";
        const lbl = document.createElement("span");
        lbl.textContent = k;
        const val = document.createElement("strong");
        val.textContent = v;
        item.append(lbl, val);
        stats.append(item);
      }
      box.append(stats);

      if (s.expandedBlockModel) {
        const em = s.expandedBlockModel;
        const note = document.createElement("p");
        note.className = "meta-sub";
        note.textContent = `Separate expanded ${em.requiredRank}-column model (blocks [${em.modelBlocks.join(", ")}]): Rank ${em.rank}/${em.requiredRank}, D-Efficiency ${em.fullRank ? `${em.dEfficiency}%` : "N/A"} — different model, not comparable to locked ${lockedDenom}-column baseline.`;
        box.append(note);
      }
    }

    if (report.missingRuns?.length) {
      const ul = document.createElement("ul");
      ul.className = "finding-list";
      for (const m of report.missingRuns) {
        const li = document.createElement("li");
        li.textContent = `Missing ${m.runId} (Planned Block ${m.plannedBlock}, ${m.treatment}) — ${m.reason}`;
        ul.append(li);
      }
      box.append(ul);
    }
  }

  renderReplicationSheet(sheet) {
    const out = document.querySelector("#replication-sheet-output");
    if (!out) return;
    out.replaceChildren();
    const intro = document.createElement("p");
    intro.className = "meta-sub";
    intro.textContent = `Fresh blinded order for ${sheet.protocolId} (seed "${sheet.replicateSeed}", ${sheet.runs.length} runs):`;
    const pre = document.createElement("pre");
    pre.className = "sheet-pre";
    const lines = ["BlindCode,RunID,Block," + sheet.factorCodes.join(",")];
    for (const r of sheet.runs) {
      lines.push([r.blindCode, r.runId, r.plannedBlock, ...sheet.factorCodes.map((c) => r.plannedLevels[c])].join(","));
    }
    const csv = lines.join("\n") + "\n";
    pre.textContent = csv;
    const download = document.createElement("a");
    download.className = "secondary-btn csv-download";
    download.href = "data:text/csv;charset=utf-8," + encodeURIComponent(csv);
    download.download = sheet.protocolId + "-blinded-replication.csv";
    download.textContent = "Download CSV for " + sheet.protocolId;
    out.append(intro, download, pre);
  }

  renderLockReceipt(receipt) {
    const box = document.querySelector("#lock-receipt");
    if (!box) return;
    box.replaceChildren();
    box.className = "receipt-box visible";
    const title = document.createElement("strong");
    title.textContent = `Locked ${receipt.protocolId} (${receipt.designFamily})`;
    const body = document.createElement("div");
    body.className = "mono";
    body.textContent = `SHA-256: ${receipt.commitmentSha256} | Defining relation: ${receipt.definingRelation} | Version: ${receipt.registryVersion}`;
    box.append(title, body);
  }
}

export class App {
  static page = new RegistryPage();
}

if (typeof document !== "undefined") {
  await App.page.init();
}
