import { AppSettings, CustomRegisterColumn, Member } from '../types';
import { calculateLoanInterest } from './loanCalculator';
import { evaluateCustomRowValues } from './columnLabels';

export interface MemberFinancialSnapshot {
  loanPrincipal: number;
  bookedInterest: number;
  accruedInterest: number;
  totalInterest: number;
  totalLoanDue: number;
  shareBalance: number;
  savingsBalance: number;
  fdBalance: number;
  landAcres: number;
}

export interface MemberLookupSuggestion {
  member: Member;
  snapshot: MemberFinancialSnapshot;
}

type LoanRateSettings = Pick<
  AppSettings,
  'financialYearStart' | 'financialYearEnd' | 'firstYearInterestRate' | 'subsequentYearInterestRate'
>;

const getLocalIsoToday = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Computes current principal, booked + accrued Damdupat-capped interest, total loan due,
 * shares, savings, FD, and land area for a member.
 */
export const computeMemberSnapshot = (
  member: Member,
  settings?: LoanRateSettings,
  asOfDateStr: string = getLocalIsoToday()
): MemberFinancialSnapshot => {
  const loanPrincipal = Number(member.loanPrincipal) || 0;
  const bookedInterest = Number(member.loanInterestDue) || 0;
  let accruedInterest = 0;

  if (loanPrincipal > 0) {
    const lastDate = member.lastLoanCalculationDate || '2022-04-01';
    const res = calculateLoanInterest(
      loanPrincipal,
      lastDate,
      asOfDateStr,
      settings?.financialYearStart || '2025-04-01',
      settings?.financialYearEnd || '2026-03-31',
      true,
      member.originalLoanDate,
      settings?.firstYearInterestRate || 6,
      settings?.subsequentYearInterestRate || 12,
      bookedInterest
    );
    accruedInterest = res.interest || 0;
  }

  const totalInterest = bookedInterest + accruedInterest;
  const totalLoanDue = loanPrincipal + totalInterest;

  const rawLand = parseFloat(String(member.landArea || '0'));
  const landAcres = Number.isFinite(rawLand) && rawLand > 0 ? Number(rawLand.toFixed(2)) : 0;

  return {
    loanPrincipal,
    bookedInterest,
    accruedInterest,
    totalInterest,
    totalLoanDue,
    shareBalance: Number(member.shareBalance) || 0,
    savingsBalance: Number(member.savingsBalance) || 0,
    fdBalance: Number(member.fdBalance) || 0,
    landAcres
  };
};

/**
 * Searches society members by Marathi/English name, member number, village, mobile, or farmer ID.
 */
export const searchMembersForCustomRegister = (
  members: Member[],
  searchQuery = '',
  settings?: LoanRateSettings,
  limit = 15,
  asOfDateStr?: string
): MemberLookupSuggestion[] => {
  const q = searchQuery.trim().toLowerCase();
  const matched = members
    .filter(m => {
      if (!q) return true;
      return (
        (m.name || '').toLowerCase().includes(q) ||
        (m.nameEn || '').toLowerCase().includes(q) ||
        String(m.memberNo || '').toLowerCase().includes(q) ||
        (m.village || '').toLowerCase().includes(q) ||
        (m.mobile || '').toLowerCase().includes(q) ||
        (m.farmerId || '').toLowerCase().includes(q) ||
        (m.paddyFarmerId || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      // Prioritize exact member number matches, then active loan members, then Marathi alphabetical order
      if (q) {
        const aNo = String(a.memberNo || '').toLowerCase() === q ? 0 : 1;
        const bNo = String(b.memberNo || '').toLowerCase() === q ? 0 : 1;
        if (aNo !== bNo) return aNo - bNo;
      }
      const aLoan = (Number(a.loanPrincipal) || 0) > 0 ? 0 : 1;
      const bLoan = (Number(b.loanPrincipal) || 0) > 0 ? 0 : 1;
      if (aLoan !== bLoan) return aLoan - bLoan;
      return (a.name || '').localeCompare(b.name || '', 'mr');
    })
    .slice(0, Math.max(1, limit));

  return matched.map(member => ({
    member,
    snapshot: computeMemberSnapshot(member, settings, asOfDateStr)
  }));
};

/**
 * Auto-fills matching custom register columns (name, member no, village, loan principal,
 * interest, total due, shares, savings, FD, account numbers, mobile, land, category, etc.)
 * from a selected Member and recalculates formulas immediately.
 */
export const buildCustomRowValuesFromMember = (
  member: Member,
  columns: CustomRegisterColumn[],
  settings?: LoanRateSettings,
  existingValues: Record<string, string | number> = {},
  targetColKey?: string,
  asOfDateStr?: string
): Record<string, string | number> => {
  const snapshot = computeMemberSnapshot(member, settings, asOfDateStr);
  const next: Record<string, string | number> = { ...existingValues };

  if (targetColKey) {
    next[targetColKey] = member.name || '';
  }

  columns.forEach(c => {
    if (c.key === targetColKey || c.type === 'formula') return;
    const lbl = c.label.trim().toLowerCase();

    if (
      c.type === 'member' ||
      /(सभासदाचे\s*नाव|सभासद\s*नाव|खातेदार|कर्जदार|member\s*name|शेतकऱ्याचे\s*नाव|farmer\s*name|नाव\s*\/\s*तपशील|^नाव$)/i.test(lbl)
    ) {
      next[c.key] = member.name || '';
    } else if (/(सभासद\s*क्र|सभासद\s*नंबर|member\s*no)/i.test(lbl)) {
      next[c.key] = member.memberNo || '';
    } else if (/(गांव|गाव|village)/i.test(lbl)) {
      next[c.key] = member.village || '';
    } else if (/(मोबाईल|मोबाइल|mobile|phone)/i.test(lbl)) {
      next[c.key] = member.mobile || '';
    } else if (/(प्रवर्ग|जमात|जात|category|caste)/i.test(lbl)) {
      next[c.key] = member.category || '';
    } else if (/(आधार|aadhar|aadhaar)/i.test(lbl)) {
      next[c.key] = member.aadhar || '';
    } else if (/(बँक\s*खाते|bank\s*account|खाते\s*क्र)/i.test(lbl) && !/(कर्ज\s*खाते|loan\s*account)/i.test(lbl)) {
      next[c.key] = member.bankAccountNo || '';
    } else if (/(कर्ज\s*खाते|loan\s*account)/i.test(lbl)) {
      next[c.key] = member.loanAccountNo || '';
    } else if (/(७\/१२|7\/12|farmer\s*id|महामंडळ.*id|paddy.*id)/i.test(lbl) || lbl === 'id') {
      next[c.key] = member.paddyFarmerId || member.farmerId || '';
    } else if (/(कर्ज\s*दिनांक|कर्ज\s*तारीख|वाटप\s*दिनांक|loan\s*date)/i.test(lbl)) {
      const d = member.originalLoanDate || member.lastLoanCalculationDate || '';
      if (d) next[c.key] = d;
    } else if (/(हेक्टर|hector|hectare)/i.test(lbl)) {
      next[c.key] = snapshot.landAcres > 0 ? Number((snapshot.landAcres / 2.47105).toFixed(2)) : 0;
    } else if (/(एकर|आराजी|क्षेत्र|जमीन|acre|acres|land)/i.test(lbl)) {
      next[c.key] = snapshot.landAcres;
    } else if (/(शेअर्स|शेअर|भागभांडवल|share)/i.test(lbl)) {
      next[c.key] = snapshot.shareBalance;
    } else if (/(बचत|saving)/i.test(lbl)) {
      next[c.key] = snapshot.savingsBalance;
    } else if (/(मुदत\s*ठेव|ठेव|\bfd\b|fixed\s*deposit)/i.test(lbl)) {
      next[c.key] = snapshot.fdBalance;
    } else if (/(व्याज|interest)/i.test(lbl) && !/(दर|rate|सवलत|subsidy)/i.test(lbl)) {
      next[c.key] = snapshot.totalInterest;
    } else if (/(एकूण\s*कर्ज|एकूण\s*थकबाकी|एकूण\s*बाकी|थकबाकी|total\s*due|total\s*loan|outstanding)/i.test(lbl)) {
      next[c.key] = snapshot.totalLoanDue;
    } else if (/(कर्ज|मुद्दल|रक्कम|loan|principal)/i.test(lbl)) {
      next[c.key] = snapshot.loanPrincipal;
    }
  });

  return evaluateCustomRowValues(columns, next);
};
