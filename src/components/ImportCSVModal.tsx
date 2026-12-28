import React, { useRef, useState } from 'react';
import { X, Upload, Download, RotateCcw, AlertCircle } from 'lucide-react';
import { parseSpectraCSV } from '../lib/dataset';
import type { SpectralDataset } from '../lib/types';

interface ImportCSVModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (dataset: SpectralDataset) => void;
  onDownloadTemplate: () => void;
  onResetDemo: () => void;
  isUsingSimulated: boolean;
}

export const ImportCSVModal: React.FC<ImportCSVModalProps> = ({
  isOpen,
  onClose,
  onImport,
  onDownloadTemplate,
  onResetDemo,
  isUsingSimulated,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const processCSV = (text: string, name: string) => {
    const res = parseSpectraCSV(text, name);
    if (res.error || !res.dataset) {
      setError(res.error ?? 'Could not parse CSV file.');
      return;
    }
    setError(null);
    setPasteText('');
    onImport(res.dataset);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      processCSV(String(reader.result ?? ''), file.name);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-csv-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="import-csv-title" className="text-base font-semibold text-slate-900">
              Import Spectral Measurement CSV
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              One row per measurement with explicit sample grouping and wavelength columns.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded p-3 space-y-1">
            <p className="font-medium text-slate-800">Required schema columns</p>
            <p className="font-mono text-[11px] text-slate-600 break-words">
              sample_id, elapsed_hours, nm_400, nm_405, ... (min 5 numeric nm_* channels)
            </p>
            <p className="text-[11px] text-slate-500">
              Optional metadata: source_group, substrate, temperature, humidity, instrument_id, replicate_id
            </p>
          </div>

          {/* File picker */}
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="sr-only"
              id="csv-file-input"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#991B1B] rounded-md hover:bg-[#7F1D1D] transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Choose CSV file</span>
            </button>
            <button
              type="button"
              onClick={onDownloadTemplate}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download template CSV</span>
            </button>
            {!isUsingSimulated && (
              <button
                type="button"
                onClick={() => {
                  onResetDemo();
                  setError(null);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Restore demo data</span>
              </button>
            )}
          </div>

          {/* Paste CSV */}
          <div>
            <label htmlFor="csv-paste-area" className="block text-xs font-medium text-slate-700 mb-1.5">
              Or paste CSV text
            </label>
            <textarea
              id="csv-paste-area"
              rows={5}
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                if (error) setError(null);
              }}
              placeholder="sample_id,source_group,substrate,temperature,humidity,elapsed_hours,instrument_id,replicate_id,nm_400,nm_450,nm_525,nm_550,nm_600"
              className="w-full font-mono text-[11px] p-3 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#991B1B] focus:border-[#991B1B]"
            />
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2 text-xs text-[#991B1B] bg-red-50 border border-red-200 rounded p-3">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-3 bg-slate-50 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              if (!pasteText.trim()) {
                setError('Select a CSV file or paste CSV rows before importing.');
                return;
              }
              processCSV(pasteText, 'pasted_spectra.csv');
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Parse and load
          </button>
        </div>
      </div>
    </div>
  );
};
