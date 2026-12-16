import {
  AppSettings,
  AuditNote,
  CustomRegister,
  DispatchRecord,
  InventoryAdjustment,
  Meeting,
  Member,
  NclRecord,
  OfficialLetterRecord,
  PaddyCommissionConfig,
  PaddyDO,
  PaddyFarmerProfile,
  PaddyNoticeRecord,
  PaddyPurchaseRecord,
  PaddySeason,
  PaddySocietyBill,
  PaddyTokenRecord,
  SocietyBank,
  StaffSalary,
  Transaction
} from '../types';
import { sanitizeFirestoreKeyPart } from './firestoreStorageUtils';

export type SyncDomainKey = 'core' | 'members' | 'txn' | 'archive' | 'paddyOps';

export const ALL_SYNC_DOMAINS: SyncDomainKey[] = ['core', 'members', 'txn', 'archive', 'paddyOps'];

export interface SyncDomainVersions {
  core: number;
  members: number;
  txn: number;
  archive: number;
  paddyOps: number;
  seasons: Record<string, number>;
}

export interface TrackedSyncState {
  members: Member[];
  activeTransactions: Transaction[];
  archivedTransactions: Transaction[];
  meetings: Meeting[];
  paddyPurchases: PaddyPurchaseRecord[];
  paddySeasons: PaddySeason[];
  dispatches: DispatchRecord[];
  paddyDOs: PaddyDO[];
  inventoryAdjustments: InventoryAdjustment[];
  paddyCommissionConfigs: PaddyCommissionConfig[];
  paddySocietyBills: PaddySocietyBill[];
  rawPaddyFarmerProfiles: PaddyFarmerProfile[];
  rawPaddyTokens: PaddyTokenRecord[];
  societyBanks: SocietyBank[];
  auditNotes: AuditNote[];
  officialLetters: OfficialLetterRecord[];
  staffSalaries: StaffSalary[];
  nclRecords: NclRecord[];
  customRegisters: CustomRegister[];
  paddyNotices: PaddyNoticeRecord[];
  settings: AppSettings;
}

export interface SimpleStorageWrite {
  storageKey: string;
  value: unknown;
}

export interface DiffTrackedStateResult {
  simpleStorageWrites: SimpleStorageWrite[];
  needsPaddySeasonLocalCompaction: boolean;
  dirtyDomains: SyncDomainKey[];
  dirtySeasonCodes: string[];
}

const SIMPLE_STATE_TO_STORAGE: Array<{ field: keyof TrackedSyncState; storageKey: string }> = [
  { field: 'members', storageKey: 'members' },
  { field: 'activeTransactions', storageKey: 'transactions' },
  { field: 'archivedTransactions', storageKey: 'archived_transactions' },
  { field: 'meetings', storageKey: 'meetings' },
  { field: 'paddyPurchases', storageKey: 'paddyPurchases' },
  { field: 'paddySeasons', storageKey: 'paddySeasons' },
  { field: 'dispatches', storageKey: 'dispatches' },
  { field: 'paddyDOs', storageKey: 'paddyDOs' },
  { field: 'inventoryAdjustments', storageKey: 'inventoryAdjustments' },
  { field: 'paddyCommissionConfigs', storageKey: 'paddyCommissionConfigs' },
  { field: 'paddySocietyBills', storageKey: 'paddySocietyBills' },
  { field: 'societyBanks', storageKey: 'societyBanks' },
  { field: 'auditNotes', storageKey: 'auditNotes' },
  { field: 'officialLetters', storageKey: 'officialLetters' },
  { field: 'staffSalaries', storageKey: 'staffSalaries' },
  { field: 'nclRecords', storageKey: 'nclRecords' },
  { field: 'customRegisters', storageKey: 'customRegisters' },
  { field: 'paddyNotices', storageKey: 'paddyNotices' },
  { field: 'settings', storageKey: 'settings' }
];

const CORE_FIELDS: Array<keyof TrackedSyncState> = [
  'settings',
  'societyBanks',
  'meetings',
  'auditNotes',
  'officialLetters'
];

const PADDY_OPS_FIELDS: Array<keyof TrackedSyncState> = [
  'paddyPurchases',
  'paddySeasons',
  'dispatches',
  'paddyDOs',
  'inventoryAdjustments',
  'staffSalaries',
  'nclRecords',
  'customRegisters',
  'paddyNotices',
  'paddyCommissionConfigs',
  'paddySocietyBills'
];

export const createEmptyDomainVersions = (): SyncDomainVersions => ({
  core: 0,
  members: 0,
  txn: 0,
  archive: 0,
  paddyOps: 0,
  seasons: {}
});

const groupBySeasonCode = <T extends { season?: string }>(items: T[]): Map<string, T[]> => {
  const map = new Map<string, T[]>();
  items.forEach(item => {
    const code = sanitizeFirestoreKeyPart(item.season);
    const list = map.get(code) || [];
    list.push(item);
    map.set(code, list);
  });
  return map;
};

const addChangedSeasonKeys = <T extends { season?: string }>(
  prevArr: T[],
  currArr: T[],
  outSet: Set<string>
): void => {
  if (prevArr === currArr) return;
  const prevMap = groupBySeasonCode(prevArr);
  const currMap = groupBySeasonCode(currArr);
  const allCodes = new Set([...prevMap.keys(), ...currMap.keys()]);
  allCodes.forEach(code => {
    const a = prevMap.get(code) || [];
    const b = currMap.get(code) || [];
    if (a.length !== b.length || a.some((item, i) => item !== b[i])) {
      outSet.add(code);
    }
  });
};

export interface DiffSyncOptions {
  skipCloudDiff?: boolean;
  isCloudOriginated?: (value: unknown) => boolean;
}

/**
 * Finds only the paddy season codes whose farmer profiles, tokens, or active/configured season entries changed.
 */
export const findDirtySeasonCodes = (
  prev: Pick<TrackedSyncState, 'rawPaddyFarmerProfiles' | 'rawPaddyTokens' | 'paddySeasons' | 'settings'>,
  curr: Pick<TrackedSyncState, 'rawPaddyFarmerProfiles' | 'rawPaddyTokens' | 'paddySeasons' | 'settings'>,
  cloudSyncedValues: Partial<TrackedSyncState> = {},
  isCloudOriginated?: (value: unknown) => boolean
): string[] => {
  const dirtyCodes = new Set<string>();
  const isFromCloud = <K extends keyof TrackedSyncState>(field: K, val: TrackedSyncState[K]) =>
    val === cloudSyncedValues[field] || Boolean(isCloudOriginated?.(val));

  if (
    curr.rawPaddyFarmerProfiles !== prev.rawPaddyFarmerProfiles &&
    !isFromCloud('rawPaddyFarmerProfiles', curr.rawPaddyFarmerProfiles)
  ) {
    addChangedSeasonKeys(prev.rawPaddyFarmerProfiles, curr.rawPaddyFarmerProfiles, dirtyCodes);
  }

  if (
    curr.rawPaddyTokens !== prev.rawPaddyTokens &&
    !isFromCloud('rawPaddyTokens', curr.rawPaddyTokens)
  ) {
    addChangedSeasonKeys(prev.rawPaddyTokens, curr.rawPaddyTokens, dirtyCodes);
  }

  if (
    curr.paddySeasons !== prev.paddySeasons &&
    !isFromCloud('paddySeasons', curr.paddySeasons)
  ) {
    const prevCodes = new Set(prev.paddySeasons.map(s => sanitizeFirestoreKeyPart(s.code)));
    curr.paddySeasons.forEach(s => {
      if (s.code) {
        const code = sanitizeFirestoreKeyPart(s.code);
        if (!prevCodes.has(code)) dirtyCodes.add(code);
      }
    });
  }

  const prevCurSeason = prev.settings.paddySettings?.currentSeason
    ? sanitizeFirestoreKeyPart(prev.settings.paddySettings.currentSeason)
    : '';
  const currCurSeason = curr.settings.paddySettings?.currentSeason
    ? sanitizeFirestoreKeyPart(curr.settings.paddySettings.currentSeason)
    : '';
  if (
    currCurSeason &&
    currCurSeason !== prevCurSeason &&
    !isFromCloud('settings', curr.settings)
  ) {
    dirtyCodes.add(currCurSeason);
  }

  return Array.from(dirtyCodes);
};

/**
 * Compares previous and current state references to determine minimal localStorage writes
 * and minimal Cloud domains/seasons requiring Firestore synchronization.
 */
export const diffTrackedAppState = (
  prev: TrackedSyncState,
  curr: TrackedSyncState,
  cloudSyncedValues: Partial<TrackedSyncState> = {},
  options: DiffSyncOptions = {}
): DiffTrackedStateResult => {
  const simpleStorageWrites: SimpleStorageWrite[] = [];
  SIMPLE_STATE_TO_STORAGE.forEach(({ field, storageKey }) => {
    if (curr[field] !== prev[field]) {
      simpleStorageWrites.push({ storageKey, value: curr[field] });
    }
  });

  const needsPaddySeasonLocalCompaction =
    curr.rawPaddyFarmerProfiles !== prev.rawPaddyFarmerProfiles ||
    curr.rawPaddyTokens !== prev.rawPaddyTokens ||
    (curr.members !== prev.members &&
      (curr.rawPaddyFarmerProfiles.length > 0 || curr.rawPaddyTokens.length > 0));

  if (options.skipCloudDiff) {
    return {
      simpleStorageWrites,
      needsPaddySeasonLocalCompaction,
      dirtyDomains: [],
      dirtySeasonCodes: []
    };
  }

  const isLocallyDirty = (field: keyof TrackedSyncState): boolean =>
    curr[field] !== prev[field] &&
    curr[field] !== cloudSyncedValues[field] &&
    !options.isCloudOriginated?.(curr[field]);

  const dirtyDomains: SyncDomainKey[] = [];
  if (CORE_FIELDS.some(isLocallyDirty)) dirtyDomains.push('core');
  if (isLocallyDirty('members')) dirtyDomains.push('members');
  if (isLocallyDirty('activeTransactions')) dirtyDomains.push('txn');
  if (isLocallyDirty('archivedTransactions')) dirtyDomains.push('archive');
  if (PADDY_OPS_FIELDS.some(isLocallyDirty)) dirtyDomains.push('paddyOps');

  const dirtySeasonCodes = findDirtySeasonCodes(
    prev,
    curr,
    cloudSyncedValues,
    options.isCloudOriginated
  );

  return {
    simpleStorageWrites,
    needsPaddySeasonLocalCompaction,
    dirtyDomains,
    dirtySeasonCodes
  };
};

export const bumpDomainVersions = (
  versions: SyncDomainVersions,
  dirtyDomains: SyncDomainKey[],
  dirtySeasonCodes: string[]
): SyncDomainVersions => {
  if (dirtyDomains.length === 0 && dirtySeasonCodes.length === 0) return versions;
  const next: SyncDomainVersions = {
    ...versions,
    seasons: { ...versions.seasons }
  };
  dirtyDomains.forEach(d => {
    next[d] = (next[d] || 0) + 1;
  });
  dirtySeasonCodes.forEach(code => {
    next.seasons[code] = (next.seasons[code] || 0) + 1;
  });
  return next;
};

export const hasPendingSyncWork = (
  currentVersions: SyncDomainVersions,
  syncedVersions: SyncDomainVersions
): boolean => {
  if (ALL_SYNC_DOMAINS.some(d => (currentVersions[d] || 0) > (syncedVersions[d] || 0))) {
    return true;
  }
  return Object.keys(currentVersions.seasons).some(
    code => (currentVersions.seasons[code] || 0) > (syncedVersions.seasons[code] || 0)
  );
};

export const selectPendingSyncWork = (
  currentVersions: SyncDomainVersions,
  syncedVersions: SyncDomainVersions,
  forceAllActive: boolean,
  activeSeasonCodes: string[]
): {
  domains: SyncDomainKey[];
  seasonCodes: string[];
  attemptVersions: SyncDomainVersions;
} => {
  const domains: SyncDomainKey[] = [];
  ALL_SYNC_DOMAINS.forEach(d => {
    if ((currentVersions[d] || 0) > (syncedVersions[d] || 0)) {
      domains.push(d);
    }
  });

  const seasonCodesSet = new Set<string>();
  Object.keys(currentVersions.seasons).forEach(code => {
    if ((currentVersions.seasons[code] || 0) > (syncedVersions.seasons[code] || 0)) {
      seasonCodesSet.add(code);
    }
  });

  if (domains.length === 0 && seasonCodesSet.size === 0 && forceAllActive) {
    (['core', 'members', 'txn', 'paddyOps'] as SyncDomainKey[]).forEach(d => domains.push(d));
    activeSeasonCodes.forEach(code => seasonCodesSet.add(sanitizeFirestoreKeyPart(code)));
  }

  return {
    domains,
    seasonCodes: Array.from(seasonCodesSet),
    attemptVersions: {
      ...currentVersions,
      seasons: { ...currentVersions.seasons }
    }
  };
};

export const markVersionsSynced = (
  syncedVersions: SyncDomainVersions,
  attemptVersions: SyncDomainVersions
): SyncDomainVersions => {
  const nextSeasons: Record<string, number> = { ...syncedVersions.seasons };
  Object.keys(attemptVersions.seasons).forEach(code => {
    nextSeasons[code] = Math.max(nextSeasons[code] || 0, attemptVersions.seasons[code] || 0);
  });
  return {
    core: Math.max(syncedVersions.core || 0, attemptVersions.core || 0),
    members: Math.max(syncedVersions.members || 0, attemptVersions.members || 0),
    txn: Math.max(syncedVersions.txn || 0, attemptVersions.txn || 0),
    archive: Math.max(syncedVersions.archive || 0, attemptVersions.archive || 0),
    paddyOps: Math.max(syncedVersions.paddyOps || 0, attemptVersions.paddyOps || 0),
    seasons: nextSeasons
  };
};

/**
 * Determines whether a Firestore snapshot should be applied to local React state.
 * Skips echo snapshots written by this tab (`myPushTimestamps`), and compares each
 * document's timestamp strictly against that document's own last applied timestamp
 * so independent domain updates on other docs are never suppressed.
 */
export const shouldApplyRemoteSnapshot = (
  docKey: string,
  cloudTS: number,
  myPushTimestamps: ReadonlySet<number>,
  lastAppliedByDoc: Readonly<Record<string, number>>
): boolean => {
  if (cloudTS > 0 && myPushTimestamps.has(cloudTS)) {
    return false;
  }
  const prevTS = lastAppliedByDoc[docKey];
  if (prevTS === undefined) {
    return true;
  }
  return cloudTS > prevTS;
};
