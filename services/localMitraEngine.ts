import {
  CustomRegister,
  DispatchRecord,
  Member,
  NclRecord,
  OfficialLetterTable,
  PaddyCommissionConfig,
  PaddyFarmerProfile,
  PaddyPurchaseRecord,
  PaddySeason,
  PaddySocietyBill,
  PaddyTokenRecord,
  SocietyBank,
  AppSettings,
  Transaction
} from '../types';
import { createHundiSampleLetterTable, LETTER_TABLE_PRESETS } from '../utils/officialLetterTableUtils';
import { computeSatbaraTotals, formatHaRDisplay, getLocalizedText } from '../utils/paddySatbara';

export interface LocalMitraActionLink {
  label: string;
  path: string;
}

export interface LocalConversationEntity {
  kind: 'paddy_farmer' | 'member';
  name: string;
  shortName: string;
  season?: string;
  paddyFarmerId?: string;
  memberId?: string;
  memberNo?: string;
}

export interface LocalPendingAction {
  type: string;
  payload: any;
  summary: string;
}

export interface LocalMitraResponse {
  handled: boolean;
  text: string;
  links?: LocalMitraActionLink[];
  navigateTo?: string;
  themeUpdate?: 'dark' | 'light';
  badge?: string;
  summaryContext?: string;
  focusedEntity?: LocalConversationEntity | null;
  pendingAction?: LocalPendingAction;
}

export interface LocalMitraContext {
  members: Member[];
  transactions: Transaction[];
  settings: AppSettings;
  paddyPurchases: PaddyPurchaseRecord[];
  dispatches: DispatchRecord[];
  paddySeasons: PaddySeason[];
  activeSeasonCode: string;
  paddyTokens: PaddyTokenRecord[];
  paddyFarmerProfiles: PaddyFarmerProfile[];
  paddySocietyBills: PaddySocietyBill[];
  paddyCommissionConfigs: PaddyCommissionConfig[];
  nclRecords: NclRecord[];
  societyBanks: SocietyBank[];
  customRegisters?: CustomRegister[];
  canUseCloudAI?: boolean;
}

export const APP_FEATURE_GUIDE_SUMMARY = `
App Navigation & Feature Architecture (Latest):
1. धान शेतकरी व टोकन ट्रॅकर (/paddy-farmers):
   - Independent page showing Farmer-wise Summary (शेतकरीनिहाय गोषवारा) by default + Token Entries (टोकन नोंदी) tab + '० टोकन (नोंद बाकी)' filter.
   - Lists both society-linked farmers and non-member (बिगर-सभासद) farmers using Mahamandal Farmer ID (paddyFarmerId), keeping Govt 7/12 ID (farmerId) intact.
   - When adding a token for any saved farmer (+ टोकन or via unified search in + नवीन टोकन नोंद), personal info stays visible in Read-Only mode (edits only via Farmer Profile), and Duplicate Token numbers in the same season are blocked with 1-click unique token suggestion for 2nd/3rd repeat sales.
   - Displays farmer names/villages in the language configured in Settings -> Member Names Language (मराठी / English).
   - Supports Mahamandal Excel Template download, Bulk Excel Import (including multiple 7/12 rows per farmer), and Multi-sheet Excel Export.
2. बिगर-सभासद शेतकरी प्रोफाईल पेज (/paddy-farmer/:season/:farmerKey):
   - Clicking a non-member farmer's name or 'बिगर-सभासद' pill opens their dedicated amber-themed Profile Page (separate from Member Details /members/:id).
   - 7/12 Gut numbers & Ha.R land area are managed directly inside the farmer profile (+ ७/१२ जोडा / ७/१२ सुधारा), not cluttering the summary table columns.
   - Non-member profiles can be edited or linked to an existing Society Member anytime. Back navigation restores previous tab and scroll position.
3. धान कमिशन व संस्था बिले (/paddy-billing):
   - Dedicated page for society Commission, Hamali, Transport, Godown Rent, and Other bills.
   - Manages seasonal rates: Common MSP, Grade-A MSP, Commission/Qtl, Hamali rate, Transport/Qtl, and 7/12 Paddy Procurement Limit (default 40 Qtl/Ha).
4. Delete Security PIN & App-UI Feedback:
   - Deleting any Farmer Profile (0 tokens only), Paddy Token, Society Bill, Member, Paddy Purchase, or Dispatch requires the 4-digit Security PIN (configured in Settings, default '1234').
   - Farmer profiles with existing tokens cannot be deleted directly until tokens are removed.
   - All saves, copies, deletes, imports, and downloads show styled App Toast notifications and portal Confirm Dialogs.
5. Quick 1-Click Farmer Access:
   - Direct access via Global Search (Ctrl+K / शोधा -> धान शेतकरी), Sidebar ('धान शेतकरी व टोकन'), Dashboard Quick Actions, and Members tab ('धान शेतकरी यादी').
6. Custom Registers & Dynamic Column Renaming (/custom-registers):
   - Users can create custom tables/registers (e.g. Fertilizer, Attendance, Custom Stock) with text/number/date AND automatic Formula (गणना / सूत्र) columns!
   - Supported Formula operations: Multiplication (A × B or A × constant), Division (A ÷ B or A ÷ constant), Percentage amount (A * B%), Percentage ratio ((A ÷ B) × 100%), Share of Column Total ((A ÷ Sum) × 100%), Addition (A + B), and Subtraction (A - B).
   - Footer automatically computes BOTH Total (एकूण) and Average (सरासरी), with full Firestore cloud sync and Excel export.
   - Core table & report headers support custom renaming via Settings.columnLabelOverrides (and via Society Mitra chat).
7. Official Letters & Custom Notes Studio (/meetings?tab=official_letter):
   - Society letterhead studio with Outward No (जा.क्र.), Place/Date, प्रती, underlined विषय, संदर्भ, महोदय, custom body text, copy-to list, and 1-click ON/OFF rubber-stamp signatory toggle placed 1-2 lines below the body.
   - Supports ready templates, Cloud archive with PIN delete, A4 print, and PDF download; Society Mitra can draft letters/notes for APPROVE confirmation.
`;

const norm = (v?: string) =>
  String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

const hasAny = (text: string, patterns: (string | RegExp)[]) =>
  patterns.some(p => (typeof p === 'string' ? text.includes(p.toLowerCase()) : p.test(text)));

export function buildPaddySummaryText(ctx: LocalMitraContext): {
  text: string;
  links: LocalMitraActionLink[];
} {
  const season = ctx.activeSeasonCode;
  const seasonTokens = season
    ? ctx.paddyTokens.filter(t => t.season === season)
    : ctx.paddyTokens;
  const seasonProfiles = season
    ? ctx.paddyFarmerProfiles.filter(p => p.season === season)
    : ctx.paddyFarmerProfiles;

  const farmerKeys = new Set<string>();
  const nonMemberKeys = new Set<string>();
  const memberIds = new Set<string>();
  let totalSatbaraCount = 0;
  let totalPaddyHa = 0;

  seasonProfiles.forEach(p => {
    const k = `${p.season}__${norm(p.paddyFarmerId || p.name)}`;
    farmerKeys.add(k);
    if (p.memberId) memberIds.add(p.memberId);
    else nonMemberKeys.add(k);
    if (p.satbaraList && p.satbaraList.length > 0) {
      totalSatbaraCount += p.satbaraList.length;
      totalPaddyHa += computeSatbaraTotals(p.satbaraList).totalPaddyAreaHa;
    } else if (p.totalPaddyAreaHa) {
      totalPaddyHa += Number(p.totalPaddyAreaHa) || 0;
    }
  });

  seasonTokens.forEach(t => {
    const k = `${t.season}__${norm(t.paddyFarmerId || t.farmerName)}`;
    farmerKeys.add(k);
    if (t.memberId) memberIds.add(t.memberId);
    else nonMemberKeys.add(k);
  });

  const tokBags = seasonTokens.reduce((s, t) => s + (Number(t.bags) || 0), 0);
  const tokQtl = seasonTokens.reduce((s, t) => s + (Number(t.weightQtl) || 0), 0);
  const tokGross = seasonTokens.reduce((s, t) => s + (Number(t.grossAmount) || 0), 0);
  const tokPaid = seasonTokens.reduce((s, t) => s + (Number(t.paidAmount) || 0), 0);
  const tokPending = Math.max(0, tokGross - tokPaid);

  const seasonPurchases = season
    ? ctx.paddyPurchases.filter(p => p.season === season)
    : ctx.paddyPurchases;
  const seasonDispatches = season
    ? ctx.dispatches.filter(d => d.season === season)
    : ctx.dispatches;

  const purBags = seasonPurchases.reduce(
    (s, r) => s + (Number(r.godownBags) || 0) + (Number(r.shedBags) || 0) + (Number(r.openBags) || 0),
    0
  );
  const purQtl = seasonPurchases.reduce(
    (s, r) => s + (Number(r.godownWeight) || 0) + (Number(r.shedWeight) || 0) + (Number(r.openWeight) || 0),
    0
  );
  const dispBags = seasonDispatches.reduce((s, d) => s + (Number(d.bags) || 0), 0);
  const dispQtl = seasonDispatches.reduce((s, d) => s + (Number(d.weight) || 0), 0);

  const cfg = ctx.paddyCommissionConfigs.find(c => c.season === season);
  const mspCommon = cfg?.mspCommonPerQtl || ctx.settings.paddySettings?.mspCommonPerQtl || 2300;
  const mspGradeA = cfg?.mspGradeAPerQtl || ctx.settings.paddySettings?.mspGradeAPerQtl || mspCommon + 20;
  const limitPerHa = cfg?.paddyLimitQtlPerHa ?? 40;
  const commRate = cfg?.commissionPerQtl ?? 31;

  const seasonBills = season
    ? ctx.paddySocietyBills.filter(b => b.season === season)
    : ctx.paddySocietyBills;
  const billClaimed = seasonBills.reduce((s, b) => s + (Number(b.claimedAmount) || 0), 0);
  const billReceived = seasonBills.reduce((s, b) => s + (Number(b.receivedAmount) || 0), 0);
  const billPending = Math.max(0, billClaimed - billReceived);

  const text =
    `🌾 **धान व शेतकरी सारांश (हंगाम: ${season || 'सर्व'})**\n\n` +
    `👥 **शेतकरी व टोकन:**\n` +
    `• एकूण शेतकरी: ${farmerKeys.size} (सभासद: ${memberIds.size} | बिगर-सभासद: ${nonMemberKeys.size})\n` +
    `• ७/१२ गट: ${totalSatbaraCount} (एकूण धान आराजी: ${formatHaRDisplay(totalPaddyHa)} Ha)\n` +
    `• टोकन नोंदी: ${seasonTokens.length} | ${tokBags.toLocaleString('en-IN')} पोती | ${tokQtl.toFixed(2)} Qtl\n` +
    `• देय: ₹${tokGross.toLocaleString('en-IN')} | जमा: ₹${tokPaid.toLocaleString('en-IN')} | **बाकी: ₹${tokPending.toLocaleString('en-IN')}**\n\n` +
    `🛒 **खरेदी व स्टॉक:**\n` +
    `• एकूण खरेदी: ${purBags.toLocaleString('en-IN')} पोती (${purQtl.toFixed(2)} Qtl)\n` +
    `• डिस्पॅच: ${dispBags.toLocaleString('en-IN')} पोती (${dispQtl.toFixed(2)} Qtl) | शिल्लक: ${(purBags - dispBags).toLocaleString('en-IN')} पोती\n\n` +
    `🧾 **दर व कमिशन बिले:**\n` +
    `• MSP दर: सामान्य ₹${mspCommon} / ग्रेड-A ₹${mspGradeA} | मर्यादा: ${limitPerHa} Qtl/Ha\n` +
    `• कमिशन दर: ₹${commRate}/Qtl | अंदाजित हक्क: ₹${Math.round(purQtl * commRate).toLocaleString('en-IN')}\n` +
    `• सादर बिले (${seasonBills.length}): ₹${billClaimed.toLocaleString('en-IN')} | बाकी: ₹${billPending.toLocaleString('en-IN')}`;

  return {
    text,
    links: [
      { label: 'धान शेतकरी व टोकन', path: '/paddy-farmers' },
      { label: 'कमिशन व बिले', path: '/paddy-billing' }
    ]
  };
}

function findMatchingFarmerOrMember(rawQuery: string, ctx: LocalMitraContext): LocalMitraResponse | null {
  const q = norm(rawQuery)
    .replace(/(ची|चा|चे|बद्दल|माहिती|प्रोफाईल|टोकन|पेमेंट|कर्ज|खाते|तपशील|दाखव|सांग|शोध|profile|details|info|show|status|payment|loan)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (q.length < 3) return null;

  const lang = ctx.settings.memberNameLanguage || 'mr';
  const season = ctx.activeSeasonCode;

  // 1. Try matching Paddy Farmer Profile / Token Farmer first
  const groupedFarmers = new Map<string, {
    season: string;
    paddyFarmerId: string;
    memberId?: string;
    memberNo?: string;
    name: string;
    nameEn?: string;
    village: string;
    villageEn?: string;
    mobile?: string;
    satbaraCount: number;
    paddyHa: number;
    tokenCount: number;
    bags: number;
    weightQtl: number;
    gross: number;
    paid: number;
  }>();

  ctx.paddyFarmerProfiles.forEach(p => {
    const k = `${p.season}__${norm(p.paddyFarmerId || p.name)}`;
    const tot = p.satbaraList?.length ? computeSatbaraTotals(p.satbaraList) : null;
    groupedFarmers.set(k, {
      season: p.season,
      paddyFarmerId: p.paddyFarmerId,
      memberId: p.memberId,
      memberNo: p.memberNo,
      name: p.name,
      nameEn: p.nameEn,
      village: p.village,
      villageEn: p.villageEn,
      mobile: p.mobile,
      satbaraCount: p.satbaraList?.length || 0,
      paddyHa: tot ? tot.totalPaddyAreaHa : Number(p.totalPaddyAreaHa) || 0,
      tokenCount: 0,
      bags: 0,
      weightQtl: 0,
      gross: 0,
      paid: 0
    });
  });

  ctx.paddyTokens.forEach(t => {
    const k = `${t.season}__${norm(t.paddyFarmerId || t.farmerName)}`;
    const existing = groupedFarmers.get(k) || {
      season: t.season,
      paddyFarmerId: t.paddyFarmerId,
      memberId: t.memberId,
      memberNo: t.memberNo,
      name: t.farmerName,
      nameEn: t.farmerNameEn,
      village: t.village,
      mobile: t.mobile,
      satbaraCount: 0,
      paddyHa: 0,
      tokenCount: 0,
      bags: 0,
      weightQtl: 0,
      gross: 0,
      paid: 0
    };
    existing.tokenCount += 1;
    existing.bags += Number(t.bags) || 0;
    existing.weightQtl += Number(t.weightQtl) || 0;
    existing.gross += Number(t.grossAmount) || 0;
    existing.paid += Number(t.paidAmount) || 0;
    groupedFarmers.set(k, existing);
  });

  const farmerMatches = Array.from(groupedFarmers.values())
    .filter(f => {
      const pid = norm(f.paddyFarmerId);
      const name = norm(f.name);
      const nameEn = norm(f.nameEn);
      const mob = norm(f.mobile);
      return pid.includes(q) || name.includes(q) || nameEn.includes(q) || (mob.length >= 4 && mob.includes(q));
    })
    .sort((a, b) => Number(b.season === season) - Number(a.season === season) || b.weightQtl - a.weightQtl);

  const memberMatches = ctx.members.filter(m => {
    const mNo = norm(m.memberNo);
    const name = norm(m.name);
    const nameEn = norm(m.nameEn);
    const fid = norm(m.farmerId);
    const pfid = norm(m.paddyFarmerId);
    const mob = norm(m.mobile);
    return (
      mNo === q ||
      name.includes(q) ||
      nameEn.includes(q) ||
      (fid && fid.includes(q)) ||
      (pfid && pfid.includes(q)) ||
      (mob.length >= 4 && mob.includes(q))
    );
  });

  if (farmerMatches.length === 0 && memberMatches.length === 0) return null;

  const links: LocalMitraActionLink[] = [];
  const parts: string[] = [];

  let focusedEntity: LocalConversationEntity | null = null;

  if (farmerMatches.length > 0) {
    const top = farmerMatches[0];
    const displayName = getLocalizedText(lang, top.name, top.nameEn);
    const displayVillage = getLocalizedText(lang, top.village, top.villageEn);
    const pending = Math.max(0, top.gross - top.paid);

    focusedEntity = {
      kind: 'paddy_farmer',
      name: displayName,
      shortName: displayName.split(' ')[0] || displayName,
      season: top.season,
      paddyFarmerId: top.paddyFarmerId,
      memberId: top.memberId,
      memberNo: top.memberNo
    };

    parts.push(
      `🌾 **धान शेतकरी तपशील (${top.season})**\n` +
      `• नाव: **${displayName}**\n` +
      `• महामंडळ ID: \`${top.paddyFarmerId}\`\n` +
      `• प्रकार: ${top.memberId ? `सभासद #${top.memberNo}` : 'बिगर-सभासद शेतकरी'}\n` +
      `• गाव: ${displayVillage || '-'}${top.mobile ? ` | 📞 ${top.mobile}` : ''}\n` +
      `• ७/१२ गट: ${top.satbaraCount} (${formatHaRDisplay(top.paddyHa)} Ha)\n` +
      `• टोकन: ${top.tokenCount} | ${top.bags} पोती | ${top.weightQtl.toFixed(2)} Qtl\n` +
      `• देय: ₹${top.gross.toLocaleString('en-IN')} | जमा: ₹${top.paid.toLocaleString('en-IN')} | बाकी: ₹${pending.toLocaleString('en-IN')}`
    );

    if (top.memberId) {
      links.push({ label: `${displayName} प्रोफाईल पहा`, path: `/members/${top.memberId}?sub=paddy` });
    } else {
      links.push({
        label: `${displayName} प्रोफाईल उघडा`,
        path: `/paddy-farmer/${encodeURIComponent(top.season)}/${encodeURIComponent(top.paddyFarmerId)}`
      });
    }

    if (farmerMatches.length > 1) {
      parts.push(`*(अजून ${farmerMatches.length - 1} जुळणारे धान शेतकरी आहेत — 'Ctrl+K' किंवा धान शेतकरी यादीत पहा)*`);
    }
  }

  if (memberMatches.length > 0 && (farmerMatches.length === 0 || memberMatches[0].id !== farmerMatches[0].memberId)) {
    const m = memberMatches[0];
    const mName = getLocalizedText(lang, m.name, m.nameEn);
    if (!focusedEntity) {
      focusedEntity = {
        kind: 'member',
        name: mName,
        shortName: mName.split(' ')[0] || mName,
        memberId: m.id,
        memberNo: m.memberNo
      };
    }
    parts.push(
      `👤 **संस्था सभासद #${m.memberNo}**\n` +
      `• नाव: **${mName}** | गाव: ${getLocalizedText(lang, m.village, m.villageEn) || '-'}\n` +
      `• शेअर्स: ₹${(m.shareBalance || 0).toLocaleString('en-IN')} | बचत: ₹${(m.savingsBalance || 0).toLocaleString('en-IN')} | कर्ज मुद्दल: ₹${(m.loanPrincipal || 0).toLocaleString('en-IN')}`
    );
    links.push({ label: `सभासद #${m.memberNo} खाते उघडा`, path: `/members/${m.id}` });
  }

  return {
    handled: true,
    text: parts.join('\n\n'),
    links,
    badge: 'स्थानिक शोध',
    focusedEntity
  };
}

function resolveFollowUpForEntity(
  rawQuery: string,
  ctx: LocalMitraContext,
  entity: LocalConversationEntity
): LocalMitraResponse | null {
  const q = norm(rawQuery);
  const looksLikeFollowUp = hasAny(q, [
    'त्यांचा', 'त्यांची', 'त्यांचे', 'त्यांना', 'त्याच्या', 'तिचा', 'तिचे', 'तिला',
    'यांचा', 'यांची', 'यांचे', 'यांना', 'ह्यांचा', 'ह्यांचे',
    'मोबाईल', 'फोन', 'नंबर', '7/12', '७/१२', 'सातबारा', 'आराजी', 'गट', 'मर्यादा',
    'टोकन', 'पेमेंट', 'बाकी', 'जमा', 'गाव', 'कर्ज', 'व्याज', 'बचत', 'शेअर्स',
    'बँक', 'आधार', 'प्रोफाईल', 'खाते', 'id',
    'mobile', 'phone', 'satbara', 'token', 'payment', 'village', 'loan', 'savings', 'bank', 'profile', 'their', 'his', 'her'
  ]);
  if (!looksLikeFollowUp) return null;

  const lang = ctx.settings.memberNameLanguage || 'mr';
  const member = entity.memberId ? ctx.members.find(m => m.id === entity.memberId) : undefined;
  const profile =
    entity.paddyFarmerId
      ? ctx.paddyFarmerProfiles.find(
          p =>
            (!entity.season || p.season === entity.season) &&
            norm(p.paddyFarmerId) === norm(entity.paddyFarmerId)
        )
      : undefined;
  const tokens = ctx.paddyTokens.filter(
    t =>
      (!entity.season || t.season === entity.season) &&
      ((entity.paddyFarmerId && norm(t.paddyFarmerId) === norm(entity.paddyFarmerId)) ||
        (entity.memberId && t.memberId === entity.memberId))
  );

  const profilePath = entity.memberId
    ? `/members/${entity.memberId}?sub=paddy`
    : entity.paddyFarmerId
    ? `/paddy-farmer/${encodeURIComponent(entity.season || ctx.activeSeasonCode)}/${encodeURIComponent(entity.paddyFarmerId)}`
    : '/paddy-farmers';

  const displayName = getLocalizedText(lang, profile?.name || member?.name || entity.name, profile?.nameEn || member?.nameEn);
  const displayVillage = getLocalizedText(
    lang,
    profile?.village || member?.village || tokens[0]?.village || '',
    profile?.villageEn || member?.villageEn
  );
  const mobile = profile?.mobile || member?.mobile || tokens[0]?.mobile || '';
  const farmerId = profile?.paddyFarmerId || entity.paddyFarmerId || member?.paddyFarmerId || '-';
  const govtId = profile?.govtFarmerId || member?.farmerId || tokens[0]?.govtFarmerId || '-';
  const bankAcc = profile?.bankAccountNo || member?.bankAccountNo || tokens[0]?.bankAccountNo || '-';
  const aadhar = profile?.aadhar || member?.aadhar || tokens[0]?.aadhar || '-';

  // 1. Direct open profile request
  if (hasAny(q, ['प्रोफाईल उघड', 'खाते उघड', 'open profile', 'open account', 'प्रोफाईल वर जा', 'प्रोफाईल दाखव'])) {
    return {
      handled: true,
      badge: 'फॉलो-अप स्मृती',
      text: `👤 **${displayName}** यांचे प्रोफाईल उघडत आहे...`,
      navigateTo: profilePath,
      focusedEntity: entity
    };
  }

  const lines: string[] = [`📌 **${displayName}** ${entity.memberNo ? `(सभासद #${entity.memberNo})` : '(बिगर-सभासद)'}`];

  // 2. Contact / Village / ID / Bank
  if (hasAny(q, ['मोबाईल', 'फोन', 'नंबर', 'mobile', 'phone', 'contact'])) {
    lines.push(`• मोबाईल क्र.: ${mobile ? `\`${mobile}\`` : 'नोंद नाही'}`);
    lines.push(`• गाव: ${displayVillage || '-'}`);
  }
  if (hasAny(q, ['गाव', 'पत्ता', 'village'])) {
    lines.push(`• गाव: **${displayVillage || '-'}**`);
  }
  if (hasAny(q, ['बँक', 'आधार', 'id', 'farmer id', 'bank', 'aadhar'])) {
    lines.push(`• महामंडळ Farmer ID: \`${farmerId}\``);
    lines.push(`• शासकीय ७/१२ ID: \`${govtId}\``);
    lines.push(`• बँक खाते: \`${bankAcc}\` | आधार: \`${aadhar}\``);
  }

  // 3. 7/12 & Tokens
  const satbaraList = profile?.satbaraList || [];
  const tot = computeSatbaraTotals(satbaraList);
  const cfg = ctx.paddyCommissionConfigs.find(c => c.season === (entity.season || ctx.activeSeasonCode));
  const limitPerHa = cfg?.paddyLimitQtlPerHa ?? 40;
  const maxQtl = limitPerHa > 0 && tot.totalPaddyAreaHa > 0 ? Number((tot.totalPaddyAreaHa * limitPerHa).toFixed(2)) : 0;
  const soldQtl = tokens.reduce((s, t) => s + (Number(t.weightQtl) || 0), 0);

  if (hasAny(q, ['7/12', '७/१२', 'सातबारा', 'आराजी', 'गट', 'मर्यादा', 'satbara', 'land', 'area'])) {
    if (satbaraList.length > 0) {
      lines.push(`• एकूण ७/१२ गट (${satbaraList.length}): एकूण ${formatHaRDisplay(tot.totalLandAreaHa)} Ha | **धान आराजी: ${formatHaRDisplay(tot.totalPaddyAreaHa)} Ha**`);
      satbaraList.slice(0, 5).forEach((s, i) => {
        lines.push(`  ${i + 1}) गट क्र. ${s.gutNo} (${s.village || displayVillage || '-'}) — ${s.paddyAreaHa.toFixed(2)} Ha`);
      });
      if (maxQtl > 0) {
        lines.push(`• कमाल मर्यादा (${limitPerHa} Qtl/Ha): **${maxQtl.toFixed(2)} Qtl** | विक्री: **${soldQtl.toFixed(2)} Qtl** | शिल्लक: **${(maxQtl - soldQtl).toFixed(2)} Qtl**`);
      }
    } else {
      lines.push(`• अद्याप ७/१२ गट नोंदवलेले नाहीत. प्रोफाईलमधून \`+ ७/१२ जोडा\` वापरून जोडता येतील.`);
    }
  }

  if (hasAny(q, ['टोकन', 'पेमेंट', 'बाकी', 'जमा', 'token', 'payment', 'pending'])) {
    const bags = tokens.reduce((s, t) => s + (Number(t.bags) || 0), 0);
    const gross = tokens.reduce((s, t) => s + (Number(t.grossAmount) || 0), 0);
    const paid = tokens.reduce((s, t) => s + (Number(t.paidAmount) || 0), 0);
    const pending = Math.max(0, gross - paid);
    lines.push(`• एकूण टोकन: **${tokens.length}** | ${bags} पोती | ${soldQtl.toFixed(2)} Qtl`);
    lines.push(`• देय: ₹${gross.toLocaleString('en-IN')} | जमा: ₹${paid.toLocaleString('en-IN')} | **बाकी: ₹${pending.toLocaleString('en-IN')}**`);
    tokens.slice(0, 4).forEach(t => {
      lines.push(`  - टोकन \`${t.tokenNumber}\` (${t.purchaseDate}): ${t.weightQtl.toFixed(2)} Qtl • ${t.paymentStatus}`);
    });
  }

  // 4. Member Loan / Savings / Shares
  if (hasAny(q, ['कर्ज', 'व्याज', 'बचत', 'शेअर्स', 'loan', 'savings', 'share'])) {
    if (member) {
      lines.push(
        `• कर्ज मुद्दल: **₹${(member.loanPrincipal || 0).toLocaleString('en-IN')}** | व्याज बाकी: ₹${(member.loanInterestDue || 0).toLocaleString('en-IN')}\n` +
        `• बचत: ₹${(member.savingsBalance || 0).toLocaleString('en-IN')} | शेअर्स: ₹${(member.shareBalance || 0).toLocaleString('en-IN')}`
      );
    } else {
      lines.push(`• हे बिगर-सभासद शेतकरी आहेत (संस्थेचे कर्ज/बचत खाते लिंक नाही).`);
    }
  }

  if (lines.length === 1) {
    lines.push(`• महामंडळ ID: \`${farmerId}\` | गाव: ${displayVillage || '-'}${mobile ? ` | 📞 ${mobile}` : ''}`);
    lines.push(`• टोकन: ${tokens.length} (${soldQtl.toFixed(2)} Qtl) | ७/१२ गट: ${satbaraList.length}`);
  }

  return {
    handled: true,
    badge: 'फॉलो-अप स्मृती',
    text: lines.join('\n'),
    links: [{ label: `${entity.shortName} प्रोफाईल पहा`, path: profilePath }],
    focusedEntity: entity
  };
}

const isLetterOrNoteDraftQuery = (q: string, raw: string): boolean => {
  if (
    /[?]$/.test(raw.trim()) &&
    hasAny(q, ['येईल का', 'शकतो का', 'शकते का', 'कसे करावे', 'कसा करावा', 'how can']) &&
    !hasAny(q, ['—', '->'])
  ) {
    return false;
  }
  return (
    (hasAny(q, ['अधिकृत पत्र', 'गोदाम भाडे', 'कस्टम नोट', 'निबंधक पत्र', 'बँक पत्र']) &&
      hasAny(q, ['लिह', 'बनव', 'तयार', 'दे', 'draft', 'write', 'create'])) ||
    (/पत्र|हुंडी/.test(raw) && hasAny(q, ['लिह', 'बनव', 'तयार', 'मसुदा', 'ड्राफ्ट', 'draft', 'write'])) ||
    (/नोट/.test(raw) && hasAny(q, ['लिह', 'बनव', 'तयार', 'मसुदा', 'ड्राफ्ट']) && !hasAny(q, ['नोंदवही']))
  );
};

function parseLocalAppMutation(rawQuery: string, ctx: LocalMitraContext): LocalMitraResponse | null {
  const raw = rawQuery.trim();
  const q = norm(raw);

  // Skip pure capability questions unless an explicit rename/create payload is given
  if (
    /[?]$/.test(raw) &&
    hasAny(q, ['येईल का', 'शकतो का', 'शकते का', 'कसे करावे', 'कसा करावा', 'how can']) &&
    !hasAny(q, ['—', '->'])
  ) {
    return null;
  }

  // 1. Reset custom column labels
  if (hasAny(q, ['रकान्यांची नावे मूळ', 'रकाने रिसेट', 'reset column', 'reset headers', 'रकाना रिसेट'])) {
    return {
      handled: true,
      badge: 'App बदल प्रस्ताव',
      text: '🔄 सर्व सानुकूल बदललेली रकान्यांची नावे मूळ (Default) नावांवर आणायची का? खाली **APPROVE** वर क्लिक करा.',
      pendingAction: {
        type: 'RESET_COLUMN_LABELS',
        payload: {},
        summary: 'सर्व बदललेली रकान्यांची नावे मूळ (Default) करणे'
      }
    };
  }

  // 2. Rename a column label ('गांव' चे नाव 'मु.पो.' कर / rename column A to B)
  if (
    hasAny(q, ['रकान्याचे नाव', 'कॉलमचे नाव', 'कॉलम नाव', 'चे नाव बदलून', 'रकाना बदल', 'rename column', 'rename header']) ||
    (/['"‘“][^'"’”]+['"’”]/.test(raw) && hasAny(q, ['ऐवजी', 'बदलून', 'नाव', '->']) && hasAny(q, ['कर', 'करा', 'ठेव', 'ठेवा', 'बदल', 'बदला', 'rename']))
  ) {
    let fromLabel = '';
    let toLabel = '';

    const quotedPair = raw.match(
      /['"‘“]([^'"’”]+)['"’”]\s*(?:रकान्याचे नाव|कॉलमचे नाव|चे नाव|ऐवजी|बदलून|to|->)\s*['"‘“]([^'"’”]+)['"’”]/i
    );
    const arrowQuoted = raw.match(
      /['"‘“]([^'"’”]+)['"’”].*?(?:->|ऐवजी|बदलून)\s*['"‘“]([^'"’”]+)['"’”]/i
    );
    const unquotedMr = raw.match(
      /^(?:रिपोर्टमधील\s+|टेबलमधील\s+)?(.+?)\s+(?:रकान्याचे नाव|कॉलमचे नाव|चे नाव)\s+(.+?)\s+(?:कर|करा|ठेव|ठेवा|बदल|बदला)$/i
    );
    const unquotedEn = raw.match(/rename\s+(?:column|header)?\s*['"]?(.+?)['"]?\s+to\s+['"]?(.+?)['"]?$/i);

    if (quotedPair) {
      fromLabel = quotedPair[1].trim();
      toLabel = quotedPair[2].trim();
    } else if (arrowQuoted) {
      fromLabel = arrowQuoted[1].trim();
      toLabel = arrowQuoted[2].trim();
    } else if (unquotedEn) {
      fromLabel = unquotedEn[1].trim();
      toLabel = unquotedEn[2].trim();
    } else if (unquotedMr) {
      fromLabel = unquotedMr[1].replace(/^['"‘“]|['"’”]$/g, '').trim();
      toLabel = unquotedMr[2].replace(/^['"‘“]|['"’”]$/g, '').trim();
    }

    if (fromLabel && toLabel && fromLabel !== toLabel) {
      return {
        handled: true,
        badge: 'रकाना बदल',
        text: `✏️ **रकान्याचे नाव बदलण्याचा प्रस्ताव:**\n• आधीचे नाव: \`${fromLabel}\`\n• नवीन नाव: **\`${toLabel}\`**\n\nलागू करण्यासाठी खाली **APPROVE** दाबा.`,
        pendingAction: {
          type: 'RENAME_COLUMN_LABEL',
          payload: { fromLabel, toLabel },
          summary: `रकाना नाव बदल: "${fromLabel}" → "${toLabel}"`
        }
      };
    }
  }

  // 3. Add column to an existing custom register
  if (hasAny(q, ['रकाना जोड', 'कॉलम जोड', 'add column']) && !hasAny(q, ['नवीन टेबल', 'टेबल बनव', 'create table'])) {
    const colMatch =
      raw.match(/['"‘“]([^'"’”]+)['"’”]\s*(?:हा\s+)?(?:रकाना|कॉलम)\s*जोड/i) ||
      raw.match(/(?:मध्ये|table)\s+(.+?)\s+(?:रकाना|कॉलम)\s*जोड/i) ||
      raw.match(/add\s+column\s+['"]?([^'"]+?)['"]?(?:\s+to\s+['"]?(.+?)['"]?)?$/i);
    if (colMatch) {
      const colLabel = colMatch[1].trim();
      const targetTable = colMatch[2]?.trim() || ctx.customRegisters?.[0]?.title;
      return {
        handled: true,
        badge: 'कस्टम टेबल बदल',
        text: `➕ **कस्टम टेबलमध्ये नवीन रकाना जोडायचा का?**\n• रकाना: **${colLabel}**${targetTable ? `\n• टेबल: **${targetTable}**` : ''}\n\nलागू करण्यासाठी खाली **APPROVE** दाबा.`,
        pendingAction: {
          type: 'ADD_CUSTOM_COLUMN',
          payload: { tableTitle: targetTable, columnLabel: colLabel },
          summary: `रकाना जोडणे: "${colLabel}"${targetTable ? ` (${targetTable})` : ''}`
        }
      };
    }
  }

  // 4. Create new Custom Table / Register
  if (
    !isLetterOrNoteDraftQuery(q, raw) &&
    hasAny(q, ['नवीन टेबल', 'टेबल बनव', 'टेबल तयार', 'नोंदवही बनव', 'नोंदवही तयार', 'कस्टम टेबल', 'create table', 'new table', 'new register'])
  ) {
    let title = '';
    const quotedTitle = raw.match(/['"‘“]([^'"’”]+)['"’”]/);
    if (quotedTitle) {
      title = quotedTitle[1].trim();
    } else {
      const beforeWord = raw.match(/^(?:नवीन\s+)?(.+?)\s*(?:नावाचे|नावाची)?\s*(?:नवीन\s+)?(?:टेबल|नोंदवही)/i);
      const enTitle = raw.match(/(?:create|new)\s+(?:table|register)\s+([a-zA-Z0-9\s]+?)(?:\s+with|\s*:|\s*-|$)/i);
      if (enTitle) title = enTitle[1].trim();
      else if (beforeWord && beforeWord[1] && !/^(?:एक|मला|नवीन)$/i.test(beforeWord[1].trim())) {
        title = beforeWord[1].trim();
      }
    }
    if (!title) title = 'नवीन कस्टम नोंदवही';

    // Extract columns after separator (—, –, -, :, ज्यामध्ये, रकाने, columns) or inside parentheses
    let columns: string[] = [];
    const parenMatch = raw.match(/\(([^)]+)\)/);
    const sepMatch = raw.match(/(?:—|–|-|:|ज्यामध्ये|ज्यात|रकाने\s*:?|columns\s*:?)\s*(.+)$/i);
    const colSource = parenMatch ? parenMatch[1] : sepMatch ? sepMatch[1] : '';
    if (colSource) {
      columns = colSource
        .replace(/(?:हे\s+रकाने\s+(?:असतील|ठेव|जोड|हवेत)|असतील|बनव|करा|कर)\s*$/i, '')
        .split(/[,|/]+|\s+आणि\s+/i)
        .map(s => s.replace(/^['"‘“]|['"’”]$/g, '').trim())
        .filter(s => s.length > 0 && !/^(रकाने|columns)$/i.test(s));
    }
    if (columns.length === 0) {
      columns = ['दिनांक', 'तपशील / नाव', 'संख्या', 'रक्कम (₹)', 'शेरा'];
    }

    return {
      handled: true,
      badge: 'नवीन टेबल बिल्डर',
      text:
        `📋 **नवीन कस्टम टेबल तयार करायचे का?**\n` +
        `• टेबल नाव: **${title}**\n` +
        `• रकाने (${columns.length}): ${columns.map(c => `\`${c}\``).join(', ')}\n\n` +
        `तयार करण्यासाठी खाली **APPROVE** वर क्लिक करा.`,
      pendingAction: {
        type: 'CREATE_CUSTOM_REGISTER',
        payload: { title, columns },
        summary: `नवीन टेबल "${title}" (${columns.join(', ')})`
      }
    };
  }

  // 5. Direct App Settings changes (Member Name Language, MSP, 7/12 Limit, Society Name)
  if (hasAny(q, ['नावे english', 'इंग्रजी मध्ये दाखव', 'इंग्रजी नावे', 'english names', 'नावांची भाषा english', 'मराठी मध्ये दाखव', 'नावांची भाषा मराठी'])) {
    const lang: 'en' | 'mr' = hasAny(q, ['english', 'इंग्रजी']) ? 'en' : 'mr';
    return {
      handled: true,
      badge: 'सेटिंग बदल',
      text: `🌐 सर्व सभासद व शेतकऱ्यांची नावे **${lang === 'en' ? 'इंग्रजी (English)' : 'मराठी'}** भाषेत दाखवायची का? खाली **APPROVE** दाबा.`,
      pendingAction: {
        type: 'UPDATE_APP_SETTINGS',
        payload: { memberNameLanguage: lang },
        summary: `नावांची भाषा: ${lang === 'en' ? 'English' : 'मराठी'}`
      }
    };
  }

  const mspCommonMatch = raw.match(/(?:सामान्य\s*)?msp\s*(?:दर)?\s*(?:₹|रु\.?)?\s*(\d{3,5})\s*(?:कर|करा|ठेव|ठेवा|set|update)?/i);
  const mspGradeAMatch = raw.match(/ग्रेड[- ]?[aAअ]\s*msp\s*(?:दर)?\s*(?:₹|रु\.?)?\s*(\d{3,5})/i);
  const limitMatch = raw.match(/(?:७\/१२|7\/12|खरेदी)\s*मर्यादा\s*(\d+(?:\.\d+)?)/i);
  if ((mspCommonMatch || mspGradeAMatch || limitMatch) && hasAny(q, ['कर', 'करा', 'ठेव', 'ठेवा', 'बदल', 'बदला', 'set', 'update'])) {
    const payload: Record<string, any> = {};
    const parts: string[] = [];
    if (mspCommonMatch && !mspGradeAMatch) {
      payload.mspCommonPerQtl = Number(mspCommonMatch[1]);
      parts.push(`सामान्य MSP: ₹${payload.mspCommonPerQtl}`);
    }
    if (mspGradeAMatch) {
      payload.mspGradeAPerQtl = Number(mspGradeAMatch[1]);
      parts.push(`ग्रेड-A MSP: ₹${payload.mspGradeAPerQtl}`);
    }
    if (limitMatch) {
      payload.paddyLimitQtlPerHa = Number(limitMatch[1]);
      parts.push(`७/१२ मर्यादा: ${payload.paddyLimitQtlPerHa} Qtl/Ha`);
    }
    if (parts.length > 0) {
      return {
        handled: true,
        badge: 'हंगाम दर बदल',
        text: `⚙️ **हंगाम ${ctx.activeSeasonCode} सेटिंग्ज बदलायच्या का?**\n• ${parts.join('\n• ')}\n\nजतन करण्यासाठी खाली **APPROVE** दाबा.`,
        pendingAction: {
          type: 'UPDATE_APP_SETTINGS',
          payload,
          summary: parts.join(' | ')
        }
      };
    }
  }

  const socNameMatch = raw.match(/सोसायटीचे नाव\s+['"‘“]?(.+?)['"’”]?\s+(?:ठेव|ठेवा|करा|कर|बदल|बदला)$/i);
  if (socNameMatch && socNameMatch[1].trim().length >= 3) {
    const societyName = socNameMatch[1].trim();
    return {
      handled: true,
      badge: 'सेटिंग बदल',
      text: `🏛️ संस्थेचे नाव **${societyName}** असे बदलायचे का? खाली **APPROVE** दाबा.`,
      pendingAction: {
        type: 'UPDATE_APP_SETTINGS',
        payload: { societyName },
        summary: `सोसायटी नाव: "${societyName}"`
      }
    };
  }

  const isLetterDraftReq = isLetterOrNoteDraftQuery(q, raw);

  if (isLetterDraftReq && !ctx.canUseCloudAI) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const shortYr = String(new Date().getFullYear()).slice(-2).replace(/\d/g, d => '०१२३४५६७८९'[Number(d)]);
    const outwardExtracted = raw.match(/जा\.?\s*क्र\.?\s*[:\-]?\s*([^\s,]+)/i)?.[1] || '';
    const isCustomNote = hasAny(q, ['कस्टम नोट', 'सामान्य नोट', 'नोट बनव', 'नोट लिह']);
    const signatoryRole = hasAny(q, ['स्टॅम्प', 'विना सही', 'सही बंद', 'no sign'])
      ? 'none'
      : hasAny(q, ['दोन्ही'])
      ? 'both'
      : hasAny(q, ['अध्यक्ष']) && !hasAny(q, ['सचिव'])
      ? 'chairman'
      : 'secretary';

    let recipientText = 'मा. उपप्रादेशिक व्यवस्थापक साहेब,\nम. रा. सह. आदि. वि. महामंडळ मर्या. नाशिक\nउपप्रादेशिक कार्यालय, नवेगांव बांध.';
    let subject = 'संस्थेच्या कामकाजासंदर्भात निवेदन / पत्र.';
    let outwardNo = outwardExtracted ? `जा.क्र./आविकास ईळदा/${outwardExtracted}` : `जा.क्र./आविकास ईळदा/पत्र/ __/${shortYr}`;
    let bodyText = '';

    const wantsTable = hasAny(q, ['टेबल', 'तक्ता', 'सारणी', 'table', 'हुंडी', 'hundi']);
    let tableData: OfficialLetterTable | undefined;

    if (hasAny(q, ['हुंडी', 'hundi'])) {
      outwardNo = outwardExtracted ? `जा.क्र./आविकास ईळदा/${outwardExtracted}` : `जा.क्र./आविकास ईळदा/हुंडी/ __/${shortYr}`;
      subject = 'खरीप हंगाम २०२४-२५ ची हुंडी सादर करीत असलेबाबत.';
      bodyText =
        'सविनय विनंती करण्यात येते की, खरेदी केंद्र ईळदा येथे आधारभूत धान खरेदी हंगामातील खालीलप्रमाणे हुंडी आपल्या कार्यालयात सादर करीत आहे.\n\nकरीता आपल्या माहितीस सविनय सादर.';
      tableData = createHundiSampleLetterTable();
    } else if (hasAny(q, ['गोदाम', 'भाडे'])) {
      outwardNo = outwardExtracted ? `जा.क्र./आविकास ईळदा/${outwardExtracted}` : `जा.क्र./आविकास ईळदा/गोदाम भाडे/ __/${shortYr}`;
      subject = 'गोदाम भाड्याचे पैसे मिळणेबाबत.';
      bodyText =
        'उपरोक्त विषयास अनुसरून सविनय विनंती करण्यात येते की, आमच्या संस्थेच्या गोदामात आधारभूत धान खरेदी योजनेअंतर्गत साठवणूक केलेल्या धानाच्या गोदाम भाड्याची रक्कम अद्याप प्रलंबित आहे.\n\nतरी कृपया गोदाम भाड्याचे देयक मंजूर करून संस्थेच्या बँक खात्यात त्वरित जमा करावे, ही नम्र विनंती.';
      if (wantsTable) tableData = LETTER_TABLE_PRESETS[1].build();
    } else if (hasAny(q, ['कमिशन', 'धान बिल', 'हमाली', 'वाहतूक'])) {
      outwardNo = outwardExtracted ? `जा.क्र./आविकास ईळदा/${outwardExtracted}` : `जा.क्र./आविकास ईळदा/धान बिल/ __/${shortYr}`;
      subject = 'आधारभूत धान खरेदी हंगाम कमिशन / हमाली / वाहतूक बिल अदा करणेबाबत.';
      bodyText =
        'उपरोक्त विषयास अनुसरून कळविण्यात येते की, संस्थेमार्फत आधारभूत धान खरेदी केंद्रावरील संपूर्ण धान खरेदी व मिल डिलिव्हरी पूर्ण झाली असून कमिशन, हमाली व वाहतूक खर्चाचे देयक सादर करण्यात आले आहे.\n\nतरी सदरचे देयक मंजूर करून संस्थेच्या खात्यावर वर्ग करण्यात यावे, ही विनंती.';
      if (wantsTable) tableData = LETTER_TABLE_PRESETS[1].build();
    } else if (hasAny(q, ['बँक', 'gdcc', 'निबंधक', 'अहवाल', 'कर्ज'])) {
      recipientText = hasAny(q, ['निबंधक'])
        ? 'मा. तालुका सहाय्यक निबंधक साहेब,\nसहकारी संस्था, अर्जुनी/मोर.\nजि. गोंदिया.'
        : 'मा. शाखा व्यवस्थापक / मुख्य कार्यकारी अधिकारी साहेब,\nदि गोंदिया डिस्ट्रिक्ट सेंट्रल को-ऑपरेटिव्ह बँक लि., गोंदिया\nशाखा - केशोरी.';
      subject = hasAny(q, ['कर्ज'])
        ? 'संस्थेच्या पीक कर्ज / धान खरेदी कर्ज मर्यादेबाबत.'
        : 'संस्थेच्या कामकाजासंदर्भात माहिती / अहवाल सादर करणेबाबत.';
      bodyText =
        'उपरोक्त विषयास अनुसरून संस्थेचा आवश्यक तपशील व संबंधित कागदपत्रे पुढील कार्यवाहीसाठी सादर करण्यात येत आहेत.\n\nतरी कृपया पुढील योग्य ती कार्यवाही करावी, ही नम्र विनंती.';
      if (wantsTable) tableData = LETTER_TABLE_PRESETS[2].build();
    } else {
      const customAfterSep = raw.match(/(?:—|–|-|:|विषय\s*[:-]?)\s*(.+)$/i)?.[1]?.trim() || '';
      if (isCustomNote) recipientText = '';
      subject = customAfterSep ? customAfterSep.slice(0, 120) : isCustomNote ? 'महत्त्वाची कार्यालयीन सूचना / नोट' : 'कार्यालयीन निवेदन';
      bodyText = customAfterSep
        ? `${customAfterSep}\n\nतरी संबंधित सर्वांनी याची नोंद घ्यावी, ही विनंती.`
        : 'येथे आवश्यक तो अधिकृत मजकूर / सूचना समाविष्ट करून पुढे पाठविण्यात येत आहे.';
      if (wantsTable) tableData = LETTER_TABLE_PRESETS[2].build();
    }

    const letterPayload: Record<string, any> = {
      category: isCustomNote ? 'custom_note' : 'official_letter',
      outwardNo,
      letterDate: todayIso,
      placeLine: 'ईळदा',
      recipientText: isCustomNote && !hasAny(q, ['प्रती', 'महामंडळ', 'बँक', 'निबंधक']) ? '' : recipientText,
      subject,
      referenceText: '',
      salutation: isCustomNote ? '' : 'महोदय,',
      bodyText,
      signatoryRole,
      signatoryName: '',
      copyToList: ''
    };
    if (tableData) {
      letterPayload.tableData = tableData;
    }

    return {
      handled: true,
      badge: 'स्थानिक पत्र मसुदा',
      text:
        `📝 **तयार पत्र / नोट मसुदा (Offline):**\n` +
        `• **जा.क्र.:** \`${outwardNo}\`\n` +
        `${letterPayload.recipientText ? `• **प्रती:** ${letterPayload.recipientText.split('\n')[0]}\n` : ''}` +
        `• **विषय:** **${subject}**\n` +
        `• **मजकूर:** ${bodyText.replace(/\n+/g, ' ')}\n` +
        `${tableData ? `• **टेबल समाविष्ट:** ${tableData.columns.join(' | ')} (${tableData.rows.length} ओळी)\n` : ''}` +
        `• **सही:** ${signatoryRole === 'none' ? 'बंद (रबर स्टॅम्पसाठी मोकळे)' : signatoryRole === 'chairman' ? 'अध्यक्ष' : signatoryRole === 'both' ? 'सचिव व अध्यक्ष' : 'सचिव'}\n\n` +
        `हे पत्र जतन करून लेटरहेडवर उघडण्यासाठी खाली **APPROVE** दाबा.`,
      pendingAction: {
        type: 'CREATE_OFFICIAL_LETTER',
        payload: letterPayload,
        summary: `${isCustomNote ? 'कस्टम नोट' : 'अधिकृत पत्र'}: "${subject}"${tableData ? ' (+ टेबल)' : ''}`
      }
    };
  }

  return null;
}

export function resolveLocalMitraQuery(
  rawQuery: string,
  ctx: LocalMitraContext,
  lastEntity?: LocalConversationEntity | null
): LocalMitraResponse {
  const q = norm(rawQuery);
  if (!q) return { handled: false, text: '' };

  // Check local mutation actions (Create Table, Rename Column, App Settings, Offline Letter Draft)
  const mutationMatch = parseLocalAppMutation(rawQuery, ctx);
  if (mutationMatch) {
    return mutationMatch;
  }

  // If Cloud AI (Gemini) is available and user wants to draft a custom letter/note,
  // defer cleanly to Gemini so local help keywords (like 'मर्यादा', 'बँक', 'कमिशन') never hijack it.
  if (ctx.canUseCloudAI && isLetterOrNoteDraftQuery(q, rawQuery)) {
    return { handled: false, text: '' };
  }

  // 1. Help / Capabilities Guide
  if (hasAny(q, ['help', 'मदत', 'काय करू', 'कसे वापरावे', 'फीचर्स', 'features', 'नवीन अपडेट', 'काय नवीन'])) {
    return {
      handled: true,
      badge: 'App मार्गदर्शक',
      text:
        `✨ **Society Mitra — स्थानिक (App-Level) सहाय्यक**\n\n` +
        `इंटरनेट किंवा API Key नसतानाही तुम्ही खालील गोष्टी करू शकता:\n` +
        `• **नवीन कस्टम टेबल तयार करा:** *"खत वाटप नोंद नावाचे नवीन टेबल बनव — दिनांक, नाव, पोती, रक्कम"*\n` +
        `• **अधिकृत पत्र / नोट लिहून घ्या:** *"गोदाम भाड्याचे पैसे मिळणेबाबत पत्र लिहून दे"*\n` +
        `• **रकान्याचे नाव बदला:** *"'गांव' रकान्याचे नाव 'मु.पो.' कर"* किंवा *"रकाने रिसेट कर"*\n` +
        `• **सेटिंग्ज बदल:** *"नावे English मध्ये दाखव"*, *"सामान्य MSP दर 2400 कर"*\n` +
        `• **लाइव्ह आकडेवारी & शोध:** शेतकऱ्याचे नाव / Farmer ID, *"बाकी पेमेंट यादी"*, *"धान सारांश"*\n\n` +
        `💡 **जलद शॉर्टकट:** \`/registers\`, \`/farmers\`, \`/billing\`, \`/paddysummary\`, \`/members\``,
      links: [
        { label: 'कस्टम टेबल्स', path: '/custom-registers' },
        { label: 'धान शेतकरी व टोकन', path: '/paddy-farmers' },
        { label: 'कमिशन व बिले', path: '/paddy-billing' }
      ]
    };
  }

  // 2. App-Level Feature Guides (new features — prefer follow-up entity when user asks about a remembered person!)
  const isAskingHowToGuide = hasAny(q, ['कसा', 'कसे', 'कुठे', 'नियम', 'कोणता', 'how', 'where', 'rule', 'explain', 'माहिती दे']);
  const isPronounRef = hasAny(q, ['त्यांचा', 'त्यांची', 'त्यांचे', 'त्यांना', 'तिचा', 'तिचे', 'तिला', 'यांचा', 'यांची', 'यांचे', 'their', 'his', 'her']);

  if (
    hasAny(q, ['7/12', '७/१२', 'सातबारा', 'आराजी', 'हेक्टर', 'गुंठे', 'गट क्र', 'satbara', 'ha.r', 'खरेदी मर्यादा']) &&
    (isAskingHowToGuide || !lastEntity) &&
    !hasAny(q, ['दर किती', 'सध्याचा दर', 'limit किती']) &&
    !(lastEntity && isPronounRef)
  ) {
    return {
      handled: true,
      badge: 'App मार्गदर्शक',
      text:
        `🌾 **७/१२ गट व हेक्टर.आर (Ha.R) नोंदणी कुठे व कशी करावी:**\n\n` +
        `१. शेतकरीनिहाय गोषवारा टेबल स्वच्छ ठेवण्यासाठी ७/१२ गट व आराजी आता थेट **शेतकऱ्याच्या प्रोफाईलमध्ये** जोडले आहेत.\n` +
        `२. **बिगर-सभासद शेतकरी:** [धान शेतकरी व टोकन] पेजवर शेतकऱ्याच्या नावावर क्लिक करा -> प्रोफाईलमध्ये **\`+ ७/१२ जोडा\` / \`७/१२ सुधारा\`** बटण वापरा.\n` +
        `३. **लिंक सभासद:** सभासद प्रोफाईल -> **धान व टोकन** टॅब -> **\`+ ७/१२ जोडा\`** वापरा.\n` +
        `४. तुम्ही एकाच शेतकऱ्याचे अनेक ७/१२ गट जोडू शकता; App आपोआप एकूण धान आराजी (Ha.R) व कमाल विक्री मर्यादा (${ctx.paddyCommissionConfigs.find(c => c.season === ctx.activeSeasonCode)?.paddyLimitQtlPerHa ?? 40} Qtl/Ha) मोजते.\n` +
        `५. महामंडळ Excel Import मधून एकाच शेतकऱ्याचे वेगवेगळ्या ओळींतील ७/१२ गटही आपोआप एकत्र जोडले जातात.`,
      links: [
        { label: 'धान शेतकरी व टोकन उघडा', path: '/paddy-farmers' },
        { label: 'मर्यादा / MSP दर बदला', path: '/paddy-billing' }
      ]
    };
  }

  if (
    hasAny(q, ['security pin', 'पासवर्ड', 'password', 'pin', 'पिन', 'delete', 'डिलीट', 'काढताना', 'काढायचे', 'संरक्षण']) &&
    !hasAny(q, ['नवीन बिल', 'बिल दाखव'])
  ) {
    return {
      handled: true,
      badge: 'सुरक्षा नियम',
      text:
        `🔐 **Delete Security PIN व डेटा संरक्षण नियम:**\n\n` +
        `१. **शेतकरी प्रोफाईल Delete, टोकन Delete आणि संस्था बिल Delete** (तसेच सभासद, धान खरेदी व डिस्पॅच Delete) करताना आता App च्या UI मधील Confirm Dialog मध्ये **४-अंकी Security PIN** विचारला जातो.\n` +
        `२. हा PIN **Settings** मधील तुमचा ` +
        `\`Security PIN\` (डीफॉल्ट \`1234\`, Settings मधून बदलता येतो) वापरतो.\n` +
        `३. ज्या शेतकऱ्याच्या नावावर किमान १ टोकन नोंद आहे, त्यांचे प्रोफाईल थेट Delete होत नाही — आधी संबंधित टोकन काढावे लागते किंवा माहिती Edit करता येते.`,
      links: [
        { label: 'Settings (PIN बदला)', path: '/settings' },
        { label: 'धान शेतकरी व टोकन', path: '/paddy-farmers' }
      ]
    };
  }

  if (
    hasAny(q, ['प्रोफाईल कुठे', 'प्रोफाईल कसे', 'बिगर-सभासद', 'लिंक कसा', 'लिंक करा', 'member link', 'नावाची भाषा', 'language', 'इंग्रजी नाव', 'शेतकऱ्यांची नावे कुठे'])
  ) {
    return {
      handled: true,
      badge: 'App मार्गदर्शक',
      text:
        `👤 **शेतकरी प्रोफाईल, बिगर-सभासद लिंक व जलद प्रवेश:**\n\n` +
        `• **१-क्लिक प्रवेश:** वरच्या सर्च बारमध्ये (**\`Ctrl+K\` / शोधा -> धान शेतकरी**), Sidebar मधील **\`धान शेतकरी व टोकन\`**, Dashboard **Quick Actions** किंवा Members पेजवरून थेट यादी उघडते.\n` +
        `• **स्वतंत्र प्रोफाईल:** शेतकऱ्याच्या नावावर क्लिक केल्यास बिगर-सभासदांचे स्वतंत्र प्रोफाईल (\`/paddy-farmer/...\`) आणि लिंक सभासदांचे खाते (\`/members/...\`) उघडते. Back दाबल्यास तुम्ही आधीच्या टॅब व जागेवरच परत येता.\n` +
        `• **लिंक सुविधा:** बिगर-सभासद प्रोफाईलमधील **\`माहिती सुधारा / लिंक करा\`** वापरून त्यांना संस्थेच्या सभासदाशी कधीही जोडता येते.\n` +
        `• **नावाची भाषा:** Settings मधील \`Member Names Language\` (मराठी / English) नुसार सर्व शेतकरी व गावांची नावे आपोआप बदलतात.`,
      links: [
        { label: 'धान शेतकरी व टोकन उघडा', path: '/paddy-farmers' },
        { label: 'Settings (भाषा बदला)', path: '/settings' }
      ]
    };
  }

  if (
    hasAny(q, ['कमिशन पेज', 'कमिशन बिल कुठे', 'टोकन व कमिशन वेगळे', 'कसे वापरावे कमिशन', 'toast', 'संदेश'])
  ) {
    return {
      handled: true,
      badge: 'App मार्गदर्शक',
      text:
        `🧾 **वेगळे पेजेस व App-UI संदेश:**\n\n` +
        `• **धान शेतकरी व टोकन (\`/paddy-farmers\`):** रोजच्या शेतकरीनिहाय गोषवारा, ७/१२, Excel Import/Export आणि टोकन पेमेंटसाठी स्वतंत्र पेज आहे.\n` +
        `• **धान कमिशन व बिले (\`/paddy-billing\`):** संस्थेचे कमिशन, हमाली, वाहतूक, गोदाम भाडे बिले व हंगाम MSP/मर्यादा दर सेटिंग्जसाठी स्वतंत्र पेज आहे.\n` +
        `• **App Toast व Confirm UI:** कॉपी, सेव्ह, डिलीट, Excel Import आणि फाईल डाउनलोडचे सर्व संदेश आता App च्या थीमशी मिळत्याजुळत्या Toast कार्डमध्ये दिसतात.`,
      links: [
        { label: 'धान कमिशन व बिले', path: '/paddy-billing' },
        { label: 'धान शेतकरी व टोकन', path: '/paddy-farmers' }
      ]
    };
  }

  if (
    hasAny(q, ['गुणाकार', 'भागाकार', 'भागांकर', 'टक्केवारी', 'वजाबाकी', 'सरासरी', 'formula', 'सूत्र', 'calculate']) &&
    hasAny(q, ['कस्टम', 'टेबल', 'नोंदवही', 'रकाना', 'कॉलम', 'table', 'register', 'बेरीज'])
  ) {
    return {
      handled: true,
      badge: 'कस्टम गणना मार्गदर्शक',
      text:
        `🧮 **कस्टम टेबल्समध्ये गुणाकार, भागाकार, टक्केवारी व वजाबाकी कशी करावी:**\n\n` +
        `१. प्रत्येक रकान्यासमोर Excel प्रमाणे **A, B, C, D...** अशी अक्षरे दिली आहेत.\n` +
        `२. **रकाने सुधारा** वर क्लिक करून ज्या रकान्यात उत्तर हवे आहे त्याचा प्रकार **\`गणना / सूत्र (Formula)\`** निवडा.\n` +
        `३. यादीतून योग्य अक्षरांसह **\`१ला रकाना\`** व **\`२रा रकाना / ठराविक संख्या\`** (उदा. \`[C] पोती × [D] दर\`) निवडा:\n` +
        `• **गुणाकार (१ला × २रा)**, **भागाकार (१ला ÷ २रा)**, **टक्केवारी रक्कम (%)**, **% प्रमाण**, **बेरीज (+)**, **वजाबाकी (-)** आणि तळाशी **एकूण + सरासरी**!`,
      links: [{ label: '📋 कस्टम नोंदवही व टेबल्स उघडा', path: '/custom-registers' }]
    };
  }

  // 3. Direct Navigation Commands in natural Marathi/English
  if (hasAny(q, ['उघड', 'दाखव', 'ने', 'जा', 'open', 'go to', 'navigate', 'show page'])) {
    if (hasAny(q, ['शेतकरी यादी', 'धान शेतकरी', 'गोषवारा', 'paddy farmer', 'टोकन पेज', 'टोकन ट्रॅकर'])) {
      return {
        handled: true,
        badge: 'नेव्हिगेशन',
        text: '🌾 **धान शेतकरी व टोकन ट्रॅकर** पेज उघडत आहे...',
        navigateTo: '/paddy-farmers'
      };
    }
    if (hasAny(q, ['कमिशन', 'संस्था बिल', 'commission', 'paddy billing'])) {
      return {
        handled: true,
        badge: 'नेव्हिगेशन',
        text: '🧾 **धान कमिशन व संस्था बिले** पेज उघडत आहे...',
        navigateTo: '/paddy-billing'
      };
    }
    if (hasAny(q, ['धान खरेदी', 'paddy purchase'])) {
      return {
        handled: true,
        badge: 'नेव्हिगेशन',
        text: '🛒 **धान खरेदी (Paddy Purchase)** पेज उघडत आहे...',
        navigateTo: '/paddy-purchase'
      };
    }
    if (hasAny(q, ['डिस्पॅच', 'dispatch', 'मिल'])) {
      return {
        handled: true,
        badge: 'नेव्हिगेशन',
        text: '🚛 **धान डिस्पॅच** पेज उघडत आहे...',
        navigateTo: '/dispatch'
      };
    }
    if (hasAny(q, ['ncl', 'कर्ज मर्यादा'])) {
      return {
        handled: true,
        badge: 'नेव्हिगेशन',
        text: '📋 **NCL कर्ज मर्यादा** पेज उघडत आहे...',
        navigateTo: '/ncl'
      };
    }
    if (hasAny(q, ['सेटिंग', 'settings'])) {
      return {
        handled: true,
        badge: 'नेव्हिगेशन',
        text: '⚙️ **Settings** पेज उघडत आहे...',
        navigateTo: '/settings'
      };
    }
    if (hasAny(q, ['कस्टम टेबल', 'कस्टम नोंदवही', 'नोंदवही', 'custom table', 'registers'])) {
      return {
        handled: true,
        badge: 'नेव्हिगेशन',
        text: '📋 **कस्टम नोंदवही व टेबल्स** पेज उघडत आहे...',
        navigateTo: '/custom-registers'
      };
    }
  }

  // 4. Pending Payment Farmers Query (Local live data!)
  if (hasAny(q, ['पेमेंट बाकी', 'कोणाचे बाकी', 'pending payment', 'कोणत्या शेतकऱ्यांचे बाकी', 'बाकी शेतकरी'])) {
    const season = ctx.activeSeasonCode;
    const pendingByFarmer = new Map<string, { name: string; pid: string; season: string; memberId?: string; pending: number }>();
    ctx.paddyTokens
      .filter(t => !season || t.season === season)
      .forEach(t => {
        const diff = Math.max(0, (Number(t.grossAmount) || 0) - (Number(t.paidAmount) || 0));
        if (diff <= 0) return;
        const k = `${t.season}__${norm(t.paddyFarmerId || t.farmerName)}`;
        const prev = pendingByFarmer.get(k);
        if (prev) prev.pending += diff;
        else pendingByFarmer.set(k, { name: t.farmerName, pid: t.paddyFarmerId, season: t.season, memberId: t.memberId, pending: diff });
      });

    const list = Array.from(pendingByFarmer.values()).sort((a, b) => b.pending - a.pending);
    const totalPend = list.reduce((s, x) => s + x.pending, 0);

    if (list.length === 0) {
      return {
        handled: true,
        badge: 'स्थानिक माहिती',
        text: `✅ हंगाम **${season || 'सर्व'}** मध्ये सध्या कोणाचेही धान टोकन पेमेंट बाकी नाही!`,
        links: [{ label: 'टोकन यादी पहा', path: '/paddy-farmers?view=tokens' }]
      };
    }

    const topLines = list
      .slice(0, 6)
      .map((f, i) => `${i + 1}. **${f.name}** (${f.pid}) — ₹${f.pending.toLocaleString('en-IN')}`)
      .join('\n');

    return {
      handled: true,
      badge: 'स्थानिक माहिती',
      text:
        `⏳ **धान टोकन पेमेंट बाकी (${season || 'सर्व'}):**\n` +
        `• एकूण बाकी असलेले शेतकरी: **${list.length}** | एकूण बाकी: **₹${totalPend.toLocaleString('en-IN')}**\n\n` +
        `${topLines}${list.length > 6 ? `\n*...आणि आणखी ${list.length - 6} शेतकरी*` : ''}`,
      links: [{ label: 'बाकी पेमेंट यादी उघडा', path: '/paddy-farmers?status=Pending' }]
    };
  }

  // 5. Paddy / Token / Commission / MSP / Stock Stats (Local live data!)
  if (
    hasAny(q, [
      'धान', 'टोकन', 'शेतकरी', 'कमिशन', 'हमाली', 'वाहतूक', 'msp', 'मर्यादा', 'बिल',
      'खरेदी', 'स्टॉक', 'साठा', 'गोदाम', 'paddy', 'token', 'commission', 'hamali', 'farmer', 'stock'
    ]) &&
    hasAny(q, ['किती', 'एकूण', 'दर', 'आढावा', 'सारांश', 'हिशोब', 'बाकी', 'जमा', 'summary', 'total', 'rate', 'limit', 'stock', 'यादी'])
  ) {
    const summary = buildPaddySummaryText(ctx);
    return {
      handled: true,
      badge: 'स्थानिक आकडेवारी',
      text: summary.text,
      links: summary.links
    };
  }

  // 6. Society Member / Loan / Bank Stats (Local live data!)
  if (
    hasAny(q, ['एकूण सभासद', 'सभासद किती', 'एकूण कर्ज', 'कर्ज बाकी', 'बँक शिल्लक', 'बँक खाती', 'total members', 'total loan', 'bank balance'])
  ) {
    const activeCount = ctx.members.filter(m => m.isActive).length;
    const loanCount = ctx.members.filter(m => (m.loanPrincipal || 0) > 0).length;
    const totalLoan = ctx.members.reduce((s, m) => s + (m.loanPrincipal || 0), 0);
    const totalSavings = ctx.members.reduce((s, m) => s + (m.savingsBalance || 0), 0);
    const totalBank = ctx.societyBanks.reduce((s, b) => s + (b.balance || 0), 0);

    return {
      handled: true,
      badge: 'स्थानिक आकडेवारी',
      text:
        `🏛️ **संस्था आर्थिक गोषवारा (स्थानिक डेटा):**\n\n` +
        `• एकूण सभासद: **${ctx.members.length}** (सक्रिय: ${activeCount})\n` +
        `• कर्जदार सभासद: **${loanCount}** | एकूण कर्ज मुद्दल बाकी: **₹${Math.round(totalLoan).toLocaleString('en-IN')}**\n` +
        `• एकूण बचत शिल्लक: **₹${Math.round(totalSavings).toLocaleString('en-IN')}**\n` +
        `• बँक खाती (${ctx.societyBanks.length}): एकूण शिल्लक **₹${Math.round(totalBank).toLocaleString('en-IN')}**`,
      links: [
        { label: 'सभासद यादी', path: '/members' },
        { label: 'डॅशबोर्ड', path: '/' }
      ]
    };
  }

  // 7. Specific Farmer / Member Lookup by Name, Farmer ID, Member No, Mobile
  const matchedPerson = findMatchingFarmerOrMember(rawQuery, ctx);
  if (matchedPerson) {
    return matchedPerson;
  }

  // 8. Follow-up Context Memory on last remembered farmer/member (pronouns or field queries)
  if (lastEntity && !hasAny(q, ['एकूण', 'सर्व', 'total', 'all members'])) {
    const followUp = resolveFollowUpForEntity(rawQuery, ctx, lastEntity);
    if (followUp) {
      return followUp;
    }
  }

  return { handled: false, text: '' };
}
