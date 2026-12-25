import type {
  AuditNote,
  DashboardStyle,
  Member,
  PaddyNoticeRecord,
  PaddyTokenRecord,
  Transaction
} from '../types';

export interface DailyCashTrendPoint {
  date: string;    // yyyy-MM-dd
  label: string;   // dd/MM
  jama: number;    // Cash/bank inflows (Credit)
  kharch: number;  // Cash/bank outflows (Debit)
}

export interface DashboardAlertsSummary {
  pendingAuditNotes: number;
  pendingNoticeFarmers: number;
  activeLoanMembers: number;
  totalLoanPrincipal: number;
  totalInterestDue: number;
}

export const normalizeDashboardStyle = (value?: string): DashboardStyle => {
  if (value === 'modern' || value === 'compact' || value === 'classic') return value;
  return 'classic';
};

const pad2 = (n: number) => String(n).padStart(2, '0');

const toIsoDateLocal = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const parseIsoDateLocal = (iso: string): Date => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
};

const isInternalOrWaiver = (t: Transaction): boolean =>
  Boolean(t.isGovtWaiver || t.isInternalBankTransfer);

/**
 * Computes a chronological 7-day Credit (जमा) vs Debit (खर्च) trend ending on `referenceDateStr`.
 * Excludes government waivers and internal bank transfers so real financial flow stays accurate.
 */
export const computeLast7DaysTrend = (
  transactions: Transaction[],
  referenceDateStr?: string
): DailyCashTrendPoint[] => {
  const end = referenceDateStr ? parseIsoDateLocal(referenceDateStr) : new Date();
  const buckets = new Map<string, DailyCashTrendPoint>();
  const orderedKeys: string[] = [];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - offset);
    const key = toIsoDateLocal(d);
    const label = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`;
    buckets.set(key, { date: key, label, jama: 0, kharch: 0 });
    orderedKeys.push(key);
  }

  transactions.forEach(t => {
    if (isInternalOrWaiver(t)) return;
    if (t.accountType === 'BankTransfer') return;
    const key = String(t.date || '').slice(0, 10);
    const point = buckets.get(key);
    if (!point) return;
    const amt = Number(t.amount) || 0;
    if (amt <= 0) return;
    if (t.type === 'Credit') {
      point.jama = Number((point.jama + amt).toFixed(2));
    } else if (t.type === 'Debit') {
      point.kharch = Number((point.kharch + amt).toFixed(2));
    }
  });

  return orderedKeys.map(k => buckets.get(k)!);
};

/**
 * Summarizes actionable alerts for Modern & Compact dashboards:
 * - Pending audit notes
 * - Unique farmers listed on saved daily notices who still have 0 tokens in the target season
 * - Active loan members & total principal + interest due
 */
export const computeDashboardAlerts = ({
  members,
  auditNotes,
  paddyNotices,
  paddyTokens,
  seasonCode
}: {
  members: Array<Pick<Member, 'loanPrincipal' | 'loanInterestDue'>>;
  auditNotes: Array<Pick<AuditNote, 'status'>>;
  paddyNotices: PaddyNoticeRecord[];
  paddyTokens: Array<Pick<PaddyTokenRecord, 'season' | 'paddyFarmerId'>>;
  seasonCode?: string;
}): DashboardAlertsSummary => {
  const pendingAuditNotes = auditNotes.filter(n => n.status === 'Pending').length;

  const targetSeason = seasonCode && seasonCode !== 'all' ? seasonCode : 'ALL';
  const tokenizedKeys = new Set<string>();
  paddyTokens.forEach(tok => {
    if (targetSeason !== 'ALL' && tok.season !== targetSeason) return;
    const key = String(tok.paddyFarmerId || '').trim().toUpperCase();
    if (key) tokenizedKeys.add(key);
  });

  const pendingNoticeFarmerKeys = new Set<string>();
  paddyNotices.forEach(n => {
    if (n.noticeType !== 'daily_farmers') return;
    if (targetSeason !== 'ALL' && n.season && n.season !== targetSeason) return;
    (n.entries || []).forEach(entry => {
      const key = String(entry.paddyFarmerId || '').trim().toUpperCase();
      if (!key) return;
      if (!tokenizedKeys.has(key)) {
        pendingNoticeFarmerKeys.add(key);
      }
    });
  });

  let activeLoanMembers = 0;
  let totalLoanPrincipal = 0;
  let totalInterestDue = 0;
  members.forEach(m => {
    const p = Number(m.loanPrincipal) || 0;
    const i = Number(m.loanInterestDue) || 0;
    if (p > 0) activeLoanMembers += 1;
    totalLoanPrincipal += p;
    totalInterestDue += i;
  });

  return {
    pendingAuditNotes,
    pendingNoticeFarmers: pendingNoticeFarmerKeys.size,
    activeLoanMembers,
    totalLoanPrincipal: Math.round(totalLoanPrincipal),
    totalInterestDue: Math.round(totalInterestDue)
  };
};

/**
 * Returns the latest transactions sorted newest-first.
 */
export const getRecentTransactions = (
  transactions: Transaction[],
  limit = 5
): Transaction[] => {
  return [...transactions]
    .sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0);
    })
    .slice(0, Math.max(1, limit));
};

/**
 * Returns how many days have passed since the last JSON backup download and whether a reminder is due.
 */
export const getBackupReminderStatus = (
  lastBackupDate?: number | string,
  nowMs = Date.now(),
  thresholdDays = 15
): { daysAgo: number | null; isOverdue: boolean } => {
  if (!lastBackupDate) return { daysAgo: null, isOverdue: true };
  const parsed = typeof lastBackupDate === 'number' ? lastBackupDate : Date.parse(lastBackupDate);
  if (!Number.isFinite(parsed) || parsed <= 0) return { daysAgo: null, isOverdue: true };
  const diffDays = Math.max(0, Math.floor((nowMs - parsed) / (1000 * 60 * 60 * 24)));
  return { daysAgo: diffDays, isOverdue: diffDays >= thresholdDays };
};
