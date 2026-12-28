# HemaSpectra — Bloodstain Age Estimation Using Spectral Regression

An interactive forensic spectroscopy and machine-learning research workbench exploring whether controlled **spectral reflectance** measurements can estimate elapsed time since bloodstain deposition — complete with preprocessing overlays, leak-free grouped cross-validation, hyperparameter tuning, subgroup error audits, CSV import/export, and a dynamically generated Python `scikit-learn` script.

> **Important Note:** The bundled dataset is **simulated practice data** modeled on hemoglobin oxidation kinetics for research-design exploration. Real forensic applications require calibrated laboratory spectrometers, ethically approved samples, and formal oversight. Never treat model estimates or phone photos as an exact crime-scene clock.

![HemaSpectra Overview — 4-panel interactive figure](./docs/images/overview.png)

---

## Table of Contents

1. [Plain-Language (Layman) Explanation](#plain-language-layman-explanation)
2. [Screenshots & Visual Walkthrough](#screenshots--visual-walkthrough)
3. [Technical Explanation](#technical-explanation)
   - [Pipeline & Forensic Question](#pipeline--forensic-question)
   - [Spectroscopic Calibration & Preprocessing](#spectroscopic-calibration--preprocessing)
   - [Regression Algorithms & Hyperparameter Tuning](#regression-algorithms--hyperparameter-tuning)
   - [Validation Design & Preventing Data Leakage](#validation-design--preventing-data-leakage)
   - [Observed Benchmark Results (Simulated Dataset)](#observed-benchmark-results-simulated-dataset)
   - [CSV Data Schema](#csv-data-schema)
   - [Core Evaluation Metrics](#core-evaluation-metrics)
   - [Python Reference Script](#python-reference-script)
4. [Project Structure & Local Development](#project-structure--local-development)
5. [Peer-Reviewed Research Reading](#peer-reviewed-research-reading)
6. [Safety, Ethics & Interpretation Limits](#safety-ethics--interpretation-limits)

---

## Plain-Language (Layman) Explanation

This project explores a simple question: **can we estimate how old a bloodstain is just by measuring how light bounces off it?**

- **How the light clue works:** As blood dries and reacts with air over time, it slowly shifts from bright red to dark brownish-red. Instead of guessing by eye or from a regular phone photo, scientists use a special light sensor (a **spectrometer**) to measure dozens or hundreds of tiny shades of reflected light that human eyes cannot reliably separate.
- **Cleaning up messy measurements:** Real surfaces (cotton, glass, wood, drywall) and changing lighting make scans look artificially brighter, darker, or tilted. The **preprocessing** steps (like SNV and derivatives) act like an audio equalizer—they strip out distracting glare and surface differences so the model focuses only on the actual aging signal.
- **Testing different prediction recipes:** The app compares three math approaches (**PLSR**, **Random Forest**, and **SVR**) to see which predicts stain age most accurately on new samples.
- **Checking honesty (no cheating):** If you scan the exact same bloodstain three times and put two scans in training and one in testing, the computer looks smarter than it really is because it recognizes that sample. This app groups repeated scans of the same physical stain together during testing—and also checks how badly predictions degrade on an unfamiliar surface or instrument.
- **Honest uncertainty:** Every age guess comes with a range (for example, ± a few hours), because temperature, humidity, and surface material can speed up or slow down how blood ages.

---

## Screenshots & Visual Walkthrough

### 1. Overview — 4-Panel Interactive Figure
Mirrors a scientific publication figure: **(a)** visual progression of bloodstain oxidation (0–24 h, clickable to isolate curves), **(b)** reflectance spectra across 400–680 nm with interactive wavelength crosshair, **(c)** 550/525 nm spectral ratio decay with ±1 SD error bars, and **(d)** out-of-fold Predicted vs. Actual Age with dashed identity line (`y = x`), 90% empirical interval band, and `R²` / `RMSE` metrics.

![Overview 4-panel scientific figure](./docs/images/overview.png)

### 2. Spectra — Before vs. After Preprocessing & Calibration Lab
Displays a 10-sample overlay directly contrasting **Raw Reflectance** (widely separated by baseline offsets and scattering) against **Standard Normal Variate (SNV)**, **Savitzky-Golay 1st/2nd Derivatives**, or **SNV + 1st Derivative** (collapsed onto a shared baseline so Q-band and methemoglobin aging shifts stand out). Also includes an interactive dark/white reflectance calibration calculator, an environmental shift simulator, and a filterable CSV schema table.

![Spectra before and after SNV + 1st derivative preprocessing](./docs/images/spectra-preprocessing.png)

### 3. Modeling — Hyperparameter Tuning & Benchmark Console
Split console with preprocessing selection, hyperparameter sliders for PLSR (`n_components`), Random Forest (`n_estimators`, `max_depth`), and RBF ε-SVR (`C`, `gamma`, `epsilon`), an 11-configuration **Hyperparameter Grid Search** leaderboard comparing MAE and RMSE against the PLSR baseline, and a live-synced copyable Python `scikit-learn` script.

![Modeling console and hyperparameter tuning benchmark](./docs/images/modeling-benchmark.png)

### 4. Validation — Leakage Audit & Subgroup Error Breakdown
Contrasts `Naive Random KFold` (replicate leakage) against strict `GroupKFold (sample_id)`, `Leave-One-Source-Out`, `Leave-One-Substrate-Out`, and `Leave-One-Instrument-Out` splits, followed by MAE, RMSE, and signed-bias breakdowns by substrate, elapsed-time range, source group, temperature band, and instrument.

![Validation protocol audit and subgroup error breakdown](./docs/images/validation-breakdown.png)

### 5. Protocol — Experimental Design, Literature & Limits
Documents the 5-stage controlled spectroscopy pipeline, measurement factor matrix, peer-reviewed literature links, operational bottlenecks, and safety/ethics interpretation boundaries.

![Protocol, literature, and interpretation limits](./docs/images/protocol-reading.png)

### 6. Mobile Responsive View
Single-column adaptive layout tested at `390×844` with horizontally scrollable tab navigation and zero horizontal overflow.

<p align="center">
  <img src="./docs/images/mobile-overview.png" alt="Mobile responsive view of HemaSpectra" width="320" />
</p>

### 7. Original Reference Infographic
Source visual brief inspiring the 4-panel figure structure on the Overview screen.

<p align="center">
  <img src="./docs/images/reference-infographic.jpg" alt="Original reference infographic for Bloodstain Age Estimation Using AI" width="360" />
</p>

---

## Technical Explanation

### Pipeline & Forensic Question

> *Can measured spectral changes in a controlled bloodstain sample provide information about elapsed time since deposition?*

This is a **spectroscopy-and-regression** problem, not an ordinary RGB image-classification task:

```
Controlled sample → Spectral instrument → Preprocess spectrum → Regression model → Age estimate + interval
```

| Input / Factor | Why It Matters |
| :--- | :--- |
| **Wavelength channels** (`nm_400`–`nm_680`) | Carry the spectral reflectance response used as model features. |
| **Elapsed time** (`elapsed_hours`) | Continuous target variable for regression. |
| **Substrate** | Surface material (cotton, glass, drywall, wood) alters optical scatter and baseline. |
| **Temperature / humidity** | Environmental conditions accelerate or slow hemoglobin oxidation kinetics. |
| **Instrument / calibration** | Different spectrometers and lamp states introduce offset and slope drift. |
| **Replicate / source group** | Quantifies variation and prevents replicate data leakage across CV folds. |

### Spectroscopic Calibration & Preprocessing

1. **Dark / White Reflectance Calibration**
   $$R(\lambda) = \frac{I(\lambda) - I_{\text{dark}}}{I_{\text{white}} - I_{\text{dark}}}$$

2. **Standard Normal Variate (SNV)** — row-wise centering and scaling per spectrum to eliminate multiplicative light scattering and additive offsets:
   $$x_i(\lambda) = \frac{R_i(\lambda) - \mu_i}{\sigma_i}$$

3. **5-Point Savitzky-Golay 1st Derivative** (polynomial order 2, step $\Delta\lambda = 5\text{ nm}$, interior weights $[-2, -1, 0, 1, 2] / (10\Delta\lambda)$ with exact quadratic endpoint approximations) — removes constant baseline offsets and resolves overlapping oxyhemoglobin Q-band slopes.

4. **5-Point Savitzky-Golay 2nd Derivative** — removes both constant offset and linear slope drift.

5. **Combined SNV + 1st Derivative** — sequential scatter normalization followed by derivative transformation, maximizing robustness across substrates and instruments.

6. **Leak-Free Feature Scaling** — `StandardScaler` is always fit strictly inside each training fold and applied to that fold's held-out test set. All row-wise transforms (SNV, Savitzky-Golay) operate independently per spectrum with zero cross-sample leakage.

### Regression Algorithms & Hyperparameter Tuning

All three regression algorithms execute natively in pure TypeScript inside the browser (zero external ML runtime required):

- **Partial Least Squares Regression (`PLSR`, NIPALS)** — linear latent-variable baseline projecting collinear wavelength channels onto orthogonal components maximizing covariance with `elapsed_hours`. Tuned over `n_components ∈ {2, 4, 6, 8, 10}`.
- **Random Forest Regressor** — deterministic seeded bootstrap ensemble of regression trees with random feature subsampling (`mtry ≈ 0.35p`). Tuned over `(n_estimators, max_depth) ∈ {(15, 5), (25, 7), (40, 9)}`.
- **Support Vector Regression (`RBF ε-SVR`)** — epsilon-insensitive RBF-kernel regression solved via dual coordinate descent with soft-thresholding on `βᵢ = αᵢ − α*ᵢ ∈ [-C, C]`. Tuned over `(C, γ, ε) ∈ {(5, 0.015, 0.4), (25, 0.03, 0.4), (60, 0.05, 0.3)}`.

### Validation Design & Preventing Data Leakage

The workbench implements five split protocols:

- **`GroupKFold (sample_id)`** *(default)* — guarantees zero physical `sample_id` overlap between training and test folds so repeated replicate scans cannot leak.
- **`Leave-One-Source-Out`** — holds out an entire biological `source_group` per fold.
- **`Leave-One-Substrate-Out`** — evaluates generalization on a surface material unseen during training.
- **`Leave-One-Instrument-Out`** — evaluates cross-spectrometer calibration transfer.
- **`Naive Random KFold` *(Leaky)*** — shuffles individual rows across folds to visibly demonstrate how replicate leakage inflates `R²` and understates real error.

### Observed Benchmark Results (Simulated Dataset)

On the bundled simulated dataset (`150` spectra, `50` physical samples, `57` wavelength channels from `400–680 nm`, `5`-fold `GroupKFold` by `sample_id`):

| Preprocessing | Model (Best Tuned Params) | MAE (h) | RMSE (h) | R² |
| :--- | :--- | :---: | :---: | :---: |
| **Raw Reflectance** | PLSR (`n_components=6`, default) | `2.04` | `2.59` | `0.890` |
| **SNV + 1st Derivative** | **PLSR** (`n_components=2`) | **`1.443`** | **`1.952`** | **`0.938`** |
| **SNV + 1st Derivative** | **SVR (RBF)** (`C=5, γ=0.015`) | `1.537` | `2.064` | `0.930` |
| **SNV + 1st Derivative** | **Random Forest** (`trees=25, depth=7`) | `1.729` | `2.277` | `0.915` |

*Applying SNV + 1st Derivative reduced PLSR cross-validated RMSE by ~25% compared to raw calibrated reflectance.*

### CSV Data Schema

Upload your own controlled measurement CSV via **Import CSV** or download the bundled template via **Export CSV**:

| Column | Required | Description |
| :--- | :---: | :--- |
| `sample_id` | Yes | Unique physical stain identifier used for `GroupKFold` |
| `elapsed_hours` | Yes | Numeric ground-truth elapsed time since deposition |
| `nm_*` (min 5 channels) | Yes | Numeric calibrated reflectance values (e.g., `nm_400`, `nm_405`, …, `nm_680`) |
| `source_group` | Optional | Biological donor/source unit identifier |
| `substrate` | Optional | Surface material label |
| `temperature` | Optional | Ambient temperature (°C) |
| `humidity` | Optional | Relative humidity (% RH) |
| `instrument_id` | Optional | Spectrometer / calibration identifier |
| `replicate_id` | Optional | Scan replicate index |

### Core Evaluation Metrics

- **RMSE:** $\sqrt{\frac{1}{n}\sum_{i=1}^{n}(y_i - \hat{y}_i)^2}$
- **MAE:** $\frac{1}{n}\sum_{i=1}^{n}|y_i - \hat{y}_i|$
- **MAPE:** $\frac{100}{n}\sum_{y_i \ge 0.5}\left|\frac{y_i - \hat{y}_i}{y_i}\right|$ *(guarded against division by zero at `0 h`)*
- **R²:** $1 - \frac{\sum (y_i - \hat{y}_i)^2}{\sum (y_i - \bar{y})^2}$
- **90% Empirical Prediction Interval:** $\hat{y} \pm q_{0.90}(|y - \hat{y}|)$ derived from out-of-fold residuals

### Python Reference Script

The **Modeling** tab automatically generates a ready-to-run Python script matching your selected preprocessing transform, cross-validation strategy, and hyperparameter grids using `numpy`, `pandas`, `scipy.signal.savgol_filter`, `scikit-learn`'s `Pipeline`, `FunctionTransformer`, `GroupKFold`, `LeaveOneGroupOut`, `GridSearchCV`, `PLSRegression`, `RandomForestRegressor`, and `SVR`.

---

## Project Structure & Local Development

```
├── src/
│   ├── App.tsx                         # Root state, CV runner, tab router & CSV modal wiring
│   ├── index.css                       # Tailwind v4 theme (IBM Plex Sans / Mono)
│   ├── lib/
│   │   ├── types.ts                    # Core TypeScript domain types
│   │   ├── preprocessing.ts            # Reflectance calibration, SNV, Savitzky-Golay 1st/2nd deriv, StandardScaler
│   │   ├── dataset.ts                  # Seeded hemoglobin kinetics simulator, ratio decay & CSV parser/exporter
│   │   ├── ml.ts                       # NIPALS PLSR, Random Forest, RBF ε-SVR, CV splitters, Grid Search & metrics
│   │   ├── pythonScript.ts             # Dynamic scikit-learn pipeline generator
│   │   └── ml.test.ts                  # Deterministic unit tests (node:test)
│   └── components/
│       ├── TopNav.tsx                  # 3-zone header + responsive mobile nav
│       ├── OverviewView.tsx            # 4-panel figure, KPI row, live probe estimator & equations
│       ├── SpectraView.tsx             # Before/After preprocessing overlays, calibration lab, schema table
│       ├── ModelingView.tsx            # Split console, tuning sliders, benchmark leaderboard & Python code
│       ├── ValidationView.tsx          # Split audit & subgroup error breakdowns
│       ├── ProtocolView.tsx            # Pipeline, factors table, literature & limits
│       ├── ImportCSVModal.tsx          # CSV upload/paste validator modal
│       └── charts/                     # Pure SVG scientific visualizations
├── docs/images/                        # Documentation screenshots & reference infographic
└── package.json
```

### Run Locally

```bash
npm install
npm run dev
```

### Run Unit Tests & Type Checks

```bash
npx --yes tsx --test src/lib/ml.test.ts
npm run lint
npm run build
```

---

## Peer-Reviewed Research Reading

- [Reflectance spectroscopy study (2011)](https://pubmed.ncbi.nlm.nih.gov/21723678/) — PubMed `PMID 21723678`
- [Hyperspectral imaging study (2023)](https://pubmed.ncbi.nlm.nih.gov/37331047/) — PubMed `PMID 37331047`
- [ATR-FTIR and machine learning study (2025)](https://pubs.rsc.org/en/content/articlelanding/2025/nj/d5nj01072a/unauth) — RSC *New Journal of Chemistry*
- [Recent reflectance / multivariate study (2026)](https://pubmed.ncbi.nlm.nih.gov/43119649/) — PubMed `PMID 43119649`

---

## Safety, Ethics & Interpretation Limits

- This repository is a **research design and educational tool**, not a biological sample collection protocol.
- Accessing calibrated instrumentation and ethically approved, controlled datasets is the primary bottleneck in forensic bloodstain ageing—not model code.
- **Do not** fabricate datasets from web images or treat color shifts in smartphone photographs as equivalent to controlled reflectance spectroscopy.
- **Never** present a regression model output as an exact crime-scene clock; environmental conditions and substrate variation can dominate prediction error.
- Conduct real biological experiments only under qualified laboratory oversight with appropriate institutional approvals.
