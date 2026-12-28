import React, { useState } from 'react';
import { ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';

const PIPELINE_STAGES = [
  { step: '01', title: 'Controlled sample', detail: 'Known deposition time, substrate, and source group' },
  { step: '02', title: 'Spectral instrument', detail: 'Dark/white calibrated reflectance across wavelengths' },
  { step: '03', title: 'Preprocess spectrum', detail: 'SNV and Savitzky-Golay derivative correction' },
  { step: '04', title: 'Regression model', detail: 'PLSR baseline vs. Random Forest and RBF SVR' },
  { step: '05', title: 'Age estimate + interval', detail: 'Out-of-fold point estimate with empirical uncertainty' },
];

const FACTORS = [
  { input: 'Wavelength channels', why: 'Carry the spectral response used as model features.' },
  { input: 'Elapsed time', why: 'Target label for regression or age-bin classification.' },
  { input: 'Substrate', why: 'Surface material may change the measured optical response.' },
  { input: 'Temperature / humidity', why: 'Environmental conditions can accelerate or slow the ageing process.' },
  { input: 'Instrument / calibration', why: 'Different devices and calibration states can shift measurements.' },
  { input: 'Replicate / source group', why: 'Needed to quantify variation and prevent data leakage across folds.' },
];

const REFERENCES = [
  {
    year: '2011',
    title: 'Reflectance spectroscopy study',
    journal: 'PubMed · PMID 21723678',
    url: 'https://pubmed.ncbi.nlm.nih.gov/21723678/',
  },
  {
    year: '2023',
    title: 'Hyperspectral imaging study',
    journal: 'PubMed · PMID 37331047',
    url: 'https://pubmed.ncbi.nlm.nih.gov/37331047/',
  },
  {
    year: '2025',
    title: 'ATR-FTIR and machine learning study',
    journal: 'RSC New Journal of Chemistry',
    url: 'https://pubs.rsc.org/en/content/articlelanding/2025/nj/d5nj01072a/unauth',
  },
  {
    year: '2026',
    title: 'Recent reflectance / multivariate study',
    journal: 'PubMed · PMID 43119649',
    url: 'https://pubmed.ncbi.nlm.nih.gov/43119649/',
  },
];

export const ProtocolView: React.FC = () => {
  const [showRefImage, setShowRefImage] = useState(false);

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Experimental Protocol, Literature & Interpretation Limits
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-[70ch]">
          This project is a spectroscopy-and-regression research design framework — not an ordinary image-classification task and not a biological sample collection protocol.
        </p>
      </div>

      {/* 5-Stage Pipeline */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <h2 className="text-sm font-semibold text-slate-900 mb-4">
          Controlled Spectroscopy Pipeline
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {PIPELINE_STAGES.map((stage, i) => (
            <div key={stage.step} className="relative flex flex-col gap-1.5 pt-2 border-t-2 border-slate-200">
              <span className="font-mono text-[11px] font-semibold text-[#991B1B]">
                {stage.step}. {stage.title}
              </span>
              <p className="text-xs text-slate-600 leading-relaxed">
                {stage.detail}
              </p>
              {i < PIPELINE_STAGES.length - 1 && (
                <span aria-hidden="true" className="hidden lg:block absolute -top-[10px] right-0 text-slate-300 text-xs">
                  →
                </span>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Input Factor Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Measurement Factors & Why They Matter
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-2.5 px-6 font-medium">Input / Factor</th>
                <th className="py-2.5 px-6 font-medium">Why It Matters</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {FACTORS.map((f) => (
                <tr key={f.input}>
                  <td className="py-3 px-6 font-medium text-slate-900 whitespace-nowrap">{f.input}</td>
                  <td className="py-3 px-6 text-slate-600">{f.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Research Reading */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Peer-Reviewed Research Reading
          </h2>
          <ul className="divide-y divide-slate-100">
            {REFERENCES.map((ref) => (
              <li key={ref.url} className="py-3 flex items-baseline justify-between gap-4">
                <div>
                  <a
                    href={ref.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-sm font-medium text-slate-900 hover:text-[#991B1B] inline-flex items-center gap-1.5"
                  >
                    <span>{ref.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  </a>
                  <div className="text-xs text-slate-500 font-mono mt-0.5">
                    {ref.year} · {ref.journal}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Safety & Operational Limits */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Why Operationalization Is Hard
          </h2>
          <ul className="space-y-3 text-xs text-slate-600 leading-relaxed list-disc pl-4">
            <li>
              <strong className="text-slate-900">Instrument & ethics bottleneck:</strong> The main barrier is access to a calibrated spectrometer and ethically approved measurements — not regression code.
            </li>
            <li>
              <strong className="text-slate-900">Never fabricate from web images:</strong> Smartphone photographs and RGB color shifts are not equivalent to controlled reflectance spectroscopy.
            </li>
            <li>
              <strong className="text-slate-900">Safety & oversight:</strong> Work only under qualified laboratory oversight with formal institutional approvals.
            </li>
            <li>
              <strong className="text-slate-900">Interpretation boundary:</strong> Never present a model estimate as an exact crime-scene clock. Temperature, humidity, and substrate variation can dominate prediction error.
            </li>
          </ul>
        </section>
      </div>

      {/* Collapsible original reference attachment */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <button
          type="button"
          onClick={() => setShowRefImage((v) => !v)}
          aria-expanded={showRefImage}
          className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Attached Reference Infographic
            </div>
            <div className="text-xs text-slate-500">
              Source visual brief inspiring the 4-panel interactive figure on Overview.
            </div>
          </div>
          {showRefImage ? (
            <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
          )}
        </button>

        {showRefImage && (
          <div className="p-6 border-t border-slate-200 bg-slate-50 flex justify-center">
            <img
              src="/assets/aistudio/Screenshot_2026-12-29-00-29-39-785_com.instagram.android_c7137a36.jpg"
              alt="Reference infographic titled Bloodstain Age Estimation Using AI showing sample progression, reflectance spectra, 525/550 nm ratio decay, and predicted vs actual scatter plot"
              referrerPolicy="no-referrer"
              className="max-w-sm w-full rounded border border-slate-200 shadow-sm"
            />
          </div>
        )}
      </section>
    </div>
  );
};
