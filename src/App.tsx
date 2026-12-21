import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  SlidersHorizontal,
} from 'lucide-react';
import { SolarClayScene } from './components/SolarClayScene.tsx';
import type { FlowMode } from './components/SolarClayScene.tsx';
import { ResultOverlay } from './components/ResultOverlay.tsx';
import { UnitPricesModal } from './components/UnitPricesModal.tsx';
import type {
  BuildingType,
  CableRunPreset,
  InputMode,
  ParsedSpecData,
  RegionId,
  SolarCalculationResult,
  TariffSpendRange,
  UnitPricing,
} from './shared/solarTypes.ts';

type WizardStep = 1 | 2 | 3 | 4;

const FALLBACK_REGIONS = [
  { id: 'accra' as RegionId, name: 'Accra / Tema', psh: 4.8 },
  { id: 'kumasi' as RegionId, name: 'Kumasi', psh: 4.6 },
  { id: 'takoradi' as RegionId, name: 'Takoradi', psh: 4.9 },
  { id: 'tamale' as RegionId, name: 'Tamale', psh: 5.5 },
];

const FALLBACK_RANGES: Record<BuildingType, TariffSpendRange> = {
  house: {
    minGhs: 100,
    maxGhs: 4500,
    minKwh: 52,
    maxKwh: 1835,
    description: 'Based on 2026 ECG residential tariffs (₵1.91–₵2.52/kWh).',
  },
  store: {
    minGhs: 150,
    maxGhs: 6500,
    minKwh: 70,
    maxKwh: 2500,
    description: 'Based on 2026 ECG commercial tariffs (₵2.15–₵2.65/kWh).',
  },
};

export default function App() {
  const [spec, setSpec] = useState<ParsedSpecData | null>(null);
  const [step, setStep] = useState<WizardStep>(1);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [buildingType, setBuildingType] = useState<BuildingType>('house');
  const [step1Selected, setStep1Selected] = useState(false);

  const [acChoice, setAcChoice] = useState<boolean | null>(null);
  const [pumpChoice, setPumpChoice] = useState<boolean | null>(null);

  const [regionId, setRegionId] = useState<RegionId>('accra');
  const [step3Selected, setStep3Selected] = useState(false);

  const [inputMode, setInputMode] = useState<InputMode>('ghs');
  const [monthlyInput, setMonthlyInput] = useState<string>('');

  const [cablePresetOverride, setCablePresetOverride] = useState<
    CableRunPreset | undefined
  >(undefined);

  const [flowMode, setFlowMode] = useState<FlowMode>('day');
  const [currency, setCurrency] = useState<'GHS' | 'USD'>('GHS');

  const [customPricing, setCustomPricing] = useState<UnitPricing | null>(null);
  const [customFxGhs, setCustomFxGhs] = useState<number | null>(null);
  const [isPricesOpen, setIsPricesOpen] = useState(false);

  const [result, setResult] = useState<SolarCalculationResult | null>(null);
  const [isResultOpen, setIsResultOpen] = useState(false);
  const [isCalculating, setIsCalculating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const dropdownWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch('/api/spec')
      .then((res) => res.json())
      .then((data: ParsedSpecData) => {
        setSpec(data);
        setCustomPricing(data.defaultPricing);
        setCustomFxGhs(data.constants.fxGhs);
      })
      .catch(() => {
        // Silent fallback to defaults
      });
  }, []);

  useEffect(() => {
    const onDocPointerDown = (e: MouseEvent) => {
      if (
        dropdownWrapRef.current &&
        !dropdownWrapRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const activeRange = (spec?.tariffRanges ?? FALLBACK_RANGES)[buildingType];

  const validateMonthlyInput = useCallback(
    (rawVal: string, mode: InputMode, range: TariffSpendRange): string | null => {
      if (!rawVal.trim()) return null;
      const numeric = Number(rawVal);
      if (!Number.isFinite(numeric)) {
        return 'Enter a valid monthly electricity number.';
      }
      if (mode === 'ghs') {
        if (numeric < range.minGhs || numeric > range.maxGhs) {
          return `Enter an ECG monthly bill between ₵${range.minGhs.toLocaleString('en-US')} and ₵${range.maxGhs.toLocaleString('en-US')}.`;
        }
      } else {
        if (numeric < range.minKwh || numeric > range.maxKwh) {
          return `Enter monthly usage between ${range.minKwh.toLocaleString('en-US')} kWh and ${range.maxKwh.toLocaleString('en-US')} kWh.`;
        }
      }
      return null;
    },
    [],
  );

  const hasAc = Boolean(acChoice);
  const hasWaterPump = Boolean(pumpChoice);

  const runCalculation = useCallback(
    async (openOverlayOnSuccess: boolean) => {
      const trimmed = monthlyInput.trim();
      const previewVal = trimmed ? Number(trimmed) : buildingType === 'house' ? 650 : 950;

      if (openOverlayOnSuccess) {
        if (!trimmed) {
          setErrorMsg('Enter your monthly ECG bill to calculate.');
          return;
        }
        const rangeErr = validateMonthlyInput(trimmed, inputMode, activeRange);
        if (rangeErr) {
          setErrorMsg(rangeErr);
          return;
        }
      } else {
        if (trimmed && validateMonthlyInput(trimmed, inputMode, activeRange)) {
          return;
        }
      }

      setErrorMsg(null);
      if (openOverlayOnSuccess) setIsCalculating(true);

      try {
        const res = await fetch('/api/calculate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            buildingType,
            regionId,
            inputMode,
            monthlyValue: previewVal,
            hasAc,
            hasWaterPump,
            hasInductiveHeavyLoad: hasAc || hasWaterPump,
            cableRunPreset: cablePresetOverride,
            customPricing: customPricing ?? undefined,
            customFxGhs: customFxGhs ?? undefined,
          }),
        });

        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || 'Calculation failed');
        }

        const data: SolarCalculationResult = await res.json();
        setResult(data);

        if (openOverlayOnSuccess) {
          setIsResultOpen(true);
        }
      } catch (err) {
        if (openOverlayOnSuccess) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to calculate system.',
          );
        }
      } finally {
        if (openOverlayOnSuccess) setIsCalculating(false);
      }
    },
    [
      buildingType,
      regionId,
      inputMode,
      monthlyInput,
      hasAc,
      hasWaterPump,
      cablePresetOverride,
      customPricing,
      customFxGhs,
      activeRange,
      validateMonthlyInput,
    ],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runCalculation(false);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [runCalculation]);

  const handleBuildingSelect = (nextType: BuildingType) => {
    setBuildingType(nextType);
    setStep1Selected(true);
    setCablePresetOverride(undefined);
    setErrorMsg(null);
    setDropdownOpen(false);
  };

  const handleAcSelect = (val: boolean) => {
    setAcChoice(val);
    if (pumpChoice !== null) {
      setDropdownOpen(false);
    }
  };

  const handlePumpSelect = (val: boolean) => {
    setPumpChoice(val);
    if (acChoice !== null) {
      setDropdownOpen(false);
    }
  };

  const handleRegionSelect = (nextRegion: RegionId) => {
    setRegionId(nextRegion);
    setStep3Selected(true);
    setCablePresetOverride(undefined);
    setDropdownOpen(false);
  };

  const handleInputModeChange = (nextMode: InputMode) => {
    if (nextMode === inputMode) return;
    setInputMode(nextMode);
    setErrorMsg(null);
    if (monthlyInput.trim() && result) {
      if (nextMode === 'kwh') {
        setMonthlyInput(
          String(Math.round(result.tariffBreakdown.estimatedMonthlyKwh)),
        );
      } else {
        setMonthlyInput(String(Math.round(result.tariffBreakdown.monthlySpendGhs)));
      }
    }
  };

  const goToStep = (nextStep: WizardStep) => {
    setDropdownOpen(false);
    setErrorMsg(null);
    setStep(nextStep);
  };

  const step2Selected = acChoice !== null && pumpChoice !== null;
  const step4ValidationErr =
    step === 4 ? validateMonthlyInput(monthlyInput, inputMode, activeRange) : null;
  const step4Valid =
    step === 4 && monthlyInput.trim().length > 0 && !step4ValidationErr;

  const isCurrentStepSelected =
    (step === 1 && step1Selected) ||
    (step === 2 && step2Selected) ||
    (step === 3 && step3Selected) ||
    (step === 4 && step4Valid);

  const handleAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isCurrentStepSelected) return;
    if (step < 4) {
      goToStep((step + 1) as WizardStep);
      return;
    }
    void runCalculation(true);
  };

  const regionsList = spec?.regions ?? FALLBACK_REGIONS;
  const activeRegionObj =
    regionsList.find((r) => r.id === regionId) ?? regionsList[0];

  const visualPanelCount = result?.sizing.panelCount ?? 6;
  const visualBatteryPacks = result?.sizing.batteryPackCount ?? 2;
  const visualInverterKw = result?.sizing.recommendedInverterKw ?? 5.0;
  const visualArrayKw = result?.sizing.actualArrayKw ?? 3.48;
  const visualBatteryKwh = result?.sizing.actualBatteryKwh ?? 10.0;

  const stepHeadline: Record<WizardStep, string> = {
    1: 'What building are you sizing solar for?',
    2: 'Do you run AC or a water pump?',
    3: 'Where is your building located?',
    4: 'What is your monthly ECG bill?',
  };

  const stepKicker: Record<WizardStep, string> = {
    1: 'ghana 2026 solar sizing & cost calculator',
    2: 'keeps your power steady when big motors start up',
    3: 'matches sunlight hours in your city',
    4: 'no appliance list needed · uses 2026 Ghana ECG rates',
  };

  const stepUnderButtonLabel: Record<WizardStep, string> = {
    1: 'Step 1 of 4 · Select residential house or commercial store',
    2: 'Step 2 of 4 · Select Yes or No for AC and Water Pump',
    3: 'Step 3 of 4 · Select city or region in Ghana',
    4: `Step 4 of 4 · ECG range ₵${activeRange.minGhs.toLocaleString('en-US')}–₵${activeRange.maxGhs.toLocaleString('en-US')} (${activeRange.minKwh}–${activeRange.maxKwh} kWh)`,
  };

  const getDropdownButtonLabel = (): string => {
    if (step === 1) {
      if (!step1Selected) return 'Select building type';
      return buildingType === 'house' ? 'Residential House' : 'Commercial Store';
    }
    if (step === 2) {
      if (!step2Selected) {
        if (acChoice !== null) return `AC: ${acChoice ? 'Yes' : 'No'} · Water Pump: ...`;
        if (pumpChoice !== null) return `AC: ... · Water Pump: ${pumpChoice ? 'Yes' : 'No'}`;
        return 'Select AC & water pump';
      }
      return `AC: ${acChoice ? 'Yes' : 'No'} · Water Pump: ${pumpChoice ? 'Yes' : 'No'}`;
    }
    if (step === 3) {
      if (!step3Selected) return 'Select Ghana location';
      return `${activeRegionObj.name} · ${activeRegionObj.psh.toFixed(1)} PSH`;
    }
    return 'Enter monthly ECG bill';
  };

  // Ordered response summary entries for the top-left corner above the 3D model
  const summaryEntries: Array<{ stepNum: WizardStep; text: string }> = [];
  if (step1Selected) {
    summaryEntries.push({
      stepNum: 1,
      text: buildingType === 'house' ? 'Residential House' : 'Commercial Store',
    });
  }
  if (acChoice !== null || pumpChoice !== null) {
    const acTxt = acChoice === null ? '...' : acChoice ? 'Yes' : 'No';
    const pumpTxt = pumpChoice === null ? '...' : pumpChoice ? 'Yes' : 'No';
    summaryEntries.push({
      stepNum: 2,
      text: `AC: ${acTxt} · Pump: ${pumpTxt}`,
    });
  }
  if (step3Selected) {
    summaryEntries.push({
      stepNum: 3,
      text: `${activeRegionObj.name} (${activeRegionObj.psh.toFixed(1)} PSH)`,
    });
  }
  if (step4Valid) {
    summaryEntries.push({
      stepNum: 4,
      text:
        inputMode === 'ghs'
          ? `₵${Number(monthlyInput).toLocaleString('en-US')}/mo bill`
          : `${Number(monthlyInput).toLocaleString('en-US')} kWh/mo`,
    });
  }

  return (
    <div className="min-h-screen bg-white text-[#111111] flex flex-col">
      {/* Clean 2-Zone Minimal Top Bar (removed large-screen nav container) */}
      <header className="w-full max-w-[1200px] mx-auto px-6 py-5 flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            goToStep(1);
            setIsResultOpen(false);
          }}
          className="font-serif text-2xl tracking-tight text-[#111111] whitespace-nowrap shrink-0"
        >
          Sunform
        </a>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setIsPricesOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#111111] bg-[#f5f5f4] hover:bg-[#eae9e7] rounded-[10px] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Unit prices
          </button>
        </div>
      </header>

      {/* Main Centered Hero Stage */}
      <main id="top" className="flex-1 flex flex-col justify-center">
        <section className="relative w-full max-w-[920px] mx-auto px-6 pt-1 pb-14 flex flex-col items-center text-center">
          {/* Top-left Response Summary on top of the model (fades & minimizes older inputs) */}
          {summaryEntries.length > 0 && (
            <div
              aria-label="Your answers so far"
              className="pointer-events-none absolute top-1 left-4 sm:left-6 z-20 flex flex-col items-start gap-1 text-left"
            >
              {summaryEntries.map((entry, index) => {
                const age = summaryEntries.length - 1 - index;
                const ageStyle =
                  age === 0
                    ? 'opacity-100 scale-100 text-[13px] font-medium text-[#111111]'
                    : age === 1
                      ? 'opacity-55 scale-[0.92] text-[12px] text-[#4b5563]'
                      : age === 2
                        ? 'opacity-35 scale-[0.85] text-[11px] text-[#6b7280]'
                        : 'opacity-20 scale-[0.8] text-[11px] text-[#9ca3af]';

                return (
                  <button
                    key={entry.stepNum}
                    type="button"
                    onClick={() => goToStep(entry.stepNum)}
                    className={`pointer-events-auto origin-left transition-all duration-300 ease-out hover:opacity-100 cursor-pointer tabular-nums ${ageStyle}`}
                  >
                    {entry.text}
                  </button>
                );
              })}
            </div>
          )}

          {/* Modern 3D Clay Building Model on top of Hero Text */}
          <SolarClayScene
            buildingType={buildingType}
            panelCount={visualPanelCount}
            batteryPackCount={visualBatteryPacks}
            inverterKw={visualInverterKw}
            actualArrayKw={visualArrayKw}
            actualBatteryKwh={visualBatteryKwh}
            flowMode={flowMode}
            onFlowModeChange={setFlowMode}
            onBuildingTypeChange={(t) => {
              setBuildingType(t);
              setStep1Selected(true);
            }}
          />

          {/* Quiet Subtitle above Hero Headline */}
          <p className="mt-4 text-[14px] text-[#6b7280] tracking-tight">
            {stepKicker[step]}
          </p>

          {/* Hero Headline in Instrument Serif */}
          <h1
            className="mt-2 font-serif text-[clamp(2.35rem,4.9vw,4.05rem)] leading-[1.04] tracking-[-0.02em] text-[#111111] max-w-[760px]"
            style={{ textWrap: 'balance' }}
          >
            {stepHeadline[step]}
          </h1>

          {/* Centered Button Control Area */}
          <form
            onSubmit={handleAdvance}
            className="mt-9 w-full max-w-[560px] flex flex-col items-center"
          >
            <div
              ref={dropdownWrapRef}
              className="relative flex flex-wrap items-center justify-center gap-2.5"
            >
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => goToStep((step - 1) as WizardStep)}
                  aria-label="Previous step"
                  className="inline-flex items-center justify-center w-11 h-[48px] text-[#666666] hover:text-[#111111] bg-[#f5f5f4] hover:bg-[#eae9e7] rounded-[14px] transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}

              {/* Steps 1–3: Dropdown Trigger Button (Inactive placeholder until user selects) */}
              {step < 4 ? (
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={dropdownOpen}
                  onClick={() => setDropdownOpen((open) => !open)}
                  className={`inline-flex items-center justify-center gap-2.5 px-7 h-[48px] text-[15px] font-medium rounded-[14px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isCurrentStepSelected
                      ? 'bg-[#0f0f0f] hover:bg-[#242424] text-white'
                      : 'bg-[#f4f4f2] hover:bg-[#eaeae7] text-[#6b7280] border border-black/[0.08]'
                  }`}
                >
                  <span>{getDropdownButtonLabel()}</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-150 ${
                      isCurrentStepSelected ? 'text-white/80' : 'text-[#6b7280]'
                    } ${dropdownOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              ) : (
                /* Step 4: Direct Typing Input styled as the Hero Button with placeholder "Enter monthly ECG bill" */
                <div
                  className={`inline-flex items-center gap-2 px-4 h-[48px] rounded-[14px] border transition-colors ${
                    step4ValidationErr || errorMsg
                      ? 'bg-white border-[#dc2626]'
                      : step4Valid
                        ? 'bg-[#0f0f0f] border-[#0f0f0f] text-white'
                        : 'bg-[#f4f4f2] border-black/[0.08] focus-within:bg-white focus-within:border-[#111111]'
                  }`}
                >
                  {inputMode === 'ghs' && monthlyInput.trim().length > 0 && (
                    <span
                      className={`text-[15px] font-medium ${
                        step4Valid ? 'text-white/80' : 'text-[#6b7280]'
                      }`}
                    >
                      ₵
                    </span>
                  )}
                  <input
                    id="monthly-bill-input"
                    type="number"
                    step="any"
                    autoFocus
                    aria-label="Enter monthly ECG bill"
                    value={monthlyInput}
                    onChange={(e) => {
                      setMonthlyInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="Enter monthly ECG bill"
                    className={`w-[190px] sm:w-[215px] bg-transparent text-[15px] font-medium tabular-nums focus:outline-none ${
                      step4Valid
                        ? 'text-white placeholder:text-white/60'
                        : 'text-[#111111] placeholder:text-[#71717a]'
                    }`}
                  />
                  <div
                    className={`inline-flex items-center rounded-[8px] p-0.5 text-[11px] ${
                      step4Valid ? 'bg-white/15' : 'bg-black/[0.06]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleInputModeChange('ghs')}
                      className={`px-2 py-0.5 rounded-[6px] font-medium transition-colors cursor-pointer ${
                        inputMode === 'ghs'
                          ? 'bg-white text-[#111111] shadow-sm'
                          : step4Valid
                            ? 'text-white/75 hover:text-white'
                            : 'text-[#6b7280] hover:text-[#111111]'
                      }`}
                    >
                      ₵
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInputModeChange('kwh')}
                      className={`px-2 py-0.5 rounded-[6px] font-medium transition-colors cursor-pointer ${
                        inputMode === 'kwh'
                          ? 'bg-white text-[#111111] shadow-sm'
                          : step4Valid
                            ? 'text-white/75 hover:text-white'
                            : 'text-[#6b7280] hover:text-[#111111]'
                      }`}
                    >
                      kWh
                    </button>
                  </div>
                </div>
              )}

              {/* Next Arrow Button appears once selection/valid input is made */}
              {isCurrentStepSelected && (
                <button
                  type="submit"
                  disabled={isCalculating}
                  aria-label={step === 4 ? 'See solar estimate' : 'Next step'}
                  className="inline-flex items-center justify-center w-12 h-[48px] bg-[#0f0f0f] hover:bg-[#242424] text-white rounded-[14px] transition-all cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {/* Left-Aligned Floating Dropdown Card (Steps 1–3) */}
              {dropdownOpen && step < 4 && (
                <div
                  role="listbox"
                  className="absolute top-[calc(100%+10px)] left-1/2 -translate-x-1/2 z-30 w-[min(350px,90vw)] bg-white rounded-[16px] border border-black/[0.1] shadow-xl p-2 text-left"
                >
                  {step === 1 && (
                    <div className="space-y-1 text-left">
                      <button
                        type="button"
                        onClick={() => handleBuildingSelect('house')}
                        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[11px] hover:bg-[#f5f5f4] transition-colors cursor-pointer text-left"
                      >
                        <div className="text-left">
                          <div className="text-sm font-medium text-[#111111]">
                            Residential House
                          </div>
                          <div className="text-xs text-[#6b7280]">
                            Modern villa · 60% night / 40% day load
                          </div>
                        </div>
                        {step1Selected && buildingType === 'house' && (
                          <Check className="w-4 h-4 text-[#111111] shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleBuildingSelect('store')}
                        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[11px] hover:bg-[#f5f5f4] transition-colors cursor-pointer text-left"
                      >
                        <div className="text-left">
                          <div className="text-sm font-medium text-[#111111]">
                            Commercial Store
                          </div>
                          <div className="text-xs text-[#6b7280]">
                            Flagship store · 65% day / 35% night load
                          </div>
                        </div>
                        {step1Selected && buildingType === 'store' && (
                          <Check className="w-4 h-4 text-[#111111] shrink-0" />
                        )}
                      </button>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="space-y-2 text-left">
                      <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-[11px] bg-[#fafafa]">
                        <div className="text-left">
                          <div className="text-sm font-medium text-[#111111]">AC</div>
                          <div className="text-xs text-[#6b7280]">
                            Air conditioning units
                          </div>
                        </div>
                        <div className="inline-flex items-center p-0.5 bg-[#ececeb] rounded-[9px] shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAcSelect(true)}
                            className={`px-3 py-1 text-xs font-medium rounded-[7px] transition-colors cursor-pointer ${
                              acChoice === true
                                ? 'bg-[#111111] text-white shadow-sm'
                                : 'text-[#555555] hover:text-[#111111]'
                            }`}
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAcSelect(false)}
                            className={`px-3 py-1 text-xs font-medium rounded-[7px] transition-colors cursor-pointer ${
                              acChoice === false
                                ? 'bg-white text-[#111111] shadow-sm'
                                : 'text-[#555555] hover:text-[#111111]'
                            }`}
                          >
                            No
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-[11px] bg-[#fafafa]">
                        <div className="text-left">
                          <div className="text-sm font-medium text-[#111111]">
                            Water Pump
                          </div>
                          <div className="text-xs text-[#6b7280]">
                            Borehole or tank pump
                          </div>
                        </div>
                        <div className="inline-flex items-center p-0.5 bg-[#ececeb] rounded-[9px] shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePumpSelect(true)}
                            className={`px-3 py-1 text-xs font-medium rounded-[7px] transition-colors cursor-pointer ${
                              pumpChoice === true
                                ? 'bg-[#111111] text-white shadow-sm'
                                : 'text-[#555555] hover:text-[#111111]'
                            }`}
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePumpSelect(false)}
                            className={`px-3 py-1 text-xs font-medium rounded-[7px] transition-colors cursor-pointer ${
                              pumpChoice === false
                                ? 'bg-white text-[#111111] shadow-sm'
                                : 'text-[#555555] hover:text-[#111111]'
                            }`}
                          >
                            No
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="space-y-1 text-left">
                      {regionsList.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => handleRegionSelect(r.id)}
                          className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[11px] hover:bg-[#f5f5f4] transition-colors cursor-pointer text-left"
                        >
                          <div className="text-left">
                            <div className="text-sm font-medium text-[#111111]">
                              {r.name}
                            </div>
                            <div className="text-xs text-[#6b7280] tabular-nums">
                              {r.psh.toFixed(1)} Peak Sun Hours
                            </div>
                          </div>
                          {step3Selected && regionId === r.id && (
                            <Check className="w-4 h-4 text-[#111111] shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {(step4ValidationErr || errorMsg) && (
              <p role="alert" className="mt-2.5 text-xs text-[#dc2626]">
                {step4ValidationErr || errorMsg}
              </p>
            )}

            {/* Step 1..4 label positioned UNDER the button */}
            <p className="mt-4 text-[12px] text-[#9ca3af] tabular-nums">
              {stepUnderButtonLabel[step]}
            </p>
          </form>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full max-w-[1080px] mx-auto px-6 py-6 border-t border-black/[0.06] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#888888]">
        <span>Sunform Ghana · Solar Sizing &amp; Cost Estimator</span>
        <span>2026 Ghana ECG Tariffs &amp; Tier-1 Engineering Spec</span>
      </footer>

      {/* Result Overlay Screen */}
      {result && (
        <ResultOverlay
          isOpen={isResultOpen}
          onClose={() => setIsResultOpen(false)}
          result={result}
          currency={currency}
          onCurrencyChange={setCurrency}
          cablePresetOverride={cablePresetOverride}
          onCablePresetChange={setCablePresetOverride}
          onOpenUnitPrices={() => setIsPricesOpen(true)}
        />
      )}

      {/* Editable Unit Prices Modal */}
      {spec && customPricing && customFxGhs !== null && (
        <UnitPricesModal
          isOpen={isPricesOpen}
          onClose={() => setIsPricesOpen(false)}
          defaultPricing={spec.defaultPricing}
          currentPricing={customPricing}
          defaultFxGhs={spec.constants.fxGhs}
          currentFxGhs={customFxGhs}
          onSave={(nextPricing, nextFx) => {
            setCustomPricing(nextPricing);
            setCustomFxGhs(nextFx);
          }}
        />
      )}
    </div>
  );
}
