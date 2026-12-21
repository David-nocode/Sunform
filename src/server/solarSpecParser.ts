import fs from 'fs';
import path from 'path';
import type {
  CableDistances,
  CableRunPreset,
  ParsedSpecData,
  ProtectionGearRow,
  RegionOption,
  SolarConstants,
  UnitPricing,
} from '../shared/solarTypes.ts';

const SPEC_RELATIVE_PATH =
  'public/assets/aistudio/solar_system_sizing_cost_calculator_specification_13d7cd46.md';

const DEFAULT_CONSTANTS: SolarConstants = {
  panelWattage: 580,
  panelVoc: 51.5,
  panelIsc: 14.3,
  systemDerate: 0.8,
  batteryDoD: 0.8,
  inverterEfficiency: 0.9,
  inverterSurgeBuffer: 1.25,
  batteryUnitKwh: 5.0,
  fxGhs: 15.5,
};

const DEFAULT_PROTECTION_TABLE: ProtectionGearRow[] = [
  {
    inverterTierKw: 1.5,
    systemVoltage: 24,
    pvBreaker: '1x 20A / 500V DC',
    pvSpd: '500V DC',
    pvCableMm2: 4,
    batteryBreaker: '100A DC',
    batteryCableMm2: 25,
    acGridBreaker: '20A AC',
    acBackupBreaker: '16A AC + 30mA RCD',
    acCableMm2: 4,
  },
  {
    inverterTierKw: 3.0,
    systemVoltage: 24,
    pvBreaker: '1x 25A / 500V DC',
    pvSpd: '500V DC',
    pvCableMm2: 4,
    batteryBreaker: '150A DC',
    batteryCableMm2: 35,
    acGridBreaker: '25A AC',
    acBackupBreaker: '20A AC + 30mA RCD',
    acCableMm2: 4,
  },
  {
    inverterTierKw: 5.0,
    systemVoltage: 48,
    pvBreaker: '1–2x 25A / 600V DC',
    pvSpd: '600V DC',
    pvCableMm2: 6,
    batteryBreaker: '160A DC',
    batteryCableMm2: 35,
    acGridBreaker: '40A AC',
    acBackupBreaker: '32A AC + 30mA RCD',
    acCableMm2: 6,
  },
  {
    inverterTierKw: 6.0,
    systemVoltage: 48,
    pvBreaker: '2x 25A / 600V DC',
    pvSpd: '600V DC',
    pvCableMm2: 6,
    batteryBreaker: '200A DC',
    batteryCableMm2: 50,
    acGridBreaker: '40A AC',
    acBackupBreaker: '32A AC + 30mA RCD',
    acCableMm2: 6,
  },
  {
    inverterTierKw: 8.0,
    systemVoltage: 48,
    pvBreaker: '2x 25A / 600V DC',
    pvSpd: '600V DC',
    pvCableMm2: 6,
    batteryBreaker: '250A DC',
    batteryCableMm2: 50,
    acGridBreaker: '63A AC',
    acBackupBreaker: '40A AC + 30mA RCD',
    acCableMm2: 10,
  },
  {
    inverterTierKw: 10.0,
    systemVoltage: 48,
    pvBreaker: '2x 32A / 600V DC',
    pvSpd: '600V DC',
    pvCableMm2: 6,
    batteryBreaker: '250A DC',
    batteryCableMm2: 70,
    acGridBreaker: '63A AC',
    acBackupBreaker: '50A AC + 30mA RCD',
    acCableMm2: 10,
  },
  {
    inverterTierKw: 12.0,
    systemVoltage: 48,
    pvBreaker: '2x 32A / 600V DC',
    pvSpd: '600V DC',
    pvCableMm2: 6,
    batteryBreaker: '300A DC',
    batteryCableMm2: 70,
    acGridBreaker: '63A AC',
    acBackupBreaker: '63A AC + 30mA RCD',
    acCableMm2: 16,
  },
  {
    inverterTierKw: 15.0,
    systemVoltage: 48,
    pvBreaker: '2x 40A / 600V DC',
    pvSpd: '600V DC',
    pvCableMm2: 6,
    batteryBreaker: '350A DC',
    batteryCableMm2: 95,
    acGridBreaker: '80A AC',
    acBackupBreaker: '63A AC + 30mA RCD',
    acCableMm2: 16,
  },
];

const DEFAULT_PRICING: UnitPricing = {
  panel580w: 1350,
  inverterByTier: {
    '1.5': 4200,
    '3': 5800,
    '5': 8800,
    '6': 10500,
    '8': 15500,
    '10': 18500,
    '12': 22000,
    '15': 26500,
  },
  batteryPerKwh: 2300,
  mountingPerPanel: 520,
  pvCablePerM: {
    '4': 22,
    '6': 30,
    '10': 48,
  },
  batteryCablePerM: {
    '25': 140,
    '35': 180,
    '50': 230,
    '70': 300,
    '95': 380,
  },
  acCablePerM: {
    '4': 35,
    '6': 48,
    '10': 75,
    '16': 110,
  },
  protectionBundleByTier: {
    small: 2400,
    medium: 3400,
    large: 4500,
    xlarge: 5200,
  },
  tier1TariffGhs: 1.91,
  tier2TariffGhs: 2.52,
  commercialTier1Ghs: 2.15,
  commercialTier2Ghs: 2.65,
  blendedTariffGhs: 2.4,
};

export const GHANA_REGIONS: RegionOption[] = [
  {
    id: 'accra',
    name: 'Accra / Tema',
    belt: 'Greater Accra · Coastal Belt',
    psh: 4.8,
    defaultCablePresetHouse: 'medium',
    defaultCablePresetStore: 'short',
    buildingNote: 'Two-storey concrete roofs & gated compounds (25m PV run for homes, 15m for stores)',
  },
  {
    id: 'kumasi',
    name: 'Kumasi',
    belt: 'Ashanti · Forest Belt',
    psh: 4.6,
    defaultCablePresetHouse: 'medium',
    defaultCablePresetStore: 'medium',
    buildingNote: 'Pitched Aluzinc roofs & commercial plazas (25m standard PV & AC runs)',
  },
  {
    id: 'takoradi',
    name: 'Takoradi',
    belt: 'Western · Coastal Belt',
    psh: 4.9,
    defaultCablePresetHouse: 'medium',
    defaultCablePresetStore: 'short',
    buildingNote: 'Coastal residential blocks & retail strips with salt-mist rated aluminum racking',
  },
  {
    id: 'tamale',
    name: 'Tamale',
    belt: 'Northern · Savannah Belt',
    psh: 5.5,
    defaultCablePresetHouse: 'short',
    defaultCablePresetStore: 'short',
    buildingNote: 'Single-storey courtyard homes & low-rise shops (15m direct PV run, highest irradiance)',
  },
];

export const TARIFF_SPEND_RANGES = {
  house: {
    minGhs: 100,
    maxGhs: 4500,
    minKwh: 52,
    maxKwh: 1835,
    description:
      'Based on 2026 ECG residential tariffs (₵1.91–₵2.52/kWh) for 1.5 kW–15 kW home systems.',
  },
  store: {
    minGhs: 150,
    maxGhs: 6500,
    minKwh: 70,
    maxKwh: 2500,
    description:
      'Based on 2026 ECG commercial tariffs (₵2.15–₵2.65/kWh) for 1.5 kW–15 kW store systems.',
  },
} as const;

export const CABLE_PRESETS: Record<CableRunPreset, CableDistances> = {
  short: {
    preset: 'short',
    label: 'Short Run (15m PV · 2m Bat · 10m AC)',
    pvMeters: 15,
    batteryMeters: 2,
    acMeters: 10,
  },
  medium: {
    preset: 'medium',
    label: 'Medium Run (25m PV · 2m Bat · 15m AC)',
    pvMeters: 25,
    batteryMeters: 2,
    acMeters: 15,
  },
  long: {
    preset: 'long',
    label: 'Long Run (40m PV · 3m Bat · 25m AC)',
    pvMeters: 40,
    batteryMeters: 3,
    acMeters: 25,
  },
};

function cleanNumber(raw: string): number {
  const match = raw.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : NaN;
}

function cleanText(raw: string): string {
  return raw
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\text\{\s*([^}]+)\}/g, '$1')
    .replace(/\\approx/g, '≈')
    .trim();
}

let cachedSpec: ParsedSpecData | null = null;

export function loadParsedSpec(): ParsedSpecData {
  if (cachedSpec) return cachedSpec;

  const fullPath = path.resolve(process.cwd(), SPEC_RELATIVE_PATH);
  const constants: SolarConstants = { ...DEFAULT_CONSTANTS };
  const pricing: UnitPricing = {
    ...DEFAULT_PRICING,
    inverterByTier: { ...DEFAULT_PRICING.inverterByTier },
    pvCablePerM: { ...DEFAULT_PRICING.pvCablePerM },
    batteryCablePerM: { ...DEFAULT_PRICING.batteryCablePerM },
    acCablePerM: { ...DEFAULT_PRICING.acCablePerM },
    protectionBundleByTier: { ...DEFAULT_PRICING.protectionBundleByTier },
  };
  const parsedProtection: ProtectionGearRow[] = [];

  let parsedConstantsCount = 0;

  if (fs.existsSync(fullPath)) {
    const markdown = fs.readFileSync(fullPath, 'utf-8');
    const lines = markdown.split(/\r?\n/);

    for (const line of lines) {
      if (!line.trim().startsWith('|')) continue;
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      if (cells.length < 3 || cells[0].startsWith('---')) continue;

      const col0 = cleanText(cells[0]);
      const col2 = cleanText(cells[2]);

      // Parse Section 2 Constants
      if (col0.includes('Standard Panel Wattage')) {
        const val = cleanNumber(col2);
        if (!Number.isNaN(val)) {
          constants.panelWattage = val;
          parsedConstantsCount++;
        }
      } else if (col0.includes('Panel Open-Circuit Voltage')) {
        const val = cleanNumber(col2);
        if (!Number.isNaN(val)) {
          constants.panelVoc = val;
          parsedConstantsCount++;
        }
      } else if (col0.includes('Panel Short-Circuit Current')) {
        const val = cleanNumber(col2);
        if (!Number.isNaN(val)) {
          constants.panelIsc = val;
          parsedConstantsCount++;
        }
      } else if (col0.includes('System Loss / Derate Factor')) {
        const val = cleanNumber(col2);
        if (!Number.isNaN(val)) {
          constants.systemDerate = val;
          parsedConstantsCount++;
        }
      } else if (col0.includes('Battery Depth of Discharge')) {
        const val = cleanNumber(col2);
        if (!Number.isNaN(val)) {
          constants.batteryDoD = val;
          parsedConstantsCount++;
        }
      } else if (col0.includes('Inverter Efficiency')) {
        const val = cleanNumber(col2);
        if (!Number.isNaN(val)) {
          constants.inverterEfficiency = val;
          parsedConstantsCount++;
        }
      } else if (col0.includes('Inverter Surge Safety Buffer')) {
        const val = cleanNumber(col2);
        if (!Number.isNaN(val)) {
          constants.inverterSurgeBuffer = val;
          parsedConstantsCount++;
        }
      } else if (col0.includes('Battery Module Increment')) {
        const val = cleanNumber(col2);
        if (!Number.isNaN(val)) {
          constants.batteryUnitKwh = val;
          parsedConstantsCount++;
        }
      } else if (col0.includes('USD to GHS Exchange Rate')) {
        const val = cleanNumber(col2);
        if (!Number.isNaN(val)) {
          constants.fxGhs = val;
          parsedConstantsCount++;
        }
      }

      // Parse Section 5 Protection & Cable Sizing Lookup Table (10 columns)
      if (cells.length >= 10 && /\d+(\.\d+)?\s*kW/i.test(col0)) {
        const tierKw = cleanNumber(col0);
        const sysVoltage = cleanNumber(cleanText(cells[1])) === 24 ? 24 : 48;
        const pvCableMm2 = cleanNumber(cleanText(cells[4]));
        const batCableMm2 = cleanNumber(cleanText(cells[6]));
        const acCableMm2 = cleanNumber(cleanText(cells[9]));
        if (!Number.isNaN(tierKw)) {
          parsedProtection.push({
            inverterTierKw: tierKw,
            systemVoltage: sysVoltage,
            pvBreaker: cleanText(cells[2]),
            pvSpd: cleanText(cells[3]),
            pvCableMm2: Number.isNaN(pvCableMm2) ? 6 : pvCableMm2,
            batteryBreaker: cleanText(cells[5]),
            batteryCableMm2: Number.isNaN(batCableMm2) ? 35 : batCableMm2,
            acGridBreaker: cleanText(cells[7]),
            acBackupBreaker: cleanText(cells[8]),
            acCableMm2: Number.isNaN(acCableMm2) ? 6 : acCableMm2,
          });
        }
      }

      // Parse Section 6.1 Unit Price Lookup Table
      if (cells.length >= 4) {
        const price = cleanNumber(col2);
        if (col0.includes('580W Tier-1 Solar Panel') && !Number.isNaN(price)) {
          pricing.panel580w = price;
        } else if (col0.startsWith('Hybrid Inverter') && !Number.isNaN(price)) {
          const tierMatch = col0.match(/(\d+(\.\d+)?)\s*kW/i);
          if (tierMatch) {
            pricing.inverterByTier[String(Number(tierMatch[1]))] = price;
          }
        } else if (col0.includes('Lithium Battery') && !Number.isNaN(price)) {
          pricing.batteryPerKwh = price;
        } else if (col0.includes('Aluminum Mounting Rails') && !Number.isNaN(price)) {
          pricing.mountingPerPanel = price;
        }
      }
    }

    // Parse blended tariff ≈ ₵2.40/kWh from §6.3
    const tariffMatch = markdown.match(/blended tariff[^0-9]*(\d+\.\d+)\s*\/\s*kWh/i);
    if (tariffMatch) {
      const parsedTariff = Number(tariffMatch[1]);
      if (!Number.isNaN(parsedTariff)) {
        pricing.blendedTariffGhs = parsedTariff;
      }
    }
  }

  const protectionTable =
    parsedProtection.length >= 8 ? parsedProtection : DEFAULT_PROTECTION_TABLE;

  cachedSpec = {
    constants,
    protectionTable,
    defaultPricing: pricing,
    regions: GHANA_REGIONS,
    cablePresets: CABLE_PRESETS,
    tariffRanges: {
      house: { ...TARIFF_SPEND_RANGES.house },
      store: { ...TARIFF_SPEND_RANGES.store },
    },
    specSourcePath: SPEC_RELATIVE_PATH,
    parsedConstantsCount,
    parsedProtectionRowsCount: protectionTable.length,
  };

  return cachedSpec;
}
