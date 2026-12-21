import React, { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { UnitPricing } from '../shared/solarTypes.ts';

interface UnitPricesModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultPricing: UnitPricing;
  currentPricing: UnitPricing;
  defaultFxGhs: number;
  currentFxGhs: number;
  onSave: (pricing: UnitPricing, fxGhs: number) => void;
}

export const UnitPricesModal: React.FC<UnitPricesModalProps> = ({
  isOpen,
  onClose,
  defaultPricing,
  currentPricing,
  defaultFxGhs,
  currentFxGhs,
  onSave,
}) => {
  const [draft, setDraft] = useState<UnitPricing>(currentPricing);
  const [fxDraft, setFxDraft] = useState<number>(currentFxGhs);

  useEffect(() => {
    if (isOpen) {
      setDraft({
        ...currentPricing,
        inverterByTier: { ...currentPricing.inverterByTier },
        pvCablePerM: { ...currentPricing.pvCablePerM },
        batteryCablePerM: { ...currentPricing.batteryCablePerM },
        acCablePerM: { ...currentPricing.acCablePerM },
        protectionBundleByTier: { ...currentPricing.protectionBundleByTier },
      });
      setFxDraft(currentFxGhs);
    }
  }, [isOpen, currentPricing, currentFxGhs]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const updateInverterPrice = (tier: string, val: number) => {
    setDraft((prev) => ({
      ...prev,
      inverterByTier: {
        ...prev.inverterByTier,
        [tier]: Math.max(0, val),
      },
    }));
  };

  const handleReset = () => {
    setDraft({
      ...defaultPricing,
      inverterByTier: { ...defaultPricing.inverterByTier },
      pvCablePerM: { ...defaultPricing.pvCablePerM },
      batteryCablePerM: { ...defaultPricing.batteryCablePerM },
      acCablePerM: { ...defaultPricing.acCablePerM },
      protectionBundleByTier: { ...defaultPricing.protectionBundleByTier },
    });
    setFxDraft(defaultFxGhs);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unit-prices-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[680px] max-h-[88vh] overflow-y-auto bg-white rounded-[20px] border border-black/[0.08] shadow-xl p-6 sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-black/[0.07]">
          <div>
            <h2
              id="unit-prices-title"
              className="font-serif text-3xl text-[#111111] tracking-tight"
            >
              Ghana Market Unit Prices
            </h2>
            <p className="text-sm text-[#666666] mt-1">
              Benchmarks loaded from the backend specification in Ghana Cedis (₵).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close unit prices dialog"
            className="p-2 rounded-lg text-[#666666] hover:text-[#111111] hover:bg-[#f5f5f4] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-6 space-y-6">
          {/* Core Hardware */}
          <div>
            <h3 className="text-sm font-medium text-[#111111] mb-3">
              Core Hardware &amp; Exchange Rate
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs text-[#666666]">
                  580W Tier-1 Solar Panel (₵ / panel)
                </span>
                <input
                  type="number"
                  min={100}
                  value={draft.panel580w}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, panel580w: Number(e.target.value) || 0 }))
                  }
                  className="mt-1.5 w-full rounded-[10px] border border-black/[0.12] px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:border-[#111111]"
                />
              </label>

              <label className="block">
                <span className="text-xs text-[#666666]">
                  LiFePO₄ Lithium Battery (₵ / kWh)
                </span>
                <input
                  type="number"
                  min={100}
                  value={draft.batteryPerKwh}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      batteryPerKwh: Number(e.target.value) || 0,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[10px] border border-black/[0.12] px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:border-[#111111]"
                />
              </label>

              <label className="block">
                <span className="text-xs text-[#666666]">
                  Aluminum Mounting Rails &amp; Clamps (₵ / panel)
                </span>
                <input
                  type="number"
                  min={50}
                  value={draft.mountingPerPanel}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      mountingPerPanel: Number(e.target.value) || 0,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[10px] border border-black/[0.12] px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:border-[#111111]"
                />
              </label>

              <label className="block">
                <span className="text-xs text-[#666666]">
                  USD to GHS Exchange Rate (₵ per $1)
                </span>
                <input
                  type="number"
                  step="0.1"
                  min={1}
                  value={fxDraft}
                  onChange={(e) => setFxDraft(Number(e.target.value) || 15.5)}
                  className="mt-1.5 w-full rounded-[10px] border border-black/[0.12] px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:border-[#111111]"
                />
              </label>
            </div>
          </div>

          {/* ECG Tariffs */}
          <div className="pt-4 border-t border-black/[0.06]">
            <h3 className="text-sm font-medium text-[#111111] mb-3">
              2026 Ghana ECG Tariff Benchmarks (₵ / kWh)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs text-[#666666]">
                  Residential 0–300 kWh Tier (₵ / kWh)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min={0.1}
                  value={draft.tier1TariffGhs}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      tier1TariffGhs: Number(e.target.value) || 1.91,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[10px] border border-black/[0.12] px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:border-[#111111]"
                />
              </label>

              <label className="block">
                <span className="text-xs text-[#666666]">
                  Residential &gt;300 kWh Tier (₵ / kWh)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min={0.1}
                  value={draft.tier2TariffGhs}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      tier2TariffGhs: Number(e.target.value) || 2.52,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[10px] border border-black/[0.12] px-3.5 py-2 text-sm tabular-nums focus:outline-none focus:border-[#111111]"
                />
              </label>
            </div>
          </div>

          {/* Hybrid Inverter Tiers */}
          <div className="pt-4 border-t border-black/[0.06]">
            <h3 className="text-sm font-medium text-[#111111] mb-3">
              Hybrid Inverter Tiers (₵ / unit)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {['1.5', '3', '5', '6', '8', '10', '12', '15'].map((tier) => (
                <label key={tier} className="block">
                  <span className="text-xs text-[#666666]">{tier} kW Inverter</span>
                  <input
                    type="number"
                    min={500}
                    value={draft.inverterByTier[tier] ?? 0}
                    onChange={(e) =>
                      updateInverterPrice(tier, Number(e.target.value) || 0)
                    }
                    className="mt-1 w-full rounded-[10px] border border-black/[0.12] px-3 py-1.5 text-sm tabular-nums focus:outline-none focus:border-[#111111]"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-5 border-t border-black/[0.07]">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-[12px] sm:text-[13px] font-medium text-[#555555] hover:text-[#111111] rounded-[10px] hover:bg-[#f5f5f4] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            Reset defaults
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-[12px] sm:text-[13px] font-medium text-[#555555] hover:text-[#111111] rounded-[10px] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft, fxDraft);
                onClose();
              }}
              className="px-4 py-2.5 text-[12px] sm:text-[13px] font-medium bg-[#111111] text-white rounded-[12px] hover:bg-[#262626] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Apply unit prices
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
