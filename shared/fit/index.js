// Öffentliche API der Passform-Engine v2.

export { AXIS_CLASS, AXES, axisLabel, axisClassOf, canonicalAxis } from './axes.js';
export { parseMeasureValue, normalizeSizeLabel, matchOwnedSize } from './parse.js';
export { normalizeChart, fromLegacyChart, readChart, chartIssues, detectKind, detectUnit, detectChartType } from './chart.js';
export {
  REGIONS_BY_CATEGORY,
  REGION_LABELS,
  FIT_LABELS,
  regionsFor,
  decisiveRegions,
  regionAxes,
  axisRegion,
  isModeled,
  scaleFor,
  valueLabel,
  legacyFitToValue,
  valueToLegacyFit,
  deriveOverallFit,
} from './feedback.js';
export { parseFitNote, suggestFeedback } from './notes.js';
export { ENGINE_VERSION, THRESHOLDS } from './config.js';
export { findDuplicates } from './duplicates.js';
export { buildObservations, estimateIdeal, fitWindows } from './model.js';
export { predictFit, brandMemory } from './predict.js';
export { estimateBody, predictBodyChart } from './body.js';
export { explainVerdict, formatCm, verdictWord } from './explain.js';
