
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { format, getDay } from 'date-fns';
import { Handshake, Calendar, Users, FileText, Plus, Trash2, Save, X, Briefcase, UserPlus, UserMinus, CheckSquare, Square, Edit, AlertTriangle, ShieldCheck, Printer, Download, Banknote, MapPin, Crown, Award, Share2, FileSpreadsheet, Settings2, Check, BellRing, ClipboardList, Mail, Eye, Loader2, Clock, Copy, Sparkles, Image as ImageIcon } from 'lucide-react';
import SearchInput from '../components/SearchInput';
import FitPreviewBox from '../components/FitPreviewBox';
import StickyPageHeader from '../components/StickyPageHeader';
import InvitationCardSheet, {
  buildInvitationWhatsappText,
  INVITATION_CONTENT_PRESETS,
  INVITATION_THEMES,
  InvitationCardSheetProps,
  InvitationThemeId
} from '../components/InvitationCardSheet';
import { exportElementAsJpg, renderHighResCanvas } from '../utils/noticeExportUtils';
import { Meeting, Member, OfficialLetterRecord, OfficialLetterTable } from '../types';
import {
  computeOfficialLetterTableTotals,
  createEmptyLetterTable,
  createHundiSampleLetterTable,
  LETTER_TABLE_PRESETS,
  normalizeOfficialLetterTable,
  normalizeLetterDigits,
  renderDvotHtmlPreservingEmailsAndCodes,
  renderLetterBodyWithOptionalTableHtml,
  sanitizeTableForSave,
  toDvotMarathiHtml
} from '../utils/officialLetterTableUtils';
import { useDialog } from '../context/DialogContext';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { downloadBlob } from '../utils/downloadUtils';
import { loadDVOTFont } from '../utils/fontLoader';
import { Capacitor } from '@capacitor/core';

const MARATHI_DAYS = ['रविवार', 'सोमवार', 'मंगळवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const MARATHI_MONTHS = ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'];
const SOCIETY_FULL_NAME = "आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र. नं. १४२५";
const DEFAULT_LETTER_SUBTITLE_LEFT = "ता. अर्जुनी/मोर. जि. गोंदिया";
const DEFAULT_LETTER_EMAIL = "Email- secretaryilada1425@gmail.com";

const LETTER_RECIPIENT_PRESETS = [
  {
    label: 'महामंडळ (नवेगांव बांध)',
    text: 'मा. उपप्रादेशिक व्यवस्थापक साहेब,\nम. रा. सह. आदि. वि. महामंडळ मर्या. नाशिक\nउपप्रादेशिक कार्यालय, नवेगांव बांध.'
  },
  {
    label: 'GDCC बँक (गोंदिया / केशोरी)',
    text: 'मा. शाखा व्यवस्थापक / मुख्य कार्यकारी अधिकारी साहेब,\nदि गोंदिया डिस्ट्रिक्ट सेंट्रल को-ऑपरेटिव्ह बँक लि., गोंदिया\nशाखा - केशोरी.'
  },
  {
    label: 'सहा. निबंधक (अर्जुनी/मोर.)',
    text: 'मा. तालुका सहाय्यक निबंधक साहेब,\nसहकारी संस्था, अर्जुनी/मोर.\nजि. गोंदिया.'
  }
];

type NoticeSpacingPreset = 'ultra' | 'compact' | 'normal';

const NOTICE_SPACING_STYLES: Record<
  NoticeSpacingPreset,
  {
    label: string;
    cardPadding: string;
    sectionGapPx: number;
    headerPadBottomPx: number;
    bodyLineHeight: number;
    agendaHeadingGapPx: number;
    agendaLineHeight: number;
    agendaDenseLineHeight: number;
    agendaItemGapPx: number;
    agendaDenseItemGapPx: number;
    footerTopPadPx: number;
  }
> = {
  ultra: {
    label: 'अति-घट्ट',
    cardPadding: '5.5mm 7mm',
    sectionGapPx: 4,
    headerPadBottomPx: 4,
    bodyLineHeight: 1.28,
    agendaHeadingGapPx: 2,
    agendaLineHeight: 1.24,
    agendaDenseLineHeight: 1.2,
    agendaItemGapPx: 1,
    agendaDenseItemGapPx: 0.5,
    footerTopPadPx: 6
  },
  compact: {
    label: 'घट्ट (Compact)',
    cardPadding: '7.5mm 7mm',
    sectionGapPx: 6,
    headerPadBottomPx: 5,
    bodyLineHeight: 1.42,
    agendaHeadingGapPx: 4,
    agendaLineHeight: 1.38,
    agendaDenseLineHeight: 1.32,
    agendaItemGapPx: 2,
    agendaDenseItemGapPx: 1.5,
    footerTopPadPx: 10
  },
  normal: {
    label: 'सामान्य',
    cardPadding: '9mm 7mm',
    sectionGapPx: 10,
    headerPadBottomPx: 7,
    bodyLineHeight: 1.65,
    agendaHeadingGapPx: 7,
    agendaLineHeight: 1.58,
    agendaDenseLineHeight: 1.45,
    agendaItemGapPx: 4,
    agendaDenseItemGapPx: 2,
    footerTopPadPx: 16
  }
};

const Meetings = () => {
  const {
    meetings,
    addMeeting,
    updateMeeting,
    deleteMeeting,
    officialLetters,
    addOfficialLetter,
    updateOfficialLetter,
    deleteOfficialLetter,
    members,
    settings,
    updateSettings,
    updateMember
  } = useApp();
  const { showConfirm, showToast } = useDialog();
  const { chairmanId, viceChairmanIds } = settings;
  const currentViceChairmanIds = viceChairmanIds || [];

  // Tab State
  const [searchParams] = useSearchParams();
  const initialUrlTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<'records' | 'board' | 'allowance' | 'notice' | 'agm_notice' | 'invitation' | 'official_letter'>(
    initialUrlTab && ['records', 'board', 'allowance', 'notice', 'agm_notice', 'invitation', 'official_letter'].includes(initialUrlTab)
      ? (initialUrlTab as any)
      : 'records'
  );
  const loadedUrlLetterIdRef = useRef<string | null>(null);

  // Modal & Print State
  const [showModal, setShowModal] = useState(false);
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [printingMeeting, setPrintingMeeting] = useState<Meeting | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printProgress, setPrintProgress] = useState({ current: 0, total: 0 });

  // --- Invitation Card State ---
  const [inviteType, setInviteType] = useState<'15aug' | '26jan' | 'custom' | 'general_custom'>('15aug');
  const [inviteTheme, setInviteTheme] = useState<InvitationThemeId>('tricolor');
  const [inviteShowLogo, setInviteShowLogo] = useState<boolean>(true);
  const [invitePreviewRecipient, setInvitePreviewRecipient] = useState<string>('');
  const [isExportingInviteJpg, setIsExportingInviteJpg] = useState<boolean>(false);
  const invitationPreviewRef = useRef<HTMLDivElement>(null);
  const [inviteEdition, setInviteEdition] = useState('८०');
  const [inviteDate, setInviteDate] = useState(format(new Date(), 'yyyy-08-15'));
  const [inviteTime, setInviteTime] = useState('०८:१०');
  const [invitePeriod, setInvitePeriod] = useState('सकाळी');
  const [inviteChiefGuest, setInviteChiefGuest] = useState('');
  const [inviteGuestDesignation, setInviteGuestDesignation] = useState('अध्यक्ष');
  const [customEventName, setCustomEventName] = useState('महाराष्ट्र दिनानिमित्त');
  const [customInviteHeading, setCustomInviteHeading] = useState('✡ निमंत्रण पत्रिका ✡');
  const [customInviteShowFlags, setCustomInviteShowFlags] = useState(false);
  const [customInviteVenue, setCustomInviteVenue] = useState('संस्थेच्या कार्यालयात');
  const [customInviteBody, setCustomInviteBody] = useState(
    'आपणास सस्नेह कळविण्यात येते की, संस्थेच्या वतीने आयोजित विशेष कार्यक्रमास / सत्कार समारंभास आपली उपस्थिती प्रार्थनीय आहे.'
  );

  // --- Official Letter & Custom Notes Studio State ---
  const [editingLetterId, setEditingLetterId] = useState<string | null>(null);
  const [letterHeaderTitle, setLetterHeaderTitle] = useState(SOCIETY_FULL_NAME);
  const [letterSubtitleLeft, setLetterSubtitleLeft] = useState(DEFAULT_LETTER_SUBTITLE_LEFT);
  const [letterSubtitleRight, setLetterSubtitleRight] = useState(DEFAULT_LETTER_EMAIL);
  const [letterOutwardNo, setLetterOutwardNo] = useState('जा.क्र./आविकास ईळदा/गोदाम भाडे/ ७०५/२६');
  const [letterDate, setLetterDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [letterPlacePrefix, setLetterPlacePrefix] = useState('ईळदा');
  const [letterRecipientText, setLetterRecipientText] = useState(LETTER_RECIPIENT_PRESETS[0].text);
  const [letterSubject, setLetterSubject] = useState('गोदाम भाड्याचे पैसे मिळणेबाबत.');
  const [letterReferenceText, setLetterReferenceText] = useState('');
  const [letterSalutation, setLetterSalutation] = useState('महोदय,');
  const [letterBodyText, setLetterBodyText] = useState(
    'उपरोक्त विषयास अनुसरून सविनय विनंती करण्यात येते की, आमच्या संस्थेच्या गोदामात आधारभूत धान खरेदी योजनेअंतर्गत साठवणूक केलेल्या धानाच्या गोदाम भाड्याची रक्कम अद्याप प्रलंबित आहे.\n\nतरी कृपया गोदाम भाड्याचे देयक मंजूर करून संस्थेच्या बँक खात्यात त्वरित जमा करावे, ही नम्र विनंती.'
  );
  const [letterSignatoryRole, setLetterSignatoryRole] = useState<OfficialLetterRecord['signatoryRole']>('secretary');
  const [lastActiveSignatoryRole, setLastActiveSignatoryRole] = useState<'secretary' | 'chairman' | 'both' | 'custom'>('secretary');
  const [letterSignatoryName, setLetterSignatoryName] = useState('');
  const [letterCopyToList, setLetterCopyToList] = useState('');
  const [letterCategory, setLetterCategory] = useState<'official_letter' | 'custom_note'>('official_letter');
  const [letterFontSize, setLetterFontSize] = useState<number>(14);
  const [letterTable, setLetterTable] = useState<OfficialLetterTable>(() => createEmptyLetterTable(false));
  const [showLetterHeadConfig, setShowLetterHeadConfig] = useState(false);
  const [letterSearch, setLetterSearch] = useState('');
  const [showLetterPreviewMobile, setShowLetterPreviewMobile] = useState(true);

  // Meeting Form State
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [venue, setVenue] = useState('');
  const [type, setType] = useState<Meeting['type']>('Monthly');
  const [attendeesCount, setAttendeesCount] = useState(0);
  const [selectedAttendees, setSelectedAttendees] = useState<Set<string>>(new Set());
  const [resolutions, setResolutions] = useState('');

  // Board Management State
  const [boardSearch, setBoardSearch] = useState('');

  // Allowance State
  const [allowanceMeetingId, setAllowanceMeetingId] = useState<string>('');
  const [isEditingRates, setIsEditingRates] = useState(false);
  const [rates, setRates] = useState({
    travel: settings.allowanceSettings?.travelAllowance || 100,
    incidental: settings.allowanceSettings?.incidentalExpenses || 50,
    fee: settings.allowanceSettings?.meetingFee || 200
  });

  // --- Notice State ---
  const [noticeOutwardPrefix, setNoticeOutwardPrefix] = useState('६३७');
  const [noticeDate, setNoticeDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [noticeRecipientId, setNoticeRecipientId] = useState('');
  const [noticeMeetingType, setNoticeMeetingType] = useState('साधारण सभा');
  const [noticeMeetingDate, setNoticeMeetingDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [noticeMeetingDay, setNoticeMeetingDay] = useState('गुरुवार');
  const [noticeMeetingTime, setNoticeMeetingTime] = useState('०८:३०');
  const [noticeMeetingTimePeriod, setNoticeMeetingTimePeriod] = useState('सकाळी'); // New Period State
  const [noticeMeetingVenue, setNoticeMeetingVenue] = useState('संस्थेच्या कार्यालयात');
  const [noticeAgenda, setNoticeAgenda] = useState<string>(
    "मागील सभेचे इतिवृत्त वाचून कायम करणे.\nमाहे ऑक्टोबर २०२५ चा जमाखर्च वाचून मंजूर करणे.\nआधारभूत धान खरेदी करीता संस्थेला धान खरेदीस मंजुरी मिळणेबाबत.\nशासकिय परिपत्रकाचे वाचन करणे.\nमा. अध्यक्षाच्या परवानगीने वेळेवर येणाऱ्या विषयांवर चर्चा करणे."
  );
  const [noticeMainBody, setNoticeMainBody] = useState('या नोटीसाद्वारे आपणास कळविण्यात येते की, संस्थेच्या व्यवस्थापकीय संचालक मंडळाची [सभेचा प्रकार] दिनांक [तारीख] रोज [वार] ला [वेळ] वाजता [स्थळ] होईल तरी सभेला आपण वेळेवर उपस्थित राहावे ही विनंती.');
  const [noticeSpacing, setNoticeSpacing] = useState<NoticeSpacingPreset>('compact');

  // --- Annual General Meeting Notice (AGM Notice) State ---
  const [agmYear, setAgmYear] = useState('३५वी');
  const [agmOutwardNo, setAgmOutwardNo] = useState('622/2025');
  const [agmNoticeDate, setAgmNoticeDate] = useState('2025-08-21');
  const [agmMeetingYear, setAgmMeetingYear] = useState('2024-25');
  const [agmMeetingDate, setAgmMeetingDate] = useState('2025-09-23');
  const [agmMeetingTime, setAgmMeetingTime] = useState('12:00');
  const [agmMeetingPeriod, setAgmMeetingPeriod] = useState('दुपारी');
  const [agmVenue, setAgmVenue] = useState('संस्थेचे नविन गोडाऊन येथे');
  const [agmChairmanName, setAgmChairmanName] = useState('श्री. तानाजी शामराव ताराम');
  const [agmAgenda, setAgmAgenda] = useState<string>(
    "मागील वार्षिक साधारण सभेचे ( आमसभेचे ) प्रतिवृत्त वाचुन कायम करणे.\nसंस्थेचे सन 2024-25 या वर्षाचे वार्षिक पत्रक, जमा खर्च , नफा तोटा पत्रक , ताळेबंद पत्रक , व्यापारी पत्रके वाचुन मंजूर करणे.\nसंस्थेचे सन 2024-25 चे ऑडिट दोष दुरुस्ती अहवाल संचालक मंडळाने मंजूरी केलेले दोष दुरुस्ती अहवाल सहित स्वीकारणे.\nसंस्थेचे सन 2024-25 या वर्षाचे मंजूर अंदाज पत्रकाच्या कमी अधिक तरतुदीस मंजूरी देणे व सन 2025-26 च्या अंदाज पत्रकास शिफारस करणे.\nसंस्थेचे सन 2025-26 वर्षाकरीता लेखापरीक्षणासाठी लेखापरीक्षक नियुक्त करणे.\nउपविधी क्र. ५ मधील मर्यादेस राहुन पुढील वर्षाकरीता उभारावयाची बाहेरील कर्जाची मर्यादा ठरवणे.\nथकीत सभासदाला संस्थेच्या कामकाजात भाग घेता येणार नाही.\nथकीत सभासदाचे अवॉर्ड कार्यवाही करण्यास निर्णय घेणे. ( अवॉर्ड कारवाई करीता येणारा अतिरिक्त खर्च वसूल करणे)\nमा. अध्यक्षाच्या परवानगीने वेळेवर येणारे विषय।"
  );
  const [agmTips, setAgmTips] = useState<string>(
    "१) कोरम अभावी तहकूब झालेली सभा त्याच दिवशी, त्याच ठिकाणी विषय सुचीप्रमाणे अर्ध्या तासानंतर घेण्यात येईल. त्यास कोरमची आवश्यकता राहणार नाही.\n२) ज्या सभासदांना विषयाला अनुसरून काही प्रश्न विचारावयांचे असल्यास सभेच्या ३ दिवसा अगोदर संस्थेच्या कार्यालयीन वेळात लेखी अर्जाने कळवावे अन्यथा वेळेवर विचारलेल्या प्रश्नांचा विचार केला जाणार नाही.\n३) सभासदाशिवाय इतरांना सभेत भाग घेता येणार नाही.\n४) संस्थेचे वार्षिक हिसोबाचे पत्रके सन 2024-25 चे संस्थेच्या कार्यालयात कार्यालयीन वेळात नोटीस बोर्डवर पाहावयास मिळेल।"
  );
  const [agmManagerName, setAgmManagerName] = useState('श्री. सी. बी. बागडेरिया');
  const [agmViceChairmanName, setAgmViceChairmanName] = useState('श्री. सि. व्ही. रामटेके');
  const [agmChairmanSignName, setAgmChairmanSignName] = useState('श्री. टी. एस. ताराम');
  const [agmForwardList, setAgmForwardList] = useState<string>(
    "१) मा. तालुका सहायक निबंधक साहेब सहकारी संस्था अर्जुनी/मोर. यांचे माहिती करीता सादर।\n२) मा. उपप्रादेशिक व्यवस्थापक साहेब शाखा- नवेगाव/बांध यांचे माहिती करीता सादर।\n३) मा. शाखा व्यवस्थापक साहेब शाखा दि. गोंदिया डि. से. को. ऑप. बँक शाखा- केशोरी\n४) मा. उपलेखा परीक्षक साहेब सहकारी संस्था, अर्जुनी/मोर।"
  );

  // --- AGM Font Sizes ---
  const [agmBodyFontSize, setAgmBodyFontSize] = useState<number>(14.5);
  const [agmAgendaFontSize, setAgmAgendaFontSize] = useState<number>(13.0);
  const [agmTipsFontSize, setAgmTipsFontSize] = useState<number>(11.5);
  const [agmForwardFontSize, setAgmForwardFontSize] = useState<number>(12.5);

  const noticePrintRef = useRef<HTMLDivElement>(null);
  const agmNoticePrintRef = useRef<HTMLDivElement>(null);
  const allowanceRef = useRef<HTMLDivElement>(null);

  // Helper for Marathi Numbers (preserves 0 -> ०)
  const toMarathiNumber = (n: any) => {
    if (n === null || n === undefined || n === '') return '';
    const marathiDigits = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
    return n.toString().split('').map((digit: string) => {
      const idx = parseInt(digit, 10);
      return isNaN(idx) ? digit : marathiDigits[idx];
    }).join('');
  };

  // Helper to convert English Time to Marathi Display
  const formatTimeMarathi = (timeStr: string) => {
    if (!timeStr) return '';
    return toMarathiNumber(timeStr);
  };

  // Helper to normalize Marathi digits to English digits for form validation
  const normalizeMarathiDigits = (value: string) => {
    if (!value) return '';
    return value.replace(/[०-९]/g, d => "०१२३४५६७८९".indexOf(d).toString());
  };

  // Helper to get display designation
  const getDisplayDesignation = (m: Member) => {
    if (m.id === chairmanId) return 'अध्यक्ष';
    if (currentViceChairmanIds.includes(m.id)) return 'उपाध्यक्ष';
    return m.gender === 'Female' ? 'संचालिका' : 'संचालक';
  };

  // Derived Notice Outward No
  const noticeOutwardNo = useMemo(() => {
    const d = new Date(noticeDate);
    const year = !isNaN(d.getTime()) ? d.getFullYear() : new Date().getFullYear();
    return `${noticeOutwardPrefix}/${toMarathiNumber(year)}`;
  }, [noticeOutwardPrefix, noticeDate]);

  // Logic for Board Members
  const boardMemberIds = new Set(settings.boardMembers || []);

  const currentDirectors = useMemo<Member[]>(() => {
    const directors = members.filter(m => boardMemberIds.has(m.id));
    return directors.sort((a, b) => {
      if (a.id === chairmanId) return -1;
      if (b.id === chairmanId) return 1;
      const aIndex = currentViceChairmanIds.indexOf(a.id);
      const bIndex = currentViceChairmanIds.indexOf(b.id);
      if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
      if (aIndex !== -1) return -1;
      if (bIndex !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [members, settings.boardMembers, chairmanId, currentViceChairmanIds]);

  // Get selected recipient for notice preview
  const selectedRecipient = useMemo(() => {
    if (!noticeRecipientId && currentDirectors.length > 0) return currentDirectors[0];
    return currentDirectors.find(d => d.id === noticeRecipientId) || currentDirectors[0];
  }, [noticeRecipientId, currentDirectors]);

  // Set default recipient to first director (chairman)
  useEffect(() => {
    if (currentDirectors.length > 0 && !noticeRecipientId) {
      setNoticeRecipientId(currentDirectors[0].id);
    }
  }, [currentDirectors, noticeRecipientId]);

  const toggleDirectorStatus = (memberId: string) => {
    const currentIds = settings.boardMembers || [];
    let newIds;
    if (currentIds.includes(memberId)) {
      newIds = currentIds.filter(id => id !== memberId);
      if (memberId === chairmanId) updateSettings({ chairmanId: '' });
      if (currentViceChairmanIds.includes(memberId)) {
        updateSettings({ viceChairmanIds: currentViceChairmanIds.filter(id => id !== memberId) });
      }
    } else {
      newIds = [...currentIds, memberId];
    }
    updateSettings({ boardMembers: newIds });
  };

  const handleRoleUpdate = (role: 'chairman' | 'viceChairman1' | 'viceChairman2', id: string) => {
    if (role === 'chairman') {
      const filteredVices = currentViceChairmanIds.filter(vId => vId && vId !== id);
      updateSettings({
        chairmanId: id,
        ...(filteredVices.length !== currentViceChairmanIds.length ? { viceChairmanIds: filteredVices } : {}),
      });
    } else {
      const nextChairmanId = id && id === chairmanId ? '' : chairmanId;
      let vc1 = role === 'viceChairman1' ? id : (currentViceChairmanIds[0] || '');
      let vc2 = role === 'viceChairman2' ? id : (currentViceChairmanIds[1] || '');
      if (role === 'viceChairman1' && id && id === vc2) vc2 = '';
      if (role === 'viceChairman2' && id && id === vc1) vc1 = '';
      updateSettings({
        ...(nextChairmanId !== chairmanId ? { chairmanId: nextChairmanId } : {}),
        viceChairmanIds: [vc1, vc2].filter(Boolean),
      });
    }
  };

  // Allowance Calculation Logic
  const allowanceData = useMemo(() => {
    const meeting = meetings.find(m => m.id === allowanceMeetingId);
    if (!meeting || !meeting.attendees) return [];
    const rows = meeting.attendees.map(attendeeName => {
      const member = members.find(m => m.name === attendeeName);
      const role = member ? getDisplayDesignation(member) : 'संचालक';
      let sort = 3;
      if (role === 'अध्यक्ष') sort = 0;
      else if (role === 'उपाध्यक्ष') sort = 1;

      return {
        name: attendeeName,
        designation: role,
        sortOrder: sort,
        village: member?.village || '-',
        venue: meeting.venue || 'संस्थेच्या कार्यालयात',
        days: 1,
        travel: rates.travel,
        incidental: rates.incidental,
        fee: rates.fee,
        total: rates.travel + rates.incidental + rates.fee
      };
    });
    return rows.sort((a, b) => a.sortOrder - b.sortOrder);
  }, [allowanceMeetingId, meetings, members, rates, chairmanId, currentViceChairmanIds]);

  const allowanceTotal = allowanceData.reduce((sum, item) => sum + item.total, 0);

  useEffect(() => {
    if (chairmanId && !noticeRecipientId) {
      setNoticeRecipientId(chairmanId);
    }
  }, [chairmanId, activeTab]);

  const parseLocalIsoDate = (dateStr: string): Date | null => {
    const parts = String(dateStr || '').split('-');
    if (parts.length === 3) {
      const y = Number(parts[0]);
      const m = Number(parts[1]);
      const d = Number(parts[2]);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        const dt = new Date(y, m - 1, d);
        if (!isNaN(dt.getTime())) return dt;
      }
    }
    const fallback = new Date(dateStr);
    return isNaN(fallback.getTime()) ? null : fallback;
  };

  useEffect(() => {
    if (noticeMeetingDate) {
      const dateObj = parseLocalIsoDate(noticeMeetingDate);
      if (dateObj) {
        const dayIndex = getDay(dateObj);
        setNoticeMeetingDay(MARATHI_DAYS[dayIndex]);
      }
    }
  }, [noticeMeetingDate]);

  useEffect(() => {
    const chairman = members.find(m => m.id === settings.chairmanId);
    if (chairman && !inviteChiefGuest) {
      setInviteChiefGuest(chairman.name);
    }
  }, [members, settings.chairmanId, inviteChiefGuest]);

  useEffect(() => {
    if (inviteDate) {
      const dateObj = new Date(inviteDate);
      if (!isNaN(dateObj.getTime())) {
        const year = dateObj.getFullYear();
        if (inviteType === '15aug') {
          setInviteEdition(toMarathiNumber(year - 1946));
        } else if (inviteType === '26jan') {
          setInviteEdition(toMarathiNumber(year - 1949));
        }
      }
    }
  }, [inviteDate, inviteType]);

  useEffect(() => {
    if (settings.allowanceSettings) {
      setRates({
        travel: settings.allowanceSettings.travelAllowance,
        incidental: settings.allowanceSettings.incidentalExpenses,
        fee: settings.allowanceSettings.meetingFee
      });
    }
  }, [settings.allowanceSettings]);

  const formatDateMarathi = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${toMarathiNumber(parts[2])}/${toMarathiNumber(parts[1])}/${toMarathiNumber(parts[0])}`;
  };

  const getProcessedNoticeBody = () => {
    const timeDisplay = `${noticeMeetingTimePeriod} ${formatTimeMarathi(noticeMeetingTime)}`;
    const underlineWrap = (html: string) =>
      `<u style="text-decoration-thickness: 1.5px; text-underline-offset: 3px;"><b>${html}</b></u>`;

    return renderDvotHtmlPreservingEmailsAndCodes(noticeMainBody)
      .replace('[सभेचा प्रकार]', underlineWrap(renderDvotHtmlPreservingEmailsAndCodes(noticeMeetingType)))
      .replace('[तारीख]', underlineWrap(toDvotMarathiHtml(formatDateMarathi(noticeMeetingDate))))
      .replace('[वार]', underlineWrap(toDvotMarathiHtml(noticeMeetingDay)))
      .replace('[वेळ]', underlineWrap(renderDvotHtmlPreservingEmailsAndCodes(timeDisplay)))
      .replace('[स्थळ]', underlineWrap(renderDvotHtmlPreservingEmailsAndCodes(noticeMeetingVenue)));
  };

  const agendaItems = useMemo(() => {
    return noticeAgenda.split('\n').filter(line => line.trim() !== '');
  }, [noticeAgenda]);

  // Signature Page Template (DVOT SurekhMR uses ASCII digits for Marathi ०-९ numerals)
  const renderSignaturePageTemplate = () => {
    const el = document.createElement('div');
    el.style.width = '210mm';
    el.style.height = '297mm';
    el.style.padding = '10mm 11mm';
    el.style.boxSizing = 'border-box';
    el.style.fontFamily = "'DVOT SurekhMR', serif";
    el.style.backgroundColor = '#ffffff';
    el.style.color = '#000000';
    el.style.display = 'flex';
    el.style.flexDirection = 'column';

    // Sort directors for signature page: Chairman, Vice-chairmen, Male directors, Female directors (संचालिका at bottom)
    const sortedDirectors = [...currentDirectors].sort((a, b) => {
      // Chairman first
      if (a.id === chairmanId) return -1;
      if (b.id === chairmanId) return 1;

      // Vice-chairmen next
      const aIndex = currentViceChairmanIds.indexOf(a.id);
      const bIndex = currentViceChairmanIds.indexOf(b.id);
      if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
      if (aIndex !== -1) return -1;
      if (bIndex !== -1) return 1;

      // Female directors (संचालिका) at the bottom
      if (a.gender === 'Female' && b.gender !== 'Female') return 1;
      if (a.gender !== 'Female' && b.gender === 'Female') return -1;

      // Otherwise sort by name
      return a.name.localeCompare(b.name);
    });

    // Generous signature box height scaled by director count so all rows + footer fit cleanly on A4 Portrait
    const directorCount = sortedDirectors.length;
    let tableFontSize = '13.5px';
    let headerFontSize = '14px';
    let cellPadding = '5px 7px';
    let sigHeight = '54px';

    if (directorCount <= 10) {
      tableFontSize = '13.5px';
      headerFontSize = '14px';
      cellPadding = '5px 7px';
      sigHeight = '54px';
    } else if (directorCount <= 13) {
      tableFontSize = '12.5px';
      headerFontSize = '13.5px';
      cellPadding = '4px 6px';
      sigHeight = '44px';
    } else if (directorCount <= 16) {
      tableFontSize = '12px';
      headerFontSize = '13px';
      cellPadding = '4px 6px';
      sigHeight = '36px';
    } else if (directorCount <= 19) {
      tableFontSize = '11px';
      headerFontSize = '12px';
      cellPadding = '3px 5px';
      sigHeight = '30px';
    } else {
      tableFontSize = '10.5px';
      headerFontSize = '11.5px';
      cellPadding = '3px 5px';
      sigHeight = '24px';
    }

    const dvotSocietyName = toDvotMarathiHtml(SOCIETY_FULL_NAME);

    const tableRows = sortedDirectors.map((d, i) => `
        <tr style="height: ${sigHeight};">
            <td style="border: 1.5px solid #000000; padding: ${cellPadding}; text-align: center; font-weight: bold; color: #000000;">${i + 1}</td>
            <td style="border: 1.5px solid #000000; padding: ${cellPadding}; text-align: left; font-weight: bold; white-space: nowrap; color: #000000;">${d.gender === 'Female' ? 'श्रीमती.' : 'श्री.'} ${renderDvotHtmlPreservingEmailsAndCodes(d.name)}</td>
            <td style="border: 1.5px solid #000000; padding: ${cellPadding}; text-align: center; font-weight: bold; color: #000000;">${renderDvotHtmlPreservingEmailsAndCodes(d.village)}</td>
            <td style="border: 1.5px solid #000000; padding: ${cellPadding}; text-align: center; font-weight: bold; color: #000000;">${getDisplayDesignation(d)}</td>
            <td style="border: 1.5px solid #000000; padding: ${cellPadding}; height: ${sigHeight}; text-align: center;"></td>
        </tr>
      `).join('');

    el.innerHTML = `
        <div style="text-align: center; border-bottom: 2px solid #000000; margin-bottom: 6px; padding-bottom: 4px; color: #000000;">
            <h1 style="margin: 0; font-size: 16px; font-weight: bold; white-space: nowrap; color: #000000;">${dvotSocietyName}</h1>
            <p style="margin: 2px 0; font-size: ${headerFontSize}; font-weight: bold; color: #000000;">नोटीस मिळाल्याची स्वाक्षरी यादी (पावती रजिस्टर)</p>
        </div>
        
        <div style="margin-bottom: 6px; font-size: ${headerFontSize}; display: flex; justify-content: space-between; font-weight: bold; background: #e5e7eb; padding: 5px 6px; border-radius: 5px; border: 1.5px solid #000000; color: #000000;">
            <span style="text-align: center; flex: 1;">सभेचा प्रकार: ${renderDvotHtmlPreservingEmailsAndCodes(noticeMeetingType)}</span>
            <span style="text-align: center; flex: 1;">तारीख: ${toDvotMarathiHtml(formatDateMarathi(noticeMeetingDate))}</span>
            <span style="text-align: center; flex: 1;">वेळ: ${renderDvotHtmlPreservingEmailsAndCodes(`${noticeMeetingTimePeriod} ${formatTimeMarathi(noticeMeetingTime)}`)}</span>
            <span style="text-align: center; flex: 1;">वार: ${toDvotMarathiHtml(noticeMeetingDay)}</span>
        </div>

        <p style="margin-bottom: 6px; font-size: ${headerFontSize}; font-weight: bold; text-indent: 30px; line-height: 1.38; text-align: justify; color: #000000;">
            संस्थेच्या संचालक मंडळाची वरील दिवशी व वेळी आयोजित केलेल्या सभेची नोटीस आम्हाला खालीलप्रमाणे प्रत्यक्ष वेळेत व स्वरूपात मिळाली असून आम्ही सभेला उपस्थित राहण्याचे मान्य करीत आहोत.
        </p>

        <table style="width: 100%; border-collapse: collapse; font-size: ${tableFontSize}; color: #000000;">
            <thead>
                <tr style="background-color: #e5e7eb; color: #000000;">
                    <th style="border: 1.5px solid #000000; padding: 7px 4px; width: 36px; text-align: center; font-weight: bold;">अ.क्र.</th>
                    <th style="border: 1.5px solid #000000; padding: 7px 8px; text-align: left; font-weight: bold;">संचालकाचे नाव</th>
                    <th style="border: 1.5px solid #000000; padding: 7px 6px; width: 82px; text-align: center; font-weight: bold;">गाव</th>
                    <th style="border: 1.5px solid #000000; padding: 7px 6px; width: 80px; text-align: center; font-weight: bold;">पद</th>
                    <th style="border: 1.5px solid #000000; padding: 7px 8px; width: 274px; text-align: center; font-weight: bold;">स्वाक्षरी</th>
                </tr>
            </thead>
            <tbody>
                ${tableRows}
            </tbody>
        </table>

        <div style="margin-top: auto; padding-top: 14px; display: flex; justify-content: space-between; text-align: center; font-weight: bold; color: #000000;">
            <div style="width: 40%;">
                <p style="margin: 0; font-size: 14px;">सचिव</p>
                <p style="margin: 22px 0 0 0;">_________________</p>
                <p style="font-size: 10px; margin: 4px 0 0 0;">${dvotSocietyName}</p>
            </div>
            <div style="width: 40%;">
                <p style="margin: 0; font-size: 14px;">अध्यक्ष</p>
                <p style="margin: 22px 0 0 0;">_________________</p>
                <p style="font-size: 10px; margin: 4px 0 0 0;">${dvotSocietyName}</p>
            </div>
        </div>
      `;
    return el;
  };

  const handlePrintAllNotices = async () => {
    if (currentDirectors.length === 0) {
      showToast("कृपया प्रथम 'Directors' टॅबमध्ये जाऊन संचालक निवडा.", 'warning', 'संचालक निवड आवश्यक');
      return;
    }

    setIsPrinting(true);
    try {
      const pdf = new jsPDF('l', 'mm', 'a4');

      // Load and embed DVOT SurekhMR font
      try {
        await loadDVOTFont(pdf);
        pdf.setFont('DVOT SurekhMR', 'normal');
      } catch (fontError) {
        console.warn('Could not load custom font, using default:', fontError);
      }

      const directors = [...currentDirectors];
      const totalPages = Math.ceil(directors.length / 2) + 1; // +1 for signature page

      setPrintProgress({ current: 0, total: totalPages });

      const printContainer = document.createElement('div');
      printContainer.style.position = 'fixed';
      printContainer.style.top = '-10000px';
      printContainer.style.left = '-10000px';
      document.body.appendChild(printContainer);

      // Process notices in pairs (2 per page)
      for (let i = 0; i < directors.length; i += 2) {
        const container = document.createElement('div');
        container.style.width = '297mm';
        container.style.height = '210mm';
        container.style.display = 'flex';
        container.style.backgroundColor = 'white';
        container.style.padding = '5mm';
        container.style.gap = '5mm';

        const n1 = renderSingleNoticeTemplate(directors[i], true);
        container.appendChild(n1);

        if (directors[i + 1]) {
          const n2 = renderSingleNoticeTemplate(directors[i + 1], true);
          container.appendChild(n2);
        }

        printContainer.appendChild(container);

        // Update progress
        const currentPage = Math.floor(i / 2) + 1;
        setPrintProgress({ current: currentPage, total: totalPages });

        // Add small delay to prevent memory overflow on Android
        if (Capacitor.isNativePlatform() && i > 0) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }

        const canvas = await renderHighResCanvas(container, {
        scale: Capacitor.isNativePlatform() ? 1.5 : 2.5,
        preserveDimensions: true
      });
        printContainer.removeChild(container);

        if (i > 0) pdf.addPage();
        // Use high-quality JPEG so borders and dark Marathi strokes remain crisp in print
        const imgData = canvas.toDataURL('image/jpeg', 0.92);
        pdf.addImage(imgData, 'JPEG', 0, 0, 297, 210);
      }

      // Add signature page in A4 Portrait (addPage signature: addPage(format, orientation))
      pdf.addPage('a4', 'portrait');
      setPrintProgress({ current: totalPages, total: totalPages });

      const sigPageEl = renderSignaturePageTemplate();
      printContainer.appendChild(sigPageEl);

      if (Capacitor.isNativePlatform()) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      const sigCanvas = await renderHighResCanvas(sigPageEl, {
        scale: Capacitor.isNativePlatform() ? 1.5 : 2.5,
        preserveDimensions: true
      });
      printContainer.removeChild(sigPageEl);

      // High quality JPEG for crisp signature register text & borders
      const sigImgData = sigCanvas.toDataURL('image/jpeg', 0.92);
      pdf.addImage(sigImgData, 'JPEG', 0, 0, 210, 297);

      document.body.removeChild(printContainer);
      const itemBlob = pdf.output('blob');
      await downloadBlob(itemBlob, `Meeting_Notices_Packet_${format(new Date(noticeMeetingDate), 'dd_MM_yyyy')}.pdf`);

    } catch (e) {
      console.error('Print all notices error:', e);
      showToast("प्रिंट प्रक्रिया अयशस्वी झाली. कृपया पुन्हा प्रयत्न करा.", 'error', 'प्रिंट त्रुटी');
    } finally {
      setIsPrinting(false);
      setPrintProgress({ current: 0, total: 0 });
    }
  };

  const renderSingleAgmNoticeTemplate = (recipientName: string = '', isForPdf = false) => {
    const el = document.createElement('div');
    el.className = "flex flex-col text-black bg-white";
    el.style.width = '210mm';
    el.style.height = '297mm';
    el.style.padding = '8mm 12mm 6mm 12mm';
    el.style.border = '2px solid #000';
    el.style.fontFamily = "'DVOT SurekhMR', serif";
    el.style.boxSizing = 'border-box';

    el.style.fontSize = `${agmBodyFontSize}px`;
    el.style.lineHeight = '1.45';

    const formattedNoticeDate = agmNoticeDate.split('-').reverse().join('/');
    const formattedMeetingDate = agmMeetingDate.split('-').reverse().join('/');
    const day = getInviteDay(agmMeetingDate);

    // Format list items
    const agendaLines = agmAgenda.split('\n').filter(l => l.trim() !== '');
    const tipLines = agmTips.split('\n').filter(l => l.trim() !== '');
    const forwardLines = agmForwardList.split('\n').filter(l => l.trim() !== '');

    const agendaHtml = agendaLines.map((line, idx) => {
      const cleanLine = line.replace(/^\d+[\s\.\)-]+/, '').trim();
      return `<li style="margin-bottom: 3px; text-align: justify; text-indent: -18px; padding-left: 18px;">${toMarathiNumber(idx + 1)}) ${cleanLine}</li>`;
    }).join('');

    const tipsHtml = tipLines.map((line) => {
      return `<li style="margin-bottom: 2px; text-align: justify;">${line}</li>`;
    }).join('');

    const forwardHtml = forwardLines.map((line) => {
      return `<li style="margin-bottom: 1px; text-align: justify;">${line}</li>`;
    }).join('');

    const sigBlockHtml = `
      <div style="display: flex; justify-content: space-between; text-align: center; font-weight: bold; font-size: ${agmBodyFontSize - 1}px; margin-top: 10px; margin-bottom: 4px;">
        <div style="width: 33%;">
          <p style="margin: 0; font-size: ${agmBodyFontSize}px; white-space: nowrap;">${agmManagerName}</p>
          <p style="margin: 2px 0 0 0; font-size: ${agmBodyFontSize - 2}px; font-weight: normal;">प्रभारी व्यवस्थापक</p>
        </div>
        <div style="width: 33%;">
          <p style="margin: 0; font-size: ${agmBodyFontSize}px; white-space: nowrap;">${agmViceChairmanName}</p>
          <p style="margin: 2px 0 0 0; font-size: ${agmBodyFontSize - 2}px; font-weight: normal;">उपाध्यक्ष</p>
        </div>
        <div style="width: 33%;">
          <p style="margin: 0; font-size: ${agmBodyFontSize}px; white-space: nowrap;">${agmChairmanSignName}</p>
          <p style="margin: 2px 0 0 0; font-size: ${agmBodyFontSize - 2}px; font-weight: normal;">अध्यक्ष</p>
        </div>
      </div>
      <p style="text-align: center; font-weight: bold; margin: 3px 0 6px 0; font-size: ${agmBodyFontSize - 1.5}px; letter-spacing: 0.5px;">
        आदिवासी विविध कार्य. सह. संस्था मर्या. ईळदा र. नं.१४२५
      </p>
    `;

    el.innerHTML = `
      <!-- Header -->
      <div style="text-align: center; position: relative;">
        <p style="margin: 0; font-size: ${agmBodyFontSize - 2.5}px; font-weight: bold; letter-spacing: 0.5px;">* बिना सहकार नाही उध्दार *</p>
        <h1 style="margin: 2px 0 0 0; font-size: ${agmBodyFontSize + 4.5}px; font-weight: bold; color: #000; letter-spacing: 0.5px;">
          आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र.नं.१४२५
        </h1>
        <p style="margin: 0; font-size: ${agmBodyFontSize - 1}px; font-weight: bold;">ता.अर्जुनी/मोर. जि. गोंदिया</p>
        <div style="border-bottom: 1.5px solid #000; margin-top: 4px; margin-bottom: 2px;"></div>
      </div>

      <!-- Year and Outward Row -->
      <div style="display: flex; justify-content: space-between; font-weight: bold; font-size: ${agmBodyFontSize - 1}px; margin-top: 2px; padding: 0 4px;">
        <div style="width: 25%;">
          <span>वर्ष ${agmYear},</span>
        </div>
        <div style="width: 50%; text-align: center;">
          <h2 style="margin: 0; font-size: ${agmBodyFontSize + 5.5}px; font-weight: bold; text-decoration: underline; letter-spacing: 0.5px; white-space: nowrap;">
            वार्षिक सर्वसाधारण सभेची नोटीस
          </h2>
        </div>
        <div style="width: 25%; text-align: right;">
          <span>दिनांक: ${toMarathiNumber(formattedNoticeDate)}</span>
        </div>
      </div>

      <!-- Subtitle and Outward Row -->
      <div style="display: flex; justify-content: space-between; font-weight: bold; font-size: ${agmBodyFontSize - 1}px; margin-top: 2px; margin-bottom: 6px; padding: 0 4px;">
        <div style="font-size: ${agmBodyFontSize - 1}px; width: 33%;">
          जावक क्र. ${toMarathiNumber(agmOutwardNo)}
        </div>
        <div style="font-size: ${agmBodyFontSize - 1}px; font-style: italic; width: 34%; text-align: center;">
          ( संस्थेच्या सभासदाकरिता )
        </div>
        <div style="width: 33%;"></div>
      </div>

      <!-- Recipient Address Line (Single Line, No Wrap) -->
      <div style="font-size: ${agmBodyFontSize + 0.5}px; font-weight: bold; margin-bottom: 6px; padding-bottom: 4px; display: flex; align-items: baseline; gap: 4px;">
        <span style="white-space: nowrap;">प्रति, सभासद श्री / श्रीमती :</span>
        <span style="border-bottom: 1px dashed #000; flex: 1; min-width: 150px; display: inline-block;">
          ${recipientName || '&nbsp;'}
        </span>
        <span style="white-space: nowrap; margin-left: 10px;">राहणार :</span>
        <span style="border-bottom: 1px dashed #000; width: 110px; display: inline-block;">&nbsp;</span>
      </div>

      <!-- Salutation and Body -->
      <div style="margin-bottom: 6px;">
        <p style="margin: 0; font-weight: bold; font-size: ${agmBodyFontSize}px;">महोदय,</p>
        <p style="text-indent: 40px; margin: 2px 0 0 0; text-align: justify; font-weight: 500; font-size: ${agmBodyFontSize}px; line-height: 1.45;">
          आपणास सदर नोटीसाद्वारे सुचित करण्यात येते की, आदिवासी विविध कार्यकारी सह. संस्था मर्या. ईळदा र. नं. १४२५ या संस्थेची सन ${toMarathiNumber(agmMeetingYear)} ची <strong>“वार्षिक आमसभा”</strong> ( सर्वसाधारण सभा ) दि. <strong>${toMarathiNumber(formattedMeetingDate)}</strong> रोज <strong>${day}</strong> ${agmMeetingPeriod} ठीक <strong>${toMarathiNumber(agmMeetingTime)}</strong> वाजता <strong>${agmVenue}</strong> घेण्याचे ठरवले आहे. तरी संस्थेचे सर्व सभासदांनी सभेला हजर राहुन खालील विषय सुची प्रमाणे सभेचे कामकाज चालविण्यास मदत करावे. सभेचे अध्यक्ष मा. श्री. <strong>${agmChairmanName}</strong> यांच्या अध्यक्षते खाली सभा पार पडेल.
        </p>
      </div>

      <!-- Agenda Title -->
      <p style="text-align: center; font-weight: bold; margin: 4px 0; font-size: ${agmBodyFontSize + 0.5}px; text-decoration: underline;">
        -: सभेपुढील विषय :-
      </p>

      <!-- Agenda List -->
      <ul style="list-style-type: none; padding-left: 0; margin: 0 0 4px 0; font-size: ${agmAgendaFontSize}px; line-height: 1.4;">
        ${agendaHtml}
      </ul>

      <!-- Tips Title & List -->
      <div style="border: 1.5px solid #000; background-color: #f1f5f9; padding: 6px 10px; margin-top: 6px; border-radius: 4px; font-size: ${agmTipsFontSize}px; line-height: 1.35;">
        <span style="font-weight: bold; text-decoration: underline; display: block; margin-bottom: 3px;">टिप:-</span>
        <ul style="list-style-type: none; padding-left: 0; margin: 0;">
          ${tipsHtml}
        </ul>
      </div>

      <!-- First Signature Block -->
      ${sigBlockHtml}

      <!-- Separator for Dispatch Copy Removed -->
      <div style="margin-top: 5px; margin-bottom: 5px;"></div>

      <!-- Forward / Copy Section -->
      <div style="font-size: ${agmForwardFontSize}px; line-height: 1.4; margin-bottom: 4px;">
        <span style="font-weight: bold; text-decoration: underline; display: block; margin-bottom: 3px;">प्रतिलीपी सादर :-</span>
        <ul style="list-style-type: none; padding-left: 0; margin: 0;">
          ${forwardHtml}
        </ul>
      </div>

      <!-- Bottom Signature Block (Repeated) -->
      <div style="margin-top: auto;">
        ${sigBlockHtml}
      </div>
    `;

    return el;
  };

  const handlePrintAgmNotice = async () => {
    setIsPrinting(true);
    try {
      const pdf = new jsPDF('p', 'mm', 'a4');

      // Load custom font
      try {
        await loadDVOTFont(pdf);
        pdf.setFont('DVOT SurekhMR', 'normal');
      } catch (fontError) {
        console.warn('Could not load custom font, using default:', fontError);
      }

      const totalPages = 1;
      setPrintProgress({ current: 1, total: totalPages });

      const printContainer = document.createElement('div');
      printContainer.style.position = 'fixed';
      printContainer.style.top = '-10000px';
      printContainer.style.left = '-10000px';
      document.body.appendChild(printContainer);

      // Render general blank notice
      const container = renderSingleAgmNoticeTemplate('', true);
      printContainer.appendChild(container);

      const canvas = await renderHighResCanvas(container, {
        scale: Capacitor.isNativePlatform() ? 1.5 : 2,
        preserveDimensions: true
      });
      printContainer.removeChild(container);
      document.body.removeChild(printContainer);

      const imgData = canvas.toDataURL('image/jpeg', 0.7);
      pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);

      const itemBlob = pdf.output('blob');
      await downloadBlob(itemBlob, `AGM_Meeting_Notice_${format(new Date(agmMeetingDate), 'dd_MM_yyyy')}.pdf`);

    } catch (e) {
      console.error('Print AGM notice error:', e);
      showToast("प्रिंट प्रक्रिया अयशस्वी झाली. कृपया पुन्हा प्रयत्न करा.", 'error', 'प्रिंट त्रुटी');
    } finally {
      setIsPrinting(false);
      setPrintProgress({ current: 0, total: 0 });
    }
  };

  const getInviteDay = (dateStr: string) => {
    try {
      const dateObj = parseLocalIsoDate(dateStr);
      if (!dateObj) return '';
      return MARATHI_DAYS[getDay(dateObj)];
    } catch (e) {
      return '';
    }
  };

  const buildInvitationCardProps = (recipientName: string): InvitationCardSheetProps => {
    const marathiDate = inviteDate.split('-').reverse().join('.');
    const day = getInviteDay(inviteDate);
    const isGeneralCustom = inviteType === 'general_custom';
    const eventName =
      inviteType === '15aug'
        ? `${inviteEdition} व्या स्वातंत्र्य दिनानिमित्त`
        : inviteType === '26jan'
        ? `${inviteEdition} व्या प्रजासत्ताक दिनानिमित्त`
        : customEventName || 'राष्ट्रीय दिनानिमित्त';

    return {
      theme: inviteTheme,
      societyName: SOCIETY_FULL_NAME,
      heading: isGeneralCustom ? customInviteHeading || '✡ निमंत्रण पत्रिका ✡' : '✡ निमंत्रण पत्रिका ✡',
      recipientName,
      isGeneralCustom,
      formattedDate: marathiDate,
      day,
      period: invitePeriod,
      time: inviteTime,
      eventName,
      chiefGuest: inviteChiefGuest,
      guestDesignation: inviteGuestDesignation,
      customBody: customInviteBody,
      customVenue: customInviteVenue,
      showFlags: !isGeneralCustom || customInviteShowFlags,
      showSocietyLogo: inviteShowLogo
    };
  };

  const handleApplyInvitationPreset = (presetId: string) => {
    const preset = INVITATION_CONTENT_PRESETS.find(p => p.id === presetId);
    if (!preset) return;
    setInviteType(preset.inviteType);
    setInviteTheme(preset.recommendedTheme);
    setCustomInviteHeading(preset.heading);
    setCustomInviteShowFlags(preset.showFlags);
    setInviteShowLogo(preset.showLogo);
    if (preset.venue !== undefined) setCustomInviteVenue(preset.venue);
    if (preset.body !== undefined) setCustomInviteBody(preset.body);
    if (preset.customEventName !== undefined) setCustomEventName(preset.customEventName);
    showToast(`"${preset.label}" निमंत्रण टेंपलेट लोड केले!`, 'info');
  };

  const handleExportInvitationJpg = async (whatsappShare: boolean) => {
    if (!invitationPreviewRef.current || isExportingInviteJpg) return;
    setIsExportingInviteJpg(true);
    try {
      const cardProps = buildInvitationCardProps(invitePreviewRecipient);
      const slugBase =
        inviteType === '15aug'
          ? 'Independence_Day_Invitation'
          : inviteType === '26jan'
          ? 'Republic_Day_Invitation'
          : 'Society_Invitation_Card';
      const recipientSlug = invitePreviewRecipient.trim()
        ? `_${invitePreviewRecipient.trim().replace(/[^\w\u0900-\u097f-]+/g, '_').slice(0, 24)}`
        : '';
      const res = await exportElementAsJpg(invitationPreviewRef.current, `${slugBase}${recipientSlug}`, {
        whatsappShare,
        shareTitle: cardProps.heading,
        shareText: buildInvitationWhatsappText(cardProps)
      });
      if (res.success) {
        showToast(
          whatsappShare
            ? 'निमंत्रण पत्रिका JPG शेअर करण्यासाठी तयार आहे!'
            : 'निमंत्रण पत्रिका JPG डाउनलोड झाली!',
          'success'
        );
      } else {
        showToast('JPG तयार करताना अडचण आली.', 'error');
      }
    } finally {
      setIsExportingInviteJpg(false);
    }
  };

  const handlePrintInvitation = async (printType: 'directors' | 'blank') => {
    setIsPrinting(true);
    const printContainer = document.createElement('div');
    printContainer.style.position = 'fixed';
    printContainer.style.top = '-12000px';
    printContainer.style.left = '0px';
    document.body.appendChild(printContainer);
    const root = createRoot(printContainer);

    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const recipients =
        printType === 'directors'
          ? currentDirectors.map(d => d.name)
          : ['________________________________________'];

      const totalPages = Math.ceil(recipients.length / 2);
      setPrintProgress({ current: 0, total: totalPages });

      for (let i = 0; i < recipients.length; i += 2) {
        const firstProps = buildInvitationCardProps(recipients[i]);
        const secondProps = buildInvitationCardProps(
          recipients[i + 1] || '________________________________________'
        );

        flushSync(() => {
          root.render(
            <div
              style={{
                width: '210mm',
                height: '297mm',
                display: 'flex',
                flexDirection: 'column',
                backgroundColor: '#ffffff',
                padding: '15mm 10mm',
                gap: '22mm',
                alignItems: 'center',
                justifyContent: 'flex-start',
                boxSizing: 'border-box'
              }}
            >
              <InvitationCardSheet {...firstProps} />
              <InvitationCardSheet {...secondProps} />
            </div>
          );
        });

        const pageEl = printContainer.firstElementChild as HTMLElement;
        const currentPage = Math.floor(i / 2) + 1;
        setPrintProgress({ current: currentPage, total: totalPages });

        if (Capacitor.isNativePlatform() && i > 0) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }

        const canvas = await renderHighResCanvas(pageEl, {
          scale: Capacitor.isNativePlatform() ? 1.5 : 2,
          preserveDimensions: true
        });

        if (i > 0) pdf.addPage();
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
      }

      const filename =
        inviteType === '15aug'
          ? 'Independence_Day_Invitation.pdf'
          : inviteType === '26jan'
          ? 'Republic_Day_Invitation.pdf'
          : 'Invitation_Card.pdf';
      const blob = pdf.output('blob');
      await downloadBlob(blob, filename);
    } catch (err) {
      console.error(err);
      showToast('प्रिंट करताना अडचण आली!', 'error', 'प्रिंट त्रुटी');
    } finally {
      try {
        root.unmount();
      } catch {}
      if (printContainer.parentNode) {
        document.body.removeChild(printContainer);
      }
      setIsPrinting(false);
      setPrintProgress({ current: 0, total: 0 });
    }
  };

  // Helper to get recipient designation for notice (DVOT-safe Marathi digits)
  const getRecipientDesignation = (director: Member) => {
    const isChairman = director.id === chairmanId;
    const isViceChairman = currentViceChairmanIds.includes(director.id);
    const prefix = director.gender === 'Female' ? 'श्रीमती.' : 'श्री.';
    const safeName = renderDvotHtmlPreservingEmailsAndCodes(director.name);
    const safeVillage = renderDvotHtmlPreservingEmailsAndCodes(director.village);

    if (isChairman) {
      return `अध्यक्ष ${prefix} <b>${safeName} मु. ${safeVillage}</b>`;
    } else if (isViceChairman) {
      return `उपाध्यक्ष ${prefix} <b>${safeName} मु. ${safeVillage}</b>`;
    } else {
      // Regular director
      const memberTitle = director.gender === 'Female' ? 'संचालिका' : 'संचालक';
      return `${memberTitle} ${prefix} <b>${safeName} मु. ${safeVillage}</b>`;
    }
  };

  const renderSingleNoticeTemplate = (director: Member, forLandscape: boolean = false) => {
    const sp = NOTICE_SPACING_STYLES[noticeSpacing];
    const el = document.createElement('div');
    el.style.width = '140mm';
    el.style.height = '200mm';
    el.style.border = '2px solid #000000';
    el.style.padding = sp.cardPadding;
    el.style.fontFamily = "'DVOT SurekhMR', serif";
    el.style.fontSize = '13.5px';
    el.style.fontWeight = 'bold';
    el.style.color = '#000000';
    el.style.lineHeight = String(sp.bodyLineHeight);
    el.style.backgroundColor = '#ffffff';
    el.style.boxSizing = 'border-box';
    el.style.display = 'flex';
    el.style.flexDirection = 'column';

    const compactAgenda = agendaItems.length > 5;
    const agendaGapStyle = compactAgenda
      ? `margin-bottom: ${sp.agendaDenseItemGapPx}px; line-height: ${sp.agendaDenseLineHeight};`
      : `margin-bottom: ${sp.agendaItemGapPx}px; line-height: ${sp.agendaLineHeight};`;
    const dvotSocietyName = toDvotMarathiHtml(SOCIETY_FULL_NAME);

    el.innerHTML = `
      <div style="text-align: center; border-bottom: 2px solid #000000; margin-bottom: ${sp.sectionGapPx}px; padding-bottom: ${sp.headerPadBottomPx}px; color: #000000;">
        <h2 style="margin: 0; font-size: 14px; font-weight: bold; white-space: nowrap; color: #000000;">${dvotSocietyName}</h2>
        <p style="margin: 2px 0 0 0; font-size: 11px; font-weight: bold; color: #000000;">E-mail <span style="font-family: Arial, 'Segoe UI', sans-serif; font-weight: bold;">secretaryilada1425@gmail.com</span></p>
      </div>
      <div style="display: flex; justify-content: space-between; font-weight: bold; margin-bottom: ${sp.sectionGapPx}px; font-size: 13.5px; color: #000000;">
        <span>जा.क्र. ${renderDvotHtmlPreservingEmailsAndCodes(noticeOutwardNo)}</span>
        <span>दिनांक ${toDvotMarathiHtml(formatDateMarathi(noticeDate))}</span>
      </div>
      <div style="text-align: center; margin-bottom: ${sp.sectionGapPx}px; color: #000000;">
        <h1 style="font-size: 21px; font-weight: bold; border-bottom: 2.5px solid #000000; display: inline-block; margin: 0 0 2px 0; padding-bottom: 1px; color: #000000;">सभेचे नोटीस</h1>
        <div style="font-size: 13px; font-weight: bold; margin-top: 2px; color: #000000;">(साधारण/तातडीची/तहकुब सभा)</div>
      </div>
      <div style="margin-bottom: ${sp.sectionGapPx}px; font-size: 13.5px; font-weight: bold; color: #000000;">
        <p style="font-weight: bold; margin: 0;">प्रति,</p>
        <p style="font-weight: bold; margin: 1px 0 0 24px; font-size: 14.5px; color: #000000;">${getRecipientDesignation(director)}</p>
      </div>
      <div style="text-align: justify; margin-bottom: ${sp.sectionGapPx}px; text-indent: 40px; font-size: 14px; font-weight: bold; line-height: ${sp.bodyLineHeight}; color: #000000;">
        ${getProcessedNoticeBody()}
      </div>
      <div style="margin-bottom: ${sp.sectionGapPx + 2}px; color: #000000;">
        <h3 style="text-align: center; font-weight: bold; text-decoration: underline; text-decoration-thickness: 1.5px; margin: 0 0 ${sp.agendaHeadingGapPx}px 0; font-size: 14.5px; color: #000000;">-: सभेचे विषय :-</h3>
        <div style="margin-left: 4px; font-size: 13.5px; font-weight: bold; color: #000000;">
          ${agendaItems.map((item, idx) => `<div style="display: flex; gap: 8px; ${agendaGapStyle}"><span style="font-weight: bold; flex-shrink: 0;">${idx + 1})</span> <span style="font-weight: bold; font-size: 14px;">${renderDvotHtmlPreservingEmailsAndCodes(item)}</span></div>`).join('')}
        </div>
      </div>
      <div style="margin-top: auto; padding-top: ${sp.footerTopPadPx}px; color: #000000;">
        <div style="display: flex; justify-content: space-between; text-align: center; margin-bottom: 6px; font-weight: bold;">
          <div style="width: 45%;">
            <p style="font-size: 13.5px; font-weight: bold; margin: 0; color: #000000;">सचिव</p>
          </div>
          <div style="width: 45%;">
            <p style="font-size: 13.5px; font-weight: bold; margin: 0; color: #000000;">अध्यक्ष</p>
          </div>
        </div>
        <p style="font-size: 13px; font-weight: bold; text-align: center; margin: 0; white-space: nowrap; color: #000000;">${dvotSocietyName}</p>
      </div>
    `;
    return el;
  };

  const handleSaveDefaultRates = () => {
    updateSettings({ allowanceSettings: { travelAllowance: rates.travel, incidentalExpenses: rates.incidental, meetingFee: rates.fee } });
    setIsEditingRates(false);
    showToast('भत्ता दर यशस्वीरित्या जतन केले!', 'success', 'Allowance Rates');
  };

  const handlePrintAllowance = async () => {
    if (allowanceRef.current) {
      try {
        const canvasOptions = {
          scale: Capacitor.isNativePlatform() ? 1.5 : 2,
          backgroundColor: '#ffffff',
          logging: false
        };
        const canvas = await html2canvas(allowanceRef.current, canvasOptions);
        const imgData = canvas.toDataURL('image/jpeg', 0.7);
        const pdf = new jsPDF('l', 'mm', 'a4');

        // Load and embed DVOT SurekhMR font
        try {
          await loadDVOTFont(pdf);
          pdf.setFont('DVOT SurekhMR', 'normal');
        } catch (fontError) {
          console.warn('Could not load custom font for allowance:', fontError);
        }

        const pdfWidth = pdf.internal.pageSize.getWidth();
        const ratio = pdfWidth / canvas.width;
        const imgHeight = canvas.height * ratio;
        pdf.addImage(imgData, 'JPEG', 0, 10, pdfWidth, imgHeight);
        const itemBlob = pdf.output('blob');
        downloadBlob(itemBlob, `Allowance_Report_${formatDateMarathi(meetings.find(m => m.id === allowanceMeetingId)?.date || '')}.pdf`);
      } catch (e) {
        showToast("भत्ता व्हाउचर PDF तयार करताना त्रुटी आली.", 'error', 'Print Failed');
      }
    }
  };

  const handleSubmitMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedResolutions = resolutions.trim();
    if (!trimmedTitle || !trimmedResolutions) {
      showToast('कृपया सभेचे शीर्षक आणि ठराव (इतिवृत्त) भरा.', 'warning', 'माहिती अपूर्ण');
      return;
    }

    const attendeesList: string[] = (currentDirectors.filter(d => selectedAttendees.has(d.name)).map(d => d.name) as string[]);
    const manualAttendees: string[] = Array.from(selectedAttendees as Set<string>).filter((name: string) => !currentDirectors.some(d => d.name === name));
    attendeesList.push(...manualAttendees);

    const meetingData: Meeting = {
      id: editingMeetingId || Date.now().toString(),
      title: trimmedTitle,
      date,
      venue: venue.trim() || 'संस्थेच्या कार्यालयात',
      type,
      attendeesCount: attendeesList.length > 0 ? attendeesList.length : attendeesCount,
      attendees: attendeesList,
      resolutions: trimmedResolutions,
      timestamp: editingMeetingId ? (meetings.find(m => m.id === editingMeetingId)?.timestamp || Date.now()) : Date.now()
    };
    if (editingMeetingId) {
      updateMeeting(meetingData);
      showToast('सभेचा तपशील अपडेट केला!', 'success', 'Meeting Updated');
    } else {
      addMeeting(meetingData);
      showToast('नवीन सभेचा तपशील जतन केला!', 'success', 'Meeting Saved');
    }
    setShowModal(false);
  };

  const initiateDeleteMeeting = async (meeting: Meeting) => {
    const confirmed = await showConfirm({
      title: 'Delete Meeting Record',
      titleMr: 'सभेचा तपशील हटवायचा?',
      message: `Delete "${meeting.title}" (${formatDateMarathi(meeting.date)})? This cannot be undone.`,
      messageMr: `"${meeting.title}" (${formatDateMarathi(meeting.date)}) ही नोंद कायमची हटवायची का?`,
      confirmTextMr: 'कायमचे हटवा',
      cancelTextMr: 'रद्द करा',
      confirmColor: 'red',
      requirePin: settings.securityPin || '1234',
    });
    if (!confirmed) return;
    deleteMeeting(meeting.id);
    if (allowanceMeetingId === meeting.id) setAllowanceMeetingId('');
    if (printingMeeting?.id === meeting.id) setPrintingMeeting(null);
    showToast('सभेचा तपशील यशस्वीरित्या हटवला!', 'success');
  };

  const handlePrintMeetingRecord = (meeting: Meeting) => {
    setPrintingMeeting(meeting);
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
      }, 60);
    });
  };

  const totalLength = agmAgenda.length + agmTips.length + agmForwardList.length;
  let baseFontSize = 15.5;
  if (totalLength > 1200) {
    baseFontSize = 13.0;
  } else if (totalLength > 1000) {
    baseFontSize = 14.0;
  } else if (totalLength < 700) {
    baseFontSize = 16.5;
  }

  // --- Official Letters & Custom Notes Helpers ---
  const letterTableTotals = useMemo(() => computeOfficialLetterTableTotals(letterTable), [letterTable]);

  const makeTableRowId = () => `lrow_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const handleToggleLetterTable = () => {
    setLetterTable(prev => {
      if (prev.enabled) {
        return { ...prev, enabled: false };
      }
      if (prev.columns.length > 0 && prev.rows.length > 0) {
        return { ...prev, enabled: true };
      }
      return createEmptyLetterTable(true);
    });
  };

  const handleAddTableColumn = () => {
    setLetterTable(prev => {
      const nextCols = [...prev.columns, `स्तंभ ${prev.columns.length + 1}`];
      const nextRows = prev.rows.map(r => ({ ...r, cells: [...r.cells, ''] }));
      return {
        ...prev,
        columns: nextCols,
        rows: nextRows,
        totalMergeCols: Math.min(prev.totalMergeCols ?? 2, Math.max(1, nextCols.length - 1))
      };
    });
  };

  const handleRemoveTableColumn = (colIdx: number) => {
    setLetterTable(prev => {
      if (prev.columns.length <= 1) return prev;
      const nextCols = prev.columns.filter((_, idx) => idx !== colIdx);
      const nextRows = prev.rows.map(r => ({ ...r, cells: r.cells.filter((_, idx) => idx !== colIdx) }));
      const prevOverrides: Record<string, string> = prev.totalOverrides || {};
      const nextOverrides: Record<string, string> = {};
      Object.entries(prevOverrides).forEach(([k, v]) => {
        const oldIdx = Number(k);
        if (oldIdx < colIdx) nextOverrides[String(oldIdx)] = String(v);
        else if (oldIdx > colIdx) nextOverrides[String(oldIdx - 1)] = String(v);
      });
      return {
        ...prev,
        columns: nextCols,
        rows: nextRows,
        totalMergeCols: Math.min(prev.totalMergeCols ?? 1, Math.max(1, nextCols.length - 1)),
        totalOverrides: nextOverrides
      };
    });
  };

  const handleAddTableRow = () => {
    setLetterTable(prev => {
      const firstHeader = (prev.columns[0] || '').trim();
      const autoSerial = /^(अ\.?\s*क्र\.?|क्र\.?|sr)/i.test(firstHeader) ? String(prev.rows.length + 1) : '';
      const newCells = prev.columns.map((_, idx) => (idx === 0 ? autoSerial : ''));
      return {
        ...prev,
        rows: [...prev.rows, { id: makeTableRowId(), cells: newCells }]
      };
    });
  };

  const handleRemoveTableRow = (rowId: string) => {
    setLetterTable(prev => {
      if (prev.rows.length <= 1) return prev;
      return {
        ...prev,
        rows: prev.rows.filter(r => r.id !== rowId)
      };
    });
  };

  const handleInsertTableMarker = () => {
    if (/\[\[\s*TABLE\s*\]\]|\[\s*TABLE\s*\]|\{\{\s*TABLE\s*\}\}/i.test(letterBodyText)) {
      showToast('मजकुरात आधीच [[TABLE]] टॅग जोडलेला आहे.', 'info');
      return;
    }
    setLetterBodyText(prev => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed}\n\n[[TABLE]]\n\n` : '[[TABLE]]\n\n';
    });
    showToast('जिथे [[TABLE]] ठेवला आहे तिथे टेबल दिसेल!', 'info', 'टेबल जागा सेट');
  };

  const formatMarathiLongDate = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const yr = toMarathiNumber(parts[0]);
    const mIdx = parseInt(parts[1], 10) - 1;
    const dayNum = toMarathiNumber(parseInt(parts[2], 10));
    const monthName = MARATHI_MONTHS[mIdx] || parts[1];
    return `${dayNum} ${monthName} ${yr}`;
  };

  const letterPlaceDateLine = useMemo(() => {
    const formatted = formatMarathiLongDate(letterDate);
    const place = letterPlacePrefix.trim();
    return place ? `${place}, दि. ${formatted}` : `दि. ${formatted}`;
  }, [letterDate, letterPlacePrefix]);

  const filteredOfficialLetters = useMemo(() => {
    const q = letterSearch.trim().toLowerCase();
    return [...officialLetters]
      .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
      .filter(l => {
        if (!q) return true;
        return (
          (l.outwardNo || '').toLowerCase().includes(q) ||
          (l.subject || '').toLowerCase().includes(q) ||
          (l.recipientText || '').toLowerCase().includes(q) ||
          (l.bodyText || '').toLowerCase().includes(q)
        );
      });
  }, [officialLetters, letterSearch]);

  const applyLetterTemplate = (tplKey: 'godown_rent' | 'paddy_bill' | 'hundi_table' | 'bank_registrar' | 'custom_note') => {
    setEditingLetterId(null);
    const shortYr = toMarathiNumber(new Date(letterDate || Date.now()).getFullYear().toString().slice(-2));
    if (tplKey === 'godown_rent') {
      setLetterCategory('official_letter');
      setLetterOutwardNo(`जा.क्र./आविकास ईळदा/गोदाम भाडे/ ७०५/${shortYr}`);
      setLetterRecipientText(LETTER_RECIPIENT_PRESETS[0].text);
      setLetterSubject('गोदाम भाड्याचे पैसे मिळणेबाबत.');
      setLetterReferenceText('');
      setLetterSalutation('महोदय,');
      setLetterBodyText(
        'उपरोक्त विषयास अनुसरून सविनय विनंती करण्यात येते की, आमच्या संस्थेच्या गोदामात आधारभूत धान खरेदी योजनेअंतर्गत साठवणूक केलेल्या धानाच्या गोदाम भाड्याची रक्कम अद्याप प्रलंबित आहे.\n\nतरी कृपया गोदाम भाड्याचे देयक मंजूर करून संस्थेच्या बँक खात्यात त्वरित जमा करावे, ही नम्र विनंती.'
      );
      setLetterSignatoryRole('secretary');
      setLetterTable(createEmptyLetterTable(false));
    } else if (tplKey === 'paddy_bill') {
      setLetterCategory('official_letter');
      setLetterOutwardNo(`जा.क्र./आविकास ईळदा/धान बिल/ __/${shortYr}`);
      setLetterRecipientText(LETTER_RECIPIENT_PRESETS[0].text);
      setLetterSubject('आधारभूत धान खरेदी हंगाम कमिशन / हमाली / वाहतूक बिल अदा करणेबाबत.');
      setLetterReferenceText('');
      setLetterSalutation('महोदय,');
      setLetterBodyText(
        'उपरोक्त विषयास अनुसरून कळविण्यात येते की, संस्थेमार्फत आधारभूत धान खरेदी केंद्रावरील संपूर्ण धान खरेदी व मिल डिलिव्हरी (डिस्पॅच) पूर्ण झाली असून कमिशन, हमाली व वाहतूक खर्चाचे देयक सादर करण्यात आले आहे.\n\nतरी सदरचे देयक मंजूर करून संस्थेच्या खात्यावर वर्ग करण्यात यावे, ही विनंती.'
      );
      setLetterSignatoryRole('secretary');
      setLetterTable(createEmptyLetterTable(false));
    } else if (tplKey === 'hundi_table') {
      setLetterCategory('official_letter');
      setLetterOutwardNo(`जा.क्र./आविकास ईळदा/हुंडी/ __/${shortYr}`);
      setLetterRecipientText(LETTER_RECIPIENT_PRESETS[0].text);
      setLetterSubject('खरीप हंगाम २०२४-२५ ची हुंडी क्रमांक EELA24K10136 आणि EELA24K10138 सादर करीत असलेबाबत.');
      setLetterReferenceText('');
      setLetterSalutation('महोदय,');
      setLetterBodyText(
        'सविनय विनंती करण्यात येते की, खरेदी केंद्र ईळदा येथे आधारभूत धान खरेदी हंगाम २०२४-२५ मधील दिनांक २९/०१/२०२५ ते ३०/०१/२०२५ आणि ०१/०२/२०२५ ते ०६/०२/२०२५ पर्यंतची हुंडी आपल्या कार्यालयात सादर करीत आहे.\n\nकरीता आपल्या माहितीस सविनय सादर.'
      );
      setLetterSignatoryRole('secretary');
      setLetterTable(createHundiSampleLetterTable());
    } else if (tplKey === 'bank_registrar') {
      setLetterCategory('official_letter');
      setLetterOutwardNo(`जा.क्र./आविकास ईळदा/पत्र/ __/${shortYr}`);
      setLetterRecipientText(LETTER_RECIPIENT_PRESETS[1].text);
      setLetterSubject('संस्थेच्या कामकाजासंदर्भात माहिती / अहवाल सादर करणेबाबत.');
      setLetterReferenceText('');
      setLetterSalutation('महोदय,');
      setLetterBodyText(
        'उपरोक्त विषयास अनुसरून संस्थेचा मासिक / वार्षिक अहवाल व संबंधित कागदपत्रे पुढील कार्यवाहीसाठी सादर करण्यात येत आहेत.\n\nतरी कृपया पुढील योग्य ती कार्यवाही करावी, ही विनंती.'
      );
      setLetterSignatoryRole('both');
      setLetterTable(createEmptyLetterTable(false));
    } else {
      setLetterCategory('custom_note');
      setLetterOutwardNo(`जा.क्र./आविकास ईळदा/नोट/ __/${shortYr}`);
      setLetterRecipientText('');
      setLetterSubject('');
      setLetterReferenceText('');
      setLetterSalutation('');
      setLetterBodyText('');
      setLetterSignatoryRole('secretary');
      setLetterTable(createEmptyLetterTable(false));
    }
  };

  const handleSaveOfficialLetter = () => {
    if (!letterSubject.trim() && !letterBodyText.trim() && !letterTable.enabled) {
      showToast('कृपया किमान विषय, पत्राचा मजकूर किंवा टेबल भरा.', 'warning', 'माहिती अपूर्ण');
      return;
    }
    const existing = editingLetterId ? officialLetters.find(l => l.id === editingLetterId) : undefined;
    const cleanTable = sanitizeTableForSave(letterTable);
    const record: OfficialLetterRecord = {
      id: existing?.id || `plet_${Date.now()}`,
      outwardNo: letterOutwardNo.trim(),
      letterDate,
      placeLine: letterPlacePrefix.trim(),
      headerTitle: letterHeaderTitle.trim() || SOCIETY_FULL_NAME,
      headerSubtitleLeft: letterSubtitleLeft.trim(),
      headerSubtitleRight: letterSubtitleRight.trim(),
      recipientText: letterRecipientText.trim(),
      subject: letterSubject.trim(),
      referenceText: letterReferenceText.trim() || undefined,
      salutation: letterSalutation.trim(),
      bodyText: letterBodyText,
      tableData: cleanTable,
      signatoryRole: letterSignatoryRole,
      signatoryName: letterSignatoryName.trim() || undefined,
      copyToList: letterCopyToList.trim() || undefined,
      category: letterCategory,
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now()
    };
    if (existing) {
      updateOfficialLetter(record);
      showToast('पत्र / नोट अपडेट करून जतन केले!', 'success', 'जतन पूर्ण');
    } else {
      addOfficialLetter(record);
      setEditingLetterId(record.id);
      showToast('नवीन अधिकृत पत्र रजिस्टरमध्ये जतन झाले!', 'success', 'पत्र जतन');
    }
  };

  const handleLoadOfficialLetter = (rec: OfficialLetterRecord, asClone = false, silent = false) => {
    setEditingLetterId(asClone ? null : rec.id);
    setLetterHeaderTitle(rec.headerTitle || SOCIETY_FULL_NAME);
    setLetterSubtitleLeft(rec.headerSubtitleLeft || DEFAULT_LETTER_SUBTITLE_LEFT);
    setLetterSubtitleRight(rec.headerSubtitleRight || DEFAULT_LETTER_EMAIL);
    setLetterOutwardNo(rec.outwardNo || '');
    setLetterDate(asClone ? format(new Date(), 'yyyy-MM-dd') : rec.letterDate || format(new Date(), 'yyyy-MM-dd'));
    setLetterPlacePrefix(rec.placeLine ?? 'ईळदा');
    setLetterRecipientText(rec.recipientText || '');
    setLetterSubject(rec.subject || '');
    setLetterReferenceText(rec.referenceText || '');
    setLetterSalutation(rec.salutation ?? 'महोदय,');
    setLetterBodyText(rec.bodyText || '');
    setLetterTable(
      rec.tableData
        ? normalizeOfficialLetterTable(rec.tableData) || createEmptyLetterTable(false)
        : createEmptyLetterTable(false)
    );
    setLetterSignatoryRole(rec.signatoryRole || 'secretary');
    if (rec.signatoryRole && rec.signatoryRole !== 'none') {
      setLastActiveSignatoryRole(rec.signatoryRole);
    }
    setLetterSignatoryName(rec.signatoryName || '');
    setLetterCopyToList(rec.copyToList || '');
    setLetterCategory(rec.category || 'official_letter');
    if (!silent) {
      showToast(asClone ? 'जुना नमुना नवीन प्रतीसाठी लोड केला!' : 'पत्र संपादनासाठी लोड केले.', 'info');
    }
  };

  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (urlTab && ['records', 'board', 'allowance', 'notice', 'agm_notice', 'invitation', 'official_letter'].includes(urlTab)) {
      setActiveTab(urlTab as any);
    }
    const urlLetterId = searchParams.get('letterId');
    if (urlLetterId && loadedUrlLetterIdRef.current !== urlLetterId) {
      const targetLetter = officialLetters.find(l => l.id === urlLetterId);
      if (targetLetter) {
        loadedUrlLetterIdRef.current = urlLetterId;
        handleLoadOfficialLetter(targetLetter, false, true);
      }
    }
  }, [searchParams, officialLetters]);

  const handleDeleteOfficialLetter = async (rec: OfficialLetterRecord) => {
    const confirmed = await showConfirm({
      title: 'Delete Official Letter',
      titleMr: 'अधिकृत पत्र काढून टाका',
      message: `Delete letter "${rec.subject || rec.outwardNo}"?`,
      messageMr: `पत्र "${rec.subject || rec.outwardNo || 'कस्टम नोट'}" कायमचे काढून टाकायचे का?`,
      icon: '🗑️',
      confirmText: 'Delete',
      confirmTextMr: 'होय, काढा',
      cancelText: 'Cancel',
      cancelTextMr: 'रद्द करा',
      confirmColor: 'red',
      requirePin: settings.securityPin || '1234',
      pinLabelMr: 'जतन पत्र काढण्यासाठी Security PIN टाका'
    });
    if (!confirmed) return;
    deleteOfficialLetter(rec.id);
    if (editingLetterId === rec.id) setEditingLetterId(null);
    showToast('पत्र रजिस्टरमधून काढून टाकले!', 'success', 'डिलीट पूर्ण');
  };

  const renderOfficialLetterHtml = () => {
    const sigTitle =
      letterSignatoryRole === 'chairman'
        ? 'अध्यक्ष'
        : letterSignatoryRole === 'both'
        ? 'सचिव / अध्यक्ष'
        : letterSignatoryRole === 'custom'
        ? letterSignatoryName.trim() || 'अधिकृत स्वाक्षरी'
        : 'सचिव';

    return `
      <div style="text-align: center; padding-bottom: 8px; border-bottom: 1.5px solid #475569; margin-bottom: 16px;">
        <h1 style="margin: 0; font-size: 21px; font-weight: bold; color: #1e293b; letter-spacing: 0.3px;">
          ${renderDvotHtmlPreservingEmailsAndCodes(letterHeaderTitle || SOCIETY_FULL_NAME)}
        </h1>
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 5px; font-size: 13px; font-weight: bold; color: #334155; padding: 0 6px;">
          <span>${renderDvotHtmlPreservingEmailsAndCodes(letterSubtitleLeft)}</span>
          <span>${renderDvotHtmlPreservingEmailsAndCodes(letterSubtitleRight)}</span>
        </div>
      </div>

      <div style="text-align: right; font-size: ${letterFontSize}px; line-height: 1.55; margin-bottom: 8px;">
        ${letterOutwardNo.trim() ? `<div style="font-weight: 600;">${renderDvotHtmlPreservingEmailsAndCodes(letterOutwardNo.trim())}</div>` : ''}
        <div>${renderDvotHtmlPreservingEmailsAndCodes(letterPlaceDateLine)}</div>
      </div>

      ${letterRecipientText.trim() ? `
        <div style="font-size: ${letterFontSize}px; line-height: 1.55; margin-bottom: 14px;">
          <div style="font-weight: 600;">प्रती,</div>
          <div style="margin-left: 34px; white-space: pre-line;">${renderDvotHtmlPreservingEmailsAndCodes(letterRecipientText.trim())}</div>
        </div>
      ` : ''}

      ${letterSubject.trim() ? `
        <div style="font-size: ${letterFontSize + 0.5}px; font-weight: bold; margin-bottom: 8px; line-height: 1.5;">
          <span style="text-decoration: underline;">विषय</span>:- ${renderDvotHtmlPreservingEmailsAndCodes(letterSubject.trim())}
        </div>
      ` : ''}

      ${letterReferenceText.trim() ? `
        <div style="font-size: ${letterFontSize}px; font-weight: 600; margin-bottom: 10px; line-height: 1.45;">
          संदर्भ:- ${renderDvotHtmlPreservingEmailsAndCodes(letterReferenceText.trim())}
        </div>
      ` : ''}

      ${letterSalutation.trim() ? `
        <div style="font-size: ${letterFontSize}px; margin-bottom: 8px;">${renderDvotHtmlPreservingEmailsAndCodes(letterSalutation.trim())}</div>
      ` : ''}

      ${renderLetterBodyWithOptionalTableHtml(letterBodyText, letterTable, letterFontSize)}

      ${letterSignatoryRole !== 'none' ? `
        <div style="margin-top: 12px; display: flex; justify-content: flex-end;">
          <div style="text-align: center; min-width: 190px; font-size: ${letterFontSize}px; font-weight: bold; line-height: 1.45;">
            ${letterSignatoryRole === 'both'
              ? `<div style="display: flex; gap: 36px; justify-content: flex-end; margin-top: 22px;">
                   <div><div style="margin-bottom: 2px;">सचिव</div><div style="font-size: 11px; font-weight: normal;">आ. वि. का. स. संस्था, ईळदा</div></div>
                   <div><div style="margin-bottom: 2px;">अध्यक्ष</div><div style="font-size: 11px; font-weight: normal;">आ. वि. का. स. संस्था, ईळदा</div></div>
                 </div>`
              : `<div style="margin-bottom: 34px; font-weight: normal; font-size: ${Math.max(12, letterFontSize - 1)}px;">आपला विश्वासू,</div>
                 <div>${renderDvotHtmlPreservingEmailsAndCodes(sigTitle)}</div>
                 ${letterSignatoryRole !== 'custom' && letterSignatoryName.trim() ? `<div style="font-size: 12px; font-weight: normal;">(${renderDvotHtmlPreservingEmailsAndCodes(letterSignatoryName.trim())})</div>` : ''}
                 <div style="font-size: 11.5px; margin-top: 2px;">${renderDvotHtmlPreservingEmailsAndCodes(letterHeaderTitle || SOCIETY_FULL_NAME)}</div>`
            }
          </div>
        </div>
      ` : '<div style="height: 64px;"></div>'}

      ${letterCopyToList.trim() ? `
        <div style="margin-top: 20px; font-size: ${Math.max(11.5, letterFontSize - 1.5)}px; max-width: 65%; white-space: pre-line; line-height: 1.45;">
          <div style="font-weight: bold; text-decoration: underline; margin-bottom: 3px;">प्रत माहितीस सादर:-</div>${renderDvotHtmlPreservingEmailsAndCodes(letterCopyToList.trim())}
        </div>
      ` : ''}
    `;
  };

  const handleDownloadLetterPdf = async () => {
    setIsPrinting(true);
    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      try {
        await loadDVOTFont(pdf);
        pdf.setFont('DVOT SurekhMR', 'normal');
      } catch (fontError) {
        console.warn('Could not load DVOT font for letter PDF:', fontError);
      }

      const wrapper = document.createElement('div');
      wrapper.style.position = 'fixed';
      wrapper.style.top = '-10000px';
      wrapper.style.left = '-10000px';

      const pageEl = document.createElement('div');
      pageEl.style.width = '210mm';
      pageEl.style.minHeight = '297mm';
      pageEl.style.padding = '20mm 18mm';
      pageEl.style.backgroundColor = '#ffffff';
      pageEl.style.color = '#000000';
      pageEl.style.fontFamily = "'DVOT SurekhMR', serif";
      pageEl.style.boxSizing = 'border-box';
      pageEl.style.display = 'flex';
      pageEl.style.flexDirection = 'column';
      pageEl.innerHTML = renderOfficialLetterHtml();

      wrapper.appendChild(pageEl);
      document.body.appendChild(wrapper);

      const canvas = await html2canvas(pageEl, {
        scale: Capacitor.isNativePlatform() ? 1.5 : 2,
        backgroundColor: '#ffffff',
        logging: false,
        useCORS: true
      });
      document.body.removeChild(wrapper);

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const imgHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, Math.min(297, imgHeight));

      const blob = pdf.output('blob');
      const safeName = (letterSubject || 'Official_Letter').replace(/[^\w\u0900-\u097f]+/g, '_').slice(0, 32);
      await downloadBlob(blob, `${safeName}_${format(new Date(), 'dd-MM-yyyy')}.pdf`);
      showToast('अधिकृत पत्राची PDF तयार झाली!', 'success', 'PDF डाउनलोड');
    } catch (e) {
      console.error('Official letter PDF error:', e);
      showToast('PDF तयार करताना अडचण आली.', 'error');
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <>
    <div className="w-full min-w-0 p-3 sm:p-4 md:p-6 pb-32 overflow-x-clip print:hidden no-print">
      <StickyPageHeader
        className="-mx-3 sm:-mx-4 md:-mx-6 px-3 sm:px-4 md:px-6 -mt-3 sm:-mt-4 md:-mt-6 pt-3 sm:pt-4 pb-2.5 mb-4 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-2.5"
        scrolledClassName="bg-slate-50/75 dark:bg-slate-900/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
      >
        <h2 className="text-xl sm:text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2 shrink-0">
          <Handshake className="text-blue-600 shrink-0" /> Meetings & Resolutions
        </h2>

        <div className="flex flex-wrap bg-slate-200/80 dark:bg-slate-700/80 p-1 rounded-xl gap-1 w-full lg:w-auto">
          <button onClick={() => setActiveTab('records')} className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'records' ? 'bg-white dark:bg-slate-600 text-blue-600 dark:text-blue-300 shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-white/40'}`}><FileText size={15} /> Records</button>
          <button onClick={() => setActiveTab('notice')} className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'notice' ? 'bg-white dark:bg-slate-600 text-purple-600 dark:text-purple-300 shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-white/40'}`}><BellRing size={15} /> सभेचे नोटीस</button>
          <button onClick={() => setActiveTab('agm_notice')} className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'agm_notice' ? 'bg-white dark:bg-slate-600 text-teal-600 dark:text-teal-300 shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-white/40'}`}><FileText size={15} /> वार्षिक आमसभा नोटीस</button>
          <button onClick={() => setActiveTab('invitation')} className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'invitation' ? 'bg-white dark:bg-slate-600 text-rose-600 dark:text-rose-300 shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-white/40'}`}><Mail size={15} /> निमंत्रण पत्रिका</button>
          <button onClick={() => setActiveTab('official_letter')} className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'official_letter' ? 'bg-white dark:bg-slate-600 text-indigo-600 dark:text-indigo-300 shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-white/40'}`}><FileText size={15} /> अधिकृत पत्र / नोट्स</button>
          <button onClick={() => setActiveTab('board')} className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'board' ? 'bg-white dark:bg-slate-600 text-amber-600 dark:text-amber-300 shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-white/40'}`}><Briefcase size={15} /> Directors</button>
          <button onClick={() => setActiveTab('allowance')} className={`px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition whitespace-nowrap ${activeTab === 'allowance' ? 'bg-white dark:bg-slate-600 text-green-600 dark:text-green-300 shadow-sm' : 'text-slate-600 dark:text-slate-300 hover:bg-white/40'}`}><Banknote size={15} /> Allowance</button>
        </div>
      </StickyPageHeader>

      {activeTab === 'notice' && (
        <div className="animate-fade-in space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
            <div className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-sm border dark:border-slate-700">
              <h3 className="font-bold text-lg text-slate-800 dark:text-white mb-2 flex items-center gap-2 border-b dark:border-slate-700 pb-2">
                <ClipboardList className="text-purple-600" /> नोटीस माहिती भरा (Notice Details)
              </h3>

              <div className="grid grid-cols-2 gap-4 mb-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">जा. क्र. (Outward No)</label>
                  <div className="flex items-center">
                    <input
                      type="text"
                      value={noticeOutwardPrefix}
                      onChange={e => setNoticeOutwardPrefix(e.target.value)}
                      className="w-full min-w-0 p-2 border-y border-l dark:border-slate-600 rounded-l dark:bg-slate-700 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none"
                      placeholder="उदा. ६३७"
                    />
                    <span className="p-2 border dark:border-slate-600 rounded-r bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 font-bold border-l-0 whitespace-nowrap shrink-0">
                      /{toMarathiNumber(new Date(noticeDate).getFullYear())}
                    </span>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">नोटीस दिनांक</label>
                  <input type="date" value={noticeDate} onChange={e => setNoticeDate(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white [color-scheme:light] dark:[color-scheme:dark]" />
                </div>
              </div>

              <div className="mb-4">
                <label className="block text-xs font-bold text-slate-500 mb-1">अध्यक्ष/सदस्य निवड (Recipient)</label>
                <select value={noticeRecipientId} onChange={e => setNoticeRecipientId(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white font-bold text-blue-600">
                  {currentDirectors.map(d => <option key={d.id} value={d.id}>{d.name} ({getDisplayDesignation(d)})</option>)}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">सभेचा प्रकार</label>
                  <select value={noticeMeetingType} onChange={e => setNoticeMeetingType(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white">
                    <option value="साधारण सभा">साधारण सभा</option>
                    <option value="तातडीची सभा">तातडीची सभा</option>
                    <option value="तहकुब सभा">तहकुब सभा</option>
                    <option value="मासिक सभा">मासिक सभा</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">सभेचा दिनांक</label>
                  <input type="date" value={noticeMeetingDate} onChange={e => setNoticeMeetingDate(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white [color-scheme:light] dark:[color-scheme:dark]" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">दिवस / वार</label>
                  <input type="text" readOnly value={noticeMeetingDay} className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">प्रहर (Period)</label>
                  <select
                    value={noticeMeetingTimePeriod}
                    onChange={e => setNoticeMeetingTimePeriod(e.target.value)}
                    className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white font-bold"
                  >
                    <option value="सकाळी">सकाळी (Morning)</option>
                    <option value="दुपारी">दुपारी (Afternoon)</option>
                    <option value="सायंकाळी">सायंकाळी (Evening)</option>
                  </select>
                </div>
              </div>

              <div className="mb-4">
                <label className="block text-xs font-bold text-slate-500 mb-1 flex items-center gap-1"><Clock size={12} /> सभेची वेळ (Time)</label>
                <input
                  type="time"
                  value={noticeMeetingTime}
                  onChange={e => {
                    const normalized = normalizeMarathiDigits(e.target.value);
                    setNoticeMeetingTime(normalized);
                  }}
                  className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white font-bold text-lg"
                />
              </div>

              <div className="mb-3">
                <label className="block text-xs font-bold text-slate-500 mb-1">सभेचे विषय (एक ओळ एक विषय)</label>
                <textarea rows={5} value={noticeAgenda} onChange={e => setNoticeAgenda(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-sm" />
              </div>

              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border dark:border-slate-700">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  ओळी व परिच्छेद अंतर (Spacing):
                </span>
                <div className="flex items-center gap-1">
                  {(['ultra', 'compact', 'normal'] as const).map(key => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setNoticeSpacing(key)}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold border transition ${
                        noticeSpacing === key
                          ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {NOTICE_SPACING_STYLES[key].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setShowPreview(!showPreview)} className="bg-amber-100 text-amber-700 py-3 rounded-lg font-bold flex items-center justify-center gap-2">
                  <Eye size={20} /> {showPreview ? 'लपवा' : 'Preview पहा'}
                </button>
                <button
                  onClick={handlePrintAllNotices}
                  disabled={isPrinting}
                  className={`bg-blue-600 text-white py-3 rounded-lg font-bold flex items-center justify-center gap-2 shadow-lg transition ${isPrinting ? 'opacity-70 cursor-not-allowed' : 'hover:bg-blue-700'}`}
                >
                  {isPrinting ? <Loader2 size={20} className="animate-spin" /> : <Printer size={20} />}
                  {isPrinting ? 'प्रिंट होत आहे...' : 'सर्व नोटीस प्रिंट'}
                </button>
              </div>
            </div>

            {(() => {
              const sp = NOTICE_SPACING_STYLES[noticeSpacing];
              const denseAgenda = agendaItems.length > 5;
              return (
                <div className={`bg-slate-100 dark:bg-slate-950 p-4 rounded-xl border-2 border-dashed border-slate-300 flex justify-center overflow-x-auto min-h-[600px] ${!showPreview ? 'hidden lg:flex' : ''}`}>
                  <div
                    ref={noticePrintRef}
                    className="bg-white text-black w-[140mm] min-h-[200mm] flex flex-col shadow-2xl relative h-fit border-2 border-black font-bold"
                    style={{ fontFamily: "'DVOT SurekhMR', serif", padding: sp.cardPadding, boxSizing: 'border-box' }}
                  >
                    <div
                      className="text-center border-b-2 border-black"
                      style={{ paddingBottom: `${sp.headerPadBottomPx}px`, marginBottom: `${sp.sectionGapPx}px` }}
                    >
                      <h1 className="text-[14px] font-bold text-black whitespace-nowrap">{normalizeLetterDigits(SOCIETY_FULL_NAME)}</h1>
                      <div className="text-[11px] font-bold mt-0.5 text-black">
                        E-mail <span className="font-bold" style={{ fontFamily: "Arial, 'Segoe UI', sans-serif" }}>secretaryilada1425@gmail.com</span>
                      </div>
                    </div>
                    <div className="flex justify-between font-bold text-[13.5px] text-black" style={{ marginBottom: `${sp.sectionGapPx}px` }}>
                      <span dangerouslySetInnerHTML={{ __html: `जा.क्र. ${renderDvotHtmlPreservingEmailsAndCodes(noticeOutwardNo)}` }} />
                      <span>दिनांक {normalizeLetterDigits(formatDateMarathi(noticeDate))}</span>
                    </div>
                    <div className="text-center text-black" style={{ marginBottom: `${sp.sectionGapPx}px` }}>
                      <h2 className="text-[21px] font-bold inline-block" style={{ borderBottom: '2.5px solid black', paddingBottom: '1px' }}>सभेचे नोटीस</h2>
                      <div className="text-[13px] font-bold mt-0.5">(साधारण/तातडीची/तहकुब सभा)</div>
                    </div>
                    <div className="text-[13.5px] font-bold text-black" style={{ marginBottom: `${sp.sectionGapPx}px` }}>
                      <p className="font-bold">प्रति,</p>
                      <p className="font-bold ml-6 text-[14.5px]" dangerouslySetInnerHTML={{ __html: selectedRecipient ? getRecipientDesignation(selectedRecipient) : 'अध्यक्ष/सचिव श्री. _____________________' }} />
                    </div>
                    <div
                      className="text-[14px] font-bold text-justify text-black"
                      style={{ textIndent: '40px', lineHeight: sp.bodyLineHeight, marginBottom: `${sp.sectionGapPx}px` }}
                    >
                      <p dangerouslySetInnerHTML={{ __html: getProcessedNoticeBody() }} />
                    </div>
                    <div className="text-black" style={{ marginBottom: `${sp.sectionGapPx + 2}px` }}>
                      <h3
                        className="text-center font-bold text-[14.5px]"
                        style={{ textDecoration: 'underline', marginBottom: `${sp.agendaHeadingGapPx}px` }}
                      >
                        -: सभेचे विषय :-
                      </h3>
                      <div
                        className="text-[13.5px] font-bold"
                        style={{ lineHeight: denseAgenda ? sp.agendaDenseLineHeight : sp.agendaLineHeight }}
                      >
                        {agendaItems.map((item, idx) => (
                          <div
                            key={idx}
                            className="flex gap-2 ml-1"
                            style={{ marginBottom: `${denseAgenda ? sp.agendaDenseItemGapPx : sp.agendaItemGapPx}px` }}
                          >
                            <span className="font-bold">{idx + 1})</span>
                            <span className="font-bold" dangerouslySetInnerHTML={{ __html: renderDvotHtmlPreservingEmailsAndCodes(item) }} />
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="mt-auto text-black" style={{ paddingTop: `${sp.footerTopPadPx}px` }}>
                      <div className="flex justify-between text-center mb-1.5 font-bold">
                        <div className="w-[45%]">
                          <p className="text-[13.5px] font-bold">सचिव</p>
                        </div>
                        <div className="w-[45%]">
                          <p className="text-[13.5px] font-bold">अध्यक्ष</p>
                        </div>
                      </div>
                      <p className="text-[13px] font-bold text-center whitespace-nowrap text-black">{normalizeLetterDigits(SOCIETY_FULL_NAME)}</p>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {activeTab === 'agm_notice' && (
        <div className="animate-fade-in space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
            {/* Form Details */}
            <div className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-sm border dark:border-slate-700">
              <h3 className="font-bold text-lg text-slate-800 dark:text-white mb-2 flex items-center gap-2 border-b dark:border-slate-700 pb-2">
                <ClipboardList className="text-teal-600" /> वार्षिक आमसभा नोटीस माहिती भरा (AGM Details)
              </h3>

              <div className="grid grid-cols-3 gap-2 mb-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">वर्ष (उदा. ३५वी)</label>
                  <input type="text" value={agmYear} onChange={e => setAgmYear(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">जावक क्र. (Outward No)</label>
                  <input type="text" value={agmOutwardNo} onChange={e => setAgmOutwardNo(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">नोटीस दिनांक</label>
                  <input type="date" value={agmNoticeDate} onChange={e => setAgmNoticeDate(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs [color-scheme:light] dark:[color-scheme:dark]" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">सभेचे आर्थिक वर्ष (FY Year)</label>
                  <input type="text" value={agmMeetingYear} onChange={e => setAgmMeetingYear(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">सभेचा दिनांक</label>
                  <input type="date" value={agmMeetingDate} onChange={e => setAgmMeetingDate(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs [color-scheme:light] dark:[color-scheme:dark]" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">प्रहर (Period)</label>
                  <select value={agmMeetingPeriod} onChange={e => setAgmMeetingPeriod(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold">
                    <option value="सकाळी">सकाळी</option>
                    <option value="दुपारी">दुपारी</option>
                    <option value="संध्याकाळी">संध्याकाळी</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">सभेची वेळ (Time)</label>
                  <input type="text" value={agmMeetingTime} onChange={e => setAgmMeetingTime(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">सभेचे स्थळ (Venue)</label>
                  <input type="text" value={agmVenue} onChange={e => setAgmVenue(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">सभेचे अध्यक्ष (Meeting Chairman)</label>
                  <input type="text" value={agmChairmanName} onChange={e => setAgmChairmanName(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">प्रभारी व्यवस्थापक</label>
                  <input type="text" value={agmManagerName} onChange={e => setAgmManagerName(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-2">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">उपाध्यक्ष</label>
                  <input type="text" value={agmViceChairmanName} onChange={e => setAgmViceChairmanName(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">अध्यक्ष (स्वाक्षरी नाव)</label>
                  <input type="text" value={agmChairmanSignName} onChange={e => setAgmChairmanSignName(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-bold" />
                </div>
              </div>

              <div className="mb-2">
                <label className="block text-xs font-bold text-slate-500 mb-1">सभेपुढील विषय सूची (Agenda Subjects)</label>
                <textarea rows={6} value={agmAgenda} onChange={e => setAgmAgenda(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-medium" />
              </div>

              <div className="mb-2">
                <label className="block text-xs font-bold text-slate-500 mb-1">टिप (Notes)</label>
                <textarea rows={4} value={agmTips} onChange={e => setAgmTips(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-medium" />
              </div>

              <div className="mb-3">
                <label className="block text-xs font-bold text-slate-500 mb-1">प्रतिलीपी सादर (Copy Forwarded to)</label>
                <textarea rows={4} value={agmForwardList} onChange={e => setAgmForwardList(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded dark:bg-slate-700 dark:text-white text-xs font-medium" />
              </div>

              <div className="bg-slate-50 dark:bg-slate-900/50 p-3 rounded-lg border border-slate-200 dark:border-slate-700 mb-4">
                <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2 flex items-center gap-1">
                  🔍 फॉन्ट आकार नियंत्रण (Font Size Controls)
                </h4>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="flex items-center justify-between bg-white dark:bg-slate-800 p-2 rounded border dark:border-slate-700">
                    <span className="font-semibold text-slate-500">मुख्य मजकूर:</span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => setAgmBodyFontSize(Math.max(10, agmBodyFontSize - 0.5))} className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold dark:text-white">-</button>
                      <span className="font-bold text-slate-800 dark:text-white w-8 text-center">{agmBodyFontSize.toFixed(1)}</span>
                      <button type="button" onClick={() => setAgmBodyFontSize(Math.min(22, agmBodyFontSize + 0.5))} className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold dark:text-white">+</button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between bg-white dark:bg-slate-800 p-2 rounded border dark:border-slate-700">
                    <span className="font-semibold text-slate-500">सभेचे विषय:</span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => setAgmAgendaFontSize(Math.max(10, agmAgendaFontSize - 0.5))} className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold dark:text-white">-</button>
                      <span className="font-bold text-slate-800 dark:text-white w-8 text-center">{agmAgendaFontSize.toFixed(1)}</span>
                      <button type="button" onClick={() => setAgmAgendaFontSize(Math.min(22, agmAgendaFontSize + 0.5))} className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold dark:text-white">+</button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between bg-white dark:bg-slate-800 p-2 rounded border dark:border-slate-700">
                    <span className="font-semibold text-slate-500">टिप (Notes):</span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => setAgmTipsFontSize(Math.max(8, agmTipsFontSize - 0.5))} className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold dark:text-white">-</button>
                      <span className="font-bold text-slate-800 dark:text-white w-8 text-center">{agmTipsFontSize.toFixed(1)}</span>
                      <button type="button" onClick={() => setAgmTipsFontSize(Math.min(20, agmTipsFontSize + 0.5))} className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold dark:text-white">+</button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between bg-white dark:bg-slate-800 p-2 rounded border dark:border-slate-700">
                    <span className="font-semibold text-slate-500">प्रतिलीपी:</span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => setAgmForwardFontSize(Math.max(9, agmForwardFontSize - 0.5))} className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold dark:text-white">-</button>
                      <span className="font-bold text-slate-800 dark:text-white w-8 text-center">{agmForwardFontSize.toFixed(1)}</span>
                      <button type="button" onClick={() => setAgmForwardFontSize(Math.min(22, agmForwardFontSize + 0.5))} className="w-6 h-6 rounded bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 font-bold dark:text-white">+</button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => setShowPreview(!showPreview)} className="bg-amber-100 text-amber-700 py-3 rounded-lg font-bold flex items-center justify-center gap-2">
                  <Eye size={20} /> {showPreview ? 'लपवा' : 'Preview पहा'}
                </button>
                <button
                  onClick={handlePrintAgmNotice}
                  disabled={isPrinting}
                  className={`bg-teal-600 text-white py-3 rounded-lg font-bold flex items-center justify-center gap-2 shadow-lg transition ${isPrinting ? 'opacity-70 cursor-not-allowed' : 'hover:bg-teal-700'}`}
                >
                  {isPrinting ? <Loader2 size={20} className="animate-spin" /> : <Printer size={20} />}
                  {isPrinting ? 'प्रिंट होत आहे...' : 'आमसभा नोटीस प्रिंट (A4)'}
                </button>
              </div>
            </div>

            {/* Live Preview */}
            <div className={`bg-slate-100 dark:bg-slate-950 p-4 rounded-xl border-2 border-dashed border-slate-300 flex justify-center overflow-x-auto min-h-[700px] ${!showPreview ? 'hidden lg:flex' : ''}`}>
              <div style={{ transform: 'scale(0.85)', transformOrigin: 'top center' }}>
                <div ref={agmNoticePrintRef} className="bg-white text-black w-[210mm] shadow-2xl relative min-h-[297mm] border-2 border-black flex flex-col" style={{ fontFamily: "'DVOT SurekhMR', serif", boxSizing: 'border-box', fontSize: `${baseFontSize}px`, padding: '8mm 12mm 6mm 12mm', lineHeight: '1.45' }}>
                  
                  {/* Header */}
                  <div className="text-center relative">
                    <p className="m-0 font-bold tracking-wider" style={{ fontSize: `${baseFontSize - 1.5}px` }}>* बिना सहकार नाही उध्दार *</p>
                    <h1 className="m-1 font-bold text-black letter-spacing-[0.5px]" style={{ fontSize: `${baseFontSize + 4.5}px` }}>
                      आदिवासी विविध कार्यकारी सहकारी संस्था मर्यादित ईळदा र.नं.१४२५
                    </h1>
                    <p className="m-0 text-[13px] font-bold text-slate-800">ता.अर्जुनी/मोर. जि. गोंदिया</p>
                    <div className="border-b border-black mt-2 mb-1"></div>
                  </div>

                  {/* Year, Title and Date Row */}
                  <div className="flex justify-between font-bold text-[13px] mt-2 px-1">
                    <div className="w-[25%]">
                      <span>वर्ष {agmYear},</span>
                    </div>
                    <div className="w-[50%] text-center">
                      <h2 className="m-0 text-[20px] font-bold underline tracking-wider whitespace-nowrap">
                        वार्षिक सर्वसाधारण सभेची नोटीस
                      </h2>
                    </div>
                    <div className="w-[25%] text-right">
                      <span>दिनांक: {toMarathiNumber(agmNoticeDate.split('-').reverse().join('/'))}</span>
                    </div>
                  </div>

                  {/* Subtitle and Outward Row */}
                  <div className="flex justify-between font-bold text-[13px] mt-1 mb-3 px-1">
                    <div className="w-[33%] text-left">
                      जावक क्र. {toMarathiNumber(agmOutwardNo)}
                    </div>
                    <div className="w-[34%] text-center italic text-slate-700">
                      ( संस्थेच्या सभासदाकरिता )
                    </div>
                    <div className="w-[33%]"></div>
                  </div>

                  {/* Recipient Address Line */}
                  <div className="font-bold mb-3 border-b border-dashed border-slate-300 pb-2 flex items-baseline gap-1" style={{ fontSize: `${baseFontSize + 0.5}px` }}>
                    <span className="whitespace-nowrap">प्रति, सभासद श्री / श्रीमती :</span>
                    <span className="border-b border-dashed border-black flex-1 pl-2 text-slate-800 font-bold">
                      &nbsp;
                    </span>
                    <span className="ml-2 whitespace-nowrap">राहणार :</span>
                    <span className="border-b border-dashed border-black w-[110px]">&nbsp;</span>
                  </div>

                  {/* Salutation and Body */}
                  <div className="mb-3" style={{ fontSize: `${baseFontSize}px` }}>
                    <p className="m-0 font-bold">महोदय,</p>
                    <p className="indent-10 m-1 text-justify leading-relaxed font-medium">
                      आपणास सदर नोटीसाद्वारे सुचित करण्यात येते की, आदिवासी विविध कार्यकारी सह. संस्था मर्या. ईळदा र. नं. १४२५ या संस्थेची सन {toMarathiNumber(agmMeetingYear)} ची <strong>“वार्षिक आमसभा”</strong> ( सर्वसाधारण सभा ) दि. <strong>{toMarathiNumber(agmMeetingDate.split('-').reverse().join('/'))}</strong> रोज <strong>{getInviteDay(agmMeetingDate)}</strong> {agmMeetingPeriod} ठीक <strong>{toMarathiNumber(agmMeetingTime)}</strong> वाजता <strong>{agmVenue}</strong> घेण्याचे ठरवले आहे. तरी संस्थेचे सर्व सभासदांनी सभेला हजर राहुन खालील विषय सुची प्रमाणे सभेचे कामकाज चालविण्यास मदत करावे. सभेचे अध्यक्ष मा. श्री. <strong>{agmChairmanName}</strong> यांच्या अध्यक्षते खाली सभा पार पडेल.
                    </p>
                  </div>

                  {/* Agenda Title */}
                  <p className="text-center font-bold my-2 underline" style={{ fontSize: `${baseFontSize + 0.5}px` }}>
                    -: सभेपुढील विषय :-
                  </p>

                  {/* Agenda List */}
                  <ul className="list-none pl-0 m-0 space-y-1 font-medium" style={{ fontSize: `${baseFontSize - 1.5}px`, lineHeight: '1.4' }}>
                    {agmAgenda.split('\n').filter(l => l.trim() !== '').map((line, idx) => (
                      <li key={idx} className="text-justify pl-[18px] -indent-[18px]">
                        {toMarathiNumber(idx + 1)}) {line.replace(/^\d+[\s\.\)-]+/, '').trim()}
                      </li>
                    ))}
                  </ul>

                  {/* Tips Title & List */}
                  <div className="border border-black bg-slate-100 p-2 mt-3 rounded font-medium text-slate-800" style={{ fontSize: `${baseFontSize - 2}px`, lineHeight: '1.35' }}>
                    <span className="font-bold underline block mb-1">टिप:-</span>
                    <ul className="list-none pl-0 m-0 space-y-0.5">
                      {agmTips.split('\n').filter(l => l.trim() !== '').map((line, idx) => (
                        <li key={idx} className="text-justify">{line}</li>
                      ))}
                    </ul>
                  </div>

                  {/* First Signature Block */}
                  <div className="py-2 mt-4">
                    <div className="flex justify-between text-center font-bold" style={{ fontSize: `${baseFontSize - 0.5}px` }}>
                      <div className="w-[33%]">
                        <p className="m-0 whitespace-nowrap">{agmManagerName}</p>
                        <p className="m-0 font-normal" style={{ fontSize: `${baseFontSize - 1.5}px` }}>प्रभारी व्यवस्थापक</p>
                      </div>
                      <div className="w-[33%]">
                        <p className="m-0 whitespace-nowrap">{agmViceChairmanName}</p>
                        <p className="m-0 font-normal" style={{ fontSize: `${baseFontSize - 1.5}px` }}>उपाध्यक्ष</p>
                      </div>
                      <div className="w-[33%]">
                        <p className="m-0 whitespace-nowrap">{agmChairmanSignName}</p>
                        <p className="m-0 font-normal" style={{ fontSize: `${baseFontSize - 1.5}px` }}>अध्यक्ष</p>
                      </div>
                    </div>
                  </div>
                  <p className="text-center font-bold m-1 underline" style={{ fontSize: `${baseFontSize - 1}px` }}>
                    आदिवासी विविध कार्य. सह. संस्था मर्या. ईळदा र. नं.१४२५
                  </p>

                  {/* Separator Removed */}
                  <div className="mt-4"></div>

                  {/* Forward Section */}
                  <div className="font-medium mb-3" style={{ fontSize: `${baseFontSize - 1}px`, lineHeight: '1.4' }}>
                    <span className="font-bold underline block mb-1">प्रतिलीपी सादर :-</span>
                    <ul className="list-none pl-0 m-0 space-y-0.5">
                      {agmForwardList.split('\n').filter(l => l.trim() !== '').map((line, idx) => (
                        <li key={idx} className="text-justify">{line}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Bottom Signature Block (Repeated) */}
                  <div className="mt-auto">
                    <div className="py-2">
                      <div className="flex justify-between text-center font-bold" style={{ fontSize: `${baseFontSize - 0.5}px` }}>
                        <div className="w-[33%]">
                          <p className="m-0 whitespace-nowrap">{agmManagerName}</p>
                          <p className="m-0 font-normal" style={{ fontSize: `${baseFontSize - 1.5}px` }}>प्रभारी व्यवस्थापक</p>
                        </div>
                        <div className="w-[33%]">
                          <p className="m-0 whitespace-nowrap">{agmViceChairmanName}</p>
                          <p className="m-0 font-normal" style={{ fontSize: `${baseFontSize - 1.5}px` }}>उपाध्यक्ष</p>
                        </div>
                        <div className="w-[33%]">
                          <p className="m-0 whitespace-nowrap">{agmChairmanSignName}</p>
                          <p className="m-0 font-normal" style={{ fontSize: `${baseFontSize - 1.5}px` }}>अध्यक्ष</p>
                        </div>
                      </div>
                    </div>
                    <p className="text-center font-bold m-1 underline" style={{ fontSize: `${baseFontSize - 1}px` }}>
                      आदिवासी विविध कार्य. सह. संस्था मर्या. ईळदा र. नं.१४२५
                    </p>
                  </div>

                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'invitation' && (
        <div className="animate-fade-in space-y-5">
          {/* Quick Content Presets Bar */}
          <div className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-sm border dark:border-slate-700 flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1 mr-1">
              <Sparkles size={14} className="text-rose-500" /> झटपट निमंत्रण नमुने (Quick Presets):
            </span>
            {INVITATION_CONTENT_PRESETS.map(preset => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyInvitationPreset(preset.id)}
                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 hover:bg-rose-50 dark:bg-slate-700 dark:hover:bg-rose-900/30 text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-300 border border-slate-200 dark:border-slate-600 transition"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Invitation Details Form */}
            <div className="xl:col-span-5 bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border dark:border-slate-700">
              <h3 className="font-bold text-base sm:text-lg text-slate-800 dark:text-white mb-4 flex items-center gap-2 border-b dark:border-slate-700 pb-2">
                <Mail className="text-rose-600" /> निमंत्रण पत्रिका माहिती व डिझाइन
              </h3>

              <div className="space-y-4">
                {/* Visual Card Theme Picker */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 mb-1.5">
                    आकर्षक कार्ड टेंपलेट निवडा (Card Design Theme)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {INVITATION_THEMES.map(t => {
                      const active = inviteTheme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setInviteTheme(t.id)}
                          className={`text-left p-2 rounded-xl border transition-all ${
                            active
                              ? 'border-rose-600 ring-2 ring-rose-500/20 bg-rose-50/70 dark:bg-rose-950/30'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-1 mb-1">
                            {t.swatchColors.map((hex, i) => (
                              <span
                                key={i}
                                className="w-3.5 h-2 rounded-sm border border-black/15"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          <div className="text-[11px] font-bold text-slate-800 dark:text-white leading-tight">
                            {t.label}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5 truncate">
                            {t.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">कार्यक्रम प्रकार (Event Type)</label>
                  <select
                    value={inviteType}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setInviteType(val);
                      const currentYear = new Date().getFullYear();
                      if (val === '15aug') {
                        setInviteDate(`${currentYear}-08-15`);
                        setInviteTheme('tricolor');
                      } else if (val === '26jan') {
                        setInviteDate(`${currentYear + 1}-01-26`);
                        setInviteTheme('tricolor');
                      }
                    }}
                    className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  >
                    <option value="15aug">१५ ऑगस्ट (स्वातंत्र्य दिन)</option>
                    <option value="26jan">२६ जानेवारी (प्रजासत्ताक दिन)</option>
                    <option value="custom">इतर / राष्ट्रीय दिन (ध्वजारोहण Custom)</option>
                    <option value="general_custom">✨ संपूर्ण कस्टम कार्यक्रम निमंत्रण (इतर सोहळा / मेळावा)</option>
                  </select>
                </div>

                {inviteType === 'custom' && (
                  <div className="animate-fade-in">
                    <label className="block text-xs font-bold text-slate-500 mb-1">उत्सवाचे नाव (उदा. महाराष्ट्र दिनानिमित्त / संविधान दिनानिमित्त)</label>
                    <input
                      type="text"
                      value={customEventName}
                      onChange={(e) => setCustomEventName(e.target.value)}
                      className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-bold"
                      placeholder="उदा. महाराष्ट्र दिनानिमित्त"
                    />
                  </div>
                )}

                {inviteType === 'general_custom' && (
                  <div className="animate-fade-in space-y-3 p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800">
                    <div>
                      <label className="block text-xs font-bold text-rose-700 dark:text-rose-300 mb-1">निमंत्रण पत्रिका शीर्षक</label>
                      <input
                        type="text"
                        value={customInviteHeading}
                        onChange={e => setCustomInviteHeading(e.target.value)}
                        className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-rose-700 dark:text-rose-300 mb-1">संपूर्ण निमंत्रण मजकूर (कार्यक्रम / मेळावा / उद्घाटन / सत्कार)</label>
                      <textarea
                        rows={4}
                        value={customInviteBody}
                        onChange={e => setCustomInviteBody(e.target.value)}
                        className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 mb-1">कार्यक्रम स्थळ (Venue)</label>
                        <input
                          type="text"
                          value={customInviteVenue}
                          onChange={e => setCustomInviteVenue(e.target.value)}
                          className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 pt-4 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={customInviteShowFlags}
                          onChange={e => setCustomInviteShowFlags(e.target.checked)}
                          className="accent-rose-600"
                        />
                        कार्डवर तिरंगा ध्वज दाखवा
                      </label>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">दिनांक (Date)</label>
                    <input
                      type="date"
                      value={inviteDate}
                      onChange={(e) => setInviteDate(e.target.value)}
                      className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm [color-scheme:light] dark:[color-scheme:dark]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">दिवस / वार (Day)</label>
                    <input
                      type="text"
                      disabled
                      value={getInviteDay(inviteDate)}
                      className="w-full p-2 border dark:border-slate-600 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-sm font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">प्रहर (Period)</label>
                    <select
                      value={invitePeriod}
                      onChange={(e) => setInvitePeriod(e.target.value)}
                      className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                    >
                      <option value="none">काही नाही</option>
                      <option value="सकाळी">सकाळी</option>
                      <option value="दुपारी">दुपारी</option>
                      <option value="संध्याकाळी">संध्याकाळी</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">वेळ (Time)</label>
                    <input
                      type="text"
                      value={inviteTime}
                      onChange={(e) => setInviteTime(e.target.value)}
                      className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1">उत्सव वर्ष (Ed. No.)</label>
                    <input
                      type="text"
                      value={inviteEdition}
                      onChange={(e) => setInviteEdition(e.target.value)}
                      className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                    />
                  </div>
                </div>

                {inviteType !== 'general_custom' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">ध्वजारोहण शुभहस्ते (Chief Guest Name)</label>
                      <input
                        type="text"
                        value={inviteChiefGuest}
                        onChange={(e) => setInviteChiefGuest(e.target.value)}
                        className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-bold"
                        placeholder="उदा. मा. श्री. तानाजी शामराव ताराम"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">हुद्दा / पद (Designation)</label>
                      <input
                        type="text"
                        value={inviteGuestDesignation}
                        onChange={(e) => setInviteGuestDesignation(e.target.value)}
                        className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white text-sm"
                      />
                    </div>
                  </>
                )}

                {/* Recipient selector for single Preview / WhatsApp JPG + Logo option */}
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      सिंगल कार्ड / WhatsApp नाव (ऐच्छिक)
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={inviteShowLogo}
                        onChange={e => setInviteShowLogo(e.target.checked)}
                        className="accent-rose-600"
                      />
                      संस्थेचा लोगो दाखवा
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={currentDirectors.some(d => d.name === invitePreviewRecipient) ? invitePreviewRecipient : ''}
                      onChange={e => setInvitePreviewRecipient(e.target.value)}
                      className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-white text-xs font-bold"
                    >
                      <option value="">कोरे कार्ड (नाव मोकळे ठेवा)</option>
                      {currentDirectors.map(d => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={invitePreviewRecipient}
                      onChange={e => setInvitePreviewRecipient(e.target.value)}
                      placeholder="किंवा प्राप्तकर्त्याचे नाव लिहा..."
                      className="w-full p-2 border dark:border-slate-600 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-white text-xs font-bold"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t dark:border-slate-700 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isExportingInviteJpg}
                      onClick={() => handleExportInvitationJpg(false)}
                      className="bg-amber-600 hover:bg-amber-700 text-white py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition shadow-sm font-bold text-xs disabled:opacity-50"
                    >
                      <ImageIcon size={16} /> JPG डाउनलोड
                    </button>
                    <button
                      type="button"
                      disabled={isExportingInviteJpg}
                      onClick={() => handleExportInvitationJpg(true)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition shadow-sm font-bold text-xs disabled:opacity-50"
                    >
                      <Share2 size={16} /> WhatsApp (JPG)
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePrintInvitation('directors')}
                    className="w-full bg-rose-600 text-white py-2.5 rounded-lg flex items-center justify-center gap-2 hover:bg-rose-700 transition shadow-sm font-bold text-sm"
                  >
                    <Printer size={18} /> संचालक निमंत्रण पत्रिका PDF (A4 वर २ कार्ड)
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePrintInvitation('blank')}
                    className="w-full bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-200 py-2.5 rounded-lg flex items-center justify-center gap-2 hover:bg-slate-200 dark:hover:bg-slate-600 transition font-bold text-sm border dark:border-slate-600"
                  >
                    <Download size={18} /> कोरी निमंत्रण पत्रिका PDF (Print Blank Card)
                  </button>
                </div>
              </div>
            </div>

            {/* Live Card Preview (1:1 identical with PDF & JPG export) */}
            <div className="xl:col-span-7 flex flex-col items-center justify-center p-3 sm:p-5 bg-slate-200/80 dark:bg-slate-950 rounded-xl border border-slate-300 dark:border-slate-800">
              <div className="w-full flex items-center justify-between mb-3">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                  Live Preview (निमंत्रण पत्रिका स्वरूप • {INVITATION_THEMES.find(t => t.id === inviteTheme)?.label})
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  185 × 125 mm • PDF / JPG तंतोतंत जुळणारे
                </span>
              </div>

              <FitPreviewBox>
                <div className="shadow-xl mx-auto" style={{ width: 'max-content' }}>
                  <InvitationCardSheet
                    ref={invitationPreviewRef}
                    {...buildInvitationCardProps(invitePreviewRecipient)}
                  />
                </div>
              </FitPreviewBox>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'official_letter' && (
        <div className="animate-fade-in space-y-5">
          {/* Quick Templates Strip */}
          <div className="bg-white dark:bg-slate-800 p-3 rounded-xl border dark:border-slate-700 shadow-sm flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                <Sparkles size={14} /> तयार नमुने (Templates):
              </span>
              <button
                type="button"
                onClick={() => applyLetterTemplate('godown_rent')}
                className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700 text-xs font-bold transition"
              >
                🏢 गोदाम भाडे पत्र (नमुना)
              </button>
              <button
                type="button"
                onClick={() => applyLetterTemplate('paddy_bill')}
                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-700 text-xs font-bold transition"
              >
                🌾 धान बिल पत्र
              </button>
              <button
                type="button"
                onClick={() => applyLetterTemplate('hundi_table')}
                className="px-2.5 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-900/40 text-cyan-800 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-700 text-xs font-bold transition"
              >
                📑 हुंडी सादर पत्र (टेबलसह)
              </button>
              <button
                type="button"
                onClick={() => applyLetterTemplate('bank_registrar')}
                className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-700 text-xs font-bold transition"
              >
                🏦 बँक / निबंधक पत्र
              </button>
              <button
                type="button"
                onClick={() => applyLetterTemplate('custom_note')}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 text-xs font-bold transition"
              >
                📝 मोकळी कस्टम नोट
              </button>
            </div>
            {editingLetterId && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                संपादन मोड (Editing Saved Letter)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Left Editor Form */}
            <div className="xl:col-span-5 bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border dark:border-slate-700 space-y-3 text-sm">
              <div className="flex items-center justify-between border-b dark:border-slate-700 pb-2">
                <h3 className="font-bold text-base text-slate-800 dark:text-white flex items-center gap-2">
                  <FileText className="text-indigo-600" size={18} /> अधिकृत पत्र / कस्टम नोट तपशील
                </h3>
                <button
                  type="button"
                  onClick={() => setShowLetterHeadConfig(prev => !prev)}
                  className="text-xs font-bold text-indigo-600 dark:text-indigo-300 hover:underline flex items-center gap-1"
                >
                  <Settings2 size={13} /> {showLetterHeadConfig ? 'लेटरहेड बंद' : 'लेटरहेड बदला'}
                </button>
              </div>

              {showLetterHeadConfig && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 space-y-2 text-xs">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">संस्थेचे नाव (शीर्षक)</label>
                    <input
                      type="text"
                      value={letterHeaderTitle}
                      onChange={e => setLetterHeaderTitle(e.target.value)}
                      className="w-full p-1.5 border dark:border-slate-600 rounded bg-white dark:bg-slate-800 dark:text-white font-bold"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">डावा उपमथळा (पत्ता)</label>
                      <input
                        type="text"
                        value={letterSubtitleLeft}
                        onChange={e => setLetterSubtitleLeft(e.target.value)}
                        className="w-full p-1.5 border dark:border-slate-600 rounded bg-white dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">उजवा उपमथळा (Email / फोन)</label>
                      <input
                        type="text"
                        value={letterSubtitleRight}
                        onChange={e => setLetterSubtitleRight(e.target.value)}
                        className="w-full p-1.5 border dark:border-slate-600 rounded bg-white dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">जावक क्रमांक (जा.क्र.)</label>
                <input
                  type="text"
                  value={letterOutwardNo}
                  onChange={e => setLetterOutwardNo(e.target.value)}
                  placeholder="उदा. जा.क्र./आविकास ईळदा/गोदाम भाडे/ ७०५/२६"
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-xs font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">ठिकाण</label>
                  <input
                    type="text"
                    value={letterPlacePrefix}
                    onChange={e => setLetterPlacePrefix(e.target.value)}
                    placeholder="उदा. ईळदा"
                    className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">दिनांक</label>
                  <input
                    type="date"
                    value={letterDate}
                    onChange={e => setLetterDate(e.target.value)}
                    className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-xs font-bold"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                  <label className="block text-xs font-bold text-slate-500">प्रती, पत्ता (रिकामे ठेवल्यास कस्टम नोट)</label>
                </div>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {LETTER_RECIPIENT_PRESETS.map(p => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setLetterRecipientText(p.text)}
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 hover:bg-indigo-100 dark:bg-slate-700 dark:hover:bg-indigo-900/50 text-slate-700 dark:text-slate-200 border dark:border-slate-600 transition"
                    >
                      + {p.label}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  value={letterRecipientText}
                  onChange={e => setLetterRecipientText(e.target.value)}
                  placeholder="मा. उपप्रादेशिक व्यवस्थापक साहेब, ..."
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">विषय:- *</label>
                <input
                  type="text"
                  value={letterSubject}
                  onChange={e => setLetterSubject(e.target.value)}
                  placeholder="उदा. गोदाम भाड्याचे पैसे मिळणेबाबत."
                  className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-xs font-bold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">संदर्भ:- (ऐच्छिक)</label>
                  <input
                    type="text"
                    value={letterReferenceText}
                    onChange={e => setLetterReferenceText(e.target.value)}
                    placeholder="उदा. शासन पत्र क्र. ..."
                    className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">अभिवादन</label>
                  <input
                    type="text"
                    value={letterSalutation}
                    onChange={e => setLetterSalutation(e.target.value)}
                    placeholder="उदा. महोदय, / महोदया,"
                    className="w-full p-2 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-xs font-bold"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-500">पत्राचा मजकूर / कस्टम नोट्स</label>
                  {letterTable.enabled && (
                    <button
                      type="button"
                      onClick={handleInsertTableMarker}
                      className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700 transition"
                      title="पत्रात हव्या त्या ठिकाणी [[TABLE]] टाकण्यासाठी"
                    >
                      + मजकुरात [[TABLE]] टाका
                    </button>
                  )}
                </div>
                <textarea
                  rows={6}
                  value={letterBodyText}
                  onChange={e => setLetterBodyText(e.target.value)}
                  placeholder="येथे तुमचा संपूर्ण मजकूर लिहा (दोन ओळी सोडल्यास नवीन परिच्छेद तयार होतो)..."
                  className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-xs leading-relaxed"
                />
              </div>

              {/* Optional Embedded Table Builder */}
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <FileSpreadsheet size={14} className="text-cyan-600 dark:text-cyan-400" />
                      पत्रातील टेबल / तक्ता (ऐच्छिक)
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      हुंडी, धान बिल किंवा देयक तपशील पत्रात बॉर्डरसह जोडण्यासाठी
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleLetterTable}
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold transition border ${
                      letterTable.enabled
                        ? 'bg-cyan-600 text-white border-cyan-600'
                        : 'bg-white dark:bg-slate-800 text-cyan-700 dark:text-cyan-300 border-cyan-300 dark:border-cyan-700 hover:bg-cyan-50'
                    }`}
                  >
                    {letterTable.enabled ? 'चालू (बंद करा)' : '+ टेबल जोडा'}
                  </button>
                </div>

                {letterTable.enabled && (
                  <div className="space-y-2.5 pt-2 border-t dark:border-slate-700">
                    {/* Quick Table Presets */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-slate-500">तयार टेबल:</span>
                      {LETTER_TABLE_PRESETS.map(p => (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => setLetterTable(p.build())}
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white dark:bg-slate-800 hover:bg-cyan-50 dark:hover:bg-cyan-900/30 text-slate-700 dark:text-slate-200 border dark:border-slate-600 transition"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    {/* Placement + Numeral Style + Optional Caption */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">पत्रातील टेबलची जागा</label>
                        <select
                          value={letterTable.position || 'after_first_para'}
                          onChange={e =>
                            setLetterTable(prev => ({
                              ...prev,
                              position: e.target.value as OfficialLetterTable['position']
                            }))
                          }
                          className="w-full p-1.5 border dark:border-slate-600 rounded bg-white dark:bg-slate-800 dark:text-white text-[11px] font-bold"
                        >
                          <option value="after_first_para">१ल्या परिच्छेदानंतर (मधे)</option>
                          <option value="after_body">संपूर्ण मजकुराखाली</option>
                          <option value="before_body">मजकुराच्या वर</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">टेबलमधील अंक</label>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            type="button"
                            onClick={() => setLetterTable(prev => ({ ...prev, numeralStyle: 'en' }))}
                            className={`py-1 px-1.5 rounded border text-[10px] font-bold transition ${
                              letterTable.numeralStyle !== 'mr'
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            इंग्रजी (16, 526.00)
                          </button>
                          <button
                            type="button"
                            onClick={() => setLetterTable(prev => ({ ...prev, numeralStyle: 'mr' }))}
                            className={`py-1 px-1.5 rounded border text-[10px] font-bold transition ${
                              letterTable.numeralStyle === 'mr'
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            मराठी (१६, ५२६.००)
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <input
                        type="text"
                        value={letterTable.caption || ''}
                        onChange={e => setLetterTable(prev => ({ ...prev, caption: e.target.value }))}
                        placeholder="टेबल मथळा (ऐच्छिक — उदा. हुंडी सादर गोषवारा)"
                        className="w-full p-1.5 border dark:border-slate-600 rounded bg-white dark:bg-slate-800 dark:text-white text-[11px]"
                      />
                    </div>

                    {/* Editable Mini Spreadsheet */}
                    <div className="overflow-x-auto border dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800">
                      <table className="w-full border-collapse text-[11px]">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-700/70">
                            {letterTable.columns.map((col, colIdx) => (
                              <th key={colIdx} className="p-1 border-b border-r dark:border-slate-600 min-w-[74px]">
                                <div className="flex items-center gap-0.5">
                                  <input
                                    type="text"
                                    value={col}
                                    onChange={e =>
                                      setLetterTable(prev => ({
                                        ...prev,
                                        columns: prev.columns.map((c, i) => (i === colIdx ? e.target.value : c))
                                      }))
                                    }
                                    className="w-full px-1 py-0.5 bg-white dark:bg-slate-900 border dark:border-slate-600 rounded text-[11px] font-bold text-center text-slate-800 dark:text-white"
                                  />
                                  {letterTable.columns.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveTableColumn(colIdx)}
                                      className="p-0.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded shrink-0"
                                      title="स्तंभ काढा"
                                    >
                                      <X size={11} />
                                    </button>
                                  )}
                                </div>
                              </th>
                            ))}
                            <th className="p-1 border-b dark:border-slate-600 w-7 text-center">
                              <button
                                type="button"
                                onClick={handleAddTableColumn}
                                className="p-1 rounded bg-cyan-600 hover:bg-cyan-700 text-white"
                                title="नवीन स्तंभ (Column) जोडा"
                              >
                                <Plus size={12} />
                              </button>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {letterTable.rows.map((row, rIdx) => (
                            <tr key={row.id} className="border-b dark:border-slate-700/80">
                              {letterTable.columns.map((_, colIdx) => (
                                <td key={colIdx} className="p-1 border-r dark:border-slate-700/80">
                                  <input
                                    type="text"
                                    value={row.cells[colIdx] ?? ''}
                                    onChange={e => {
                                      const val = e.target.value;
                                      setLetterTable(prev => ({
                                        ...prev,
                                        rows: prev.rows.map((r, ri) =>
                                          ri === rIdx
                                            ? {
                                                ...r,
                                                cells: prev.columns.map((_, ci) =>
                                                  ci === colIdx ? val : (r.cells[ci] ?? '')
                                                )
                                              }
                                            : r
                                        )
                                      }));
                                    }}
                                    className="w-full px-1.5 py-0.5 bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 rounded text-[11px] text-center text-slate-800 dark:text-white"
                                  />
                                </td>
                              ))}
                              <td className="p-1 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTableRow(row.id)}
                                  disabled={letterTable.rows.length <= 1}
                                  className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded disabled:opacity-30"
                                  title="ओळ काढा"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </td>
                            </tr>
                          ))}
                          {letterTable.showTotalRow && letterTable.columns.length > 1 && (
                            <tr className="bg-amber-50/70 dark:bg-amber-900/20 font-bold">
                              {(() => {
                                const mergeCols = Math.max(
                                  1,
                                  Math.min(
                                    letterTable.totalMergeCols ?? (letterTable.columns.length >= 3 ? 2 : 1),
                                    letterTable.columns.length - 1
                                  )
                                );
                                return (
                                  <>
                                    <td
                                      colSpan={mergeCols}
                                      className="p-1 border-r dark:border-slate-700 text-center text-[11px] text-slate-700 dark:text-amber-200"
                                    >
                                      {letterTable.totalLabel || 'एकूण -'}
                                    </td>
                                    {letterTable.columns.slice(mergeCols).map((_, offset) => {
                                      const colIdx = mergeCols + offset;
                                      return (
                                        <td key={colIdx} className="p-1 border-r dark:border-slate-700">
                                          <input
                                            type="text"
                                            value={letterTable.totalOverrides?.[String(colIdx)] ?? ''}
                                            onChange={e => {
                                              const val = e.target.value;
                                              setLetterTable(prev => {
                                                const nextOverrides = { ...(prev.totalOverrides || {}) };
                                                if (val === '') delete nextOverrides[String(colIdx)];
                                                else nextOverrides[String(colIdx)] = val;
                                                return { ...prev, totalOverrides: nextOverrides };
                                              });
                                            }}
                                            placeholder={letterTableTotals[colIdx] || '-'}
                                            className="w-full px-1 py-0.5 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/70 rounded text-[11px] font-bold text-center text-slate-800 dark:text-amber-100 placeholder:text-emerald-700 dark:placeholder:text-emerald-300"
                                            title="रिकामे ठेवल्यास वरील अंकांची ऑटो बेरीज दिसेल"
                                          />
                                        </td>
                                      );
                                    })}
                                    <td className="p-1 text-center text-[10px] text-slate-400">∑</td>
                                  </>
                                );
                              })()}
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Row Add + Total Row Config Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleAddTableRow}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm"
                      >
                        <Plus size={13} /> नवीन ओळ जोडा
                      </button>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <label className="flex items-center gap-1 cursor-pointer font-bold text-slate-700 dark:text-slate-200">
                          <input
                            type="checkbox"
                            checked={Boolean(letterTable.showTotalRow)}
                            onChange={e =>
                              setLetterTable(prev => ({ ...prev, showTotalRow: e.target.checked }))
                            }
                            className="accent-cyan-600 rounded"
                          />
                          एकूण ओळ
                        </label>
                        {letterTable.showTotalRow && letterTable.columns.length > 1 && (
                          <>
                            <input
                              type="text"
                              value={letterTable.totalLabel ?? 'एकूण -'}
                              onChange={e =>
                                setLetterTable(prev => ({ ...prev, totalLabel: e.target.value }))
                              }
                              className="w-20 px-1.5 py-0.5 border dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-white"
                              title="एकूण ओळीचे लेबल"
                            />
                            <select
                              value={Math.max(
                                1,
                                Math.min(
                                  letterTable.totalMergeCols ?? (letterTable.columns.length >= 3 ? 2 : 1),
                                  letterTable.columns.length - 1
                                )
                              )}
                              onChange={e =>
                                setLetterTable(prev => ({
                                  ...prev,
                                  totalMergeCols: Number(e.target.value)
                                }))
                              }
                              className="px-1.5 py-0.5 border dark:border-slate-600 rounded bg-white dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-200"
                              title="पहिले किती कॉलम मर्ज करायचे"
                            >
                              {Array.from({ length: letterTable.columns.length - 1 }, (_, i) => i + 1).map(n => (
                                <option key={n} value={n}>
                                  {n} स्तंभ मर्ज
                                </option>
                              ))}
                            </select>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border dark:border-slate-700 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      सही / पदनाम मजकूर (मजकुराच्या १–२ ओळींखाली)
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      संस्थेचा रबर स्टॅम्प लावायचा असल्यास हे बंद (OFF) ठेवू शकता
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (letterSignatoryRole === 'none') {
                        setLetterSignatoryRole(lastActiveSignatoryRole);
                      } else {
                        setLastActiveSignatoryRole(letterSignatoryRole);
                        setLetterSignatoryRole('none');
                      }
                    }}
                    className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold transition border ${
                      letterSignatoryRole !== 'none'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {letterSignatoryRole !== 'none' ? 'चालू (ON)' : 'बंद (स्टॅम्प मोकळे)'}
                  </button>
                </div>

                {letterSignatoryRole !== 'none' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">सही / पदनाम</label>
                      <select
                        value={letterSignatoryRole}
                        onChange={e => {
                          const nextRole = e.target.value as 'secretary' | 'chairman' | 'both' | 'custom';
                          setLastActiveSignatoryRole(nextRole);
                          setLetterSignatoryRole(nextRole);
                        }}
                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white text-xs font-bold"
                      >
                        <option value="secretary">सचिव</option>
                        <option value="chairman">अध्यक्ष</option>
                        <option value="both">सचिव व अध्यक्ष दोन्ही</option>
                        <option value="custom">कस्टम नाव / पदनाम</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">सही खालील नाव (ऐच्छिक)</label>
                      <input
                        type="text"
                        value={letterSignatoryName}
                        onChange={e => setLetterSignatoryName(e.target.value)}
                        placeholder="उदा. श्री. सी. बी. बागडेरिया"
                        className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 dark:text-white text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-500 mb-1">प्रत माहितीस सादर (ऐच्छिक)</label>
                  <textarea
                    rows={2}
                    value={letterCopyToList}
                    onChange={e => setLetterCopyToList(e.target.value)}
                    placeholder="१) मा. अध्यक्ष साहेब..."
                    className="w-full p-1.5 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1">फॉन्ट साईज: {letterFontSize}px</label>
                  <input
                    type="range"
                    min={12}
                    max={17}
                    step={0.5}
                    value={letterFontSize}
                    onChange={e => setLetterFontSize(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t dark:border-slate-700">
                <button
                  type="button"
                  onClick={handleSaveOfficialLetter}
                  className="py-2.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
                >
                  <Save size={15} /> {editingLetterId ? 'अपडेट जतन करा' : 'जतन करा'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadLetterPdf}
                  disabled={isPrinting}
                  className="py-2.5 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition disabled:opacity-60"
                >
                  {isPrinting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                  A4 PDF डाउनलोड
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="py-2.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
                >
                  <Printer size={15} /> प्रिंट करा
                </button>
              </div>
            </div>

            {/* Right Live A4 Letterhead Preview */}
            <div className="xl:col-span-7 bg-slate-100 dark:bg-slate-950 p-3 sm:p-5 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center overflow-x-auto">
              <div className="w-full flex items-center justify-between mb-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Live A4 लेटरहेड प्रिव्ह्यू
                </span>
                <button
                  type="button"
                  onClick={() => setShowLetterPreviewMobile(p => !p)}
                  className="xl:hidden text-xs font-bold text-indigo-600 dark:text-indigo-300"
                >
                  {showLetterPreviewMobile ? 'लपवा' : 'दाखवा'}
                </button>
              </div>

              {showLetterPreviewMobile && (
                <div
                  className="bg-white text-black shadow-2xl border border-slate-300 w-full max-w-[210mm] min-h-[260mm] p-8 sm:p-12 flex flex-col"
                  style={{ fontFamily: "'DVOT SurekhMR', serif" }}
                  dangerouslySetInnerHTML={{ __html: renderOfficialLetterHtml() }}
                />
              )}
            </div>
          </div>

          {/* Saved Official Letters Register */}
          <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border dark:border-slate-700 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="font-bold text-base text-slate-800 dark:text-white flex items-center gap-2">
                <ClipboardList className="text-indigo-600" size={18} />
                जतन केलेली अधिकृत पत्रे व कस्टम नोट्स ({officialLetters.length})
              </h3>
              <SearchInput
                value={letterSearch}
                onChangeValue={setLetterSearch}
                placeholder="जा.क्र., विषय किंवा नावाने शोधा..."
                containerClassName="w-full sm:w-64"
                inputClassName="w-full pl-8 pr-8 py-1.5 text-xs border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-900 dark:text-white outline-none"
                leftIconSize={14}
              />
            </div>

            {filteredOfficialLetters.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                अद्याप कोणतेही जतन पत्र नाही. वरून नवीन पत्र तयार करून &quot;जतन करा&quot; दाबा.
              </div>
            ) : (
              <div className="divide-y dark:divide-slate-700">
                {filteredOfficialLetters.map(rec => (
                  <div key={rec.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-900/40 px-2 py-0.5 rounded">
                          {rec.outwardNo || 'कस्टम नोट'}
                        </span>
                        <span className="text-xs text-slate-500">{formatMarathiLongDate(rec.letterDate)}</span>
                        {rec.category === 'custom_note' && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                            नोट
                          </span>
                        )}
                        {rec.tableData?.enabled && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-50 dark:bg-cyan-900/40 text-cyan-700 dark:text-cyan-300">
                            📊 टेबल ({rec.tableData.rows?.length || 0} ओळी)
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-sm text-slate-800 dark:text-white truncate">
                        {rec.subject || '(विषय नाही)'}
                      </div>
                      {rec.recipientText && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          प्रती: {rec.recipientText.split('\n')[0]}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadOfficialLetter(rec, false)}
                        className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 text-xs font-bold flex items-center gap-1"
                      >
                        <Edit size={13} /> उघडा
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadOfficialLetter(rec, true)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1"
                        title="याच फॉरमॅटमध्ये नवीन प्रत बनवा"
                      >
                        <Copy size={13} /> प्रत
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteOfficialLetter(rec)}
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30"
                        title="पत्र काढा"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'board' && (
        <div className="animate-fade-in">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-2">
            <div className="bg-amber-50 dark:bg-amber-900/20 p-4 rounded-xl border border-amber-200">
              <h3 className="font-bold text-amber-800 dark:text-amber-400 flex items-center gap-2">
                <Briefcase size={20} /> Executive Board (कार्यकारी संचालक मंडळ)
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">सभासदांमधून संचालक निवडा.</p>
              <p className="text-xs font-bold mt-2 text-slate-500">Current Selection: {currentDirectors.length} Members</p>
            </div>
            <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border dark:border-slate-700 shadow-sm">
              <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2 mb-3">
                <Crown size={20} className="text-amber-500" /> Key Roles (पदाधिकारी निवड)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">Chairman (अध्यक्ष)</label>
                  <select value={chairmanId || ''} onChange={(e) => handleRoleUpdate('chairman', e.target.value)} className="w-full h-10 px-2 text-sm border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                    <option value="">-- Select --</option>
                    {currentDirectors.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">Vice-Chair 1 (उपाध्यक्ष)</label>
                  <select value={currentViceChairmanIds[0] || ''} onChange={(e) => handleRoleUpdate('viceChairman1', e.target.value)} className="w-full h-10 px-2 text-sm border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white">
                    <option value="">-- Select --</option>
                    {currentDirectors.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">Vice-Chair 2 (उपाध्यक्ष)</label>
                  <select value={currentViceChairmanIds[1] || ''} onChange={(e) => handleRoleUpdate('viceChairman2', e.target.value)} className="w-full h-10 px-2 text-sm border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white">
                    <option value="">-- Select --</option>
                    {currentDirectors.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:h-[550px]">
            <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border dark:border-slate-700 flex flex-col overflow-hidden max-h-[340px] md:max-h-none">
              <div className="p-3.5 sm:p-4 border-b dark:border-slate-700 bg-slate-50 dark:bg-slate-700/50">
                <h4 className="font-bold text-slate-700 dark:text-slate-300 mb-2 text-sm sm:text-base">Select From Members</h4>
                <SearchInput
                  placeholder="Search by name..."
                  value={boardSearch}
                  onChangeValue={setBoardSearch}
                  inputClassName="w-full pl-9 pr-8 p-2 rounded border dark:border-slate-600 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  leftIconSize={16}
                />
              </div>
              <div className="overflow-y-auto flex-1 p-2 space-y-1">
                {members.filter(m => !boardMemberIds.has(m.id) && (m.name.toLowerCase().includes(boardSearch.toLowerCase()) || (m.nameEn && m.nameEn.toLowerCase().includes(boardSearch.toLowerCase())) || m.memberNo.includes(boardSearch))).slice(0, 50).map(m => (
                  <div key={m.id} className="flex justify-between items-center p-2 hover:bg-slate-50 dark:hover:bg-slate-700 rounded transition border border-transparent hover:border-slate-200">
                    <div className="min-w-0 pr-2"><p className="text-sm font-bold text-slate-700 dark:text-slate-200 break-words">{m.name}</p><p className="text-xs text-slate-500">#{m.memberNo} | {m.village}</p></div>
                    <button onClick={() => toggleDirectorStatus(m.id)} className="p-1.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 rounded hover:bg-green-200 transition shrink-0"><UserPlus size={18} /></button>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border dark:border-slate-700 flex flex-col overflow-hidden max-h-[340px] md:max-h-none">
              <div className="p-3.5 sm:p-4 border-b dark:border-slate-700 bg-amber-50 dark:bg-amber-900/20"><h4 className="font-bold text-amber-800 dark:text-amber-400 text-sm sm:text-base">Current Board Members ({currentDirectors.length})</h4></div>
              <div className="overflow-y-auto flex-1 p-2 space-y-1">
                {currentDirectors.length === 0 ? <p className="text-center text-slate-400 text-sm py-8">No directors selected yet.</p> : currentDirectors.map(m => (
                  <div key={m.id} className={`flex justify-between items-center p-2 rounded border dark:border-slate-700 ${m.id === chairmanId ? 'bg-amber-100 border-amber-300 dark:bg-amber-900/40' : 'bg-slate-50 dark:bg-slate-700/30'}`}>
                    <div className="min-w-0 pr-2"><p className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 flex-wrap">{m.name}{m.id === chairmanId && <Crown size={14} className="text-amber-600 shrink-0" />}{currentViceChairmanIds.includes(m.id) && <Award size={14} className="text-blue-600 shrink-0" />}</p><p className="text-xs text-slate-500">#{m.memberNo} | {m.village}</p></div>
                    <button onClick={() => toggleDirectorStatus(m.id)} className="p-1.5 bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 rounded hover:bg-red-200 transition shrink-0"><UserMinus size={18} /></button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'allowance' && (
        <div className="animate-fade-in">
          <div className="bg-white dark:bg-slate-800 p-3.5 sm:p-4 rounded-xl shadow-sm border dark:border-slate-700 mb-3">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
              <h3 className="font-bold text-base sm:text-lg text-slate-800 dark:text-white flex items-center gap-2"><Banknote className="text-green-600 shrink-0" /> बैठक भत्ता (Meeting Allowance)</h3>
              <div className="flex gap-2">
                {isEditingRates ? (
                  <button onClick={handleSaveDefaultRates} className="flex items-center gap-1.5 bg-green-600 text-white px-3 py-1.5 rounded-lg hover:bg-green-700 transition font-bold text-xs sm:text-sm shadow-md"><Check size={15} /> Save Rates</button>
                ) : (
                  <button onClick={() => setIsEditingRates(true)} className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 px-3 py-1.5 rounded-lg hover:bg-slate-200 transition font-bold text-xs sm:text-sm border dark:border-slate-600"><Settings2 size={15} /> Edit Rates</button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 sm:gap-4 items-end">
              <div className="md:col-span-1">
                <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Select Meeting</label>
                <select value={allowanceMeetingId} onChange={e => setAllowanceMeetingId(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white text-sm">
                  <option value="">-- Select Meeting --</option>
                  {[...meetings].sort((a, b) => b.timestamp - a.timestamp).map(m => (<option key={m.id} value={m.id}>{m.title} ({formatDateMarathi(m.date)})</option>))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2 md:col-span-3 items-end">
                <div className="flex flex-col justify-end">
                  <label className="block text-[11px] sm:text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">Travel (प्रवास)</label>
                  <input type="number" min="0" disabled={!isEditingRates} value={rates.travel} onChange={e => setRates({ ...rates, travel: Number(e.target.value) })} className="w-full p-2 border dark:border-slate-600 rounded font-bold text-sm dark:bg-slate-900 dark:text-white" />
                </div>
                <div className="flex flex-col justify-end">
                  <label className="block text-[11px] sm:text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">Incidental (प्रासंगीक)</label>
                  <input type="number" min="0" disabled={!isEditingRates} value={rates.incidental} onChange={e => setRates({ ...rates, incidental: Number(e.target.value) })} className="w-full p-2 border dark:border-slate-600 rounded font-bold text-sm dark:bg-slate-900 dark:text-white" />
                </div>
                <div className="flex flex-col justify-end">
                  <label className="block text-[11px] sm:text-xs font-bold mb-1 text-slate-600 dark:text-slate-400">Meeting Fee (फी)</label>
                  <input type="number" min="0" disabled={!isEditingRates} value={rates.fee} onChange={e => setRates({ ...rates, fee: Number(e.target.value) })} className="w-full p-2 border dark:border-slate-600 rounded font-bold text-sm dark:bg-slate-900 dark:text-white" />
                </div>
              </div>
            </div>
            {allowanceMeetingId && (
              <div className="mt-4 flex justify-end gap-2 pt-3 border-t dark:border-slate-700">
                <button onClick={handlePrintAllowance} className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition font-bold text-sm"><Printer size={16} /> Print Voucher (A4 PDF)</button>
              </div>
            )}
          </div>
          {allowanceMeetingId ? (
            <>
              {/* Mobile Allowance Cards (< md) */}
              <div className="md:hidden bg-white dark:bg-slate-800 rounded-xl shadow-sm border dark:border-slate-700 overflow-hidden mb-3">
                <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border-b dark:border-slate-700 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">{allowanceData.length} उपस्थित संचालक</span>
                  <span className="font-black text-emerald-600 dark:text-emerald-400">एकूण: ₹{toMarathiNumber(allowanceTotal)}</span>
                </div>
                {allowanceData.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-400">या सभेसाठी उपस्थित संचालक नोंदलेले नाहीत.</p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-700">
                    {allowanceData.map((row, idx) => (
                      <div key={idx} className="p-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-slate-800 dark:text-white break-words">
                              {toMarathiNumber(idx + 1)}. {row.name}
                            </p>
                            <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 mt-0.5">
                              {row.designation}
                            </span>
                          </div>
                          <span className="font-black text-sm text-emerald-600 dark:text-emerald-400 shrink-0">
                            ₹{toMarathiNumber(row.total)}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 text-[11px] bg-slate-50 dark:bg-slate-900/50 p-2 rounded-lg text-slate-600 dark:text-slate-300">
                          <div>प्रवास: <strong className="text-slate-800 dark:text-white">₹{toMarathiNumber(row.travel)}</strong></div>
                          <div>प्रासंगीक: <strong className="text-slate-800 dark:text-white">₹{toMarathiNumber(row.incidental)}</strong></div>
                          <div>फी: <strong className="text-slate-800 dark:text-white">₹{toMarathiNumber(row.fee)}</strong></div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Printable / Desktop Voucher Sheet (stays mounted off-screen on <md so html2canvas captures clean A4) */}
              <div className="fixed -left-[9999px] top-0 w-[900px] md:static md:w-auto bg-white dark:bg-slate-800 rounded-xl shadow-sm border dark:border-slate-700 overflow-x-auto">
                <div ref={allowanceRef} className="bg-white dark:bg-slate-800 p-8 min-w-[900px] text-black dark:text-white">
                  <div className="text-center mb-2 border-b pb-4">
                    <h2 className="text-xl font-bold mb-1">{SOCIETY_FULL_NAME}</h2>
                    <h3 className="text-lg font-bold underline">Meeting Allowance Voucher (बैठक भत्ता बिल)</h3>
                    <p className="text-sm text-slate-500 mt-2">Meeting: {meetings.find(m => m.id === allowanceMeetingId)?.title} | Date: {formatDateMarathi(meetings.find(m => m.id === allowanceMeetingId)?.date || '')} | Venue: {meetings.find(m => m.id === allowanceMeetingId)?.venue || 'संस्थेच्या कार्यालयात'}</p>
                  </div>
                  <table className="w-full text-center border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-700">
                        <th className="border p-2">अ. क्र.</th>
                        <th className="border p-2 text-left">संचालकाचे नाव</th>
                        <th className="border p-2">पद</th>
                        <th className="border p-2">प्रवास भत्ता</th>
                        <th className="border p-2">प्रासंगीक खर्च</th>
                        <th className="border p-2">बैठक भत्ता</th>
                        <th className="border p-2 font-bold">एकूण</th>
                        <th className="border p-2 w-32">स्वाक्षरी</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allowanceData.map((row, idx) => (
                        <tr key={idx}>
                          <td className="border p-2">{toMarathiNumber(idx + 1)}</td>
                          <td className="border p-2 text-left font-medium">{row.name}</td>
                          <td className="border p-2">{row.designation}</td>
                          <td className="border p-2">{toMarathiNumber(row.travel)}</td>
                          <td className="border p-2">{toMarathiNumber(row.incidental)}</td>
                          <td className="border p-2">{toMarathiNumber(row.fee)}</td>
                          <td className="border p-2 font-bold">{toMarathiNumber(row.total)}</td>
                          <td className="border p-2"></td>
                        </tr>
                      ))}
                      <tr className="font-bold bg-slate-50 dark:bg-slate-900">
                        <td className="border p-2" colSpan={6}>एकूण (Total)</td>
                        <td className="border p-2">{toMarathiNumber(allowanceTotal)}</td>
                        <td className="border p-2"></td>
                      </tr>
                    </tbody>
                  </table>
                  <div className="mt-16 flex justify-between px-8 text-center font-bold">
                    <div className="w-[45%]">
                      <p>सचिव</p>
                      <p className="mt-8">___________</p>
                      <p className="text-[10px] mt-1 text-slate-500">{SOCIETY_FULL_NAME}</p>
                    </div>
                    <div className="w-[45%]">
                      <p>अध्यक्ष</p>
                      <p className="mt-8">___________</p>
                      <p className="text-[10px] mt-1 text-slate-500">{SOCIETY_FULL_NAME}</p>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (<div className="text-center py-12 text-slate-500 bg-slate-50 dark:bg-slate-800/50 rounded-xl border-dashed border-2">कृपया सभेची निवड करा.</div>)}
        </div>
      )}

      {activeTab === 'records' && (
        <div className="animate-fade-in">
          <div className="flex justify-end mb-3">
            <button onClick={() => { setEditingMeetingId(null); setTitle(''); setDate(format(new Date(), 'yyyy-MM-dd')); setVenue('संस्थेच्या कार्यालयात'); setType('Monthly'); setAttendeesCount(0); setSelectedAttendees(new Set()); setResolutions(''); setShowModal(true); }} className="w-full sm:w-auto bg-blue-600 text-white px-4 py-2.5 rounded-lg flex items-center justify-center gap-2 hover:bg-blue-700 transition shadow-sm font-bold text-sm"><Plus size={18} /> Record New Meeting</button>
          </div>
          {meetings.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-slate-800 rounded-xl border dark:border-slate-700"><Handshake size={48} className="mx-auto text-slate-300 mb-2" /><p className="text-slate-500 dark:text-slate-400">No meeting records found.</p></div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {[...meetings].sort((a, b) => b.timestamp - a.timestamp).map(meeting => (
                <div key={meeting.id} className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border dark:border-slate-700 overflow-hidden group">
                  <div className="p-3.5 sm:p-4 border-b dark:border-slate-700 bg-slate-50 dark:bg-slate-700/50 flex justify-between items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold text-base sm:text-lg text-slate-800 dark:text-white break-words">{meeting.title}</h3>
                      <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-1">
                        <span className="inline-flex items-center gap-1"><Calendar size={13} /> {formatDateMarathi(meeting.date)}</span>
                        <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-[11px] font-bold">{meeting.type}</span>
                        {meeting.venue && (
                          <span className="inline-flex items-center gap-1 text-xs"><MapPin size={12} /> {meeting.venue}</span>
                        )}
                        <span className="inline-flex items-center gap-1 text-xs"><Users size={12} /> {toMarathiNumber(meeting.attendees?.length || meeting.attendeesCount || 0)} उपस्थित</span>
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <button onClick={() => { setEditingMeetingId(meeting.id); setTitle(meeting.title); setDate(meeting.date); setVenue(meeting.venue || ''); setType(meeting.type); setAttendeesCount(meeting.attendeesCount); setResolutions(meeting.resolutions); setSelectedAttendees(new Set(meeting.attendees || [])); setShowModal(true); }} className="p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-600 rounded-lg transition" title="Edit"><Edit size={17} /></button>
                      <button onClick={() => initiateDeleteMeeting(meeting)} className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-slate-600 rounded-lg transition" title="Delete"><Trash2 size={17} /></button>
                    </div>
                  </div>
                  <div className="p-3.5 sm:p-4">
                    <div className="bg-slate-50 dark:bg-slate-900 p-3 sm:p-4 rounded-lg border dark:border-slate-700">
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-1.5">ठराव (Resolutions)</p>
                      <p className="text-slate-800 dark:text-white whitespace-pre-wrap text-sm break-words leading-relaxed">{meeting.resolutions}</p>
                    </div>
                    <div className="flex justify-end gap-2 mt-3 print:hidden">
                      <button
                        onClick={() => handlePrintMeetingRecord(meeting)}
                        className="flex items-center gap-2 px-4 py-2 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 rounded-lg hover:bg-blue-200 dark:hover:bg-blue-900/50 transition font-bold text-xs sm:text-sm"
                      >
                        <Printer size={15} /> Print Resolution
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm">
          <form onSubmit={handleSubmitMeeting} className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-lg border dark:border-slate-700 flex flex-col max-h-[90vh] overflow-hidden">
            <div className="shrink-0 p-3.5 sm:p-4 border-b dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 flex justify-between items-center">
              <h3 className="text-lg sm:text-xl font-bold text-slate-800 dark:text-white">{editingMeetingId ? 'Edit Meeting (सभा संपादन)' : 'Record Meeting (नवीन सभा नोंद)'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition"><X size={22} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              <div>
                <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Meeting Title * (सभेचे शीर्षक)</label>
                <input type="text" required value={title} onChange={e => setTitle(e.target.value)} placeholder="उदा. मासिक संचालक मंडळ सभा" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Date (दिनांक)</label>
                  <input type="date" required value={date} onChange={e => setDate(e.target.value)} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm [color-scheme:light] dark:[color-scheme:dark]" />
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Type (प्रकार)</label>
                  <select value={type} onChange={e => setType(e.target.value as any)} className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm">
                    <option value="Monthly">Monthly (मासिक)</option>
                    <option value="AGM">AGM (वार्षिक आमसभा)</option>
                    <option value="Emergency">Emergency (तातडीची)</option>
                    <option value="Committee">Committee (समिती)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Venue (सभेचे स्थळ)</label>
                <input type="text" value={venue} onChange={e => setVenue(e.target.value)} placeholder="उदा. संस्थेच्या कार्यालयात" className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-medium mb-1.5 text-slate-700 dark:text-slate-300">उपस्थित संचालक (Select Attendees - {selectedAttendees.size})</label>
                <div className="max-h-40 overflow-y-auto border dark:border-slate-600 rounded-lg p-2 bg-slate-50 dark:bg-slate-900 space-y-0.5">
                  {currentDirectors.length === 0 ? (
                    <p className="text-xs text-slate-400 p-2 text-center">Directors टॅबमध्ये संचालक निवडा.</p>
                  ) : currentDirectors.map(d => (
                    <div key={d.id} className="flex items-center gap-2 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded cursor-pointer" onClick={() => { const n = new Set(selectedAttendees); n.has(d.name) ? n.delete(d.name) : n.add(d.name); setSelectedAttendees(n); }}>
                      {selectedAttendees.has(d.name) ? <CheckSquare size={16} className="text-blue-600 shrink-0" /> : <Square size={16} className="shrink-0" />}
                      <span className="text-sm text-slate-800 dark:text-slate-200">{d.name} <span className="text-xs text-slate-400">({getDisplayDesignation(d)})</span></span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Resolutions * (इतिवृत्त / ठराव)</label>
                <textarea required rows={5} value={resolutions} onChange={e => setResolutions(e.target.value)} placeholder="सभेचे ठराव येथे लिहा..." className="w-full p-2 border dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-sm" />
              </div>
            </div>
            <div className="shrink-0 p-3.5 sm:p-4 border-t dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 flex gap-3">
              <button type="button" onClick={() => setShowModal(false)} className="flex-1 py-2.5 border dark:border-slate-600 rounded-xl text-slate-700 dark:text-slate-300 font-semibold text-sm hover:bg-slate-100 dark:hover:bg-slate-700 transition">रद्द करा</button>
              <button type="submit" className="flex-1 bg-blue-600 text-white py-2.5 rounded-xl font-bold hover:bg-blue-700 transition flex items-center justify-center gap-2 text-sm shadow-sm"><Save size={18} /> Save Record</button>
            </div>
          </form>
        </div>
      )}
    </div>

    {activeTab === 'official_letter' && (
      <div
        className="hidden print:block bg-white text-black p-[18mm] min-h-[297mm]"
        style={{ fontFamily: "'DVOT SurekhMR', serif" }}
        dangerouslySetInnerHTML={{ __html: renderOfficialLetterHtml() }}
      />
    )}

    {activeTab === 'records' && printingMeeting && (
      <div className="hidden print:block bg-white text-black p-[16mm] min-h-[297mm]" style={{ fontFamily: "'Nirmala UI', 'Noto Sans Devanagari', Arial, sans-serif" }}>
        <div className="text-center border-b-2 border-black pb-3 mb-4">
          <h1 className="text-lg font-bold">{SOCIETY_FULL_NAME}</h1>
          <p className="text-xs mt-0.5">{DEFAULT_LETTER_SUBTITLE_LEFT}</p>
          <h2 className="text-base font-bold underline mt-2">सभेचे इतिवृत्त व ठराव (Meeting Resolution)</h2>
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-sm font-semibold border-b border-slate-300 pb-2 mb-4">
          <span>सभा: {printingMeeting.title} ({printingMeeting.type})</span>
          <span>दिनांक: {formatDateMarathi(printingMeeting.date)}</span>
          <span>स्थळ: {printingMeeting.venue || 'संस्थेच्या कार्यालयात'}</span>
        </div>
        {printingMeeting.attendees && printingMeeting.attendees.length > 0 && (
          <div className="mb-4 text-xs border border-slate-300 p-2.5 rounded">
            <p className="font-bold mb-1">उपस्थित संचालक ({toMarathiNumber(printingMeeting.attendees.length)}):</p>
            <p>{printingMeeting.attendees.join(', ')}</p>
          </div>
        )}
        <div className="text-sm leading-relaxed whitespace-pre-wrap border border-slate-400 p-4 rounded min-h-[120mm]">
          <p className="font-bold underline mb-2">ठराव:</p>
          {printingMeeting.resolutions}
        </div>
        <div className="mt-16 flex justify-between px-8 text-center text-sm font-bold">
          <div>
            <p>_____________________</p>
            <p className="mt-1">सचिव</p>
          </div>
          <div>
            <p>_____________________</p>
            <p className="mt-1">अध्यक्ष</p>
          </div>
        </div>
      </div>
    )}
    </>
  );
};

export default Meetings;

