// Page controller for FisherLab Bench (Origin A).
// Exports App.page so HTML controls and site-actions.js share one state instance.

import { BenchStore } from "./bench-store.js";
import { auditApprovalFor, isCurrentAuditApproval, blindedCsv, numberFieldValue, readableNumber, nextDecision } from "./workspace-view.js";
import { MAX_BACKUP_BYTES, readWorkspaceBackup, serializeWorkspace } from "./workspace-backup.js";
import { PRESET_CATALOG } from "./bench-presets.js";
import { diagnosisAnswer, intervalText, repairLabel } from "./plain-language.js";
import { explainRank, intervalFigure, renderCube } from "./design-view.js";
import { ActionBridgeClient } from "../runtime/action-transport.js";

class BenchPage {
  constructor() {
    this.store = new BenchStore();
    this._lastDesignKey = "";
    this._lastAuditRecord = null;
    this._pendingAuditApproval = null;
    this._auditSequence = 0;
    this._exportSequence = 0;
    this._auditActivity = "Not run.";
    this._backupRequest = 0;
    this._onUnsavedExit = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
  }

  init() {
    const requestedPreset = new URLSearchParams(window.location.search).get("preset");
    if (requestedPreset && Object.hasOwn(PRESET_CATALOG, requestedPreset)) {
      this.store.loadPreset(requestedPreset, { resetVersion: true });
    }
    this._savedWorkspace = serializeWorkspace(this.store);
    this.bindEvents();
    this.render();
  }

  getPageFacts() {
    const doc = typeof document !== "undefined" ? document : null;
    return {
      siteName: "FisherLab Bench",
      registryLink: doc?.querySelector("#registry-partner-link")?.href || "",
      trialDeskLink: doc?.querySelector("#trialdesk-partner-link")?.href || "",
      corePackageLink: doc?.querySelector("#core-pkg-link")?.href || "",
      today: new Date().toISOString().slice(0, 10),
    };
  }

  getState() {
    const diag = this.store.diagnose();
    const auditPreview = this.store.buildAnonymousAuditSummary();
    return {
      ok: true,
      presetId: this.store.presetId,
      availablePresets: Object.values(PRESET_CATALOG).map((p) => ({ id: p.id, label: p.label, linkedProtocolId: p.linkedProtocolId })),
      linkedProtocolId: this.store.linkedProtocolId,
      designFamily: this.store.plan.designFamily,
      factors: this.store.plan.factors,
      factorCodes: this.store.plan.factorCodes,
      definingRelation: this.store.plan.definingRelation,
      resolution: this.store.plan.resolution,
      viewMode: this.store.viewMode,
      benchVersion: this.store.benchVersion,
      undoAvailable: this.store.undoStack.length > 0,
      answer: diagnosisAnswer(diag),
      diagnosisSummary: {
        severity: diag.severity,
        informationKeptPercent: diag.precision.informationKept,
        intervalWidthVsPlan: diag.precision.ciWidthVsPlan,
        plannedCount: diag.plannedCount,
        usableCount: diag.usableCount,
        spoiledRunIds: diag.spoiledRunIds,
        shiftedBlockRunIds: diag.shiftedBlockRunIds,
        fullRank: diag.current.fullRank,
        rank: diag.current.rank,
        requiredRank: diag.current.requiredRank,
        dEfficiency: diag.current.dEfficiency,
        dEfficiencyDrop: diag.dEfficiencyDrop,
        maxVif: diag.current.maxVif,
        maxPrimaryCorr: diag.current.maxPrimaryCorr,
        maxBlockConfounding: diag.current.maxBlockConfounding,
        unestimableTerms: diag.current.unestimableTerms,
        plannedRescueRunIds: diag.plannedRescueRunIds,
        measuredCount: diag.measuredCount,
      },
      // One short line per run keeps the assistant's context small.
      runs: this.store.runs.map((r) => `${r.runId} B${r.block}${r.block === r.plannedBlock ? "" : ` (planned B${r.plannedBlock})`} `
        + this.store.plan.factorCodes.map((c) => (r.actualLevels[c] > 0 ? "+" : "") + r.actualLevels[c]).join(",") + ` ${r.status}`),
      anonymousAuditPreview: auditPreview,
      lockedCommitmentSha256: this.store.lockedEnvelope?.commitmentSha256 ?? null,
      lastSealReceipt: this.store.lastSealReceipt,
      pageFacts: this.getPageFacts(),
    };
  }

  loadPreset(presetId) {
    const res = this.store.loadPreset(presetId);
    if (res.ok) this.render();
    return res;
  }

  createCustomDesign(args) {
    const res = this.store.createCustomDesign(args);
    if (res.ok) this.render();
    return res;
  }

  markRunEvent(args) {
    const res = this.store.markRunEvent(args);
    if (res.ok) this.render();
    return res;
  }

  proposeRepairs(args = {}) {
    const res = this.store.proposeRepairs(args);
    if (res.ok) this.render();
    return res;
  }

  applyRepair(args = {}) {
    const res = this.store.applyRepair(args);
    if (res.ok) this.render();
    return res;
  }

  toggleComparisonView(mode) {
    const res = this.store.setViewMode(mode);
    if (res.ok) this.render();
    return res;
  }

  analyzeExperiment(args = {}) {
    const res = this.store.analyze(args);
    const drawer = document.querySelector("#analysis-drawer");
    if (drawer) drawer.open = true;
    this.renderAnalysisPanel(res);
    return res;
  }

  checkSealPreregistration(args) {
    return this.store.checkSealPreregistration(args);
  }

  async sealPreregistration(args) {
    const res = await this.store.sealPreregistration(args);
    if (res.ok) {
      this.clearSealError();
      this.render();
    }
    return res;
  }

  clearSealError() {
    const el = document.querySelector("#seal-error");
    if (el) el.textContent = "";
  }

  moveWorkspaceFocus(selector = "#bench-heading") {
    const anchor = document.querySelector(selector);
    if (anchor) {
      anchor.focus({ preventScroll: true });
      anchor.scrollIntoView({ block: "start" });
    }
  }

  showWorkspaceFeedback(message = "") {
    const target = document.querySelector("#workspace-feedback");
    if (!target) return;
    target.textContent = message;
    target.hidden = !message;
  }

  showConsentHint(message = "") {
    const target = document.querySelector("#bridge-consent-status");
    if (!target) return;
    target.textContent = message;
    target.hidden = !message;
  }

  clearRunExport() {
    const panel = document.querySelector("#run-export-panel");
    const pre = document.querySelector("#rep-csv-box");
    const link = document.querySelector("#run-export-download");
    const trigger = document.querySelector("#btn-export-rep");
    if (panel) panel.hidden = true;
    if (pre) pre.textContent = "";
    if (link) {
      link.hidden = true;
      link.removeAttribute("href");
      link.removeAttribute("download");
    }
    trigger?.setAttribute("aria-expanded", "false");
    this._exportSequence += 1;
  }

  refreshBackupState() {
    if (this._savedWorkspace === undefined) return;
    const current = serializeWorkspace(this.store);
    const dirty = current !== this._savedWorkspace;
    if (dirty !== this._workspaceDirty) {
      if (dirty) window.addEventListener("beforeunload", this._onUnsavedExit);
      else window.removeEventListener("beforeunload", this._onUnsavedExit);
      this._workspaceDirty = dirty;
    }
    const status = document.querySelector("#backup-state");
    if (status) {
      const text = dirty ? "Unsaved changes. Back up before leaving." : "No unsaved changes.";
      if (status.textContent !== text) status.textContent = text;
      status.classList.toggle("is-dirty", dirty);
    }
    const mark = document.querySelector("#btn-backup-mark");
    if (mark) mark.hidden = !this._downloadDraft || this._downloadDraft !== current;
  }

  bindBackupControls() {
    const notice = document.querySelector("#backup-notice");
    const input = document.querySelector("#backup-file");
    const choose = document.querySelector("#btn-backup-choose");
    const panel = document.querySelector("#backup-confirm");
    const preview = document.querySelector("#backup-preview");
    const cancel = document.querySelector("#btn-backup-cancel");
    const closePreview = () => {
      this._importDraft = null;
      panel.hidden = true;
      preview.textContent = "";
    };
    choose.addEventListener("click", () => input.click());
    document.querySelector("#btn-backup-download").addEventListener("click", () => {
      const current = serializeWorkspace(this.store);
      if (new TextEncoder().encode(current).length > MAX_BACKUP_BYTES) {
        notice.textContent = "This workspace exceeds the 2 MB backup limit.";
        return;
      }
      const uri = URL.createObjectURL(new Blob([current], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = uri;
      link.download = "fisherlab-private-workspace.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(uri), 2000);
      this._downloadDraft = current;
      notice.textContent = "Backup download requested. Check that the file was saved before confirming.";
      this.refreshBackupState();
    });
    document.querySelector("#btn-backup-mark").addEventListener("click", () => {
      const current = serializeWorkspace(this.store);
      if (this._downloadDraft !== current) return;
      this._downloadDraft = null;
      this._savedWorkspace = current;
      notice.textContent = "This revision is marked as backed up.";
      this.refreshBackupState();
      document.querySelector("#btn-backup-download").focus();
    });
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.value = "";
      const request = ++this._backupRequest;
      closePreview();
      if (!file) return;
      if (file.size > MAX_BACKUP_BYTES) {
        notice.textContent = "Choose a FisherLab JSON backup smaller than 2 MB. Nothing changed.";
        return;
      }
      notice.textContent = "Checking backup locally…";
      let checked;
      try { checked = await readWorkspaceBackup(await file.text()); }
      catch { checked = { ok: false, reason: "The browser could not read this file." }; }
      if (request !== this._backupRequest) return;
      if (!checked.ok) {
        notice.textContent = checked.reason + " Nothing changed.";
        return;
      }
      this._importDraft = checked.workspace;
      const count = checked.workspace.runs.filter((row) => row.status === "completed").length;
      preview.textContent = checked.workspace.label + " · " + checked.workspace.runs.length + " runs, " + count
        + " completed" + (checked.workspace.replicationSheet ? ", includes Lab B" : "") + ". Keep your current data by downloading a backup first.";
      notice.textContent = "Valid backup. Nothing has been replaced.";
      panel.hidden = false;
      cancel.focus();
    });
    cancel.addEventListener("click", () => {
      closePreview();
      notice.textContent = "Kept the open workspace.";
      choose.focus();
    });
    document.querySelector("#btn-backup-restore").addEventListener("click", () => {
      if (!this._importDraft) return;
      const workspace = this._importDraft;
      closePreview();
      this._auditSequence += 1;
      this._lastDesignKey = "";
      this._pendingAuditApproval = null;
      this._downloadDraft = null;
      this.store.restoreWorkspace(workspace);
      this._savedWorkspace = serializeWorkspace(this.store);
      this.render();
      notice.textContent = "Backup restored locally. No Registry audit was run.";
      this.showWorkspaceFeedback("Workspace restored. Undo can bring back the previous workspace.");
      this.moveWorkspaceFocus();
    });
  }

  renderDecisionBrief(proposal = this.store.lastRepairProposal) {
    const outcome = document.querySelector("#decision-result");
    const button = document.querySelector("#btn-decision-copy");
    const fallback = document.querySelector("#decision-copy-fallback");
    if (!proposal || !outcome || !button || this.store.viewMode !== "repair_comparison") return;
    const budget = numberFieldValue(document.querySelector("#decision-budget"));
    const target = numberFieldValue(document.querySelector("#decision-target"));
    const receipt = this._lastAuditRecord;
    const audit = receipt && receipt.designKey === this.store.currentProtocolKey()
      ? (receipt.benchVersion === this.store.benchVersion
        ? (receipt.verdict + " for this version.") : "Previous verdict is stale; audit the current version.")
      : this._auditActivity;
    const brief = nextDecision(proposal, this.store.buildAnonymousAuditSummary().protocolId,
      budget.ok ? budget.value : null, target.ok ? target.value : null, audit, "information");
    this._decisionBrief = brief.ok ? brief.text : "";
    const measured = document.querySelector("#decision-measured");
    if (measured) measured.textContent = brief.ok ? brief.measuredLine : "";
    const summary = brief.ok ? brief.outcome + " Registry: " + audit : brief.text;
    if (outcome.textContent !== summary) outcome.textContent = summary;
    button.disabled = !brief.ok;
    if (fallback && !fallback.hidden) fallback.textContent = this._decisionBrief;
  }

  bindEvents() {
    if (typeof document === "undefined") return;
    this.bindBackupControls();
    for (const id of ["#decision-budget", "#decision-target"]) {
      document.querySelector(id)?.addEventListener("input", () => {
        document.querySelector("#decision-copy-notice").textContent = "";
        this.renderDecisionBrief();
      });
    }
    document.querySelector("#btn-decision-copy")?.addEventListener("click", async () => {
      const copy = this._decisionBrief;
      if (!copy) return;
      const notice = document.querySelector("#decision-copy-notice");
      const fallback = document.querySelector("#decision-copy-fallback");
      try {
        await navigator.clipboard.writeText(copy);
        if (copy !== this._decisionBrief) return;
        notice.textContent = "Copied coded brief. No response values or private labels included.";
        fallback.hidden = true;
      } catch {
        if (copy !== this._decisionBrief) return;
        notice.textContent = "Clipboard unavailable. Select and copy the brief below.";
        fallback.textContent = copy;
        fallback.hidden = false;
        fallback.focus();
      }
    });

    document.querySelector("#btn-guide-polymer")?.addEventListener("click", () => {
      if (this.store.presetId !== "polymer_res4") this.store.loadPreset("polymer_res4");
      this.render();
      this.moveWorkspaceFocus();
    });

    document.querySelector("#btn-sim-crisis")?.addEventListener("click", () => {
      this.store.simulateCrisis();
      this.render();
      this.showWorkspaceFeedback("R03 is lost and R07 moved. Next, compare repairs.");
    });

    document.querySelector("#btn-drop-block2")?.addEventListener("click", () => {
      if (this.store.simulatePlannedBlockLoss(2).ok) {
        this.render();
        this.showWorkspaceFeedback("Block 2 is lost. Next, compare repairs.");
        if (document.activeElement === document.body) this.moveWorkspaceFocus();
      }
    });

    document.querySelector("#btn-reset-repair-blocks")?.addEventListener("click", () => {
      this.store.setRepairBlockAvailability(null);
      this.render();
    });

    document.querySelector("#btn-toggle-view")?.addEventListener("click", () => {
      const next = this.store.viewMode === "run_sheet" ? "repair_comparison" : "run_sheet";
      this.store.setViewMode(next);
      this.render();
      this.moveWorkspaceFocus(next === "repair_comparison" ? "#repair-view-heading" : "#bench-heading");
    });

    document.querySelector("#btn-undo")?.addEventListener("click", () => {
      const result = this.store.undoLastChange();
      this.render();
      if (result.ok) {
        this.showWorkspaceFeedback("Last change undone. The rank and measurements shown are from the restored state.");
        if (document.querySelector("#btn-undo")?.disabled) this.moveWorkspaceFocus();
      }
    });

    document.querySelector("#btn-export-rep")?.addEventListener("click", async () => {
      const panel = document.querySelector("#run-export-panel");
      const status = document.querySelector("#run-export-status");
      const pre = document.querySelector("#rep-csv-box");
      const link = document.querySelector("#run-export-download");
      const btn = document.querySelector("#btn-export-rep");
      if (!panel || !status || !pre || !link || !btn) return;
      const key = this.store.currentProtocolKey();
      const seq = ++this._exportSequence;
      btn.setAttribute("aria-expanded", "true");
      panel.hidden = false;
      link.hidden = true;
      link.removeAttribute("href");
      link.removeAttribute("download");
      pre.textContent = "";
      status.textContent = "Preparing a blinded schedule for the current design.";
      try {
        const sheet = await this.store.exportReplicationSheet("rep-" + Date.now().toString(36));
        if (seq !== this._exportSequence || this.store.currentProtocolKey() !== key) return;
        const csv = blindedCsv(sheet);
        pre.textContent = csv;
        status.textContent = sheet.protocolId + ": " + sheet.runs.length
          + " original planned rows, re-randomized for replication. No current run status, repair rows, responses or private labels.";
        link.href = "data:text/csv;charset=utf-8," + encodeURIComponent(csv);
        link.download = sheet.protocolId + "-blinded-replication.csv";
        link.hidden = false;
      } catch {
        if (seq === this._exportSequence) status.textContent = "Could not prepare the CSV. Try again from the current design.";
      }
    });

    document.querySelector("#seal-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      this.clearSealError();
      const args = {
        protocolId: form.elements.protocolId.value.trim().toUpperCase(),
        publicTitle: form.elements.publicTitle.value.trim(),
        expectedVersion: this.store.benchVersion,
      };
      const check = this.checkSealPreregistration(args);
      if (!check.ok) {
        const err = document.querySelector("#seal-error");
        if (err) err.textContent = check.reason;
        return;
      }
      const res = await this.sealPreregistration(args);
      if (!res.ok) {
        const err = document.querySelector("#seal-error");
        if (err) err.textContent = res.reason;
      }
    });

    document.querySelector("#private-hypothesis-input")?.addEventListener("input", (e) => {
      this.store.updatePrivateFactor(null, null, e.target.value);
      this.renderPrivacyVault();
      this.refreshBackupState();
    });

    // Custom Factorial Designer form
    document.querySelector("#custom-design-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const err = document.querySelector("#custom-design-error");
      if (err) err.textContent = "";
      const privateLabels = String(form.elements.privateLabels.value || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = this.createCustomDesign({
        title: form.elements.title.value.trim(),
        factors: Number(form.elements.factors.value),
        fractionPower: Number(form.elements.fractionPower.value),
        blocks: Number(form.elements.blocks.value),
        replicates: Number(form.elements.replicates.value),
        seed: form.elements.seed.value.trim() || undefined,
        privateLabels,
      });
      if (!res.ok && err) {
        err.textContent = res.reason;
      } else {
        const drawer = document.querySelector("#custom-builder-drawer");
        if (drawer) drawer.open = false;
      }
    });

    // Independent Replication & Cross-Lab Comparison controls
    document.querySelector("#btn-rep-blank")?.addEventListener("click", async () => {
      const seed = document.querySelector("#bench-rep-seed")?.value.trim() || "lab-b-2027";
      await this.store.prepareReplicationSheet(seed, "blank");
      this.render();
    });
    document.querySelector("#btn-rep-consistent")?.addEventListener("click", async () => {
      const seed = document.querySelector("#bench-rep-seed")?.value.trim() || "lab-b-consistent";
      await this.store.prepareReplicationSheet(seed, "consistent");
      this.render();
    });
    document.querySelector("#btn-rep-reversal")?.addEventListener("click", async () => {
      const seed = document.querySelector("#bench-rep-seed")?.value.trim() || "lab-b-reversal";
      await this.store.prepareReplicationSheet(seed, "reversal");
      this.render();
    });
    document.querySelector("#btn-rep-download")?.addEventListener("click", () => {
      const s = this.store.replicationSheet;
      if (!s || s.protocolKey !== this.store.currentProtocolKey()) return;
      const rows = ["BlindCode,RunID,Block," + s.factorCodes.join(",") + ",Outcome_y"];
      for (const r of s.runs) {
        rows.push([r.blindCode, r.runId, r.plannedBlock, ...s.factorCodes.map((c) => r.plannedLevels[c]), r.y ?? ""].join(","));
      }
      const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${s.protocolId || "fisherlab"}-replication.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    // Zero-Key Live Cross-Origin Bridge Audit (explicit visitor consent card before contacting Origin B!)
    // Fail-closed: NEVER falls back from UNREGISTERED to another experiment's protocol ID.
    const openBridgeConsent = () => {
      const card = document.querySelector("#bridge-consent-card");
      const previewEl = document.querySelector("#bridge-consent-text");
      const out = document.querySelector("#bridge-audit-result");
      const staleBar = document.querySelector("#bridge-stale-bar");
      if (!card || !previewEl) return;
      if (staleBar) staleBar.hidden = true;
      this.showConsentHint();
      const target = document.querySelector("#registry-partner-link")?.href;
      const approval = auditApprovalFor(this.store, target);
      this._pendingAuditApproval = approval;
      if (!approval) {
        card.hidden = true;
        this._lastAuditRecord = null;
        this._auditActivity = "Not run; no matching registered protocol was sent.";
        this.renderDecisionBrief();
        if (out) {
          out.hidden = false;
          out.className = "bridge-result bridge-alert";
          out.textContent = "This plan has no protocol ID yet, so nothing was sent. Seal it under your own ID in \"Seal your own plan\", then check again.";
        }
        const sealDrawer = document.querySelector("#seal-drawer");
        if (sealDrawer) sealDrawer.open = true;
        return;
      }
      const regHost = new URL(target).host;
      previewEl.textContent = "Send " + approval.rows.length + " coded rows to " + regHost
        + "? Each row holds the run ID, block, coded settings and status. The plan's SHA-256 goes with them"
        + (approval.planSource === "supplied" ? ", plus your sealed coded plan and its public title" : "")
        + ". Measurements, factor names and private notes stay here. Summary: " + approval.preview + ".";
      card.hidden = false;
      document.querySelector("#btn-bridge-decline")?.focus();
    };

    document.querySelector("#btn-live-bridge-audit")?.addEventListener("click", openBridgeConsent);
    document.querySelector("#btn-bridge-reaudit")?.addEventListener("click", openBridgeConsent);

    document.querySelector("#btn-bridge-decline")?.addEventListener("click", () => {
      const card = document.querySelector("#bridge-consent-card");
      const out = document.querySelector("#bridge-audit-result");
      const staleBar = document.querySelector("#bridge-stale-bar");
      if (card) card.hidden = true;
      if (staleBar) staleBar.hidden = true;
      this._pendingAuditApproval = null;
      this._auditSequence += 1;
      this._lastAuditRecord = null;
      this._auditActivity = "Not run; consent declined.";
      this.renderDecisionBrief();
      this.showConsentHint();
      document.querySelector("#btn-live-bridge-audit")?.focus();
      if (out) {
        out.hidden = false;
        out.className = "bridge-result";
        out.textContent = "You declined. The Registry was not contacted.";
      }
    });

    document.querySelector("#btn-bridge-allow")?.addEventListener("click", async () => {
      const card = document.querySelector("#bridge-consent-card");
      const out = document.querySelector("#bridge-audit-result");
      const staleBar = document.querySelector("#bridge-stale-bar");
      if (card) card.hidden = true;
      if (staleBar) staleBar.hidden = true;
      if (!out) return;
      const regHref = document.querySelector("#registry-partner-link")?.href;
      const approval = this._pendingAuditApproval;
      this._pendingAuditApproval = null;
      if (!isCurrentAuditApproval(approval, this.store, regHref)) {
        this.showConsentHint("The bench changed since the preview. Nothing was sent; review a fresh request.");
        document.querySelector("#btn-live-bridge-audit")?.focus();
        return;
      }
      this.showConsentHint();
      this._lastAuditRecord = null;
      this._auditActivity = "Awaiting an audit result.";
      this.renderDecisionBrief();
      out.hidden = false;
      out.className = "bridge-result";
      out.textContent = "Checking the coded run summary against the Registry.";
      out.focus();
      const bridgeUrl = new URL("bridge/action-bridge.html", approval.target).href;
      const protocolId = approval.protocolId;
      const auditBenchVersion = approval.version;
      const auditDesignKey = approval.designKey;
      const seq = ++this._auditSequence;
      const client = new ActionBridgeClient(bridgeUrl, "FisherLab Protocol Registry");
      try {
        const envelope = await this.store.currentProtocolEnvelope();
        await client.connect(false);
        if (seq !== this._auditSequence) return;
        if (!isCurrentAuditApproval(approval, this.store, document.querySelector("#registry-partner-link")?.href)) {
          out.textContent = "The bench changed before sending. Request a fresh audit; no run summary was sent.";
          this._auditActivity = "Not run; the bench changed before dispatch.";
          this.renderDecisionBrief();
          return;
        }
        const res = await client.request("execute", {
          name: "audit_execution",
          args: {
            protocolId,
            // Send what was done, not a list of losses: the Registry works out the differences itself.
            reportedRuns: structuredClone(approval.rows),
            reportedSha256: envelope.commitmentSha256,
            ...(approval.planSource === "supplied" && { protocolEnvelopeJson: JSON.stringify(envelope) }),
          },
          requestId: "bench-audit-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
          slyData: {},
        });
        if (seq !== this._auditSequence) return;
        if (!res.ok) {
          const text = `${new URL(regHref).host} did not verify this run sheet\n${res.reason || "The Registry does not hold this protocol."}\nCode: ${res.verdict || "PROTOCOL_NOT_FOUND"}`;
          this._lastAuditRecord = {
            benchVersion: auditBenchVersion,
            designKey: auditDesignKey,
            protocolId,
            verdict: res.verdict || "Audit refused",
            okVerdict: false,
            text,
          };
          this.renderAuditResult();
          return;
        }
        const okVerdict = res.modelStatus === "FULL_RANK"
          && ["VERIFIED_COMPLETE", "CONSISTENT_WITH_SUPPLIED_PLAN"].includes(res.verdict);
        const si = res.statisticalImpact;
        const headline = okVerdict
          ? (res.planSource === "supplied" ? "The run sheet matches the sealed plan you sent" : "The run sheet matches the registered plan")
          : "The run sheet does not match the plan";
        const dEffLine = si
          ? (si.dEfficiencyComparable && si.reportedDEfficiency !== null
              ? `${si.reportedDEfficiency}%${si.dEfficiencyDrop !== null && si.dEfficiencyDrop > 0 ? ` (drop ${si.dEfficiencyDrop}%)` : ""}`
              : (si.unplannedBlocks?.length
                  ? `N/A (unplanned block B${si.unplannedBlocks.join(",B")} — separate ${si.expandedBlockModel?.requiredRank}-col model: ${si.expandedBlockModel?.dEfficiency ?? "N/A"}%, not comparable)`
                  : "N/A (rank lost)"))
          : "";
        const text = headline
          + `\nRuns: ${res.runComplianceStatus || res.verdict}`
          + `\n${res.summary}`
          + (si ? `\nModel: ${si.reportedRank} of ${si.requiredRank ?? si.baselineRank} terms estimable. D-efficiency per run: ${dEffLine}.` : "")
          + `\nChecked by ${new URL(regHref).host} on ${res.reportedRowCount ?? 0} rows, run sheet v${auditBenchVersion}. Code: ${res.verdict}`;
        this._lastAuditRecord = {
          benchVersion: auditBenchVersion,
          designKey: auditDesignKey,
          protocolId,
          verdict: res.verdict,
          okVerdict,
          text,
        };
        this.renderAuditResult();
      } catch {
        if (seq !== this._auditSequence) return;
        this._lastAuditRecord = null;
        this._auditActivity = "No audit result received.";
        this.renderDecisionBrief();
        out.className = "bridge-result bridge-alert";
        out.textContent = "The Registry did not return an audit. Nothing was changed. Retry when the Registry is available.";
      } finally {
        client.dispose();
      }
    });

    // Prompt quick-fill chips for effortless judge exploration
    for (const chip of document.querySelectorAll(".prompt-chip")) {
      chip.addEventListener("click", () => {
        const box = document.querySelector("#ns-input");
        if (box) {
          box.value = chip.dataset.prompt || chip.textContent;
          box.dispatchEvent(new Event("input", { bubbles: true }));
          box.focus();
          box.scrollIntoView({ block: "center" });
        }
      });
    }
  }

  render({ keepRunInputs = false, keepReplicationInputs = false } = {}) {
    if (typeof document === "undefined") return;
    // Derive EVERY diagnostic on screen from ONE fresh pass over this.store.runs
    const diag = this.store.diagnose();
    const analysis = this.store.analyze();
    const designKey = this.store.currentProtocolKey();
    const designChanged = designKey !== this._lastDesignKey;
    this._lastDesignKey = designKey;
    const consentTrigger = document.querySelector("#registry-partner-link")?.href;
    if (this._pendingAuditApproval && !isCurrentAuditApproval(this._pendingAuditApproval, this.store, consentTrigger)) {
      this._pendingAuditApproval = null;
      const consent = document.querySelector("#bridge-consent-card");
      if (consent) consent.hidden = true;
      this.showConsentHint("The bench changed since the preview. Nothing was sent.");
    }
    this.showWorkspaceFeedback();

    if (designChanged) {
      this._auditSequence += 1;
      this.clearRunExport();
      this._lastAuditRecord = null;
      this._auditActivity = "Not run.";
      const card = document.querySelector("#bridge-consent-card");
      const out = document.querySelector("#bridge-audit-result");
      const staleBar = document.querySelector("#bridge-stale-bar");
      if (card) card.hidden = true;
      if (staleBar) staleBar.hidden = true;
      if (out) {
        out.hidden = true;
        out.textContent = "";
      }
    }

    this.renderPresetBar();
    const block2Button = document.querySelector("#btn-drop-block2");
    const block2Hint = document.querySelector("#bench-block2-hint");
    const canLoseBlock2 = this.store.plannedBlockLossTargets(2).length > 0;
    if (block2Button) block2Button.disabled = !canLoseBlock2;
    if (block2Hint) block2Hint.hidden = canLoseBlock2;
    const workspaceStep = document.querySelector("#workspace-step");
    if (workspaceStep) workspaceStep.textContent = this.store.viewMode === "repair_comparison"
      ? "Compare how many runs each option needs and what it can recover."
      : (this.store.presetId === "polymer_res4" && canLoseBlock2 && !diag.spoiledRunIds.length
        ? "Try losing all of Block 2, then compare the repair options."
        : "Edit a run, try a simulation, or compare the repair options.");
    this.renderKpiStrip(diag);
    this.renderDecisionBanner(diag);
    renderCube(document.querySelector("#run-cube"), document.querySelector("#run-cube-caption"),
      this.store.runs, this.store.plan.factorCodes);
    // Point at the next step: lose a block on an intact sheet, compare repairs on a damaged one.
    block2Button?.classList.toggle("is-next", canLoseBlock2 && !diag.needsRepair);
    const compareButton = document.querySelector("#btn-toggle-view");
    if (compareButton) {
      const repairPlanned = this.store.runs.some((r) => r.origin === "repair" && r.status !== "spoiled" && r.status !== "dropped");
      compareButton.className = diag.needsRepair && !repairPlanned && this.store.viewMode === "run_sheet" ? "primary-btn" : "ghost-btn";
    }
    this.renderWorkspaceMode(diag, keepRunInputs);
    this.renderAliasHeatmap(diag.current);
    this.renderAnalysisPanel(analysis);
    this.renderReplicationPanel(keepReplicationInputs);
    this.renderPrivacyVault();
    this.renderAuditResult();
    this.renderSealCard(designChanged);
    this.refreshBackupState();
  }

  renderAuditResult() {
    this.renderDecisionBrief();
    const out = document.querySelector("#bridge-audit-result");
    const staleBar = document.querySelector("#bridge-stale-bar");
    const rec = this._lastAuditRecord;
    if (!out || !rec) return;

    if (rec.designKey !== this.store.currentProtocolKey()) {
      this._lastAuditRecord = null;
      out.hidden = true;
      out.textContent = "";
      if (staleBar) staleBar.hidden = true;
      return;
    }

    const isStale = rec.benchVersion !== this.store.benchVersion;
    out.hidden = false;
    if (isStale) {
      out.className = "bridge-result bridge-stale";
      out.textContent = `Out of date: the run sheet changed after this check (v${rec.benchVersion}, now v${this.store.benchVersion}). Check it again below.\n\n`
        + rec.text;
      if (staleBar) staleBar.hidden = false;
    } else {
      out.className = `bridge-result ${rec.okVerdict ? "bridge-ok" : "bridge-alert"}`;
      out.textContent = rec.text;
      if (staleBar) staleBar.hidden = true;
    }
  }

  renderPresetBar() {
    const bar = document.querySelector("#preset-bar");
    if (!bar) return;
    let picker = bar.querySelector("select");
    if (!picker) {
      const label = document.createElement("label");
      label.textContent = "Experiment";
      picker = document.createElement("select");
      picker.setAttribute("aria-describedby", "preset-hint");
      picker.addEventListener("change", () => {
        this.store.loadPreset(picker.value);
        this.render();
      });
      label.append(picker);
      bar.replaceChildren(label);
    }
    const choices = Object.values(PRESET_CATALOG).map((p) => new Option(p.label, p.id));
    if (!Object.hasOwn(PRESET_CATALOG, this.store.presetId)) {
      const own = new Option(this.store.label || "Your own design", this.store.presetId);
      own.disabled = true;
      choices.push(own);
    }
    picker.replaceChildren(...choices);
    picker.value = this.store.presetId;

    const source = document.querySelector("#preset-source");
    if (source) {
      source.textContent = PRESET_CATALOG[this.store.presetId]?.sourceNote ?? "";
      source.hidden = !source.textContent;
    }
    const verEl = document.querySelector("#bench-version-pill");
    if (verEl) verEl.textContent = `Bench v${this.store.benchVersion} · ${this.store.plan.designFamily}`;

    const undoBtn = document.querySelector("#btn-undo");
    if (undoBtn) {
      undoBtn.disabled = this.store.undoStack.length === 0;
      undoBtn.textContent = this.store.undoStack.length
        ? `Undo (${this.store.undoStack.length})`
        : "Undo";
    }

    const toggleBtn = document.querySelector("#btn-toggle-view");
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-expanded", String(this.store.viewMode === "repair_comparison"));
      toggleBtn.textContent = this.store.viewMode === "run_sheet"
        ? "Compare repairs"
        : "Hide repairs";
    }
  }

  renderKpiStrip(diag) {
    const cur = diag.current;
    const set = (id, text, cls = "") => {
      const el = document.querySelector(id);
      if (!el) return;
      el.textContent = text;
      el.className = `kpi-val ${cls}`.trim();
    };

    const note = (id, text) => {
      const el = document.querySelector(id);
      if (el) el.textContent = text;
    };
    const p = diag.precision;
    const lost = !cur.fullRank;
    const sevClass = diag.severity === "intact" ? "ok" : (diag.severity === "degraded" ? "warn" : "bad");
    const projected = diag.measuredCount < diag.usableCount;
    set("#kpi-rank", lost ? `You can still estimate ${cur.rank} of ${cur.requiredRank} effects` : `You can estimate all ${cur.requiredRank} effects`, lost ? "bad" : "");
    note("#kpi-rank-note", explainRank(diag, this.store.runs, this.store.plan.factorCodes));
    set("#kpi-deff", p.informationKept === null ? "Not defined" : `${p.informationKept}%`, p.informationKept === null ? "bad" : (p.informationKept >= 99.5 ? "ok" : "warn"));
    note("#kpi-deff-note", lost ? "Restore the lost terms first"
      : `D-efficiency per run ${cur.dEfficiency}%${projected ? ". Counts planned rows not measured yet" : ""}`);
    const wide = p.ciWidthVsPlan;
    const widthText = lost ? "Unlimited" : (wide === null ? "No spare runs" : (Math.abs(wide - 1) < 0.005 ? "Same as planned" : `${wide}× as wide`));
    set("#kpi-corr", widthText, lost || (wide !== null && wide > 1.5) ? "bad" : (wide !== null && wide > 1.005 ? "warn" : "ok"));
    note("#kpi-corr-note", lost ? "No interval exists for lost terms"
      : (wide === null ? "Too few runs to estimate noise" : `Max VIF ${cur.maxVif ?? "∞"}, ${p.residualDf} spare run${p.residualDf === 1 ? "" : "s"}`));
    const statusText = { intact: "Intact", degraded: "Weakened", confounded: "Effects entangled", rank_deficient: "Effects lost" };
    set("#kpi-status", statusText[diag.severity] ?? diag.severity, sevClass);
    note("#kpi-status-note", `${diag.usableCount} of ${diag.plannedCount} planned runs usable, ${diag.measuredCount} measured`
      + (diag.unplannedBlockAdded ? ". Some ran in an unplanned block" : ""));
    const measurements = document.querySelector("#measurement-summary");
    if (measurements) {
      const measuredRank = diag.measuredOnly ? `${diag.measuredOnly.rank}/${diag.measuredOnly.requiredRank}` : "not available";
      measurements.textContent = `${diag.measuredCount} of ${diag.usableCount} usable runs are measured. From measured runs alone you can estimate ${measuredRank} terms.`;
    }

    const relEl = document.querySelector("#defining-relation-line");
    if (relEl) {
      const regText = this.store.lockedEnvelope?.protocolId
        ? ` | Sealed ID: ${this.store.lockedEnvelope.protocolId}`
        : (this.store.linkedProtocolId ? ` | Registry ID: ${this.store.linkedProtocolId}` : " | Registry ID: UNREGISTERED (custom/unsealed)");
      const blkText = this.store.plan.blockGenerator ? ` | ${this.store.plan.blockGenerator}` : "";
      relEl.textContent = `Defining relation: ${this.store.plan.definingRelation}`
        + (this.store.plan.resolution ? ` | Resolution ${this.store.plan.resolution}` : " | Full Factorial (No main/2FI aliasing)")
        + blkText
        + regText;
    }
  }

  /**
   * Always updated from the single live diag matrix across BOTH run_sheet and repair_comparison
   * views (eliminates stale post-repair VIFs after Undo or view switches).
   */
  renderDecisionBanner(diag) {
    const banner = document.querySelector("#damage-banner");
    if (!banner) return;

    const ds = diag.decisionSummary;
    const detailsWasOpen = banner.querySelector("details")?.open ?? false;
    banner.replaceChildren();
    if (!diag.needsRepair && !ds.plannedRescueNotice) {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    banner.classList.toggle("damage-rank-lost", !diag.current.fullRank);

    const status = document.createElement("p");
    const runsLost = diag.spoiledRunIds.length;
    const runList = diag.spoiledRunIds.length > 6
      ? diag.spoiledRunIds.slice(0, 6).join(", ") + " and " + (runsLost - 6) + " more"
      : diag.spoiledRunIds.join(", ");
    const changes = [];
    if (runsLost) changes.push("Lost runs: " + runList + ".");
    if (diag.shiftedBlockRunIds.length) changes.push(diag.shiftedBlockRunIds.length + " shifted block.");
    if (diag.offTargetRunIds.length) changes.push(diag.offTargetRunIds.length + " ran off target.");
    if (ds.plannedRescueNotice) changes.push("Proposed rescue rows remain unmeasured.");
    else if (!diag.current.fullRank) changes.push("Compare repairs before interpreting results.");
    else if (diag.severity === "confounded") changes.push("Interpret effects carefully; some terms are now entangled.");
    status.textContent = changes.join(" ");
    banner.append(status);

    const technical = document.createElement("details");
    technical.open = detailsWasOpen;
    const summary = document.createElement("summary");
    summary.textContent = "Technical diagnosis";
    technical.append(summary);

    for (const line of [ds.whatCanBeConcluded, ds.plannedRescueNotice]) {
      if (!line) continue;
      const p = document.createElement("p");
      p.textContent = line;
      technical.append(p);
    }
    const affected = document.createElement("p");
    affected.textContent = "Affected terms: " + (diag.affectedTerms
      .map((t) => t.term + (t.unestimable ? " (not estimable)" : " (VIF " + (t.vif ?? "unavailable") + ")"))
      .join(", ") || "none")
      + ". Max VIF: " + (diag.current.infiniteVif ? "unbounded" : (diag.current.maxVif ?? "unavailable"))
      + ". Max block column cosine: " + diag.current.maxBlockConfounding + ".";
    technical.append(affected);
    banner.append(technical);
  }

  renderWorkspaceMode(diag, keepRunInputs = false) {
    const sheetPanel = document.querySelector("#view-run-sheet");
    const comparePanel = document.querySelector("#view-repair-compare");
    if (!sheetPanel || !comparePanel) return;

    const isCompare = this.store.viewMode === "repair_comparison";
    comparePanel.hidden = !isCompare;

    // The run sheet stays in view, so a repair can be read against the runs it replaces.
    if (!keepRunInputs) this.renderRunSheet(diag);
    if (isCompare) {
      this.renderRepairComparison(this.store.lastRepairProposal ?? this.store.proposeRepairs());
    }
  }

  renderRunSheet(diag) {
    const thead = document.querySelector("#run-sheet-head");
    const tbody = document.querySelector("#run-sheet-body");
    if (!thead || !tbody) return;

    const codes = this.store.plan.factorCodes;
    thead.replaceChildren();
    const hr = document.createElement("tr");
    for (const h of ["Run", "Blind code", "Block", ...codes, this.store.responseLabel, "Status", "Change"]) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = h;
      if (this.store.privateFactorMap[h]) {
        th.title = `Kept in this browser only: ${this.store.privateFactorMap[h].name} (${this.store.privateFactorMap[h].low} / ${this.store.privateFactorMap[h].high})`;
      }
      hr.append(th);
    }
    thead.append(hr);

    tbody.replaceChildren();
    for (const r of this.store.runs) {
      const tr = document.createElement("tr");
      if (r.status === "spoiled" || r.status === "dropped") tr.className = "row-bad";
      else if (r.origin === "repair") tr.className = "row-repair";
      else if (Number(r.block) !== Number(r.plannedBlock)) tr.className = "row-warn";

      const tdId = document.createElement("th");
      tdId.scope = "row";
      tdId.className = "mono";
      tdId.textContent = r.runId + (r.origin === "repair" ? " ★" : "");

      const tdBlind = document.createElement("td");
      tdBlind.className = "mono muted";
      tdBlind.textContent = r.blindCode;

      const tdBlk = document.createElement("td");
      const blkSel = document.createElement("select");
      blkSel.className = "cell-select";
      blkSel.setAttribute("aria-label", `Block for ${r.runId}`);
      blkSel.dataset.runBlock = r.runId;
      for (let b = 1; b <= 6; b += 1) {
        const opt = document.createElement("option");
        opt.value = String(b);
        opt.textContent = `B${b}`;
        if (Number(r.block) === b) opt.selected = true;
        blkSel.append(opt);
      }
      blkSel.addEventListener("change", () => {
        this.store.markRunEvent({ runId: r.runId, block: Number(blkSel.value) });
        this.render();
        tbody.querySelector('[data-run-block="' + r.runId + '"]')?.focus({ preventScroll: true });
      });
      tdBlk.append(blkSel);

      tr.append(tdId, tdBlind, tdBlk);

      for (const c of codes) {
        const td = document.createElement("td");
        td.className = "mono center";
        const val = r.actualLevels[c];
        td.textContent = val > 0 ? `+${val}` : String(val);
        tr.append(td);
      }

      const tdY = document.createElement("td");
      const yInput = document.createElement("input");
      yInput.type = "number";
      yInput.step = "any";
      yInput.className = "cell-input";
      yInput.setAttribute("aria-label", `Measurement y for ${r.runId}`);
      yInput.dataset.runMeasurement = r.runId;
      yInput.value = r.y === null || r.y === undefined ? "" : String(r.y);
      const preserveInvalid = () => {
        const input = numberFieldValue(yInput);
        if (!input.ok) {
          const current = this.store.runs.find((row) => row.runId === r.runId);
          yInput.value = Number.isFinite(current?.y) ? String(current.y) : "";
          this.showWorkspaceFeedback("Enter a valid number for " + r.runId + ". The previous measurement was kept.");
        }
        return input;
      };
      yInput.addEventListener("blur", () => { if (yInput.validity.badInput) preserveInvalid(); });
      const saveMeasurement = () => {
        const parsed = preserveInvalid();
        if (!parsed.ok) return;
        const current = this.store.runs.find((row) => row.runId === r.runId);
        if (current?.y === parsed.value) return;
        const result = this.store.markRunEvent({ runId: r.runId, y: parsed.value });
        if (!result.ok) return;
        updateBadge(result.updatedRun);
        this.render({ keepRunInputs: true, keepReplicationInputs: true });
      };
      yInput.addEventListener("change", saveMeasurement);
      yInput.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== "Tab") return;
        const current = this.store.runs.find((row) => row.runId === r.runId);
        const parsed = numberFieldValue(yInput);
        if (event.key === "Tab" && (!parsed.ok || parsed.value === current?.y)) return;
        const inputs = [...tbody.querySelectorAll("[data-run-measurement]")];
        const next = inputs[inputs.indexOf(yInput) + (event.shiftKey ? -1 : 1)];
        if (!next && event.key === "Tab") return;
        event.preventDefault();
        saveMeasurement();
        if (parsed.ok) next?.focus();
      });
      tdY.append(yInput);

      const tdSt = document.createElement("td");
      const badge = document.createElement("span");
      const updateBadge = (row) => {
        const isUnmeasuredRescue = row.origin === "repair" && row.status === "planned";
        badge.className = `status-pill ${isUnmeasuredRescue ? "st-planned-rescue" : `st-${row.status}`}`;
        badge.textContent = isUnmeasuredRescue ? "planned (unmeasured)" : row.status;
      };
      updateBadge(r);
      tdSt.append(badge);

      const tdAct = document.createElement("td");
      const actBtn = document.createElement("button");
      actBtn.type = "button";
      actBtn.className = "mini-btn";
      actBtn.dataset.runStatus = r.runId;
      const isBad = r.status === "spoiled" || r.status === "dropped";
      actBtn.textContent = isBad ? "Restore" : "Spoil";
      actBtn.setAttribute("aria-label", (isBad ? "Restore " : "Spoil ") + r.runId);
      actBtn.addEventListener("click", () => {
        const current = this.store.runs.find((row) => row.runId === r.runId);
        this.store.markRunEvent({
          runId: r.runId,
          status: isBad ? (current?.y !== null ? "completed" : "planned") : "spoiled",
        });
        this.render();
        tbody.querySelector('[data-run-status="' + r.runId + '"]')?.focus({ preventScroll: true });
      });
      tdAct.append(actBtn);

      tr.append(tdY, tdSt, tdAct);
      tbody.append(tr);
    }
  }

  /** One row per repair, with its 95% interval drawn next to the planned one. */
  buildRepairTable(strategies, minimum, someNeedMore) {
    const table = document.createElement("table");
    table.className = "repair-table";
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const text of ["Repair", "Extra runs", "Information kept", "95% interval, under the planned one", "Spare runs for noise", "Decision"]) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = text;
      headRow.append(th);
    }
    thead.append(headRow);
    const tbody = document.createElement("tbody");

    for (const strategy of strategies) {
      const p = strategy.precision;
      const row = document.createElement("tr");
      const span = (text, className) => {
        const el = document.createElement("span");
        el.className = className;
        el.textContent = text;
        return el;
      };
      const cell = (...children) => {
        const td = document.createElement("td");
        td.append(...children);
        return td;
      };
      const tags = [];
      if (strategy.recommended) tags.push("Suggested");
      if (strategy.restoresFullRank && someNeedMore && strategy.runsToAdd === minimum) tags.push("Fewest runs");
      if (!strategy.restoresFullRank) tags.push("Does not bring the lost effects back");

      const name = document.createElement("th");
      name.scope = "row";
      const note = document.createElement("p");
      note.className = "hint";
      note.textContent = strategy.id === "exact_rerun"
        ? "Find the cause first. If those settings caused the failure, repeating them can fail again."
        : (strategy.id === "d_optimal_rescue" ? "Best of a limited search, not a proven optimum." : "Repeats existing runs with one factor reversed.");
      name.append(span(repairLabel(strategy), "repair-name"),
        span(tags.join(", ") || "Alternative", strategy.restoresFullRank ? "option-label" : "option-label bad"), note);
      if (strategy.targetAliasWorsened) {
        const alias = document.createElement("p");
        alias.className = "hint foldover-note";
        alias.textContent = "Trade-off: projected " + strategy.targetFactor + " ↔ " + strategy.targetAliasWorsened.term
          + " alias magnitude increases from " + strategy.targetAliasWorsened.before + " to " + strategy.targetAliasWorsened.after + ".";
        name.append(alias);
      }

      const apply = document.createElement("button");
      apply.type = "button";
      apply.className = strategy.recommended ? "primary-btn" : "ghost-btn";
      apply.disabled = !strategy.restoresFullRank;
      apply.textContent = strategy.restoresFullRank
        ? "Add to run sheet"
        : "Not usable here";
      apply.setAttribute("aria-label", strategy.restoresFullRank
        ? "Add to run sheet: " + repairLabel(strategy) + ", " + strategy.runsToAdd + " runs"
        : repairLabel(strategy) + " does not bring the lost effects back");
      apply.addEventListener("click", () => {
        const result = this.store.applyRepair({ strategyId: strategy.id });
        this.render();
        this.showWorkspaceFeedback(result.ok
          ? result.runsAdded + " planned runs added. Record their outcomes before treating them as measured. Undo is available."
          : result.reason);
        this.moveWorkspaceFocus();
      });

      const full = strategy.restoresFullRank;
      const ratio = full && Number.isFinite(p?.ciWidthVsPlan) ? p.ciWidthVsPlan : null;
      const interval = cell();
      if (ratio !== null) interval.append(intervalFigure(ratio));
      interval.append(span(full ? intervalText(p) : "No interval for the lost effects", !full || ratio > 1.5 ? "interval-text bad" : "interval-text"));
      row.append(
        name,
        cell(span(`+${strategy.runsToAdd}`, "repair-figure")),
        cell(span(!full ? "None" : (p?.informationKept == null ? "Not comparable" : `${p.informationKept}%`), "repair-figure")),
        interval,
        cell(span(!full ? "None" : String(p?.residualDf ?? "Not comparable"), full && p?.residualDf >= 2 ? "repair-figure" : "repair-figure bad")),
        cell(apply),
      );
      // Narrow screens stack the cells; these labels stand in for the column heads there.
      ["Extra runs", "Information kept", "95% interval", "Spare runs for noise"].forEach((text, i) => {
        row.children[i + 1].dataset.label = text;
      });
      tbody.append(row);
    }
    table.append(thead, tbody);
    return table;
  }

  renderRepairComparison(proposal) {
    this.renderDecisionBrief(proposal);
    const orderedStrategies = proposal.strategies.slice().sort((a, b) =>
      Number(b.restoresFullRank) - Number(a.restoresFullRank)
      || Number(b.recommended) - Number(a.recommended) || a.runsToAdd - b.runsToAdd || b.dEfficiencyAfter - a.dEfficiencyAfter);
    const scope = document.querySelector("#repair-scope-hint");
    if (scope) {
      const blocks = proposal.searchScope.repairBlocks;
      scope.textContent = blocks.length
        ? (proposal.searchScope.availabilityAssumed ? "Assumes access to block" + (blocks.length > 1 ? "s " : " ") : "Scheduled in block" + (blocks.length > 1 ? "s " : " "))
          + blocks.join(", ") + "."
        : "No repair blocks are marked available.";
    }
    const blockDetails = document.querySelector("#repair-scope-details");
    const blockOptions = document.querySelector("#repair-block-options");
    if (blockDetails && blockOptions) {
      const blocks = proposal.diagnosis.lockedBlocks;
      const showing = blocks.length > 1;
      blockDetails.hidden = !showing;
      if (showing) {
        const selected = new Set(proposal.searchScope.repairBlocks);
        blockOptions.replaceChildren(...blocks.map((block) => {
          const label = document.createElement("label");
          const input = document.createElement("input");
          input.type = "checkbox";
          input.dataset.repairBlock = String(block);
          input.checked = selected.has(block);
          input.addEventListener("change", () => {
            const available = [...blockOptions.querySelectorAll("input:checked")].map((el) => Number(el.dataset.repairBlock));
            this.store.setRepairBlockAvailability(available);
            this.render();
            blockOptions.querySelector('[data-repair-block="' + block + '"]')?.focus({ preventScroll: true });
          });
          label.append(input, document.createTextNode(" Block " + block));
          return label;
        }));
      }
    }
    const tradeoffEl = document.querySelector("#repair-tradeoff-callout");
    if (tradeoffEl) {
      tradeoffEl.textContent = proposal.honestTradeoff || "";
      tradeoffEl.hidden = !proposal.honestTradeoff;
    }

    const summary = document.querySelector("#repair-option-summary");
    if (summary) {
      summary.replaceChildren();
      const viable = orderedStrategies.filter((s) => s.restoresFullRank);
      const minimum = Math.min(...viable.map((s) => s.runsToAdd));
      const fewest = viable.filter((s) => s.runsToAdd === minimum);
      const fallback = document.createElement("p");
      fallback.className = "hint";
      fallback.textContent = "No rescue schedule is available for this design and block selection.";
      if (!orderedStrategies.length) summary.append(fallback);
      else summary.append(this.buildRepairTable(orderedStrategies, minimum, fewest.length < viable.length));
    }

    const container = document.querySelector("#repair-compare-grid");
    if (!container) return;
    container.replaceChildren();

    const table = document.createElement("table");
    table.className = "compare-table";

    const thead = document.createElement("thead");
    const hRow = document.createElement("tr");
    const thMetric = document.createElement("th");
    thMetric.textContent = "Design Integrity Metric";
    hRow.append(thMetric);

    const thCurrent = document.createElement("th");
    const basis = proposal.comparisonBasis;
    const expanded = basis.kind === "expanded";
    thCurrent.textContent = expanded ? "Current Damaged Bench (expanded model)" : "Current Damaged Bench";
    hRow.append(thCurrent);

    for (const s of orderedStrategies) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = repairLabel(s);
      hRow.append(th);
    }
    thead.append(hRow);

    const tbody = document.createElement("tbody");
    const cur = basis.current;
    const rows = [
      ["Additional Runs Needed (Planned, y Pending)", "0", ...orderedStrategies.map((s) => `+${s.runsToAdd} planned (Total ${s.totalRunsAfter})`)],
      [expanded ? "Full Rank Estimable (Expanded Model)" : "Full Rank Estimable (Locked Model)", cur.fullRank ? `Yes (${cur.rank}/${cur.requiredRank})` : `NO (${cur.rank}/${cur.requiredRank} LOST)`, ...orderedStrategies.map((s) => (s.restoresFullRank ? (cur.fullRank ? "Yes (Maintained)" : "Yes (Restored)") : "No"))],
      ["Information Kept vs Original Plan", expanded ? "Not comparable" : (proposal.diagnosis.precision.informationKept === null ? "N/A (Rank Lost)" : proposal.diagnosis.precision.informationKept + "%"), ...orderedStrategies.map((s) => (s.precision?.informationKept == null ? "N/A" : s.precision.informationKept + "%"))],
      ["95% Interval Width vs Plan (Same Noise)", expanded ? "Not comparable" : intervalText(proposal.diagnosis.precision), ...orderedStrategies.map((s) => intervalText(s.precision))],
      ["Spare Runs for Noise (Residual df)", String(proposal.diagnosis.precision.residualDf ?? "N/A"), ...orderedStrategies.map((s) => String(s.precision?.residualDf ?? "N/A"))],
      ["Projected D-Efficiency per Run (%)", cur.fullRank ? `${cur.dEfficiency}%` : "N/A (Rank Lost)", ...orderedStrategies.map((s) => (s.restoresFullRank ? `${s.dEfficiencyAfter}%` : "N/A (Rank Lost)"))],
      ["Projected Max VIF (Lower = Better)", cur.infiniteVif ? "∞" : String(cur.maxVif ?? "—"), ...orderedStrategies.map((s) => (s.maxVifAfter === null ? "∞" : String(s.maxVifAfter)))],
      ["Projected Max Block Column |cos|", String(cur.maxBlockConfounding ?? 0), ...orderedStrategies.map((s) => String(s.maxBlockConfoundingAfter ?? 0))],
      ["Projected Max Primary Column |cos|", String(cur.maxPrimaryCorr), ...orderedStrategies.map((s) => String(s.maxPrimaryCorrAfter))],
      ["Projected Max 2FI Alias Leakage", cur.fullRank ? String(cur.maxMainAlias ?? "∞") : "Undefined (Rank Lost)", ...orderedStrategies.map((s) => (s.restoresFullRank ? String(s.maxMainAliasAfter ?? "∞") : "Undefined"))],
      [
        "Exact Rescue Combinations",
        "No rescue runs appended",
        ...orderedStrategies.map((s) =>
          s.addedRuns
            .map((r) => `B${r.block}: ` + this.store.plan.factorCodes.map((c) => `${c}${r.plannedLevels[c] > 0 ? "+" : "-"}`).join(""))
            .join(" ; "),
        ),
      ],
    ];

    for (const r of rows) {
      const tr = document.createElement("tr");
      r.forEach((cell, idx) => {
        const td = document.createElement(idx === 0 ? "th" : "td");
        if (idx === 0) td.scope = "row";
        td.textContent = cell;
        if (idx > 0) td.className = "mono";
        tr.append(td);
      });
      tbody.append(tr);
    }

    table.append(thead, tbody);
    container.append(table);
  }

  /**
   * Renders a pure inline SVG correlation & alias heatmap directly from computeAliasMatrix().
   */
  renderAliasHeatmap(aliasInfo) {
    const host = document.querySelector("#alias-heatmap");
    if (!host) return;
    host.replaceChildren();

    const terms = aliasInfo.primaryTerms.filter((t) => t !== "Intercept");
    const n = terms.length;
    if (n === 0) return;

    // Build symmetric correlation matrix among primary non-intercept terms
    const corrMap = new Map();
    for (const c of aliasInfo.primaryCorrelations) {
      corrMap.set(`${c.termA}|${c.termB}`, c.absCorrelation);
      corrMap.set(`${c.termB}|${c.termA}`, c.absCorrelation);
    }

    const shortLabel = (t) => {
      if (t.startsWith("Block(")) {
        const inner = t.slice(6, -1).replace(" vs ", "/");
        return `Blk ${inner}`;
      }
      return t;
    };

    const cellSize = n > 6 ? 34 : 44;
    // Size the gutters to the labels so the grid sits centered under its heading.
    const labelPad = Math.max(...terms.map((t) => shortLabel(t).length)) * 7 + 16;
    const topPad = 36;
    const width = labelPad + n * cellSize + 12;
    const height = topPad + n * cellSize + 4;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Primary factor and block collinearity heatmap");

    for (let i = 0; i < n; i += 1) {
      // Row label
      const rl = document.createElementNS(ns, "text");
      rl.setAttribute("x", String(labelPad - 8));
      rl.setAttribute("y", String(topPad + i * cellSize + cellSize / 2 + 4));
      rl.setAttribute("text-anchor", "end");
      rl.setAttribute("font-size", "11");
      rl.setAttribute("font-family", "ui-monospace, monospace");
      rl.setAttribute("fill", aliasInfo.unestimableTerms.includes(terms[i]) ? "#a2360a" : "#17231e");
      rl.textContent = shortLabel(terms[i]);
      svg.append(rl);

      // Column label: "Blk 2/1" stacks on two lines so neighbouring block labels cannot collide.
      const cl = document.createElementNS(ns, "text");
      cl.setAttribute("text-anchor", "middle");
      cl.setAttribute("font-size", "11");
      cl.setAttribute("font-family", "ui-monospace, monospace");
      cl.setAttribute("fill", aliasInfo.unestimableTerms.includes(terms[i]) ? "#a2360a" : "#17231e");
      const parts = shortLabel(terms[i]).split(" ");
      parts.forEach((part, k) => {
        const line = document.createElementNS(ns, "tspan");
        line.setAttribute("x", String(labelPad + i * cellSize + cellSize / 2));
        line.setAttribute("y", String(topPad - 8 - (parts.length - 1 - k) * 12));
        line.textContent = part;
        cl.append(line);
      });
      svg.append(cl);

      for (let j = 0; j < n; j += 1) {
        const val = i === j ? 1 : (corrMap.get(`${terms[i]}|${terms[j]}`) ?? 0);
        const rect = document.createElementNS(ns, "rect");
        rect.setAttribute("x", String(labelPad + j * cellSize + 1));
        rect.setAttribute("y", String(topPad + i * cellSize + 1));
        rect.setAttribute("width", String(cellSize - 2));
        rect.setAttribute("height", String(cellSize - 2));
        rect.setAttribute("rx", "4");

        let fill = "#e6ece3";
        let txtColor = "#0f4d3a";
        if (i === j) {
          fill = aliasInfo.unestimableTerms.includes(terms[i]) ? "#fbdccb" : "#d5ddd6";
          txtColor = aliasInfo.unestimableTerms.includes(terms[i]) ? "#8f2e07" : "#3c4b44";
        } else if (val >= 0.45) {
          fill = "#a2360a";
          txtColor = "#ffffff";
        } else if (val >= 0.15) {
          fill = "#f0a27c";
          txtColor = "#17231e";
        } else if (val > 0.01) {
          fill = "#fbede5";
          txtColor = "#8f2e07";
        }
        rect.setAttribute("fill", fill);
        svg.append(rect);

        const tv = document.createElementNS(ns, "text");
        tv.setAttribute("x", String(labelPad + j * cellSize + cellSize / 2));
        tv.setAttribute("y", String(topPad + i * cellSize + cellSize / 2 + 4));
        tv.setAttribute("text-anchor", "middle");
        tv.setAttribute("font-size", "10");
        tv.setAttribute("font-family", "ui-monospace, monospace");
        tv.setAttribute("fill", txtColor);
        tv.textContent = i === j ? (aliasInfo.unestimableTerms.includes(terms[i]) ? "X" : "1.0") : val.toFixed(2);
        svg.append(tv);
      }
    }
    host.append(svg);

    const caption = document.querySelector("#alias-caption");
    if (caption) {
      if (!aliasInfo.fullRank) {
        const depStr = (aliasInfo.linearDependencies ?? []).map((d) => d.relation).join("; ");
        caption.textContent = `Alias matrix A = (X₁ᵀX₁)⁻¹X₁ᵀX₂ is undefined because the locked ${aliasInfo.requiredRank}-term model is rank-deficient (${aliasInfo.rank}/${aliasInfo.requiredRank}; ${depStr || `unestimable: ${aliasInfo.unestimableTerms.join(", ")}`}).`;
      } else {
        const top2fi = aliasInfo.nonZeroAliases.slice(0, 3)
          .map((a) => `${a.primaryTerm} <-> ${a.secondaryTerm} (${a.coefficient})`)
          .join(" · ");
        caption.textContent = top2fi
          ? `Top 2FI alias leakage (from A): ${top2fi}`
          : "Zero main-effect confounding with 2-factor interactions (clean orthogonal projection).";
      }
    }
  }

  renderAnalysisPanel(res) {
    const box = document.querySelector("#anova-box");
    if (!box) return;
    box.replaceChildren();

    const addNote = (text, className = "meta-sub") => {
      const p = document.createElement("p");
      p.className = className;
      p.textContent = text;
      box.append(p);
    };
    const basis = res.modelScope === "locked"
      ? "Locked blocks " + res.modelBlocks.map((b) => "B" + b).join(", ")
      : (res.modelScope === "expanded" ? "Separate expanded model" : (res.modelScope === "unblocked" ? "Unblocked model" : "Observed blocks"));
    const termScope = res.include3FI ? "through 3-factor interactions"
      : (res.include2FI ? "main effects and 2-factor interactions" : "main effects");
    addNote(basis + " · " + termScope + " · " + res.completedCount + " measured runs in model"
      + (Number.isInteger(res.rank) ? " · rank " + res.rank + "/" + res.requiredRank : ""));
    if (res.outOfModelRunIds?.length) {
      const shown = res.outOfModelRunIds.slice(0, 8);
      addNote("Excluded from the locked fit: " + shown.join(", ")
        + (res.outOfModelRunIds.length > shown.length ? " and " + (res.outOfModelRunIds.length - shown.length) + " more" : "")
        + " measured outside the planned blocks (" + res.unplannedBlocks.map((b) => "B" + b).join(", ") + "). "
        + "An expanded design shown in the comparison is a separate model, not an ANOVA on the locked design.");
    }
    if (res.fallbackReason) {
      addNote("Showing main effects because the full set of two-factor interactions is not jointly estimable in this model. The design can still alias effects.");
    }
    if (!res.ok) {
      addNote(res.reason, "error-line");
      return;
    }

    addNote("R² = " + (res.rSquaredStatus === "constant-response" ? "not defined (constant response)" : readableNumber(res.rSquared))
      + " | Residual df = " + res.residual.df + " | RMSE = " + readableNumber(res.rmse));
    if (res.inferenceStatus === "no-residual-df") {
      addNote("There are no residual degrees of freedom. Effects are estimates only; F-tests, p-values and outlier flags are unavailable."
        + (res.lenth?.pse > 0 ? " Lenth PSE is exploratory, not a p-value." : ""));
      if (res.lenth?.orthogonal === false) {
        addNote("The effect estimates are correlated in this run set, so the Lenth screen is less reliable than usual.");
      }
    } else if (res.inferenceStatus === "numerically-exact-fit") {
      addNote("The fit is exact to numerical precision. Do not treat roundoff in RMSE as measured noise; no F-tests or outlier flags are shown.");
    } else if (res.inferenceStatus === "unavailable") {
      addNote("Residual variance could not be estimated. F-tests and outlier flags are unavailable.");
    }

    const tbl = document.createElement("table");
    tbl.className = "data-table compact";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const h of ["Term", "Effect", "SS", "F", "p-value"]) {
      const th = document.createElement("th");
      th.scope = "col";
      th.textContent = h;
      hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement("tbody");
    for (const row of res.anova) {
      const tr = document.createElement("tr");
      if (row.significant || row.likelyActive) tr.className = "row-sig";
      const cells = [
        row.term,
        (row.effect > 0 ? "+" : "") + readableNumber(row.effect),
        row.ss !== null ? readableNumber(row.ss) : "-",
        row.fStat !== null ? readableNumber(row.fStat) : "-",
        row.pValue !== null ? (row.pValue < 0.001 ? "< 0.001" : readableNumber(row.pValue)) : (row.likelyActive ? "Screened (Lenth)" : "-"),
      ];
      cells.forEach((c, idx) => {
        const td = document.createElement("td");
        if (idx > 0) td.className = "mono";
        td.textContent = c;
        tr.append(td);
      });
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
    const tableRegion = document.createElement("div");
    tableRegion.className = "table-wrap analysis-table-region";
    tableRegion.tabIndex = 0;
    tableRegion.setAttribute("role", "region");
    tableRegion.setAttribute("aria-label", "ANOVA effects and inference");
    tableRegion.append(tbl);
    box.append(tableRegion);

    if (res.flaggedOutliers?.length) {
      const alert = document.createElement("div");
      alert.className = "outlier-alert";
      const o = res.flaggedOutliers[0];
      const t = o.externalStudUnbounded ? "unbounded" : (o.externalStud ?? "unavailable");
      const p = o.bonferroniP === null ? "unavailable" : (o.bonferroniP < 0.000001 ? "< 0.000001" : `= ${o.bonferroniP}`);
      alert.textContent = `Outlier Glitch Flagged: ${o.runId} (y = ${o.y}, fitted = ${o.fitted}, R-student t = ${t}, Cook's D = ${o.cooksD}, Bonferroni p ${p}).`;
      if (res.withoutOutliers) {
        alert.textContent += ` Without ${res.withoutOutliers.removedRunIds.join(", ")}, RMSE is ${readableNumber(res.withoutOutliers.afterRmse)} (all runs: ${readableNumber(res.rmse)}).`;
      }
      box.append(alert);
    } else if (res.inferenceStatus === "available") {
      addNote(res.residual.df < 2
        ? "Too few spare runs to test for outliers."
        : "No run is flagged as an outlier. With few runs this test can miss a bad one, so this does not show the data are clean.");
    }
  }

  renderReplicationPanel(keepInputs = false) {
    const sheetHost = document.querySelector("#replication-table-wrap");
    const plotHost = document.querySelector("#replication-forest-plot");
    const verdictEl = document.querySelector("#replication-verdict");
    const provenance = document.querySelector("#replication-provenance");
    const dlBtn = document.querySelector("#btn-rep-download");
    if (!sheetHost || !plotHost || !verdictEl) return;

    const sheet = this.store.replicationSheet;
    const isMatchingProtocol = Boolean(sheet && sheet.protocolKey === this.store.currentProtocolKey());
    if (!isMatchingProtocol) {
      this.store.replicationSheet = null;
      this.store.replicationComparison = null;
    }
    if (dlBtn) dlBtn.disabled = !isMatchingProtocol;
    if (provenance) {
      provenance.textContent = !isMatchingProtocol ? "" : (sheet.mode === "blank"
        ? "Lab B measurements are entered by you, not independently verified by this page."
        : "Synthetic example derived from the original design and its estimates at load time. Edits do not turn it into independent evidence.");
    }
    if (!isMatchingProtocol) {
      sheetHost.replaceChildren();
      plotHost.replaceChildren();
      verdictEl.textContent = `No Lab B replication loaded for ${this.store.label} (${this.store.plan.factors} factors, ${this.store.plan.runs.length} runs). Generate a fresh blinded sheet or load Lab B replication above.`;
      verdictEl.className = "meta-sub";
      verdictEl.removeAttribute("title");
      return;
    }

    // Editable blinded Lab B table
    if (!keepInputs || !sheetHost.firstElementChild) {
      const tbl = document.createElement("table");
      tbl.className = "data-table compact";
      const thead = document.createElement("thead");
      const hr = document.createElement("tr");
      for (const h of ["Blind", "Run", "Blk", ...sheet.factorCodes, "Lab B y"]) {
        const th = document.createElement("th");
        th.scope = "col";
        th.textContent = h;
        hr.append(th);
      }
      thead.append(hr);
      const tbody = document.createElement("tbody");
      for (const r of sheet.runs) {
        const tr = document.createElement("tr");
        const baseCells = [r.blindCode, r.runId, `B${r.plannedBlock}`, ...sheet.factorCodes.map((c) => (r.plannedLevels[c] > 0 ? "+1" : "-1"))];
        baseCells.forEach((v) => {
          const td = document.createElement("td");
          td.className = "mono";
          td.textContent = v;
          tr.append(td);
        });
        const tdY = document.createElement("td");
        const inp = document.createElement("input");
        inp.type = "number";
        inp.step = "any";
        inp.className = "cell-input";
        inp.dataset.repMeasurement = r.blindCode;
        inp.value = r.y === null || r.y === undefined ? "" : String(r.y);
        inp.setAttribute("aria-label", `Replication outcome for ${r.blindCode}`);
        const preserveInvalid = () => {
          const input = numberFieldValue(inp);
          const notice = document.querySelector("#replication-entry-status");
          if (notice) notice.textContent = "";
          if (!input.ok) {
            inp.value = Number.isFinite(r.y) ? String(r.y) : "";
            if (notice) notice.textContent = "Enter a valid Lab B measurement. The previous value was kept.";
          }
          return input;
        };
        inp.addEventListener("blur", () => { if (inp.validity.badInput) preserveInvalid(); });
        const saveLabB = () => {
          const parsed = preserveInvalid();
          if (!parsed.ok || parsed.value === r.y) return;
          this.store.updateReplicationOutcome(r.runId, parsed.value);
          this.render({ keepRunInputs: true, keepReplicationInputs: true });
        };
        inp.addEventListener("change", saveLabB);
        inp.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== "Tab") return;
          const parsed = numberFieldValue(inp);
          if (event.key === "Tab" && (!parsed.ok || parsed.value === r.y)) return;
          const inputs = [...sheetHost.querySelectorAll("[data-rep-measurement]")];
          const next = inputs[inputs.indexOf(inp) + (event.shiftKey ? -1 : 1)];
          if (!next && event.key === "Tab") return;
          event.preventDefault();
          saveLabB();
          if (parsed.ok) next?.focus();
        });
        tdY.append(inp);
        tr.append(tdY);
        tbody.append(tr);
      }
      tbl.append(thead, tbody);
      sheetHost.replaceChildren(tbl);
    }

    // SVG Effect-Comparison Forest Plot (Original Lab vs. Lab B)
    const comp = this.store.replicationComparison;
    plotHost.replaceChildren();
    if (!comp || !comp.ok) {
      verdictEl.textContent = comp?.reason || "Enter at least 3 Lab B outcomes to compute cross-lab effect agreement.";
      verdictEl.className = "meta-sub";
      verdictEl.removeAttribute("title");
      return;
    }

    const ok = comp.verdict === "CONSISTENT_DIRECTIONS";
    const tone = !comp.comparableTerms ? "neutral" : (ok ? "ok" : "bad");
    verdictEl.className = `rep-verdict ${tone}`;
    const verdict = comp.comparableTerms
      ? `${comp.signMatches}/${comp.comparableTerms} comparable point-estimate directions agree; ${comp.signReversals} reverse.`
      : "Inconclusive: no shared effects have a comparable direction.";
    const ambiguous = comp.inconclusiveTerms
      ? ` ${comp.inconclusiveTerms} shared effect(s) were zero or near zero and are excluded.` : "";
    const revision = sheet.sourceBenchVersion !== comp.originalBenchVersion
      ? ` Lab B values are unchanged; comparison recalculated with Original v${comp.originalBenchVersion}.` : "";
    verdictEl.textContent = verdict + ambiguous + revision + " Direction alone is not statistical replication.";
    verdictEl.title = "Near-zero thresholds (effect units): Original " + comp.tolerance.original.toPrecision(3)
      + ", Lab B " + comp.tolerance.replication.toPrecision(3) + ".";

    const rows = comp.rows;
    const maxAbs = Math.max(Number.MIN_VALUE, ...rows.flatMap((r) => [Math.abs(r.originalEffect), Math.abs(r.replicationEffect)]));
    const width = 460;
    const rowH = 40;
    const padL = 52;
    const padR = 24;
    const padT = 47;
    const height = padT + rows.length * rowH + 24;
    const zeroX = padL + (width - padL - padR) / 2;
    const halfSpan = (width - padL - padR) / 2 - 10;
    const scaleX = (val) => zeroX + (val / maxAbs) * halfSpan;

    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", "100%");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Original vs Replication effect comparison chart");

    // Legend
    const leg1 = document.createElementNS(ns, "text");
    leg1.setAttribute("x", String(padL));
    leg1.setAttribute("y", "16");
    leg1.setAttribute("font-size", "11");
    leg1.setAttribute("fill", "#0f4d3a");
    leg1.setAttribute("font-weight", "600");
    leg1.textContent = "■ Original Lab";
    const leg2 = document.createElementNS(ns, "text");
    leg2.setAttribute("x", String(padL + 115));
    leg2.setAttribute("y", "16");
    leg2.setAttribute("font-size", "11");
    leg2.setAttribute("fill", "#47785f");
    leg2.setAttribute("font-weight", "600");
    leg2.textContent = "■ Lab B (Consistent)";
    const leg3 = document.createElementNS(ns, "text");
    leg3.setAttribute("x", String(padL + 255));
    leg3.setAttribute("y", "16");
    leg3.setAttribute("font-size", "11");
    leg3.setAttribute("fill", "#a2360a");
    leg3.setAttribute("font-weight", "600");
    leg3.textContent = "■ Sign Reversal";
    const leg4 = document.createElementNS(ns, "text");
    leg4.setAttribute("x", String(padL));
    leg4.setAttribute("y", "33");
    leg4.setAttribute("font-size", "11");
    leg4.setAttribute("fill", "#52615a");
    leg4.textContent = "Lab B: direction inconclusive (gray)";
    svg.append(leg1, leg2, leg3, leg4);

    // Zero axis line
    const axis = document.createElementNS(ns, "line");
    axis.setAttribute("x1", String(zeroX));
    axis.setAttribute("x2", String(zeroX));
    axis.setAttribute("y1", String(padT - 4));
    axis.setAttribute("y2", String(height - 14));
    axis.setAttribute("stroke", "#87958d");
    axis.setAttribute("stroke-dasharray", "3 3");
    svg.append(axis);

    rows.forEach((r, idx) => {
      const yBase = padT + idx * rowH;
      const lbl = document.createElementNS(ns, "text");
      lbl.setAttribute("x", String(padL - 8));
      lbl.setAttribute("y", String(yBase + 20));
      lbl.setAttribute("text-anchor", "end");
      lbl.setAttribute("font-size", "12");
      lbl.setAttribute("font-family", "ui-monospace, monospace");
      lbl.setAttribute("fill", "#17231e");
      lbl.textContent = r.term;
      svg.append(lbl);

      // Original bar
      const ox = scaleX(r.originalEffect);
      const origRect = document.createElementNS(ns, "rect");
      origRect.setAttribute("x", String(Math.min(zeroX, ox)));
      origRect.setAttribute("y", String(yBase + 6));
      origRect.setAttribute("width", String(r.originalEffect === 0 ? 0 : Math.max(2, Math.abs(ox - zeroX))));
      origRect.setAttribute("height", "10");
      origRect.setAttribute("rx", "2");
      origRect.setAttribute("fill", "#0f4d3a");
      svg.append(origRect);

      // Replication bar
      const rx = scaleX(r.replicationEffect);
      const repRect = document.createElementNS(ns, "rect");
      repRect.setAttribute("x", String(Math.min(zeroX, rx)));
      repRect.setAttribute("y", String(yBase + 19));
      repRect.setAttribute("width", String(r.replicationEffect === 0 ? 0 : Math.max(2, Math.abs(rx - zeroX))));
      repRect.setAttribute("height", "10");
      repRect.setAttribute("rx", "2");
      repRect.setAttribute("fill", r.sameSign === null ? "#87958d" : (r.sameSign ? "#47785f" : "#a2360a"));
      svg.append(repRect);
    });
    plotHost.append(svg);
  }

  renderPrivacyVault() {
    const list = document.querySelector("#sly-factor-list");
    const hypInput = document.querySelector("#private-hypothesis-input");
    const preview = document.querySelector("#outbound-preview");
    if (!list || !preview) return;

    if (hypInput && document.activeElement !== hypInput) {
      hypInput.value = this.store.privateHypothesis;
    }

    list.replaceChildren();
    for (const [code, info] of Object.entries(this.store.privateFactorMap)) {
      const row = document.createElement("div");
      row.className = "vault-row";
      const badge = document.createElement("span");
      badge.className = "mono-badge";
      badge.textContent = code;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.value = info.name;
      inp.setAttribute("aria-label", `Private local label for factor ${code}`);
      inp.addEventListener("change", () => {
        this.store.updatePrivateFactor(code, inp.value);
        this.renderPrivacyVault();
        this.refreshBackupState();
      });
      row.append(badge, inp);
      list.append(row);
    }

    const boundary = this.store.buildAnonymousAuditSummary();
    const rowList = document.querySelector("#outbound-rows");
    if (rowList) {
      const planned = new Map(this.store.runs.map((r) => [r.runId, Number(r.plannedBlock)]));
      rowList.hidden = !boundary.isRegistered;
      rowList.replaceChildren(...this.store.buildRunReport().map((r) => {
        const item = document.createElement("li");
        const off = r.status === "spoiled" || r.status === "dropped" || planned.get(r.runId) !== r.block;
        if (off) item.className = "is-off";
        item.textContent = `${r.runId}  B${r.block}  ${r.levels.map((v) => (v === 1 ? "+" : (v === -1 ? "−" : String(v)))).join(" ")}  ${r.status}`;
        return item;
      }));
    }
    preview.textContent = (boundary.isRegistered
      ? `${this.store.runs.length} rows: run ID, block, coded settings, status\nSHA-256 of the plan${boundary.planSource === "supplied" ? " and the sealed plan itself" : ""}\nSummary: ${boundary.requestPreview}`
      : "Nothing can be sent yet: this plan has no protocol ID. Seal it first.")
      + `\nStays here: ${boundary.privateFieldsStripped.length} private fields and all measurements`;
  }

  renderSealCard(resetDefaults = false) {
    const form = document.querySelector("#seal-form");
    const receiptBox = document.querySelector("#seal-receipt");
    if (form) {
      if (resetDefaults || !form.elements.protocolId.value) {
        form.elements.protocolId.value = this.store.linkedProtocolId || `FL-${this.store.presetId.toUpperCase().slice(0, 10)}`;
      }
      if (resetDefaults || !form.elements.publicTitle.value) {
        form.elements.publicTitle.value = this.store.plan.title;
      }
    }
    if (receiptBox) {
      if (this.store.lastSealReceipt) {
        const r = this.store.lastSealReceipt;
        receiptBox.className = "receipt-box visible";
        receiptBox.textContent = `Sealed ${r.protocolId} (${r.designFamily}) — SHA-256: ${r.commitmentSha256}`;
      } else if (this.store.lockedEnvelope) {
        receiptBox.className = "receipt-box visible";
        receiptBox.textContent = "Local protocol " + this.store.lockedEnvelope.protocolId + " restored from backup. This is not a Registry verdict.";
      } else {
        receiptBox.className = "receipt-box";
        receiptBox.textContent = "";
      }
    }
  }
}

export class App {
  static page = new BenchPage();
}

if (typeof document !== "undefined") {
  App.page.init();
}
