import { loadParsedSpec } from './solarSpecParser.ts';
import type {
  BomLineItem,
  CalculateRequest,
  ProtectionGearRow,
  SolarCalculationResult,
  UnitPricing,
} from '../shared/solarTypes.ts';

const INVERTER_TIERS = [1.5, 3.0, 5.0, 6.0, 8.0, 10.0, 12.0, 15.0];
const TIER_1_CAP_KWH = 300;

export class TariffRangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TariffRangeError';
  }
}

function mergePricing(base: UnitPricing, custom?: Partial<UnitPricing>): UnitPricing {
  if (!custom) return base;
  return {
    ...base,
    ...custom,
    inverterByTier: {
      ...base.inverterByTier,
      ...(custom.inverterByTier ?? {}),
    },
    pvCablePerM: {
      ...base.pvCablePerM,
      ...(custom.pvCablePerM ?? {}),
    },
    batteryCablePerM: {
      ...base.batteryCablePerM,
      ...(custom.batteryCablePerM ?? {}),
    },
    acCablePerM: {
      ...base.acCablePerM,
      ...(custom.acCablePerM ?? {}),
    },
    protectionBundleByTier: {
      ...base.protectionBundleByTier,
      ...(custom.protectionBundleByTier ?? {}),
    },
  };
}

function snapInverterTier(rawKw: number, minTierKw: number): number {
  const effectiveMin = Math.max(rawKw, minTierKw);
  for (const tier of INVERTER_TIERS) {
    if (tier >= effectiveMin) return tier;
  }
  return INVERTER_TIERS[INVERTER_TIERS.length - 1];
}

function getProtectionBundlePrice(tierKw: number, pricing: UnitPricing): number {
  if (tierKw <= 3.0) return pricing.protectionBundleByTier.small;
  if (tierKw <= 6.0) return pricing.protectionBundleByTier.medium;
  if (tierKw <= 12.0) return pricing.protectionBundleByTier.large;
  return pricing.protectionBundleByTier.xlarge;
}

export function calculateSolarSystem(req: CalculateRequest): SolarCalculationResult {
  const spec = loadParsedSpec();
  const c = spec.constants;
  const pricing = mergePricing(spec.defaultPricing, req.customPricing);
  const fxGhs = req.customFxGhs && req.customFxGhs > 0 ? req.customFxGhs : c.fxGhs;

  const region =
    spec.regions.find((r) => r.id === req.regionId) ?? spec.regions[0];

  const defaultPreset =
    req.buildingType === 'house'
      ? region.defaultCablePresetHouse
      : region.defaultCablePresetStore;
  const cablePreset = req.cableRunPreset ?? defaultPreset;
  const cableDistances = spec.cablePresets[cablePreset] ?? spec.cablePresets.medium;

  const range = spec.tariffRanges[req.buildingType];
  const monthlyValue = Number(req.monthlyValue);

  if (!Number.isFinite(monthlyValue)) {
    throw new TariffRangeError('Please enter a valid monthly electricity number.');
  }

  if (req.inputMode === 'ghs') {
    if (monthlyValue < range.minGhs || monthlyValue > range.maxGhs) {
      throw new TariffRangeError(
        `Monthly ECG spend for a ${req.buildingType === 'house' ? 'residential home' : 'commercial store'} must be between ₵${range.minGhs.toLocaleString('en-US')} and ₵${range.maxGhs.toLocaleString('en-US')} based on 2026 Ghana ECG tariffs.`,
      );
    }
  } else {
    if (monthlyValue < range.minKwh || monthlyValue > range.maxKwh) {
      throw new TariffRangeError(
        `Monthly consumption for a ${req.buildingType === 'house' ? 'residential home' : 'commercial store'} must be between ${range.minKwh.toLocaleString('en-US')} kWh and ${range.maxKwh.toLocaleString('en-US')} kWh based on 2026 Ghana ECG tariffs.`,
      );
    }
  }

  const hasAc = Boolean(req.hasAc);
  const hasWaterPump = Boolean(req.hasWaterPump);
  const hasInductiveHeavyLoad =
    hasAc || hasWaterPump || Boolean(req.hasInductiveHeavyLoad);

  // 2026 Ghana ECG Tariff conversion
  const tier1Rate =
    req.buildingType === 'house' ? pricing.tier1TariffGhs : pricing.commercialTier1Ghs;
  const tier2Rate =
    req.buildingType === 'house' ? pricing.tier2TariffGhs : pricing.commercialTier2Ghs;
  const tier1MaxSpend = TIER_1_CAP_KWH * tier1Rate;

  let monthlySpendGhs = 0;
  let estimatedMonthlyKwh = 0;
  let tier1Kwh = 0;
  let tier2Kwh = 0;

  if (req.inputMode === 'ghs') {
    monthlySpendGhs = monthlyValue;
    if (monthlySpendGhs <= tier1MaxSpend) {
      tier1Kwh = monthlySpendGhs / tier1Rate;
      tier2Kwh = 0;
    } else {
      tier1Kwh = TIER_1_CAP_KWH;
      tier2Kwh = (monthlySpendGhs - tier1MaxSpend) / tier2Rate;
    }
    estimatedMonthlyKwh = tier1Kwh + tier2Kwh;
  } else {
    estimatedMonthlyKwh = monthlyValue;
    tier1Kwh = Math.min(TIER_1_CAP_KWH, estimatedMonthlyKwh);
    tier2Kwh = Math.max(0, estimatedMonthlyKwh - TIER_1_CAP_KWH);
    monthlySpendGhs = tier1Kwh * tier1Rate + tier2Kwh * tier2Rate;
  }

  const effectiveRateGhs =
    estimatedMonthlyKwh > 0 ? monthlySpendGhs / estimatedMonthlyKwh : tier1Rate;

  // Step 2: Quick Mode Daily kWh & Day/Night Split + Peak Load
  const dailyKwh = estimatedMonthlyKwh / 30;
  const nightSharePct = req.buildingType === 'house' ? 60 : 35;
  const daySharePct = 100 - nightSharePct;
  const nightKwh = dailyKwh * (nightSharePct / 100);
  const dayKwh = dailyKwh * (daySharePct / 100);

  // Peak Simultaneous Load = max(1.5 kW, Daily kWh * 0.35)
  const peakSimultaneousKw = Math.max(1.5, dailyKwh * 0.35);
  const peakSimultaneousW = peakSimultaneousKw * 1000;

  // Step 2 (Spec): Inverter Sizing & Smart Safeguard
  const rawInverterKw = (peakSimultaneousW * c.inverterSurgeBuffer) / 1000;
  const snappedWithoutSafeguard = snapInverterTier(rawInverterKw, 1.5);
  const recommendedInverterKw = snapInverterTier(
    rawInverterKw,
    hasInductiveHeavyLoad ? 5.0 : 1.5,
  );
  const inverterSafeguardApplied =
    hasInductiveHeavyLoad && snappedWithoutSafeguard < 5.0;

  let safeguardReason: string | null = null;
  if (hasAc && hasWaterPump) {
    safeguardReason = 'Air Conditioning & Water Pump inductive surge protection';
  } else if (hasAc) {
    safeguardReason = 'Air Conditioning compressor surge protection';
  } else if (hasWaterPump) {
    safeguardReason = 'Water Pump motor startup surge protection';
  } else if (hasInductiveHeavyLoad) {
    safeguardReason = 'Inductive motor surge protection';
  }

  const systemVoltageV: 24 | 48 = recommendedInverterKw <= 3.0 ? 24 : 48;

  // Step 3 (Spec): Solar Array Sizing & String Layout
  const requiredArrayKw = dailyKwh / (region.psh * c.systemDerate);
  const panelCount = Math.max(
    2,
    Math.ceil((requiredArrayKw * 1000) / c.panelWattage),
  );
  const actualArrayKw = (panelCount * c.panelWattage) / 1000;

  let mpptCount = 1;
  let stringsCount = 1;
  let maxPanelsPerSeries = panelCount;
  let stringConfigLabel = '';

  if (panelCount <= 8) {
    mpptCount = 1;
    stringsCount = 1;
    maxPanelsPerSeries = panelCount;
    stringConfigLabel = `1 Series String of ${panelCount} panels on MPPT 1`;
  } else if (panelCount <= 16) {
    mpptCount = 2;
    stringsCount = 2;
    const s1 = Math.ceil(panelCount / 2);
    const s2 = Math.floor(panelCount / 2);
    maxPanelsPerSeries = s1;
    stringConfigLabel = `2 Series Strings (${s1} on MPPT 1, ${s2} on MPPT 2)`;
  } else {
    mpptCount = 2;
    stringsCount = Math.ceil(panelCount / 8);
    maxPanelsPerSeries = Math.min(8, Math.ceil(panelCount / stringsCount));
    stringConfigLabel = `${stringsCount} Parallel Strings across 2 MPPTs (max ${maxPanelsPerSeries} panels/series)`;
  }

  const maxStringVocV = maxPanelsPerSeries * c.panelVoc * 1.15;

  // Step 4 (Spec): Battery Bank Sizing
  const rawBatteryKwh = nightKwh / (c.batteryDoD * c.inverterEfficiency);
  let actualBatteryKwh = 0;
  let batteryPackUnitKwh = 5.0;

  if (systemVoltageV === 24) {
    batteryPackUnitKwh = 2.5;
    actualBatteryKwh = Math.max(2.5, Math.ceil(rawBatteryKwh / 2.5) * 2.5);
  } else {
    batteryPackUnitKwh = c.batteryUnitKwh;
    actualBatteryKwh = Math.max(
      c.batteryUnitKwh,
      Math.ceil(rawBatteryKwh / c.batteryUnitKwh) * c.batteryUnitKwh,
    );
  }
  const batteryPackCount = Math.round(actualBatteryKwh / batteryPackUnitKwh);

  // Step 5 (Spec): Protection & Cable Sizing Lookup + Voltage Drop Override Rule
  const gearRow: ProtectionGearRow =
    spec.protectionTable.find((r) => r.inverterTierKw === recommendedInverterKw) ??
    spec.protectionTable[2];

  let pvCableMm2 = gearRow.pvCableMm2;
  let voltageDropUpgraded = false;
  let voltageDropNote: string | null = null;

  if (cableDistances.preset === 'long' && panelCount <= 5) {
    if (pvCableMm2 === 4) {
      pvCableMm2 = 6;
      voltageDropUpgraded = true;
    } else if (pvCableMm2 === 6) {
      pvCableMm2 = 10;
      voltageDropUpgraded = true;
    }
    if (voltageDropUpgraded) {
      voltageDropNote = `Upgraded from ${gearRow.pvCableMm2}mm² to ${pvCableMm2}mm² for 40m long run with ${panelCount} panels (<2% DC drop).`;
    }
  }

  // Step 6 (Spec): Itemized Bill of Materials & Costs
  const panelUnitCost = pricing.panel580w;
  const inverterUnitCost =
    pricing.inverterByTier[String(recommendedInverterKw)] ?? 8800;
  const batteryUnitCost = pricing.batteryPerKwh * batteryPackUnitKwh;
  const mountingUnitCost = pricing.mountingPerPanel;

  const pvCableRate = pricing.pvCablePerM[String(pvCableMm2)] ?? 30;
  const pvCableLength = cableDistances.pvMeters * stringsCount;

  const batCableRate =
    pricing.batteryCablePerM[String(gearRow.batteryCableMm2)] ?? 180;
  const batCableLength = cableDistances.batteryMeters;

  const acCableRate = pricing.acCablePerM[String(gearRow.acCableMm2)] ?? 48;
  const acCableLength = cableDistances.acMeters * 2;

  const protectionBundleCost = getProtectionBundlePrice(
    recommendedInverterKw,
    pricing,
  );

  const bom: BomLineItem[] = [
    {
      category: 'Solar Array',
      item: `${c.panelWattage}W Tier-1 Solar Panel`,
      spec: `Monocrystalline N-Type · ${stringConfigLabel}`,
      quantity: panelCount,
      unit: 'panels',
      unitPriceGhs: panelUnitCost,
      totalGhs: panelCount * panelUnitCost,
    },
    {
      category: 'Power Electronics',
      item: `Hybrid Solar Inverter (${recommendedInverterKw.toFixed(1)} kW)`,
      spec: `${systemVoltageV}V DC Bus · High-Voltage MPPT`,
      quantity: 1,
      unit: 'unit',
      unitPriceGhs: inverterUnitCost,
      totalGhs: inverterUnitCost,
    },
    {
      category: 'Energy Storage',
      item: `LiFePO₄ Battery Module (${batteryPackUnitKwh.toFixed(1)} kWh)`,
      spec: `${systemVoltageV}V Rack/Wall Lithium · 80% DoD`,
      quantity: batteryPackCount,
      unit: 'packs',
      unitPriceGhs: batteryUnitCost,
      totalGhs: batteryPackCount * batteryUnitCost,
    },
    {
      category: 'Mounting Hardware',
      item: 'Aluminum Mounting Rails & Clamps',
      spec:
        req.buildingType === 'house'
          ? 'Anodized roof rails, mid/end clamps & flashing'
          : 'Commercial flat-roof tilt struts, rails & ballast anchors',
      quantity: panelCount,
      unit: 'sets',
      unitPriceGhs: mountingUnitCost,
      totalGhs: panelCount * mountingUnitCost,
    },
    {
      category: 'Cabling',
      item: `PV Solar Cable (${pvCableMm2} mm² 2-Core +/-)`,
      spec: `${cableDistances.pvMeters}m one-way × ${stringsCount} string(s)`,
      quantity: pvCableLength,
      unit: 'm',
      unitPriceGhs: pvCableRate,
      totalGhs: pvCableLength * pvCableRate,
    },
    {
      category: 'Cabling',
      item: `Battery DC Cable (${gearRow.batteryCableMm2} mm² Pair)`,
      spec: `${cableDistances.batteryMeters}m inverter-to-battery pair`,
      quantity: batCableLength,
      unit: 'm',
      unitPriceGhs: batCableRate,
      totalGhs: batCableLength * batCableRate,
    },
    {
      category: 'Cabling',
      item: `AC 3-Core Copper Cable (${gearRow.acCableMm2} mm²)`,
      spec: `${cableDistances.acMeters}m × 2 (Grid In + Backup Out)`,
      quantity: acCableLength,
      unit: 'm',
      unitPriceGhs: acCableRate,
      totalGhs: acCableLength * acCableRate,
    },
    {
      category: 'Protection Gear',
      item: 'Complete DC/AC Protection Bundle',
      spec: `PV ${gearRow.pvBreaker}, SPD ${gearRow.pvSpd}, Bat ${gearRow.batteryBreaker}, AC ${gearRow.acGridBreaker} / ${gearRow.acBackupBreaker}, Earth Rod`,
      quantity: 1,
      unit: 'kit',
      unitPriceGhs: protectionBundleCost,
      totalGhs: protectionBundleCost,
    },
  ];

  const equipmentSubtotalGhs = bom.reduce((sum, row) => sum + row.totalGhs, 0);
  const laborGhs = Math.max(3000, Math.round(equipmentSubtotalGhs * 0.14));
  const totalInstalledGhs = equipmentSubtotalGhs + laborGhs;
  const lowEstimateGhs = Math.round(totalInstalledGhs * 0.92);
  const highEstimateGhs = Math.round(totalInstalledGhs * 1.08);

  // Step 6.3 (Spec): Monthly Generation, Savings & Payback
  const monthlySolarGeneratedKwh = actualArrayKw * region.psh * c.systemDerate * 30;
  const offsetKwh = Math.min(dailyKwh * 30, monthlySolarGeneratedKwh);
  const savingsTariff = Math.max(effectiveRateGhs, pricing.blendedTariffGhs > 0 ? effectiveRateGhs : 2.4);
  const monthlyBillSavingsGhs = offsetKwh * savingsTariff;
  const annualSavingsGhs = monthlyBillSavingsGhs * 12;
  const paybackYears =
    annualSavingsGhs > 0 ? totalInstalledGhs / annualSavingsGhs : 0;
  const solarCoveragePct =
    estimatedMonthlyKwh > 0
      ? Math.min(100, Math.round((offsetKwh / estimatedMonthlyKwh) * 100))
      : 100;

  return {
    inputs: {
      buildingType: req.buildingType,
      region,
      inputMode: req.inputMode,
      monthlyValue,
      hasAc,
      hasWaterPump,
      hasInductiveHeavyLoad,
      cableDistances,
    },
    tariffBreakdown: {
      monthlySpendGhs,
      estimatedMonthlyKwh,
      tier1Kwh,
      tier1RateGhs: tier1Rate,
      tier2Kwh,
      tier2RateGhs: tier2Rate,
      effectiveRateGhs,
      tariffLabel:
        req.buildingType === 'house'
          ? '2026 Ghana ECG Progressive Residential Tariff'
          : '2026 Ghana ECG Non-Residential Commercial Tariff',
    },
    energyProfile: {
      dailyKwh,
      daySharePct,
      nightSharePct,
      dayKwh,
      nightKwh,
      peakSimultaneousKw,
      peakSimultaneousW,
    },
    sizing: {
      rawInverterKw,
      recommendedInverterKw,
      inverterSafeguardApplied,
      safeguardReason,
      systemVoltageV,
      requiredArrayKw,
      panelCount,
      actualArrayKw,
      panelWattage: c.panelWattage,
      stringConfigLabel,
      mpptCount,
      stringsCount,
      maxStringVocV,
      rawBatteryKwh,
      actualBatteryKwh,
      batteryPackCount,
      batteryPackUnitKwh,
    },
    protection: {
      pvBreaker: gearRow.pvBreaker,
      pvSpd: gearRow.pvSpd,
      pvCableMm2,
      voltageDropUpgraded,
      voltageDropNote,
      batteryBreaker: gearRow.batteryBreaker,
      batteryCableMm2: gearRow.batteryCableMm2,
      acGridBreaker: gearRow.acGridBreaker,
      acBackupBreaker: gearRow.acBackupBreaker,
      acCableMm2: gearRow.acCableMm2,
    },
    bom,
    costs: {
      equipmentSubtotalGhs,
      laborGhs,
      totalInstalledGhs,
      lowEstimateGhs,
      highEstimateGhs,
      fxGhs,
    },
    savings: {
      monthlySolarGeneratedKwh,
      monthlyBillSavingsGhs,
      annualSavingsGhs,
      paybackYears,
      solarCoveragePct,
    },
    specMetadata: {
      specSourcePath: spec.specSourcePath,
      parsedConstantsCount: spec.parsedConstantsCount,
      parsedProtectionRowsCount: spec.parsedProtectionRowsCount,
    },
  };
}
