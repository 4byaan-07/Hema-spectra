import type { ModelParams, ModelType, PreprocessType, ValidationMode } from './types';

export function generatePythonScript(options: {
  preprocess: PreprocessType;
  model: ModelType;
  validationMode: ValidationMode;
  params: ModelParams;
}): string {
  const { preprocess, model, validationMode, params } = options;

  const preprocessStepCode =
    preprocess === 'raw'
      ? `        ("scaler", StandardScaler()),`
      : preprocess === 'snv'
      ? `        ("snv", FunctionTransformer(snv_transform, validate=False)),
        ("scaler", StandardScaler()),`
      : preprocess === 'first_derivative'
      ? `        ("savgol_d1", FunctionTransformer(first_derivative, validate=False)),
        ("scaler", StandardScaler()),`
      : preprocess === 'snv_first_derivative'
      ? `        ("snv", FunctionTransformer(snv_transform, validate=False)),
        ("savgol_d1", FunctionTransformer(first_derivative, validate=False)),
        ("scaler", StandardScaler()),`
      : `        ("savgol_d2", FunctionTransformer(second_derivative, validate=False)),
        ("scaler", StandardScaler()),`;

  const cvSetup =
    validationMode === 'naive_kfold'
      ? `# WARNING: Row-level KFold leaks replicate spectra from identical sample_id
cv = KFold(n_splits=5, shuffle=True, random_state=42)
groups = None`
      : validationMode === 'leave_substrate'
      ? `# Out-of-domain generalization across unseen substrates
cv = LeaveOneGroupOut()
groups = df["substrate"].to_numpy()`
      : validationMode === 'leave_instrument'
      ? `# Cross-instrument calibration transfer validation
cv = LeaveOneGroupOut()
groups = df["instrument_id"].to_numpy()`
      : validationMode === 'group_source'
      ? `# Cross-source group holdout validation
cv = LeaveOneGroupOut()
groups = df["source_group"].to_numpy()`
      : `# Strict grouped CV: repeated spectra from the same physical sample stay together
cv = GroupKFold(n_splits=5)
groups = df["sample_id"].to_numpy()`;

  const activeHighlight =
    model === 'plsr'
      ? `PLSRegression(n_components=${params.plsrComponents})`
      : model === 'random_forest'
      ? `RandomForestRegressor(n_estimators=${params.rfEstimators}, max_depth=${params.rfMaxDepth}, random_state=42)`
      : `SVR(kernel="rbf", C=${params.svrC}, gamma=${params.svrGamma}, epsilon=${params.svrEpsilon})`;

  return `import numpy as np
import pandas as pd
from scipy.signal import savgol_filter
from sklearn.cross_decomposition import PLSRegression
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GridSearchCV, GroupKFold, KFold, LeaveOneGroupOut, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, StandardScaler
from sklearn.svm import SVR

# --- 1. Spectroscopic preprocessing functions (row-wise, zero cross-sample leakage) ---
def snv_transform(X):
    """Standard Normal Variate: centers and scales each spectrum individually."""
    X = np.asarray(X, dtype=float)
    mean = X.mean(axis=1, keepdims=True)
    std = np.where(X.std(axis=1, keepdims=True) < 1e-12, 1.0, X.std(axis=1, keepdims=True))
    return (X - mean) / std

def first_derivative(X, window_length=5, polyorder=2, delta=5.0):
    """Savitzky-Golay 1st derivative removes constant baseline offsets."""
    return savgol_filter(np.asarray(X, dtype=float), window_length, polyorder, deriv=1, delta=delta, axis=1)

def second_derivative(X, window_length=5, polyorder=2, delta=5.0):
    """Savitzky-Golay 2nd derivative removes offset + linear tilt."""
    return savgol_filter(np.asarray(X, dtype=float), window_length, polyorder, deriv=2, delta=delta, axis=1)

# --- 2. Load measurement table following the clean schema ---
df = pd.read_csv("spectra.csv")
wl_cols = [c for c in df.columns if c.startswith("nm_")]
X = df[wl_cols].to_numpy()
y = df["elapsed_hours"].to_numpy()

${cvSetup}

# Active configuration preview: ${activeHighlight}
def make_pipe(estimator):
    return Pipeline([
${preprocessStepCode}
        ("model", estimator),
    ])

# --- 3. Hyperparameter grids comparing non-linear models vs. PLSR baseline ---
search_specs = {
    "PLSR (Baseline)": (
        PLSRegression(),
        {"model__n_components": [2, 4, 6, 8, 10]},
    ),
    "Random Forest": (
        RandomForestRegressor(random_state=42, n_jobs=-1),
        {
            "model__n_estimators": [15, 25, 40, 100],
            "model__max_depth": [5, 7, 9, None],
        },
    ),
    "SVR (RBF)": (
        SVR(kernel="rbf"),
        {
            "model__C": [5, 25, 60],
            "model__gamma": [0.015, 0.03, 0.05, "scale"],
            "model__epsilon": [0.3, 0.4],
        },
    ),
}

results = []
for name, (estimator, grid) in search_specs.items():
    search = GridSearchCV(
        make_pipe(estimator),
        param_grid=grid,
        scoring="neg_root_mean_squared_error",
        cv=cv,
        n_jobs=-1,
    )
    search.fit(X, y, groups=groups)
    pred = cross_val_predict(search.best_estimator_, X, y, cv=cv, groups=groups).ravel()

    mae = mean_absolute_error(y, pred)
    rmse = mean_squared_error(y, pred) ** 0.5
    r2 = r2_score(y, pred)
    results.append((name, mae, rmse, r2, search.best_params_))

summary = pd.DataFrame(results, columns=["Model", "MAE (h)", "RMSE (h)", "R2", "Best Params"])
print(summary.sort_values("RMSE (h)").to_string(index=False))
`;
}
