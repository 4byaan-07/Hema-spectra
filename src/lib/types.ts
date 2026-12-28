export type SubstrateType = 'cotton' | 'glass' | 'drywall' | 'wood';
export type InstrumentId = 'spec_a' | 'spec_b';
export type SourceGroup = 'donor_01' | 'donor_02' | 'donor_03';

export interface SpectralRecord {
  rowId: number;
  sample_id: string;
  source_group: SourceGroup | string;
  substrate: SubstrateType | string;
  temperature: number; // °C
  humidity: number; // % RH
  elapsed_hours: number;
  instrument_id: InstrumentId | string;
  replicate_id: string;
  wavelengths: number[];
  reflectance: number[]; // Raw calibrated reflectance R(λ)
}

export interface SpectralDataset {
  name: string;
  isSimulated: boolean;
  wavelengths: number[];
  records: SpectralRecord[];
}

export type PreprocessType =
  | 'raw'
  | 'snv'
  | 'first_derivative'
  | 'snv_first_derivative'
  | 'second_derivative';

export type ModelType = 'plsr' | 'random_forest' | 'svr';

export type ValidationMode =
  | 'group_sample'
  | 'group_source'
  | 'leave_substrate'
  | 'leave_instrument'
  | 'naive_kfold';

export interface ModelParams {
  plsrComponents: number;
  rfEstimators: number;
  rfMaxDepth: number;
  svrC: number;
  svrGamma: number;
  svrEpsilon: number;
}

export interface PredictionPoint {
  rowId: number;
  sample_id: string;
  source_group: string;
  substrate: string;
  instrument_id: string;
  temperature: number;
  humidity: number;
  actual: number;
  predicted: number;
  residual: number; // actual - predicted
  lowerBound: number;
  upperBound: number;
  foldLabel: string;
}

export interface MetricsSummary {
  mae: number;
  rmse: number;
  mape: number; // Calculated on samples with actual >= 0.5h to avoid division by 0
  r2: number;
  nSamples: number;
  residualQuantile90: number;
  coverage90: number;
}

export interface CVRunResult {
  model: ModelType;
  preprocess: PreprocessType;
  validationMode: ValidationMode;
  params: ModelParams;
  metrics: MetricsSummary;
  predictions: PredictionPoint[];
  elapsedMs: number;
  foldCount: number;
  isLeaky: boolean;
  notes: string;
}

export interface SubgroupErrorRow {
  group: string;
  count: number;
  mae: number;
  rmse: number;
  meanBias: number; // mean(predicted - actual)
  r2: number | null;
}

export interface GridSearchCandidate {
  id: string;
  model: ModelType;
  paramLabel: string;
  params: Partial<ModelParams>;
  mae: number;
  rmse: number;
  mape: number;
  r2: number;
  elapsedMs: number;
  isBestForModel: boolean;
  deltaMaeVsPlsr: number;
  deltaRmseVsPlsr: number;
}

export interface HyperparameterSweepResult {
  preprocess: PreprocessType;
  validationMode: ValidationMode;
  candidates: GridSearchCandidate[];
  bestByModel: Record<ModelType, GridSearchCandidate>;
  bestOverall: GridSearchCandidate;
  totalElapsedMs: number;
}
