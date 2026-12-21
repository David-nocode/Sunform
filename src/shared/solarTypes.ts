export type BuildingType = 'house' | 'store';

export type RegionId = 'accra' | 'kumasi' | 'takoradi' | 'tamale';

export type InputMode = 'ghs' | 'kwh';

export type CableRunPreset = 'short' | 'medium' | 'long';

export interface TariffSpendRange {
  minGhs: number;
  maxGhs: number;
  minKwh: number;
  maxKwh: number;
  description: string;
}

export interface RegionOption {
  id: RegionId;
  name: string;
  belt: string;
  psh: number;
  defaultCablePresetHouse: CableRunPreset;
  defaultCablePresetStore: CableRunPreset;
  buildingNote: string;
}

export interface CableDistances {
  preset: CableRunPreset;
  label: string;
  pvMeters: number;
  batteryMeters: number;
  acMeters: number;
}

export interface SolarConstants {
  panelWattage: number;
  panelVoc: number;
  panelIsc: number;
  systemDerate: number;
  batteryDoD: number;
  inverterEfficiency: number;
  inverterSurgeBuffer: number;
  batteryUnitKwh: number;
  fxGhs: number;
}

export interface ProtectionGearRow {
  inverterTierKw: number;
  systemVoltage: 24 | 48;
  pvBreaker: string;
  pvSpd: string;
  pvCableMm2: number;
  batteryBreaker: string;
  batteryCableMm2: number;
  acGridBreaker: string;
  acBackupBreaker: string;
  acCableMm2: number;
}

export interface UnitPricing {
  panel580w: number;
  inverterByTier: Record<string, number>;
  batteryPerKwh: number;
  mountingPerPanel: number;
  pvCablePerM: Record<string, number>;
  batteryCablePerM: Record<string, number>;
  acCablePerM: Record<string, number>;
  protectionBundleByTier: {
    small: number;
    medium: number;
    large: number;
    xlarge: number;
  };
  tier1TariffGhs: number;
  tier2TariffGhs: number;
  commercialTier1Ghs: number;
  commercialTier2Ghs: number;
  blendedTariffGhs: number;
}

export interface ParsedSpecData {
  constants: SolarConstants;
  protectionTable: ProtectionGearRow[];
  defaultPricing: UnitPricing;
  regions: RegionOption[];
  cablePresets: Record<CableRunPreset, CableDistances>;
  tariffRanges: Record<BuildingType, TariffSpendRange>;
  specSourcePath: string;
  parsedConstantsCount: number;
  parsedProtectionRowsCount: number;
}

export interface CalculateRequest {
  buildingType: BuildingType;
  regionId: RegionId;
  inputMode: InputMode;
  monthlyValue: number;
  hasAc?: boolean;
  hasWaterPump?: boolean;
  hasInductiveHeavyLoad?: boolean;
  cableRunPreset?: CableRunPreset;
  customPricing?: Partial<UnitPricing>;
  customFxGhs?: number;
}

export interface BomLineItem {
  category: string;
  item: string;
  spec: string;
  quantity: number;
  unit: string;
  unitPriceGhs: number;
  totalGhs: number;
}

export interface SolarCalculationResult {
  inputs: {
    buildingType: BuildingType;
    region: RegionOption;
    inputMode: InputMode;
    monthlyValue: number;
    hasAc: boolean;
    hasWaterPump: boolean;
    hasInductiveHeavyLoad: boolean;
    cableDistances: CableDistances;
  };
  tariffBreakdown: {
    monthlySpendGhs: number;
    estimatedMonthlyKwh: number;
    tier1Kwh: number;
    tier1RateGhs: number;
    tier2Kwh: number;
    tier2RateGhs: number;
    effectiveRateGhs: number;
    tariffLabel: string;
  };
  energyProfile: {
    dailyKwh: number;
    daySharePct: number;
    nightSharePct: number;
    dayKwh: number;
    nightKwh: number;
    peakSimultaneousKw: number;
    peakSimultaneousW: number;
  };
  sizing: {
    rawInverterKw: number;
    recommendedInverterKw: number;
    inverterSafeguardApplied: boolean;
    safeguardReason: string | null;
    systemVoltageV: 24 | 48;
    requiredArrayKw: number;
    panelCount: number;
    actualArrayKw: number;
    panelWattage: number;
    stringConfigLabel: string;
    mpptCount: number;
    stringsCount: number;
    maxStringVocV: number;
    rawBatteryKwh: number;
    actualBatteryKwh: number;
    batteryPackCount: number;
    batteryPackUnitKwh: number;
  };
  protection: {
    pvBreaker: string;
    pvSpd: string;
    pvCableMm2: number;
    voltageDropUpgraded: boolean;
    voltageDropNote: string | null;
    batteryBreaker: string;
    batteryCableMm2: number;
    acGridBreaker: string;
    acBackupBreaker: string;
    acCableMm2: number;
  };
  bom: BomLineItem[];
  costs: {
    equipmentSubtotalGhs: number;
    laborGhs: number;
    totalInstalledGhs: number;
    lowEstimateGhs: number;
    highEstimateGhs: number;
    fxGhs: number;
  };
  savings: {
    monthlySolarGeneratedKwh: number;
    monthlyBillSavingsGhs: number;
    annualSavingsGhs: number;
    paybackYears: number;
    solarCoveragePct: number;
  };
  specMetadata: {
    specSourcePath: string;
    parsedConstantsCount: number;
    parsedProtectionRowsCount: number;
  };
}
