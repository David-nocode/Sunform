import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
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

  const [dropdownPlacement, setDropdownPlacement] = useState<'bottom' | 'top'>('bottom');
  const [dropdownMaxHeight, setDropdownMaxHeight] = useState<number>(320);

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

  useLayoutEffect(() => {
    if (!dropdownOpen || step >= 4 || !dropdownWrapRef.current) return;

    const updatePlacement = () => {
      const el = dropdownWrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const pad = 16;
      const spaceBelow = Math.max(0, vh - rect.bottom - pad);
      const spaceAbove = Math.max(0, rect.top - pad);
      const estimatedNeeded = step === 3 ? 260 : 175;

      if (spaceBelow < estimatedNeeded && spaceAbove > spaceBelow) {
        setDropdownPlacement('top');
        setDropdownMaxHeight(Math.max(140, Math.floor(spaceAbove - 10)));
      } else {
        setDropdownPlacement('bottom');
        setDropdownMaxHeight(Math.max(140, Math.floor(spaceBelow - 10)));
      }
    };

    updatePlacement();
    window.addEventListener('resize', updatePlacement);
    window.addEventListener('scroll', updatePlacement, { passive: true });
    window.visualViewport?.addEventListener('resize', updatePlacement);
    return () => {
      window.removeEventListener('resize', updatePlacement);
      window.removeEventListener('scroll', updatePlacement);
      window.visualViewport?.removeEventListener('resize', updatePlacement);
    };
  }, [dropdownOpen, step]);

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
    2: 'keeps power steady when motors start up',
    3: 'matches sunlight hours in your city',
    4: 'uses 2026 Ghana ECG electricity rates',
  };

  const stepUnderButtonLabel: Record<WizardStep, string> = {
    1: 'Step 1 of 4 · Choose house or store',
    2: 'Step 2 of 4 · Pick Yes or No for AC & pump',
    3: 'Step 3 of 4 · Select your city in Ghana',
    4: `Step 4 of 4 · Range ₵${activeRange.minGhs.toLocaleString('en-US')}–₵${activeRange.maxGhs.toLocaleString('en-US')}`,
  };

  const shortCityName = activeRegionObj.name.split('/')[0].trim();

  // Concise, trimmed button labels so all buttons fit cleanly on one line
  const getDropdownButtonLabel = (): string => {
    if (step === 1) {
      if (!step1Selected) return 'Building type';
      return buildingType === 'house' ? 'House' : 'Store';
    }
    if (step === 2) {
      if (!step2Selected) {
        if (acChoice !== null) return `AC: ${acChoice ? 'Yes' : 'No'} · Pump: ...`;
        if (pumpChoice !== null) return `AC: ... · Pump: ${pumpChoice ? 'Yes' : 'No'}`;
        return 'AC & water pump';
      }
      return `AC: ${acChoice ? 'Yes' : 'No'} · Pump: ${pumpChoice ? 'Yes' : 'No'}`;
    }
    if (step === 3) {
      if (!step3Selected) return 'Location';
      return `${shortCityName} · ${activeRegionObj.psh.toFixed(1)} PSH`;
    }
    return 'Enter monthly ECG bill';
  };

  const summaryEntries: Array<{ stepNum: WizardStep; text: string }> = [];
  if (step1Selected) {
    summaryEntries.push({
      stepNum: 1,
      text: buildingType === 'house' ? 'House' : 'Store',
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
      text: `${shortCityName} (${activeRegionObj.psh.toFixed(1)} PSH)`,
    });
  }
  if (step4Valid) {
    summaryEntries.push({
      stepNum: 4,
      text:
        inputMode === 'ghs'
          ? `₵${Number(monthlyInput).toLocaleString('en-US')}/mo`
          : `${Number(monthlyInput).toLocaleString('en-US')} kWh/mo`,
    });
  }

  return (
    <div className="min-h-[100dvh] overflow-x-clip bg-white text-[#111111] flex flex-col">
      {/* Clean 2-Zone Minimal Top Bar */}
      <header className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-4">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            goToStep(1);
            setIsResultOpen(false);
          }}
          className="font-serif text-xl sm:text-2xl tracking-tight text-[#111111] whitespace-nowrap shrink-0"
        >
          Sunform
        </a>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setIsPricesOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-[12px] sm:text-[13px] font-medium text-[#111111] bg-[#f5f5f4] hover:bg-[#eae9e7] rounded-[10px] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Unit prices
          </button>
        </div>
      </header>

      {/* Main Centered Hero Stage */}
      <main id="top" className="flex-1 flex flex-col justify-center">
        <section className="relative w-full max-w-[920px] mx-auto px-3 sm:px-6 pt-1 pb-10 sm:pb-14 flex flex-col items-center text-center">
          {/* Top-left Response Summary on top of the model */}
          {summaryEntries.length > 0 && (
            <div
              aria-label="Your answers so far"
              className="pointer-events-none absolute top-1 left-3 sm:left-6 z-20 flex flex-col items-start gap-0.5 text-left"
            >
              {summaryEntries.map((entry, index) => {
                const age = summaryEntries.length - 1 - index;
                const ageStyle =
                  age === 0
                    ? 'opacity-100 scale-100 text-[11px] sm:text-[13px] font-medium text-[#111111]'
                    : age === 1
                      ? 'opacity-55 scale-[0.92] text-[10px] sm:text-[12px] text-[#4b5563]'
                      : age === 2
                        ? 'opacity-35 scale-[0.85] text-[10px] sm:text-[11px] text-[#6b7280]'
                        : 'opacity-20 scale-[0.8] text-[9px] sm:text-[11px] text-[#9ca3af]';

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
          <p className="mt-2 sm:mt-4 text-[12px] sm:text-[14px] text-[#6b7280] tracking-tight">
            {stepKicker[step]}
          </p>

          {/* Hero Headline in Instrument Serif (reduced cleanly on mobile) */}
          <h1
            className="mt-1.5 sm:mt-2 font-serif text-[1.75rem] sm:text-[clamp(2.35rem,4.9vw,4.05rem)] leading-[1.06] tracking-[-0.02em] text-[#111111] max-w-[740px]"
            style={{ textWrap: 'balance' }}
          >
            {stepHeadline[step]}
          </h1>

          {/* Centered Single-Line Button Control Area (uniform button text size) */}
          <form
            onSubmit={handleAdvance}
            className="mt-6 sm:mt-9 w-full max-w-[540px] flex flex-col items-center"
          >
            <div
              ref={dropdownWrapRef}
              className="relative flex flex-nowrap items-center justify-center gap-1.5 sm:gap-2.5 w-full"
            >
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => goToStep((step - 1) as WizardStep)}
                  aria-label="Previous step"
                  className="inline-flex items-center justify-center w-8 h-[40px] sm:w-11 sm:h-[46px] text-[12px] sm:text-[13px] text-[#666666] hover:text-[#111111] bg-[#f5f5f4] hover:bg-[#eae9e7] rounded-[12px] transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              )}

              {/* Steps 1–3: Compact Dropdown Trigger Button */}
              {step < 4 ? (
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={dropdownOpen}
                  onClick={() => setDropdownOpen((open) => !open)}
                  className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-6 h-[40px] sm:h-[46px] text-[12px] sm:text-[13px] font-medium rounded-[12px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isCurrentStepSelected
                      ? 'bg-[#0f0f0f] hover:bg-[#242424] text-white'
                      : 'bg-[#f4f4f2] hover:bg-[#eaeae7] text-[#6b7280] border border-black/[0.08]'
                  }`}
                >
                  <span>{getDropdownButtonLabel()}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                      isCurrentStepSelected ? 'text-white/80' : 'text-[#6b7280]'
                    } ${dropdownOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              ) : (
                /* Step 4: Responsive Direct Typing Input constrained inside viewport */
                <div
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 h-[40px] sm:h-[46px] rounded-[12px] border transition-colors min-w-0 flex-1 max-w-[268px] sm:flex-none sm:max-w-none ${
                    step4ValidationErr || errorMsg
                      ? 'bg-white border-[#dc2626]'
                      : step4Valid
                        ? 'bg-[#0f0f0f] border-[#0f0f0f] text-white'
                        : 'bg-[#f4f4f2] border-black/[0.08] focus-within:bg-white focus-within:border-[#111111]'
                  }`}
                >
                  {inputMode === 'ghs' && monthlyInput.trim().length > 0 && (
                    <span
                      className={`text-[12px] sm:text-[13px] font-medium shrink-0 ${
                        step4Valid ? 'text-white/80' : 'text-[#6b7280]'
                      }`}
                    >
                      ₵
                    </span>
                  )}
                  <input
                    id="monthly-bill-input"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    aria-label="Enter monthly ECG bill"
                    value={monthlyInput}
                    onChange={(e) => {
                      setMonthlyInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="Enter monthly ECG bill"
                    className={`min-w-0 flex-1 w-full sm:w-[190px] bg-transparent text-[12px] sm:text-[13px] font-medium tabular-nums focus:outline-none ${
                      step4Valid
                        ? 'text-white placeholder:text-white/60'
                        : 'text-[#111111] placeholder:text-[#71717a]'
                    }`}
                  />
                  <div
                    className={`inline-flex items-center rounded-[7px] p-0.5 shrink-0 ${
                      step4Valid ? 'bg-white/15' : 'bg-black/[0.06]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleInputModeChange('ghs')}
                      className={`px-1.5 py-0.5 rounded-[5px] text-[12px] sm:text-[13px] font-medium leading-tight transition-colors cursor-pointer ${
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
                      className={`px-1.5 py-0.5 rounded-[5px] text-[12px] sm:text-[13px] font-medium leading-tight transition-colors cursor-pointer ${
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

              {/* Next Arrow Button appears on the same line once selection/valid input is made */}
              {isCurrentStepSelected && (
                <button
                  type="submit"
                  disabled={isCalculating}
                  aria-label={step === 4 ? 'See solar estimate' : 'Next step'}
                  className="inline-flex items-center justify-center w-8 h-[40px] sm:w-11 sm:h-[46px] text-[12px] sm:text-[13px] bg-[#0f0f0f] hover:bg-[#242424] text-white rounded-[12px] transition-all cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              )}

              {/* Left-Aligned Floating Dropdown Card (Steps 1–3, auto-positioned within viewport) */}
              {dropdownOpen && step < 4 && (
                <div
                  role="listbox"
                  style={{ maxHeight: `${dropdownMaxHeight}px` }}
                  className={`absolute left-1/2 -translate-x-1/2 z-30 w-[min(320px,calc(100vw-24px))] overflow-y-auto bg-white rounded-[16px] border border-black/[0.1] shadow-xl p-2 text-left ${
                    dropdownPlacement === 'top'
                      ? 'bottom-[calc(100%+10px)]'
                      : 'top-[calc(100%+10px)]'
                  }`}
                >
                  {step === 1 && (
                    <div className="space-y-1 text-left">
                      <button
                        type="button"
                        onClick={() => handleBuildingSelect('house')}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[11px] hover:bg-[#f5f5f4] transition-colors cursor-pointer text-left"
                      >
                        <div className="text-left">
                          <div className="text-[12px] sm:text-[13px] font-medium text-[#111111]">
                            House
                          </div>
                          <div className="text-[11px] text-[#6b7280]">
                            Residential home · 60% night / 40% day
                          </div>
                        </div>
                        {step1Selected && buildingType === 'house' && (
                          <Check className="w-4 h-4 text-[#111111] shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleBuildingSelect('store')}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-[11px] hover:bg-[#f5f5f4] transition-colors cursor-pointer text-left"
                      >
                        <div className="text-left">
                          <div className="text-[12px] sm:text-[13px] font-medium text-[#111111]">
                            Store
                          </div>
                          <div className="text-[11px] text-[#6b7280]">
                            Commercial shop · 65% day / 35% night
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
                      <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-[11px] bg-[#fafafa]">
                        <div className="text-left">
                          <div className="text-[12px] sm:text-[13px] font-medium text-[#111111]">AC</div>
                          <div className="text-[11px] text-[#6b7280]">
                            Air conditioning
                          </div>
                        </div>
                        <div className="inline-flex items-center p-0.5 bg-[#ececeb] rounded-[9px] shrink-0">
                          <button
                            type="button"
                            onClick={() => handleAcSelect(true)}
                            className={`px-3 py-1 text-[12px] sm:text-[13px] font-medium rounded-[7px] transition-colors cursor-pointer ${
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
                            className={`px-3 py-1 text-[12px] sm:text-[13px] font-medium rounded-[7px] transition-colors cursor-pointer ${
                              acChoice === false
                                ? 'bg-white text-[#111111] shadow-sm'
                                : 'text-[#555555] hover:text-[#111111]'
                            }`}
                          >
                            No
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-[11px] bg-[#fafafa]">
                        <div className="text-left">
                          <div className="text-[12px] sm:text-[13px] font-medium text-[#111111]">
                            Water Pump
                          </div>
                          <div className="text-[11px] text-[#6b7280]">
                            Borehole or tank pump
                          </div>
                        </div>
                        <div className="inline-flex items-center p-0.5 bg-[#ececeb] rounded-[9px] shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePumpSelect(true)}
                            className={`px-3 py-1 text-[12px] sm:text-[13px] font-medium rounded-[7px] transition-colors cursor-pointer ${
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
                            className={`px-3 py-1 text-[12px] sm:text-[13px] font-medium rounded-[7px] transition-colors cursor-pointer ${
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
                          className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[11px] hover:bg-[#f5f5f4] transition-colors cursor-pointer text-left"
                        >
                          <div className="text-left">
                            <div className="text-[12px] sm:text-[13px] font-medium text-[#111111]">
                              {r.name}
                            </div>
                            <div className="text-[11px] text-[#6b7280] tabular-nums">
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
              <p role="alert" className="mt-2.5 text-[11px] sm:text-xs text-[#dc2626]">
                {step4ValidationErr || errorMsg}
              </p>
            )}

            {/* Step 1..4 label positioned UNDER the button */}
            <p className="mt-3 sm:mt-4 text-[10px] sm:text-[11px] text-[#9ca3af] tabular-nums">
              {stepUnderButtonLabel[step]}
            </p>
          </form>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="w-full max-w-[1080px] mx-auto px-4 sm:px-6 py-4 sm:py-6 border-t border-black/[0.06] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] sm:text-xs text-[#888888]">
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
      <Analytics />
    </div>
  );
}
