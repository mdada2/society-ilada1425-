import type { Member } from '../types';

export interface MemberStatementWhatsappInput {
  societyName?: string;
  member: Pick<
    Member,
    'name' | 'memberNo' | 'village' | 'savingsBalance' | 'shareBalance' | 'fdBalance' | 'loanPrincipal'
  >;
  totalInterestDue: number;
  todayDateDisplay: string;
}

const fmtInr = (val: number) => `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;

/**
 * Formats an Indian mobile number for wa.me links.
 * Returns e.g. "919876543210" for valid 10-digit numbers or "" when unavailable/invalid.
 */
export const formatIndianWhatsappPhone = (rawMobile?: string): string => {
  const digits = String(rawMobile || '').replace(/\D+/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return '';
};

/**
 * Builds a clean Marathi WhatsApp account summary message for a member's passbook / loan balance.
 */
export const buildMemberStatementWhatsappText = ({
  societyName,
  member,
  totalInterestDue,
  todayDateDisplay
}: MemberStatementWhatsappInput): string => {
  const principal = Math.round(Number(member.loanPrincipal) || 0);
  const interest = Math.round(Number(totalInterestDue) || 0);
  const totalLoanDue = principal + interest;

  const lines = [
    societyName ? `🏛️ *${societyName}*` : '',
    `📄 *सभासद खाते सारांश (पासबुक माहिती)*`,
    `📅 दिनांक: ${todayDateDisplay}`,
    `──────────────────`,
    `👤 *नाव:* ${member.name}`,
    `🆔 *सभासद क्र.:* ${member.memberNo}${member.village ? ` | *गाव:* ${member.village}` : ''}`,
    `──────────────────`,
    `💰 बचत (Savings): *${fmtInr(member.savingsBalance)}*`,
    `📊 हिस्से (Shares): *${fmtInr(member.shareBalance)}*`,
    ...(Number(member.fdBalance) > 0 ? [`🏦 मुदत ठेव (FD): *${fmtInr(member.fdBalance)}*`] : []),
    `──────────────────`,
    `💳 कर्ज मुद्दल बाकी: *${fmtInr(principal)}*`,
    `📈 देय व्याज: *${fmtInr(interest)}*`,
    `🔴 *एकूण कर्ज बाकी: ${fmtInr(totalLoanDue)}*`,
    `──────────────────`,
    `सविस्तर खाते उतारा (PDF) सोबत पाठवला आहे. कृपया तपासून घ्या.`
  ].filter(Boolean);

  return lines.join('\n');
};
