import {
  DispatchRecord,
  Member,
  NclRecord,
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

export interface LocalMitraResponse {
  handled: boolean;
  text: string;
  links?: LocalMitraActionLink[];
  navigateTo?: string;
  themeUpdate?: 'dark' | 'light';
  badge?: string;
  summaryContext?: string;
  focusedEntity?: LocalConversationEntity | null;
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
}

export const APP_FEATURE_GUIDE_SUMMARY = `
App Navigation & Feature Architecture (Latest):
1. धान शेतकरी व टोकन ट्रॅकर (/paddy-farmers):
   - Independent page showing Farmer-wise Summary (शेतकरीनिहाय गोषवारा) by default + Token Entries (टोकन नोंदी) tab.
   - Lists both society-linked farmers and non-member (बिगर-सभासद) farmers using Mahamandal Farmer ID (paddyFarmerId), keeping Govt 7/12 ID (farmerId) intact.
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

export function resolveLocalMitraQuery(
  rawQuery: string,
  ctx: LocalMitraContext,
  lastEntity?: LocalConversationEntity | null
): LocalMitraResponse {
  const q = norm(rawQuery);
  if (!q) return { handled: false, text: '' };

  // 1. Help / Capabilities Guide
  if (hasAny(q, ['help', 'मदत', 'काय करू', 'कसे वापरावे', 'फीचर्स', 'features', 'नवीन अपडेट', 'काय नवीन'])) {
    return {
      handled: true,
      badge: 'App मार्गदर्शक',
      text:
        `✨ **Society Mitra — स्थानिक (App-Level) सहाय्यक**\n\n` +
        `इंटरनेट किंवा API Key नसतानाही तुम्ही खालील गोष्टी विचारू शकता:\n` +
        `• **नवीन फीचर्सची माहिती:** "शेतकरी प्रोफाईल कुठे आहे?", "७/१२ कसा जोडायचा?", "बिगर-सभासद लिंक कसा करायचा?", "डिलीट PIN काय आहे?", "कमिशन बिल कुठे दिसेल?"\n` +
        `• **लाइव्ह आकडेवारी:** "एकूण धान टोकन व पेमेंट बाकी किती?", "MSP दर व ७/१२ मर्यादा किती?", "गोदाम शिल्लक साठा किती?", "एकूण सभासद व कर्ज बाकी किती?"\n` +
        `• **झटपट शोध व पेज उघडणे:** थेट शेतकरी/सभासदाचे नाव किंवा Farmer ID टाका (उदा. \`TAF441701...\`), किंवा "धान शेतकरी उघड" म्हणा.\n\n` +
        `💡 **जलद शॉर्टकट:** \`/farmers\`, \`/billing\`, \`/paddysummary\`, \`/paddy\`, \`/members\`, \`/reports\``,
      links: [
        { label: 'धान शेतकरी व टोकन', path: '/paddy-farmers' },
        { label: 'कमिशन व बिले', path: '/paddy-billing' }
      ]
    };
  }

  // 2. App-Level Feature Guides (new features — prefer follow-up entity when user asks about a remembered person!)
  const isAskingHowToGuide = hasAny(q, ['कसा', 'कसे', 'कुठे', 'नियम', 'कोणता', 'how', 'where', 'rule', 'explain', 'माहिती दे']);
  const isPronounRef = hasAny(q, ['त्यांचा', 'त्यांची', 'त्यांचे', 'त्यांना', 'तिचा', 'तिचे', 'तिला', 'यांचा', 'यांची', 'यांचे', 'their', 'his', 'her']);

  if (
    hasAny(q, ['7/12', '७/१२', 'सातबारा', 'आराजी', 'हेक्टर', 'गुंठे', 'गट क्र', 'satbara', 'ha.r', 'मर्यादा']) &&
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
