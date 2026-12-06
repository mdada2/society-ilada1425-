import {
  AuthorizedUser,
  CurrentUserAccess,
  LimitedEntryModule,
  Member,
  NclRecord,
  PaddyFarmerProfile,
  PaddyTokenRecord,
  Transaction,
  UserRole,
} from '../types';

export const PRIMARY_ADMIN_EMAIL = 'secretaryilada1425@gmail.com';

export const LIMITED_ENTRY_MODULE_META: Array<{
  id: LimitedEntryModule;
  label: string;
  description: string;
  routes: string[];
}> = [
  {
    id: 'dashboard',
    label: 'डॅशबोर्ड सारांश (Dashboard)',
    description: 'एकूण आढावा पाहणे',
    routes: ['/'],
  },
  {
    id: 'members',
    label: 'सभासद नोंद (Members)',
    description: 'सभासद पाहणे व नवीन सभासद जोडणे (Delete नाही)',
    routes: ['/members'],
  },
  {
    id: 'transactions',
    label: 'दैनंदिन व्यवहार (Transactions)',
    description: 'बचत, कर्ज व शेअर्स नवीन नोंद जोडणे (Edit/Delete नाही)',
    routes: ['/transactions'],
  },
  {
    id: 'expenses',
    label: 'फक्त खर्च नोंद (Expenses Only)',
    description: 'नवीन खर्च व पावती नोंद जोडणे (Staff Salary / Budget लपलेले)',
    routes: ['/expenses'],
  },
  {
    id: 'paddy',
    label: 'धान खरेदी, शेतकरी व टोकन (Paddy)',
    description: 'धान खरेदी, शेतकरी व टोकन नोंद जोडणे (Delete व कमिशन बिल बंद)',
    routes: ['/paddy-purchase', '/paddy-farmers'],
  },
  {
    id: 'dispatch',
    label: 'डिस्पॅच व स्टॉक (Dispatch & Inventory)',
    description: 'ट्रक डिस्पॅच व बारदाणा स्टॉक नोंद जोडणे',
    routes: ['/dispatch', '/inventory-entry'],
  },
  {
    id: 'custom_registers',
    label: 'कस्टम नोंदवही (Custom Registers)',
    description: 'नोंदवही पाहणे व नवीन ओळ जोडणे',
    routes: ['/custom-registers'],
  },
];

export const DEFAULT_LIMITED_ENTRY_MODULES: LimitedEntryModule[] = [
  'dashboard',
  'members',
  'transactions',
  'expenses',
  'paddy',
  'dispatch',
  'custom_registers',
];

export const normalizeEmail = (email?: string | null): string =>
  (email || '').trim().toLowerCase();

export const isPrimaryAdminEmail = (email?: string | null): boolean =>
  normalizeEmail(email) === PRIMARY_ADMIN_EMAIL;

export const isLocalHostEnvironment = (isNativePlatform: boolean = false): boolean => {
  if (isNativePlatform) return false;
  if (typeof window === 'undefined' || !window.location) return false;
  const { hostname, protocol } = window.location;
  if (protocol === 'capacitor:' || protocol === 'file:') return false;
  return hostname === 'localhost' || hostname === '127.0.0.1';
};

export const sanitizeLimitedModules = (modules?: LimitedEntryModule[]): LimitedEntryModule[] => {
  if (!Array.isArray(modules) || modules.length === 0) {
    return [...DEFAULT_LIMITED_ENTRY_MODULES];
  }
  const validSet = new Set<LimitedEntryModule>(LIMITED_ENTRY_MODULE_META.map(m => m.id));
  const cleaned = Array.from(new Set(modules.filter(m => validSet.has(m))));
  return cleaned.length > 0 ? cleaned : [...DEFAULT_LIMITED_ENTRY_MODULES];
};

export const buildAccessFromRole = (params: {
  role: UserRole;
  email: string;
  displayName: string;
  photoUrl?: string;
  isLocalBypass: boolean;
  linkedMemberId?: string;
  linkedMemberNo?: string;
  linkedPaddyFarmerId?: string;
  allowedModules?: LimitedEntryModule[];
}): CurrentUserAccess => {
  const {
    role,
    email,
    displayName,
    photoUrl,
    isLocalBypass,
    linkedMemberId,
    linkedMemberNo,
    linkedPaddyFarmerId,
    allowedModules,
  } = params;

  if (role === 'admin') {
    return {
      role: 'admin',
      isAdmin: true,
      isLimitedEntry: false,
      isMemberView: false,
      isLocalBypass,
      email,
      displayName,
      photoUrl,
      allowedModules: [...DEFAULT_LIMITED_ENTRY_MODULES],
      canCreate: true,
      canEdit: true,
      canDelete: true,
      canManageSettings: true,
      canManageFinanceSensitive: true,
    };
  }

  if (role === 'limited_entry') {
    return {
      role: 'limited_entry',
      isAdmin: false,
      isLimitedEntry: true,
      isMemberView: false,
      isLocalBypass,
      email,
      displayName,
      photoUrl,
      allowedModules: sanitizeLimitedModules(allowedModules),
      canCreate: true,
      canEdit: false,
      canDelete: false,
      canManageSettings: false,
      canManageFinanceSensitive: false,
    };
  }

  return {
    role: 'member_view',
    isAdmin: false,
    isLimitedEntry: false,
    isMemberView: true,
    isLocalBypass,
    email,
    displayName,
    photoUrl,
    linkedMemberId,
    linkedMemberNo,
    linkedPaddyFarmerId,
    allowedModules: [],
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canManageSettings: false,
    canManageFinanceSensitive: false,
  };
};

export interface ResolveAccessResult {
  access: CurrentUserAccess | null;
  deniedEmail?: string;
  reason?: 'not_signed_in' | 'not_authorized' | 'inactive';
}

export const resolveUserAccess = (params: {
  signedInEmail?: string | null;
  signedInName?: string | null;
  signedInPhoto?: string | null;
  authorizedUsers?: AuthorizedUser[];
  isLocalBypass: boolean;
  devPreviewRole?: UserRole | 'logged_out' | null;
  devPreviewMemberId?: string;
  devPreviewMemberNo?: string;
}): ResolveAccessResult => {
  const {
    signedInEmail,
    signedInName,
    signedInPhoto,
    authorizedUsers = [],
    isLocalBypass,
    devPreviewRole,
    devPreviewMemberId,
    devPreviewMemberNo,
  } = params;

  const cleanEmail = normalizeEmail(signedInEmail);

  if (isLocalBypass) {
    if (devPreviewRole === 'logged_out') {
      return { access: null, reason: 'not_signed_in' };
    }
    if (devPreviewRole === 'limited_entry') {
      return {
        access: buildAccessFromRole({
          role: 'limited_entry',
          email: cleanEmail || 'localhost-preview@local',
          displayName: 'Local Preview (Limited Entry)',
          photoUrl: signedInPhoto || undefined,
          isLocalBypass: true,
          allowedModules: DEFAULT_LIMITED_ENTRY_MODULES,
        }),
      };
    }
    if (devPreviewRole === 'member_view') {
      return {
        access: buildAccessFromRole({
          role: 'member_view',
          email: cleanEmail || 'localhost-member@local',
          displayName: 'Local Preview (Self Member View)',
          photoUrl: signedInPhoto || undefined,
          isLocalBypass: true,
          linkedMemberId: devPreviewMemberId,
          linkedMemberNo: devPreviewMemberNo,
        }),
      };
    }
    return {
      access: buildAccessFromRole({
        role: 'admin',
        email: cleanEmail || PRIMARY_ADMIN_EMAIL,
        displayName: signedInName?.trim() || 'Localhost Admin',
        photoUrl: signedInPhoto || undefined,
        isLocalBypass: true,
      }),
    };
  }

  if (!cleanEmail) {
    return { access: null, reason: 'not_signed_in' };
  }

  if (isPrimaryAdminEmail(cleanEmail)) {
    return {
      access: buildAccessFromRole({
        role: 'admin',
        email: cleanEmail,
        displayName: signedInName?.trim() || 'प्रभारी सचिव / Admin',
        photoUrl: signedInPhoto || undefined,
        isLocalBypass: false,
      }),
    };
  }

  const matched = authorizedUsers.find(u => normalizeEmail(u.email) === cleanEmail);
  if (!matched) {
    return { access: null, deniedEmail: cleanEmail, reason: 'not_authorized' };
  }
  if (!matched.isActive) {
    return { access: null, deniedEmail: cleanEmail, reason: 'inactive' };
  }

  return {
    access: buildAccessFromRole({
      role: matched.role,
      email: cleanEmail,
      displayName: matched.displayName?.trim() || signedInName?.trim() || cleanEmail,
      photoUrl: signedInPhoto || undefined,
      isLocalBypass: false,
      linkedMemberId: matched.linkedMemberId,
      linkedMemberNo: matched.linkedMemberNo,
      linkedPaddyFarmerId: matched.linkedPaddyFarmerId,
      allowedModules: matched.allowedModules,
    }),
  };
};

export const canAccessRoute = (access: CurrentUserAccess | null, pathname: string): boolean => {
  if (!access) return false;
  if (access.isAdmin) return true;

  const cleanPath = pathname.split('?')[0] || '/';

  if (access.isMemberView) {
    return cleanPath === '/my-account' || cleanPath === '/loan-calculator';
  }

  // limited_entry
  const allowed = new Set(access.allowedModules);
  if (cleanPath === '/') return allowed.has('dashboard');
  if (cleanPath === '/members' || cleanPath.startsWith('/members/')) return allowed.has('members');
  if (cleanPath === '/transactions') return allowed.has('transactions');
  if (cleanPath === '/expenses') return allowed.has('expenses');
  if (
    cleanPath === '/paddy-purchase' ||
    cleanPath === '/paddy-farmers' ||
    cleanPath.startsWith('/paddy-farmer/')
  ) {
    return allowed.has('paddy');
  }
  if (cleanPath === '/dispatch' || cleanPath === '/inventory-entry') {
    return allowed.has('dispatch');
  }
  if (cleanPath === '/custom-registers') return allowed.has('custom_registers');
  if (cleanPath === '/loan-calculator') return true;

  return false;
};

export const getDefaultRouteForAccess = (access: CurrentUserAccess | null): string => {
  if (!access) return '/login';
  if (access.isAdmin) return '/';
  if (access.isMemberView) return '/my-account';

  const routeOrder: Array<{ mod: LimitedEntryModule; route: string }> = [
    { mod: 'dashboard', route: '/' },
    { mod: 'transactions', route: '/transactions' },
    { mod: 'paddy', route: '/paddy-farmers' },
    { mod: 'expenses', route: '/expenses' },
    { mod: 'members', route: '/members' },
    { mod: 'dispatch', route: '/dispatch' },
    { mod: 'custom_registers', route: '/custom-registers' },
  ];

  const found = routeOrder.find(item => access.allowedModules.includes(item.mod));
  return found ? found.route : '/loan-calculator';
};

export const filterMemberViewData = (params: {
  members: Member[];
  transactions: Transaction[];
  paddyFarmerProfiles: PaddyFarmerProfile[];
  paddyTokens: PaddyTokenRecord[];
  nclRecords: NclRecord[];
  linkedMemberId?: string;
  linkedMemberNo?: string;
  linkedPaddyFarmerId?: string;
}) => {
  const {
    members,
    transactions,
    paddyFarmerProfiles,
    paddyTokens,
    nclRecords,
    linkedMemberId,
    linkedMemberNo,
    linkedPaddyFarmerId,
  } = params;

  const cleanMemberId = (linkedMemberId || '').trim();
  const cleanMemberNo = (linkedMemberNo || '').trim().toLowerCase();
  const cleanPaddyId = (linkedPaddyFarmerId || '').trim().toLowerCase();

  const matchedMember =
    members.find(m => cleanMemberId && m.id === cleanMemberId) ||
    members.find(m => cleanMemberNo && (m.memberNo || '').trim().toLowerCase() === cleanMemberNo) ||
    members.find(m => cleanPaddyId && (m.paddyFarmerId || '').trim().toLowerCase() === cleanPaddyId) ||
    null;

  const targetMemberId = matchedMember?.id || cleanMemberId;
  const targetMemberNo = (matchedMember?.memberNo || cleanMemberNo).trim().toLowerCase();
  const targetPaddyIds = new Set(
    [
      cleanPaddyId,
      (matchedMember?.paddyFarmerId || '').trim().toLowerCase(),
      (matchedMember?.farmerId || '').trim().toLowerCase(),
    ].filter(Boolean)
  );

  const memberTransactions = targetMemberId
    ? transactions.filter(t => t.memberId === targetMemberId)
    : [];

  const matchesFarmerRecord = (rec: { memberId?: string; memberNo?: string; paddyFarmerId?: string }) => {
    if (targetMemberId && rec.memberId === targetMemberId) return true;
    if (targetMemberNo && (rec.memberNo || '').trim().toLowerCase() === targetMemberNo) return true;
    const pid = (rec.paddyFarmerId || '').trim().toLowerCase();
    return Boolean(pid && targetPaddyIds.has(pid));
  };

  const memberProfiles = paddyFarmerProfiles.filter(matchesFarmerRecord);
  memberProfiles.forEach(p => {
    const pid = (p.paddyFarmerId || '').trim().toLowerCase();
    if (pid) targetPaddyIds.add(pid);
  });

  const memberTokens = paddyTokens.filter(matchesFarmerRecord);
  const memberNclRecords = targetMemberId
    ? nclRecords.filter(r => r.memberId === targetMemberId)
    : [];

  return {
    member: matchedMember,
    members: matchedMember ? [matchedMember] : [],
    transactions: memberTransactions,
    paddyFarmerProfiles: memberProfiles,
    paddyTokens: memberTokens,
    nclRecords: memberNclRecords,
  };
};
