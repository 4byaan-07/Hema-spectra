import React, { useMemo, useState } from 'react';
import { TopNav, type NavTab } from './components/TopNav';
import { OverviewView } from './components/OverviewView';
import { SpectraView } from './components/SpectraView';
import { ModelingView } from './components/ModelingView';
import { ValidationView } from './components/ValidationView';
import { ProtocolView } from './components/ProtocolView';
import { ImportCSVModal } from './components/ImportCSVModal';
import { datasetToCSV, generateSimulatedDataset } from './lib/dataset';
import {
  DEFAULT_MODEL_PARAMS,
  runCrossValidation,
  runHyperparameterSweep,
} from './lib/ml';
import type {
  GridSearchCandidate,
  HyperparameterSweepResult,
  ModelParams,
  ModelType,
  PreprocessType,
  SpectralDataset,
  ValidationMode,
} from './lib/types';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [dataset, setDataset] = useState<SpectralDataset>(() =>
    generateSimulatedDataset(202604)
  );
  const [model, setModel] = useState<ModelType>('plsr');
  const [preprocess, setPreprocess] = useState<PreprocessType>('raw');
  const [validationMode, setValidationMode] = useState<ValidationMode>('group_sample');
  const [params, setParams] = useState<ModelParams>(DEFAULT_MODEL_PARAMS);

  const [sweepResult, setSweepResult] = useState<HyperparameterSweepResult | null>(null);
  const [isSweeping, setIsSweeping] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const cvResult = useMemo(
    () => runCrossValidation(dataset.records, model, preprocess, validationMode, params),
    [dataset.records, model, preprocess, validationMode, params]
  );

  // Clear stale sweep whenever dataset, preprocessing, or split protocol changes
  const handleChangePreprocess = (next: PreprocessType) => {
    setPreprocess(next);
    setSweepResult(null);
  };

  const handleChangeValidation = (next: ValidationMode) => {
    setValidationMode(next);
    setSweepResult(null);
  };

  const handleImportDataset = (next: SpectralDataset) => {
    setDataset(next);
    setSweepResult(null);
  };

  const handleResetDemo = () => {
    setDataset(generateSimulatedDataset(202604));
    setSweepResult(null);
  };

  const handleRunSweep = () => {
    setIsSweeping(true);
    // Defer heavy sync computation one frame so button state paints smoothly
    window.setTimeout(() => {
      const result = runHyperparameterSweep(
        dataset.records,
        preprocess,
        validationMode,
        params
      );
      setSweepResult(result);
      setIsSweeping(false);
    }, 20);
  };

  const handleApplyCandidate = (candidate: GridSearchCandidate) => {
    setModel(candidate.model);
    setParams((prev) => ({ ...prev, ...candidate.params }));
  };

  const handleDownloadCSV = () => {
    const csv = datasetToCSV(dataset);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = dataset.isSimulated ? 'spectra_simulated.csv' : 'spectra_export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
      <TopNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenImport={() => setIsImportOpen(true)}
      />

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-7">
        {activeTab === 'overview' && (
          <OverviewView
            dataset={dataset}
            cvResult={cvResult}
            model={model}
            preprocess={preprocess}
            validationMode={validationMode}
            params={params}
            onChangeModel={setModel}
            onChangePreprocess={handleChangePreprocess}
            onChangeValidation={handleChangeValidation}
            onNavigate={handleSelectTab}
          />
        )}

        {activeTab === 'spectra' && (
          <SpectraView
            dataset={dataset}
            preprocess={preprocess}
            onChangePreprocess={handleChangePreprocess}
            onDownloadCSV={handleDownloadCSV}
          />
        )}

        {activeTab === 'modeling' && (
          <ModelingView
            cvResult={cvResult}
            model={model}
            preprocess={preprocess}
            validationMode={validationMode}
            params={params}
            sweepResult={sweepResult}
            isSweeping={isSweeping}
            onChangeModel={setModel}
            onChangePreprocess={handleChangePreprocess}
            onChangeValidation={handleChangeValidation}
            onChangeParams={setParams}
            onRunSweep={handleRunSweep}
            onApplyCandidate={handleApplyCandidate}
          />
        )}

        {activeTab === 'validation' && (
          <ValidationView
            dataset={dataset}
            cvResult={cvResult}
            model={model}
            preprocess={preprocess}
            params={params}
          />
        )}

        {activeTab === 'protocol' && <ProtocolView />}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>
            HemaSpectra · Controlled bloodstain spectroscopy and regression research workbench
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleDownloadCSV}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('protocol')}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Safety & Limitations
            </button>
          </div>
        </div>
      </footer>

      <ImportCSVModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImport={handleImportDataset}
        onDownloadTemplate={handleDownloadCSV}
        onResetDemo={handleResetDemo}
        isUsingSimulated={dataset.isSimulated}
      />
    </div>
  );
}
