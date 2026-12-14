import React from 'react';
import { toNoticeMarathiDigits } from '../utils/noticeExportUtils';

export type InvitationThemeId =
  | 'classic_bw'
  | 'tricolor'
  | 'royal_maroon'
  | 'mangal_toran'
  | 'paddy_harvest';

export interface InvitationThemeMeta {
  id: InvitationThemeId;
  label: string;
  subtitle: string;
  swatchColors: [string, string, string];
}

export const INVITATION_THEMES: InvitationThemeMeta[] = [
  {
    id: 'tricolor',
    label: 'तिरंगा गौरव',
    subtitle: '१५ ऑगस्ट / २६ जानेवारी',
    swatchColors: ['#ff9933', '#ffffff', '#138808']
  },
  {
    id: 'royal_maroon',
    label: 'शाही सुवर्ण',
    subtitle: 'सत्कार / व्हीआयपी / आमंत्रित',
    swatchColors: ['#7f1d1d', '#f59e0b', '#fef3c7']
  },
  {
    id: 'mangal_toran',
    label: 'मंगल तोरण',
    subtitle: 'शुभारंभ / वर्धापन / सोहळा',
    swatchColors: ['#c2410c', '#fbbf24', '#15803d']
  },
  {
    id: 'paddy_harvest',
    label: 'धान समृद्धी',
    subtitle: 'खरेदी शुभारंभ / मेळावा',
    swatchColors: ['#065f46', '#f59e0b', '#d1fae5']
  },
  {
    id: 'classic_bw',
    label: 'साधी प्रिंट (B&W)',
    subtitle: 'पारंपारिक काळी-पांढरी',
    swatchColors: ['#1e293b', '#94a3b8', '#ffffff']
  }
];

export interface InvitationContentPreset {
  id: string;
  label: string;
  inviteType: '15aug' | '26jan' | 'custom' | 'general_custom';
  recommendedTheme: InvitationThemeId;
  heading: string;
  showFlags: boolean;
  showLogo: boolean;
  venue?: string;
  body?: string;
  customEventName?: string;
}

export const INVITATION_CONTENT_PRESETS: InvitationContentPreset[] = [
  {
    id: 'paddy_opening',
    label: '🌾 धान खरेदी शुभारंभ',
    inviteType: 'general_custom',
    recommendedTheme: 'paddy_harvest',
    heading: '❖ धान खरेदी केंद्र शुभारंभ निमंत्रण ❖',
    showFlags: false,
    showLogo: true,
    venue: 'संस्थेचे धान खरेदी केंद्र / गोदाम, ईळदा',
    body: 'आपणास सस्नेह कळविण्यात येते की, संस्थेच्या वतीने आधारभूत धान खरेदी केंद्राचा शुभारंभ व काटा पूजन समारंभ आयोजित करण्यात आला आहे. तरी या मंगल प्रसंगी आपली स्नेहपूर्ण उपस्थिती प्रार्थनीय आहे.'
  },
  {
    id: 'farmer_meet',
    label: '🤝 शेतकरी मेळावा / सभा',
    inviteType: 'general_custom',
    recommendedTheme: 'paddy_harvest',
    heading: '❖ शेतकरी व सभासद मेळावा निमंत्रण ❖',
    showFlags: false,
    showLogo: true,
    venue: 'संस्थेच्या सभागृहात / कार्यालयात',
    body: 'आपणास कळविण्यात येते की, संस्थेमार्फत पिक कर्ज वितरण, शासकीय व्याज सवलत व धान खरेदी नियोजनाबाबत विशेष शेतकरी व सभासद मार्गदर्शन मेळाव्याचे आयोजन करण्यात आले आहे. तरी वेळेवर उपस्थित राहावे ही नम्र विनंती.'
  },
  {
    id: 'felicitation',
    label: '🏆 सत्कार / सन्मान सोहळा',
    inviteType: 'general_custom',
    recommendedTheme: 'royal_maroon',
    heading: '❖ सस्नेह निमंत्रण ❖',
    showFlags: false,
    showLogo: true,
    venue: 'संस्थेच्या कार्यालयात',
    body: 'आपणास अत्यंत आनंदाने कळविण्यात येते की, संस्थेच्या वतीने मान्यवर पदाधिकारी व प्रगतशील सभासदांचा भव्य सत्कार समारंभ आयोजित करण्यात आला आहे. तरी या गौरवास्पद सोहळ्यास आपली उपस्थिती प्रार्थनीय आहे.'
  },
  {
    id: 'anniversary',
    label: '🪔 वर्धापन दिन / मंगल सोहळा',
    inviteType: 'general_custom',
    recommendedTheme: 'mangal_toran',
    heading: '❀ निमंत्रण पत्रिका ❀',
    showFlags: false,
    showLogo: true,
    venue: 'संस्थेच्या कार्यालयात, ईळदा',
    body: 'आपणास सस्नेह कळविण्यात येते की, संस्थेच्या वर्धापन दिनानिमित्त स्नेहभेट व विशेष कार्यक्रमाचे आयोजन केले आहे. तरी सदर आनंददायी कार्यक्रमास उपस्थित राहून कार्यक्रमाची शोभा वाढवावी ही नम्र विनंती.'
  }
];

export interface InvitationCardSheetProps {
  theme: InvitationThemeId;
  societyName: string;
  societySubline?: string;
  heading: string;
  recipientName: string;
  isGeneralCustom: boolean;
  formattedDate: string;
  day: string;
  period: string;
  time: string;
  eventName: string;
  chiefGuest: string;
  guestDesignation: string;
  customBody: string;
  customVenue: string;
  showFlags: boolean;
  showSocietyLogo: boolean;
  footerTitle?: string;
  footerSub?: string;
}

const TricolorFlagMark: React.FC<{ width?: number }> = ({ width = 88 }) => (
  <svg viewBox="0 0 100 24" style={{ width: `${width}px`, height: `${Math.round(width * 0.24)}px`, display: 'inline-block', verticalAlign: 'middle' }}>
    <path d="M 0 6 Q 25 2 50 6 T 100 6 L 100 12 Q 75 12 50 16 T 0 16 Z" fill="#FF9933" />
    <path d="M 0 11 Q 25 7 50 11 T 100 11 L 100 17 Q 75 17 50 21 T 0 21 Z" fill="#FFFFFF" />
    <path d="M 0 16 Q 25 12 50 16 T 100 16 L 100 22 Q 75 22 50 26 T 0 26 Z" fill="#138808" />
    <circle cx="50" cy="13.5" r="2.5" fill="none" stroke="#000080" strokeWidth="0.6" />
  </svg>
);

const MangoToranStrip: React.FC = () => (
  <svg viewBox="0 0 700 26" style={{ width: '100%', height: '24px', display: 'block' }} preserveAspectRatio="none">
    <path d="M 0 3 Q 350 7 700 3" stroke="#92400e" strokeWidth="2.2" fill="none" />
    {Array.from({ length: 14 }).map((_, i) => {
      const cx = 25 + i * 50;
      return (
        <g key={i}>
          <path d={`M ${cx - 10} 4 Q ${cx - 4} 20 ${cx} 24 Q ${cx + 4} 20 ${cx + 10} 4 Z`} fill="#15803d" stroke="#14532d" strokeWidth="0.6" />
          <circle cx={cx} cy={7} r="5.2" fill={i % 2 === 0 ? '#f59e0b' : '#ea580c'} />
          <circle cx={cx} cy={7} r="2.1" fill="#fef08a" />
        </g>
      );
    })}
  </svg>
);

export const buildInvitationWhatsappText = (props: InvitationCardSheetProps): string => {
  const recipientLine =
    props.recipientName && !props.recipientName.startsWith('___')
      ? `🙏 *सप्रेम निमंत्रण — मा. ${props.recipientName} यांना*`
      : `🙏 *सस्नेह निमंत्रण पत्रिका*`;

  const dateInfo = `📅 *दिनांक:* ${toNoticeMarathiDigits(props.formattedDate)} (${props.day}) | 🕒 *वेळ:* ${
    props.period !== 'none' ? `${props.period} ` : ''
  }${toNoticeMarathiDigits(props.time)} वा.`;

  const mainText = props.isGeneralCustom
    ? `${props.customBody}\n${dateInfo}${props.customVenue ? `\n📍 *स्थळ:* ${props.customVenue}` : ''}`
    : `दि. *${toNoticeMarathiDigits(props.formattedDate)}* (${props.day}) रोजी ${
        props.period !== 'none' ? `${props.period} ` : ''
      }ठीक *${toNoticeMarathiDigits(props.time)}* वाजता *${props.eventName}* ध्वजारोहण मा. श्री. *${
        props.chiefGuest || 'अध्यक्ष महोदय'
      }* (${props.guestDesignation}) यांचे शुभहस्ते होत आहे.\nतरी सदर कार्यक्रमास आपली उपस्थिती प्रार्थनीय आहे.`;

  return [
    `🏛️ *${props.societyName}*`,
    `📩 *${props.heading}*`,
    recipientLine,
    `──────────────────`,
    mainText,
    `──────────────────`,
    `_${props.footerTitle || 'आपले विनीत'}: ${props.footerSub || 'संचालक मंडळ तथा सचिव व कर्मचारी'}_`
  ].join('\n');
};

/**
 * Shared 185mm x 125mm landscape invitation card used identically across Live Preview,
 * A4 2-up PDF printing, JPG download, and WhatsApp sharing.
 */
const InvitationCardSheet = React.forwardRef<HTMLDivElement, InvitationCardSheetProps>(
  (
    {
      theme,
      societyName,
      societySubline = 'ता. अर्जुनी/मोर. जि. गोंदिया',
      heading,
      recipientName,
      isGeneralCustom,
      formattedDate,
      day,
      period,
      time,
      eventName,
      chiefGuest,
      guestDesignation,
      customBody,
      customVenue,
      showFlags,
      showSocietyLogo,
      footerTitle = 'आपले विनीत',
      footerSub = 'संचालक मंडळ तथा सचिव व कर्मचारी'
    },
    ref
  ) => {
    const isBlank = !recipientName || recipientName.startsWith('___');
    const displayName = isBlank ? '' : recipientName;
    const displayMarathiDate = toNoticeMarathiDigits(formattedDate);
    const displayMarathiTime = toNoticeMarathiDigits(time);

    const isClassic = theme === 'classic_bw';
    const isTricolor = theme === 'tricolor';
    const isRoyal = theme === 'royal_maroon';
    const isMangal = theme === 'mangal_toran';
    const isPaddy = theme === 'paddy_harvest';

    const outerBg = isRoyal
      ? '#fffcf5'
      : isMangal
      ? '#fffbeb'
      : isPaddy
      ? '#f8fafc'
      : '#ffffff';

    const outerBorder = isClassic
      ? '5px double #000000'
      : isTricolor
      ? '3px solid #138808'
      : isRoyal
      ? '4px double #b45309'
      : isMangal
      ? '4px solid #c2410c'
      : '3px solid #065f46';

    const headingColor = isRoyal
      ? '#7f1d1d'
      : isMangal
      ? '#9a3412'
      : isPaddy
      ? '#065f46'
      : isTricolor
      ? '#1e3a8a'
      : '#000000';

    const renderBody = () => {
      if (isGeneralCustom) {
        return (
          <>
            <p
              style={{
                textIndent: '42px',
                margin: 0,
                textAlign: 'justify',
                fontWeight: isClassic ? 700 : 600,
                whiteSpace: 'pre-line',
                color: '#111827'
              }}
            >
              {customBody}
            </p>
            <div
              style={{
                marginTop: '10px',
                padding: isClassic ? '4px 0' : '6px 12px',
                borderRadius: isClassic ? '0' : '8px',
                backgroundColor: isRoyal
                  ? '#fef3c7'
                  : isMangal
                  ? '#ffedd5'
                  : isPaddy
                  ? '#ecfdf5'
                  : isTricolor
                  ? '#f0fdf4'
                  : 'transparent',
                border: isClassic ? 'none' : `1px solid ${isRoyal ? '#f59e0b' : isMangal ? '#fb923c' : '#a7f3d0'}`,
                textAlign: 'center',
                fontWeight: 800,
                fontSize: '14px',
                color: headingColor
              }}
            >
              दि. {displayMarathiDate} ({day}) • {period !== 'none' ? `${period} ` : ''}
              {displayMarathiTime} वा.{customVenue ? ` • स्थळ: ${customVenue}` : ''}
            </div>
          </>
        );
      }

      return (
        <>
          <p style={{ textIndent: '42px', margin: 0, textAlign: 'justify', fontWeight: isClassic ? 700 : 600, color: '#111827' }}>
            आपणास कळविण्यात येते की दि. <strong>{displayMarathiDate}</strong> रोज <strong>{day}</strong> ला{' '}
            {period !== 'none' ? <strong>{period} </strong> : null}
            ठीक <strong>{displayMarathiTime}</strong> वाजता <strong>{eventName}</strong> ध्वजारोहण मा. श्री.{' '}
            <strong>{chiefGuest || '__________________'}</strong> {guestDesignation} {societyName} यांचे शुभ हस्ते होत आहे.
          </p>
          <p
            style={{
              textAlign: 'center',
              marginTop: '9px',
              marginBottom: 0,
              fontWeight: 800,
              fontSize: '16px',
              letterSpacing: '0.4px',
              color: headingColor
            }}
          >
            तरी सदर कार्यक्रमास आपली उपस्थिती प्रार्थनीय आहे.
          </p>
        </>
      );
    };

    const renderRecipientRow = () => (
      <p style={{ margin: '0 0 8px 0', fontWeight: 800, fontSize: '16.5px', color: '#0f172a' }}>
        श्री/श्रीमती{' '}
        <span
          style={{
            borderBottom: `2px solid ${isRoyal ? '#991b1b' : isPaddy ? '#065f46' : isMangal ? '#c2410c' : '#000000'}`,
            padding: '0 10px',
            minWidth: '380px',
            display: 'inline-block',
            textAlign: 'center',
            fontWeight: 800,
            margin: '0 4px',
            color: isRoyal ? '#7f1d1d' : '#000000'
          }}
        >
          {displayName}
        </span>{' '}
        स.न.वि.वि.
      </p>
    );

    const renderFooter = (bgHex: string, textHex: string, subHex: string, borderTopColor: string) => (
      <div
        style={{
          marginTop: 'auto',
          borderTop: `1.5px solid ${borderTopColor}`,
          backgroundColor: bgHex,
          padding: isClassic ? '6px 0 0 0' : '6px 14px',
          textAlign: 'center',
          fontWeight: 800,
          lineHeight: 1.35
        }}
      >
        <div style={{ fontSize: '14.5px', textDecoration: 'underline', color: textHex }}>{footerTitle}</div>
        <div style={{ fontSize: '12.5px', color: subHex, marginTop: '2px' }}>{footerSub}</div>
        <div style={{ fontSize: '11.5px', color: subHex }}>{societyName}</div>
      </div>
    );

    const cardFrameStyle: React.CSSProperties = {
      width: '185mm',
      height: '125mm',
      boxSizing: 'border-box',
      backgroundColor: outerBg,
      color: '#000000',
      border: outerBorder,
      fontFamily: "'Noto Sans Devanagari', 'Nirmala UI', 'Mangal', Georgia, serif",
      display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      overflow: 'hidden',
      borderRadius: isClassic ? '0px' : '10px'
    };

    // 1. PADDY HARVEST THEME (Emerald + Gold Bar + Transparent Golden Paddy Stalks)
    if (isPaddy) {
      return (
        <div ref={ref} style={cardFrameStyle}>
          <div
            style={{
              display: 'table',
              width: '100%',
              backgroundColor: '#065f46',
              color: '#ffffff',
              padding: '0 14px',
              borderBottom: '4px solid #f59e0b'
            }}
          >
            <div style={{ display: 'table-row' }}>
              <div style={{ display: 'table-cell', width: '74px', verticalAlign: 'bottom', textAlign: 'left', paddingTop: '6px', lineHeight: 0 }}>
                <img src="./paddy-poster-left.png" alt="धान" width={68} height={68} style={{ width: '68px', height: '68px', display: 'inline-block', verticalAlign: 'bottom' }} />
              </div>
              <div style={{ display: 'table-cell', verticalAlign: 'middle', textAlign: 'center', padding: '8px 8px' }}>
                {showSocietyLogo && (
                  <img
                    src="./icon-512.png"
                    alt="Logo"
                    width={32}
                    height={32}
                    style={{ width: '32px', height: '32px', borderRadius: '50%', display: 'inline-block', verticalAlign: 'middle', marginBottom: '2px', border: '1.5px solid #fbbf24' }}
                  />
                )}
                <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#ecfdf5', lineHeight: 1.25 }}>{societyName}</div>
                <div style={{ fontSize: '11px', fontWeight: 600, color: '#a7f3d0', marginTop: '1px' }}>{societySubline}</div>
              </div>
              <div style={{ display: 'table-cell', width: '74px', verticalAlign: 'bottom', textAlign: 'right', paddingTop: '6px', lineHeight: 0 }}>
                <img src="./paddy-poster-right.png" alt="धान" width={68} height={68} style={{ width: '68px', height: '68px', display: 'inline-block', verticalAlign: 'bottom' }} />
              </div>
            </div>
          </div>

          <div style={{ padding: '12px 24px 10px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div style={{ textAlign: 'center', margin: '2px 0' }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '3px 20px',
                  borderRadius: '999px',
                  backgroundColor: '#d1fae5',
                  border: '1px solid #059669',
                  fontSize: '18.5px',
                  fontWeight: 900,
                  color: '#064e3b'
                }}
              >
                {heading}
              </span>
            </div>

            <div style={{ fontSize: '15.5px', lineHeight: 1.6, margin: '4px 0' }}>
              {renderRecipientRow()}
              {renderBody()}
            </div>

            {renderFooter('#ecfdf5', '#065f46', '#047857', '#a7f3d0')}
          </div>
        </div>
      );
    }

    // 2. ROYAL MAROON & GOLD THEME
    if (isRoyal) {
      return (
        <div ref={ref} style={{ ...cardFrameStyle, padding: '8px', backgroundColor: '#fff7ed' }}>
          <div
            style={{
              flex: 1,
              border: '1.5px solid #d97706',
              borderRadius: '6px',
              backgroundColor: '#fffcf5',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden'
            }}
          >
            <div
              style={{
                display: 'table',
                width: '100%',
                backgroundColor: '#7f1d1d',
                color: '#fef3c7',
                padding: '9px 18px',
                borderBottom: '3px solid #f59e0b'
              }}
            >
              <div style={{ display: 'table-row' }}>
                <div style={{ display: 'table-cell', width: '56px', verticalAlign: 'middle', textAlign: 'left' }}>
                  {showSocietyLogo ? (
                    <img
                      src="./icon-512.png"
                      alt="Logo"
                      width={46}
                      height={46}
                      style={{ width: '46px', height: '46px', borderRadius: '50%', display: 'inline-block', verticalAlign: 'middle', border: '2px solid #fbbf24' }}
                    />
                  ) : (
                    <span style={{ fontSize: '20px', color: '#fbbf24' }}>❖</span>
                  )}
                </div>
                <div style={{ display: 'table-cell', verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ fontSize: '14.5px', fontWeight: 900, color: '#ffffff' }}>{societyName}</div>
                  <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#fde68a', marginTop: '2px' }}>{societySubline}</div>
                </div>
                <div style={{ display: 'table-cell', width: '56px', verticalAlign: 'middle', textAlign: 'right' }}>
                  {showFlags ? <TricolorFlagMark width={54} /> : <span style={{ fontSize: '20px', color: '#fbbf24' }}>❖</span>}
                </div>
              </div>
            </div>

            <div style={{ padding: '10px 22px 10px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ textAlign: 'center', margin: '2px 0' }}>
                <div style={{ display: 'inline-block', borderBottom: '2px solid #d97706', paddingBottom: '2px', fontSize: '20px', fontWeight: 900, color: '#7f1d1d' }}>
                  {heading}
                </div>
              </div>

              <div style={{ fontSize: '15.5px', lineHeight: 1.62, margin: '4px 0' }}>
                {renderRecipientRow()}
                {renderBody()}
              </div>

              {renderFooter('#fef3c7', '#7f1d1d', '#92400e', '#f59e0b')}
            </div>
          </div>
        </div>
      );
    }

    // 3. MANGAL TORAN FESTIVE THEME
    if (isMangal) {
      return (
        <div ref={ref} style={cardFrameStyle}>
          <MangoToranStrip />
          <div style={{ padding: '4px 24px 12px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div style={{ display: 'table', width: '100%', borderBottom: '1.5px solid #fdba74', paddingBottom: '6px' }}>
              <div style={{ display: 'table-row' }}>
                <div style={{ display: 'table-cell', width: '52px', verticalAlign: 'middle', textAlign: 'left' }}>
                  {showSocietyLogo ? (
                    <img
                      src="./icon-512.png"
                      alt="Logo"
                      width={44}
                      height={44}
                      style={{ width: '44px', height: '44px', borderRadius: '50%', display: 'inline-block', verticalAlign: 'middle', border: '2px solid #ea580c' }}
                    />
                  ) : (
                    <span style={{ fontSize: '20px', color: '#c2410c' }}>🪷</span>
                  )}
                </div>
                <div style={{ display: 'table-cell', verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ fontSize: '15.5px', fontWeight: 900, color: '#9a3412' }}>{societyName}</div>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#c2410c' }}>{societySubline}</div>
                </div>
                <div style={{ display: 'table-cell', width: '52px', verticalAlign: 'middle', textAlign: 'right' }}>
                  {showFlags ? <TricolorFlagMark width={52} /> : <span style={{ fontSize: '20px', color: '#c2410c' }}>🪔</span>}
                </div>
              </div>
            </div>

            <div style={{ textAlign: 'center', margin: '3px 0' }}>
              <span
                style={{
                  display: 'inline-block',
                  padding: '3px 18px',
                  borderRadius: '8px',
                  backgroundColor: '#ffedd5',
                  border: '1px solid #fb923c',
                  fontSize: '19px',
                  fontWeight: 900,
                  color: '#9a3412'
                }}
              >
                {heading}
              </span>
            </div>

            <div style={{ fontSize: '15.5px', lineHeight: 1.6, margin: '2px 0' }}>
              {renderRecipientRow()}
              {renderBody()}
            </div>

            {renderFooter('#ffedd5', '#9a3412', '#c2410c', '#fb923c')}
          </div>
        </div>
      );
    }

    // 4. TRICOLOR PATRIOTIC THEME
    if (isTricolor) {
      return (
        <div ref={ref} style={cardFrameStyle}>
          {/* Top Tricolor Ribbon */}
          <div style={{ height: '9px', width: '100%', display: 'table' }}>
            <div style={{ display: 'table-row' }}>
              <div style={{ display: 'table-cell', width: '34%', backgroundColor: '#FF9933' }} />
              <div style={{ display: 'table-cell', width: '32%', backgroundColor: '#ffffff' }} />
              <div style={{ display: 'table-cell', width: '34%', backgroundColor: '#138808' }} />
            </div>
          </div>

          <div style={{ padding: '10px 24px 8px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
            <div style={{ display: 'table', width: '100%', borderBottom: '1.5px solid #cbd5e1', paddingBottom: '6px' }}>
              <div style={{ display: 'table-row' }}>
                <div style={{ display: 'table-cell', width: '54px', verticalAlign: 'middle', textAlign: 'left' }}>
                  {showSocietyLogo && (
                    <img
                      src="./icon-512.png"
                      alt="Logo"
                      width={44}
                      height={44}
                      style={{ width: '44px', height: '44px', borderRadius: '50%', display: 'inline-block', verticalAlign: 'middle', border: '1.5px solid #1e3a8a' }}
                    />
                  )}
                </div>
                <div style={{ display: 'table-cell', verticalAlign: 'middle', textAlign: 'center' }}>
                  <div style={{ fontSize: '16px', fontWeight: 900, color: '#0f172a' }}>{societyName}</div>
                  <div style={{ fontSize: '11.5px', fontWeight: 700, color: '#475569' }}>{societySubline}</div>
                </div>
                <div style={{ display: 'table-cell', width: '54px', verticalAlign: 'middle', textAlign: 'right' }}>
                  {showSocietyLogo ? (
                    <span style={{ fontSize: '18px', color: '#138808', fontWeight: 900 }}>☸</span>
                  ) : null}
                </div>
              </div>
            </div>

            <div style={{ display: 'table', width: '100%', margin: '4px 0' }}>
              <div style={{ display: 'table-row' }}>
                <div style={{ display: 'table-cell', width: '96px', verticalAlign: 'middle', textAlign: 'left' }}>
                  {showFlags && <TricolorFlagMark width={92} />}
                </div>
                <div style={{ display: 'table-cell', verticalAlign: 'middle', textAlign: 'center' }}>
                  <span style={{ fontSize: '21px', fontWeight: 900, color: '#1e3a8a', textDecoration: 'underline' }}>
                    {heading}
                  </span>
                </div>
                <div style={{ display: 'table-cell', width: '96px', verticalAlign: 'middle', textAlign: 'right' }}>
                  {showFlags && <TricolorFlagMark width={92} />}
                </div>
              </div>
            </div>

            <div style={{ fontSize: '15.5px', lineHeight: 1.62, margin: '4px 0' }}>
              {renderRecipientRow()}
              {renderBody()}
            </div>

            {renderFooter('#f8fafc', '#1e3a8a', '#334155', '#cbd5e1')}
          </div>

          {/* Bottom Tricolor Ribbon */}
          <div style={{ height: '7px', width: '100%', display: 'table' }}>
            <div style={{ display: 'table-row' }}>
              <div style={{ display: 'table-cell', width: '34%', backgroundColor: '#138808' }} />
              <div style={{ display: 'table-cell', width: '32%', backgroundColor: '#ffffff' }} />
              <div style={{ display: 'table-cell', width: '34%', backgroundColor: '#FF9933' }} />
            </div>
          </div>
        </div>
      );
    }

    // 5. CLASSIC B&W THEME (Original Double-Border Ink-Saving Print)
    return (
      <div ref={ref} style={{ ...cardFrameStyle, padding: '18px 24px', justifyContent: 'space-between' }}>
        <div style={{ display: 'table', width: '100%', borderBottom: '1.5px solid #cbd5e1', paddingBottom: '6px' }}>
          <div style={{ display: 'table-row' }}>
            {showSocietyLogo && (
              <div style={{ display: 'table-cell', width: '48px', verticalAlign: 'middle', textAlign: 'left' }}>
                <img
                  src="./icon-512.png"
                  alt="Logo"
                  width={40}
                  height={40}
                  style={{ width: '40px', height: '40px', borderRadius: '50%', display: 'inline-block', verticalAlign: 'middle' }}
                />
              </div>
            )}
            <div style={{ display: 'table-cell', verticalAlign: 'middle', textAlign: 'center' }}>
              <h2 style={{ fontSize: '18px', fontWeight: 800, margin: 0, color: '#000000' }}>{societyName}</h2>
              <p style={{ fontSize: '12.5px', margin: '2px 0 0 0', color: '#475569', fontWeight: 700 }}>{societySubline}</p>
            </div>
            {showSocietyLogo && <div style={{ display: 'table-cell', width: '48px' }} />}
          </div>
        </div>

        <div style={{ display: 'table', width: '100%', margin: '4px 0' }}>
          <div style={{ display: 'table-row' }}>
            <div style={{ display: 'table-cell', width: '100px', verticalAlign: 'middle', textAlign: 'left' }}>
              {showFlags && <TricolorFlagMark width={92} />}
            </div>
            <div style={{ display: 'table-cell', verticalAlign: 'middle', textAlign: 'center' }}>
              <h3 style={{ fontSize: '21px', fontWeight: 800, textDecoration: 'underline', margin: 0, color: '#000000' }}>
                {heading}
              </h3>
            </div>
            <div style={{ display: 'table-cell', width: '100px', verticalAlign: 'middle', textAlign: 'right' }}>
              {showFlags && <TricolorFlagMark width={92} />}
            </div>
          </div>
        </div>

        <div style={{ margin: '4px 0', fontSize: '16px', lineHeight: 1.65, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div style={{ width: '100%' }}>
            {renderRecipientRow()}
            {renderBody()}
          </div>
        </div>

        {renderFooter('#ffffff', '#000000', '#334155', '#d1d5db')}
      </div>
    );
  }
);

InvitationCardSheet.displayName = 'InvitationCardSheet';

export default InvitationCardSheet;
