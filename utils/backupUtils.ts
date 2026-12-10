import { AppSettings } from '../types';

export const BACKUP_ARRAY_KEYS = [
  'members',
  'transactions',
  'archived_transactions',
  'meetings',
  'paddyPurchases',
  'paddySeasons',
  'dispatches',
  'paddyDOs',
  'inventoryAdjustments',
  'paddyCommissionConfigs',
  'paddySocietyBills',
  'paddyFarmerProfiles',
  'paddyTokens',
  'societyBanks',
  'auditNotes',
  'officialLetters',
  'staffSalaries',
  'nclRecords',
  'customRegisters',
  'paddyNotices',
] as const;

export type BackupArrayKey = (typeof BACKUP_ARRAY_KEYS)[number];

export interface FullBackupPayload {
  appName: string;
  version: string;
  timestamp: number;
  settings: AppSettings;
  [key: string]: any;
}

export const buildBackupPayload = (
  stateData: Partial<Record<BackupArrayKey, any[]>> & { settings: AppSettings },
  timestamp: number = Date.now()
): FullBackupPayload => {
  const payload: FullBackupPayload = {
    appName: 'Society Ilada Manager',
    version: '1.2',
    timestamp,
    settings: { ...stateData.settings, lastBackupDate: timestamp },
  };

  BACKUP_ARRAY_KEYS.forEach((key) => {
    const val = stateData[key];
    payload[key] = Array.isArray(val) ? val : [];
  });

  return payload;
};

export interface NormalizedBackupResult {
  isValid: boolean;
  error?: string;
  arrays: Partial<Record<BackupArrayKey, any[]>>;
  settings?: Partial<AppSettings>;
  summary: {
    membersCount: number;
    transactionsCount: number;
    archivedCount: number;
    paddyTokensCount: number;
    staffSalariesCount: number;
    banksCount: number;
  };
}

export const validateAndNormalizeBackup = (raw: any): NormalizedBackupResult => {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.members)) {
    return {
      isValid: false,
      error: "अवैध बॅकअप फाइल: 'members' यादी आढळली नाही.",
      arrays: {},
      summary: {
        membersCount: 0,
        transactionsCount: 0,
        archivedCount: 0,
        paddyTokensCount: 0,
        staffSalariesCount: 0,
        banksCount: 0,
      },
    };
  }

  const arrays: Partial<Record<BackupArrayKey, any[]>> = {};

  BACKUP_ARRAY_KEYS.forEach((key) => {
    if (key === 'archived_transactions') {
      const legacyOrNew = raw.archived_transactions ?? raw.archivedTransactions;
      if (Array.isArray(legacyOrNew)) {
        arrays.archived_transactions = legacyOrNew;
      }
      return;
    }
    if (Array.isArray(raw[key])) {
      arrays[key] = raw[key];
    }
  });

  return {
    isValid: true,
    arrays,
    settings: raw.settings && typeof raw.settings === 'object' ? raw.settings : undefined,
    summary: {
      membersCount: arrays.members?.length || 0,
      transactionsCount: arrays.transactions?.length || 0,
      archivedCount: arrays.archived_transactions?.length || 0,
      paddyTokensCount: arrays.paddyTokens?.length || 0,
      staffSalariesCount: arrays.staffSalaries?.length || 0,
      banksCount: arrays.societyBanks?.length || 0,
    },
  };
};
