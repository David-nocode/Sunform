import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  Download,
  Printer,
  ShieldAlert,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  CableRunPreset,
  SolarCalculationResult,
} from '../shared/solarTypes.ts';

interface ResultOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  result: SolarCalculationResult;
  currency: 'GHS' | 'USD';
  onCurrencyChange: (c: 'GHS' | 'USD') => void;
  cablePresetOverride: CableRunPreset | undefined;
  onCablePresetChange: (preset: CableRunPreset) => void;
  onOpenUnitPrices: () => void;
}

function formatMoney(ghsAmount: number, currency: 'GHS' | 'USD', fx: number): string {
  if (currency === 'USD') {
    const usd = ghsAmount / fx;
    return `$${usd.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })}`;
  }
  return `₵${Math.round(ghsAmount).toLocaleString('en-US')}`;
}

export const ResultOverlay: React.FC<ResultOverlayProps> = ({
  isOpen,
  onClose,
  result,
  currency,
  onCurrencyChange,
  cablePresetOverride,
  onCablePresetChange,
  onOpenUnitPrices,
}) => {
  const [showBreakdown, setShowBreakdown] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setShowBreakdown(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const { inputs, tariffBreakdown, energyProfile, sizing, protection, bom, costs, savings } =
    result;
  const fx = costs.fxGhs;
  const activeCablePreset = cablePresetOverride ?? inputs.cableDistances.preset;

  const handleExportCsv = () => {
    const headers = [
      'Category',
      'Part',
      'Details',
      'How Many',
      'Unit',
      'Price Each (GHS)',
      'Total (GHS)',
    ];
    const rows = bom.map((r) => [
      r.category,
      r.item,
      r.spec,
      String(r.quantity),
      r.unit,
      String(r.unitPriceGhs),
      String(r.totalGhs),
    ]);
    rows.push([
      'Workmanship',
      'Setup & Electrician Work',
      'Installation, delivery & testing',
      '1',
      'service',
      String(costs.laborGhs),
      String(costs.laborGhs),
    ]);
    rows.push([
      'Summary',
      'Typical Total Cost',
      `Range: ₵${costs.lowEstimateGhs} - ₵${costs.highEstimateGhs}`,
      '',
      '',
      '',
      String(costs.totalInstalledGhs),
    ]);

    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `solar-plan-${inputs.buildingType}-${inputs.region.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-overlay-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[860px]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close result screen"
          className="no-print absolute -top-3 -right-2.5 sm:-top-3.5 sm:-right-3.5 z-20 inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white text-[#111111] border border-black/[0.1] shadow-lg hover:bg-[#f5f5f4] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
        </button>

        <div className="w-full max-h-[88vh] overflow-y-auto bg-white rounded-[24px] border border-black/[0.08] shadow-2xl p-6 sm:p-9">
          {/* Top Overlay Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-black/[0.08]">
            <div>
              <p className="text-xs text-[#666666]">
                {inputs.buildingType === 'house' ? 'Home' : 'Store'}
                {' · '}
                {inputs.region.name} ({inputs.region.psh.toFixed(1)} hrs of strong sun/day)
                {' · '}
                {formatMoney(tariffBreakdown.monthlySpendGhs, currency, fx)}/mo ECG bill
              </p>
              <h2
                id="result-overlay-title"
                className="font-serif text-2xl sm:text-4xl text-[#111111] tracking-tight mt-1"
              >
                Here’s what your solar setup looks like
              </h2>
            </div>

            <div className="no-print flex items-center gap-2">
              <div className="inline-flex items-center p-1 bg-[#f5f5f4] rounded-[10px] border border-black/[0.06]">
                <button
                  type="button"
                  onClick={() => onCurrencyChange('GHS')}
                  className={`px-3 py-1 text-[12px] sm:text-[13px] font-medium rounded-[7px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    currency === 'GHS'
                      ? 'bg-white text-[#111111] shadow-sm'
                      : 'text-[#666666] hover:text-[#111111]'
                  }`}
                >
                  GHS (₵)
                </button>
                <button
                  type="button"
                  onClick={() => onCurrencyChange('USD')}
                  className={`px-3 py-1 text-[12px] sm:text-[13px] font-medium rounded-[7px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    currency === 'USD'
                      ? 'bg-white text-[#111111] shadow-sm'
                      : 'text-[#666666] hover:text-[#111111]'
                  }`}
                >
                  USD ($)
                </button>
              </div>
            </div>
          </div>

        {/* PRIMARY SPOTLIGHT: Total Setup Cost & Money Saved / Payback */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-5 sm:py-6">
          <div className="p-5 sm:p-7 rounded-[18px] bg-[#111111] text-white flex flex-col justify-between">
            <div>
              <p className="text-[11px] sm:text-xs text-white/70">Total cost to get set up</p>
              <p className="font-serif text-3xl sm:text-[42px] leading-tight text-white mt-2 tabular-nums">
                {formatMoney(costs.lowEstimateGhs, currency, fx)} –{' '}
                {formatMoney(costs.highEstimateGhs, currency, fx)}
              </p>
              <p className="text-[11px] sm:text-xs text-white/70 mt-2">
                Covers all panels, battery, inverter, wires, safety switches &amp; installation.
              </p>
            </div>
            <div className="mt-4 pt-3.5 border-t border-white/15 flex items-baseline justify-between text-xs">
              <span className="text-white/70">Typical price</span>
              <span className="text-sm font-medium text-white tabular-nums">
                {formatMoney(costs.totalInstalledGhs, currency, fx)}
              </span>
            </div>
          </div>

          <div className="p-5 sm:p-7 rounded-[18px] bg-[#f7f7f5] border border-black/[0.07] flex flex-col justify-between">
            <div>
              <p className="text-[11px] sm:text-xs text-[#666666]">
                Money you save &amp; when it pays you back
              </p>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-2">
                <p className="font-serif text-3xl sm:text-[42px] leading-tight text-[#111111] tabular-nums">
                  {formatMoney(savings.monthlyBillSavingsGhs, currency, fx)}
                  <span className="text-lg sm:text-xl text-[#555555] font-sans font-normal">/mo</span>
                </p>
                <span className="text-xs sm:text-sm font-medium text-[#111111] tabular-nums">
                  · pays back in ~{savings.paybackYears.toFixed(1)} years
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[#555555] mt-2">
                After {savings.paybackYears.toFixed(1)} years, the electricity your roof makes is yours free and clear.
              </p>
            </div>
            <div className="mt-4 pt-3.5 border-t border-black/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-[#555555] tabular-nums">
              <span>
                Saves {formatMoney(savings.annualSavingsGhs, currency, fx)} every year
              </span>
              <span>Covers {savings.solarCoveragePct}% of your ECG bill</span>
            </div>
          </div>
        </div>

        {/* Relatable 3-Part Gear Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-6 border-b border-black/[0.08]">
          <div className="p-4 rounded-[14px] border border-black/[0.07] bg-white">
            <p className="text-xs text-[#666666]">Solar Panels on Your Roof</p>
            <p className="text-lg font-medium text-[#111111] mt-0.5 tabular-nums">
              {sizing.panelCount} panels ({sizing.actualArrayKw.toFixed(2)} kW)
            </p>
            <p className="text-xs text-[#777777] mt-0.5">
              Turns sunlight in {inputs.region.name} into daily electricity
            </p>
          </div>

          <div className="p-4 rounded-[14px] border border-black/[0.07] bg-white">
            <p className="text-xs text-[#666666]">Power Brain (Inverter)</p>
            <p className="text-lg font-medium text-[#111111] mt-0.5 tabular-nums">
              {sizing.recommendedInverterKw.toFixed(1)} kW box ({sizing.systemVoltageV}V)
            </p>
            {sizing.inverterSafeguardApplied ? (
              <p className="inline-flex items-center gap-1 text-xs text-[#92400e] mt-0.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                Sized up to 5 kW so your AC or water pump won’t trip it
              </p>
            ) : (
              <p className="text-xs text-[#777777] mt-0.5 tabular-nums">
                Easily runs up to {energyProfile.peakSimultaneousKw.toFixed(1)} kW at once
              </p>
            )}
          </div>

          <div className="p-4 rounded-[14px] border border-black/[0.07] bg-white">
            <p className="text-xs text-[#666666]">Backup Battery</p>
            <p className="text-lg font-medium text-[#111111] mt-0.5 tabular-nums">
              {sizing.actualBatteryKwh.toFixed(1)} kWh ({sizing.batteryPackCount}{' '}
              {sizing.batteryPackCount === 1 ? 'pack' : 'packs'})
            </p>
            <p className="text-xs text-[#777777] mt-0.5">
              Stores daytime sun so your lights &amp; devices stay on all night
            </p>
          </div>
        </div>

        {/* Collapsible Unit Cost & Details Dropdown */}
        <div className="pt-6">
          <button
            type="button"
            aria-expanded={showBreakdown}
            onClick={() => setShowBreakdown((prev) => !prev)}
            className="w-full flex items-center justify-between gap-4 px-5 py-4 rounded-[14px] border border-black/[0.1] bg-[#fafafa] hover:bg-[#f3f3f1] transition-colors cursor-pointer text-left"
          >
            <div>
              <span className="text-sm font-medium text-[#111111]">
                See what each part costs
              </span>
              <span className="block text-xs text-[#666666] mt-0.5">
                Click to {showBreakdown ? 'hide' : 'see'} unit prices for every item, how your ECG bill was converted, and wire sizes
              </span>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-[#555555] shrink-0 transition-transform duration-200 ${
                showBreakdown ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showBreakdown && (
            <div className="mt-5 space-y-8 pt-2">
              {/* Itemized Unit Cost Table */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <h3 className="font-serif text-2xl text-[#111111]">
                    Price list by item
                  </h3>
                  <div className="no-print flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] sm:text-[13px] font-medium text-[#111111] bg-white border border-black/[0.12] rounded-[9px] hover:bg-[#fafafa] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] sm:text-[13px] font-medium text-[#111111] bg-white border border-black/[0.12] rounded-[9px] hover:bg-[#fafafa] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-black/[0.1] text-xs text-[#666666]">
                        <th className="py-2.5 pr-4 font-medium">Part</th>
                        <th className="py-2.5 pr-4 font-medium text-right">How many</th>
                        <th className="py-2.5 pr-4 font-medium text-right">Price each</th>
                        <th className="py-2.5 font-medium text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06]">
                      {bom.map((row) => (
                        <tr key={row.item}>
                          <td className="py-3 pr-4">
                            <div className="font-medium text-[#111111]">{row.item}</div>
                            <div className="text-xs text-[#777777]">{row.spec}</div>
                          </td>
                          <td className="py-3 pr-4 text-right tabular-nums whitespace-nowrap">
                            {row.quantity} {row.unit}
                          </td>
                          <td className="py-3 pr-4 text-right tabular-nums whitespace-nowrap text-[#555555]">
                            {formatMoney(row.unitPriceGhs, currency, fx)}
                          </td>
                          <td className="py-3 text-right font-medium tabular-nums whitespace-nowrap">
                            {formatMoney(row.totalGhs, currency, fx)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-black/[0.12]">
                        <td colSpan={3} className="py-2.5 pr-4 text-right text-[#555555]">
                          Parts subtotal
                        </td>
                        <td className="py-2.5 text-right font-medium tabular-nums">
                          {formatMoney(costs.equipmentSubtotalGhs, currency, fx)}
                        </td>
                      </tr>
                      <tr>
                        <td colSpan={3} className="py-2 pr-4 text-right text-[#555555]">
                          Setup, delivery &amp; electrician work (14%, min ₵3,000)
                        </td>
                        <td className="py-2 text-right font-medium tabular-nums">
                          {formatMoney(costs.laborGhs, currency, fx)}
                        </td>
                      </tr>
                      <tr className="border-t border-black/[0.14]">
                        <td colSpan={3} className="py-3 pr-4 text-right font-medium text-[#111111]">
                          Typical total installed cost
                        </td>
                        <td className="py-3 text-right font-serif text-2xl text-[#111111] tabular-nums">
                          {formatMoney(costs.totalInstalledGhs, currency, fx)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Relatable ECG Bill Math & Safety Switches */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-black/[0.08]">
                <div className="space-y-2">
                  <h4 className="text-sm font-medium text-[#111111]">
                    How your ECG bill becomes solar power
                  </h4>
                  <p className="text-xs text-[#666666]">{tariffBreakdown.tariffLabel}</p>
                  <div className="flex justify-between text-xs py-1.5 border-b border-black/[0.05]">
                    <span className="text-[#555555]">
                      First 300 units @ ₵{tariffBreakdown.tier1RateGhs.toFixed(2)}/unit
                    </span>
                    <span className="tabular-nums">{tariffBreakdown.tier1Kwh.toFixed(1)} kWh</span>
                  </div>
                  <div className="flex justify-between text-xs py-1.5 border-b border-black/[0.05]">
                    <span className="text-[#555555]">
                      Extra units @ ₵{tariffBreakdown.tier2RateGhs.toFixed(2)}/unit
                    </span>
                    <span className="tabular-nums">{tariffBreakdown.tier2Kwh.toFixed(1)} kWh</span>
                  </div>
                  <div className="flex justify-between text-xs py-1.5 border-b border-black/[0.05]">
                    <span className="text-[#555555]">Power used each day (Day / Night)</span>
                    <span className="tabular-nums">
                      {energyProfile.dailyKwh.toFixed(1)} kWh ({energyProfile.daySharePct}% /{' '}
                      {energyProfile.nightSharePct}%)
                    </span>
                  </div>
                  <div className="flex justify-between text-xs pt-1 font-medium">
                    <span>Power your roof makes every month</span>
                    <span className="tabular-nums">
                      {savings.monthlySolarGeneratedKwh.toFixed(0)} kWh/mo
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-medium text-[#111111]">
                      Safety switches &amp; wire sizes
                    </h4>
                    <div className="no-print inline-flex items-center gap-0.5 p-0.5 bg-[#f5f5f4] rounded-[8px] border border-black/[0.06]">
                      {(['short', 'medium', 'long'] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => onCablePresetChange(p)}
                          className={`px-2 py-0.5 text-[12px] sm:text-[13px] font-medium rounded-[6px] capitalize transition-colors cursor-pointer ${
                            activeCablePreset === p
                              ? 'bg-white text-[#111111] shadow-sm'
                              : 'text-[#666666] hover:text-[#111111]'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-[#666666]">{inputs.cableDistances.label}</p>
                  {protection.voltageDropUpgraded && protection.voltageDropNote && (
                    <p className="text-xs text-[#92400e] bg-[#fffbeb] px-2.5 py-1.5 rounded-lg">
                      {protection.voltageDropNote}
                    </p>
                  )}
                  <div className="flex justify-between text-xs py-1.5 border-b border-black/[0.05]">
                    <span className="text-[#555555]">Roof panel switch &amp; wire</span>
                    <span className="tabular-nums">
                      {protection.pvBreaker} · {protection.pvCableMm2} mm²
                    </span>
                  </div>
                  <div className="flex justify-between text-xs py-1.5 border-b border-black/[0.05]">
                    <span className="text-[#555555]">Battery safety switch &amp; wire</span>
                    <span className="tabular-nums">
                      {protection.batteryBreaker} · {protection.batteryCableMm2} mm²
                    </span>
                  </div>
                  <div className="flex justify-between text-xs py-1.5">
                    <span className="text-[#555555]">Main building switches &amp; wire</span>
                    <span className="tabular-nums">
                      {protection.acGridBreaker} / {protection.acBackupBreaker} ·{' '}
                      {protection.acCableMm2} mm²
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Overlay Footer Actions */}
        <div className="no-print mt-7 pt-5 border-t border-black/[0.08] flex flex-nowrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenUnitPrices}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-[12px] sm:text-[13px] font-medium text-[#555555] hover:text-[#111111] bg-[#f5f5f4] hover:bg-[#eae9e7] rounded-[10px] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Part prices
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-[12px] sm:text-[13px] font-medium bg-[#111111] text-white rounded-[10px] hover:bg-[#262626] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Change answers
          </button>
        </div>
        </div>
      </div>
    </div>
  );
};
