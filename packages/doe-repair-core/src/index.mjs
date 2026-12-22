export {
  roundNum,
  transpose,
  matMul,
  matVec,
  gramMatrix,
  invertMatrix,
  determinant,
  columnPivotRank,
  computeDesignQuality,
  fitOLS,
  logGamma,
  regIncompleteBeta,
  fTestPValue,
  tTestTwoSidedPValue,
  tCriticalTwoSided,
} from "./linalg.mjs";

export {
  LETTERS,
  STANDARD_FRACTIONS,
  factorCodesFor,
  hashSeed,
  mulberry32,
  parseGenerator,
  computeDefiningRelation,
  generateFactorialPlan,
  toRoman,
  treatmentKey,
  buildModelMatrix,
  generateReplicationSheet,
} from "./design.mjs";

export {
  computeAliasMatrix,
  computeLenthPSE,
  analyzeExperiment,
} from "./analysis.mjs";

export {
  comparePrecision,
  diagnoseRunSheet,
  proposeRepairStrategies,
  applyRepairStrategy,
} from "./repair.mjs";

export {
  canonicalJson,
  sha256Hex,
  createPublicProtocolEnvelope,
  verifyProtocolIntegrity,
  auditExecutionAgainstProtocol,
  compareReplicationEffects,
} from "./protocol.mjs";
