import React, { useMemo, useState } from 'react';
import {
  UserCheck,
  Wallet,
  PiggyBank,
  Landmark,
  Wheat,
  FileText,
  Printer,
  ShieldAlert,
  Calendar,
  MapPin,
  CreditCard,
  Phone,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { calculateLoanInterest } from '../utils/loanCalculator';
import { PRIMARY_ADMIN_EMAIL } from '../utils/accessControl';

const formatRupees = (val: number) => `₹${Math.round(val || 0).toLocaleString('en-IN')}`;

const formatDateShort = (dateStr?: string) => {
  if (!dateStr) return '-';
  const parts = dateStr.split('T')[0].split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
};

const MyAccount: React.FC = () => {
  const {
    members,
    transactions,
    paddyFarmerProfiles,
    paddyTokens,
    nclRecords,
    settings,
    currentAccess,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'passbook' | 'paddy' | 'ncl'>('passbook');

  const member = members[0] || null;
  const todayIso = new Date().toISOString().split('T')[0];

  const loanCalc = useMemo(() => {
    if (!member || member.loanPrincipal <= 0) {
      return { interest: 0, totalPayable: member?.loanInterestDue || 0 };
    }
    const lastDate = member.lastLoanCalculationDate || member.originalLoanDate || todayIso;
    const calc = calculateLoanInterest(
      member.loanPrincipal,
      lastDate,
      todayIso,
      settings.financialYearStart || '2025-04-01',
      settings.financialYearEnd || '2026-03-31',
      true,
      member.originalLoanDate || lastDate,
      settings.firstYearInterestRate ?? 6,
      settings.subsequentYearInterestRate ?? 12,
      member.loanInterestDue || 0
    );
    const totalInt = (member.loanInterestDue || 0) + (calc.interest || 0);
    return {
      interest: totalInt,
      totalPayable: (member.loanPrincipal || 0) + totalInt,
    };
  }, [member, todayIso, settings]);

  const sortedTransactions = useMemo(() => {
    return [...transactions].sort(
      (a, b) => (b.date || '').localeCompare(a.date || '') || (b.timestamp || 0) - (a.timestamp || 0)
    );
  }, [transactions]);

  const paddySummary = useMemo(() => {
    return paddyTokens.reduce(
      (acc, t) => {
        acc.bags += Number(t.bags || 0);
        acc.weightQtl += Number(t.weightQtl || 0);
        acc.grossAmount += Number(t.grossAmount || 0);
        acc.paidAmount += Number(t.paidAmount || 0);
        return acc;
      },
      { bags: 0, weightQtl: 0, grossAmount: 0, paidAmount: 0 }
    );
  }, [paddyTokens]);

  if (!member) {
    return (
      <div className="p-4 md:p-6 max-w-3xl mx-auto">
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-amber-200 dark:border-amber-800 p-6 md:p-8 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 flex items-center justify-center">
            <ShieldAlert size={34} />
          </div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-white">
            सभासद खाते अद्याप जोडलेले नाही (Self Member View)
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto">
            तुमचा Google ईमेल (<span className="font-mono font-bold text-blue-600 dark:text-blue-400">{currentAccess?.email}</span>) मान्य आहे,
            परंतु अद्याप तुमचा सभासद क्रमांक (Member ID) लिंक केलेला नाही.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            कृपया Admin ({PRIMARY_ADMIN_EMAIL}) यांना Settings → User Access Control मधून तुमचे सभासद खाते लिंक करण्याची विनंती करा.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto pb-24 space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-slate-800 text-white rounded-2xl p-5 md:p-6 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/15 text-[11px] font-bold tracking-wide">
            <UserCheck size={14} />
            <span>स्वतःचे सभासद खाते (Self Member View)</span>
          </div>
          <h1 className="text-xl md:text-2xl font-extrabold">{member.name}</h1>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-blue-100">
            <span className="flex items-center gap-1">
              <FileText size={13} /> सभासद क्र.: <b>{member.memberNo}</b>
            </span>
            <span className="flex items-center gap-1">
              <MapPin size={13} /> गाव: <b>{member.village || '-'}</b>
            </span>
            {member.mobile && (
              <span className="flex items-center gap-1 numerals-en">
                <Phone size={13} /> {member.mobile}
              </span>
            )}
            {member.bankAccountNo && (
              <span className="flex items-center gap-1 numerals-en">
                <CreditCard size={13} /> खाते: {member.bankAccountNo}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="self-start md:self-center inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-blue-700 hover:bg-blue-50 font-bold text-xs shadow transition print:hidden"
        >
          <Printer size={16} />
          प्रिंट / PDF पासबुक
        </button>
      </div>

      {/* Balance Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>बचत शिल्लक (Savings)</span>
            <PiggyBank size={16} className="text-emerald-600" />
          </div>
          <div className="text-lg md:text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
            {formatRupees(member.savingsBalance)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>शेअर्स शिल्लक (Shares)</span>
            <Wallet size={16} className="text-blue-600" />
          </div>
          <div className="text-lg md:text-xl font-extrabold text-blue-600 dark:text-blue-400">
            {formatRupees(member.shareBalance)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>कर्ज मुद्दल (Loan)</span>
            <Landmark size={16} className="text-rose-600" />
          </div>
          <div className="text-lg md:text-xl font-extrabold text-rose-600 dark:text-rose-400">
            {formatRupees(member.loanPrincipal)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            अंदाजित व्याज: {formatRupees(loanCalc.interest)}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
            <span>एकूण देय कर्ज (Total Due)</span>
            <Wheat size={16} className="text-amber-600" />
          </div>
          <div className="text-lg md:text-xl font-extrabold text-amber-600 dark:text-amber-400">
            {formatRupees(loanCalc.totalPayable)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            मुदत ठेव (FD): {formatRupees(member.fdBalance)}
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-700 pb-2 print:hidden">
        <button
          type="button"
          onClick={() => setActiveTab('passbook')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            activeTab === 'passbook'
              ? 'bg-blue-600 text-white shadow'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
          }`}
        >
          माझे व्यवहार / पासबुक ({sortedTransactions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('paddy')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            activeTab === 'paddy'
              ? 'bg-emerald-600 text-white shadow'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
          }`}
        >
          माझे धान टोकन व पेमेंट ({paddyTokens.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ncl')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
            activeTab === 'ncl'
              ? 'bg-indigo-600 text-white shadow'
              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
          }`}
        >
          जमीन, ७/१२ व कर्ज मर्यादा ({nclRecords.length})
        </button>
      </div>

      {/* Tab 1: Passbook */}
      {activeTab === 'passbook' && (
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h3 className="font-bold text-sm text-slate-800 dark:text-white">
              वैयक्तिक व्यवहार नोंदवही (फक्त तुमचे खाते)
            </h3>
            <span className="text-xs text-slate-500">एकूण नोंदी: {sortedTransactions.length}</span>
          </div>
          {sortedTransactions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">कोणतेही व्यवहार नोंदलेले नाहीत.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                  <tr>
                    <th className="p-3">दिनांक</th>
                    <th className="p-3">खाते प्रकार</th>
                    <th className="p-3">तपशील</th>
                    <th className="p-3">प्रकार</th>
                    <th className="p-3 text-right">रक्कम</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {sortedTransactions.map(t => (
                    <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                      <td className="p-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={12} className="text-slate-400" />
                          {formatDateShort(t.date)}
                        </span>
                      </td>
                      <td className="p-3 font-semibold">{t.accountType}</td>
                      <td className="p-3 text-slate-600 dark:text-slate-300">{t.details}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            t.type === 'Credit'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                          }`}
                        >
                          {t.type === 'Credit' ? 'जमा (Credit)' : 'नावे (Debit)'}
                        </span>
                      </td>
                      <td className="p-3 text-right font-bold">{formatRupees(t.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Paddy Tokens */}
      {activeTab === 'paddy' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-emerald-50 dark:bg-emerald-900/20 p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300">एकूण पोती</div>
              <div className="text-lg font-extrabold text-emerald-800 dark:text-emerald-200">{paddySummary.bags}</div>
            </div>
            <div className="bg-blue-50 dark:bg-blue-900/20 p-3.5 rounded-xl border border-blue-200 dark:border-blue-800">
              <div className="text-[11px] text-blue-700 dark:text-blue-300">एकूण वजन (क्विंटल)</div>
              <div className="text-lg font-extrabold text-blue-800 dark:text-blue-200">
                {paddySummary.weightQtl.toFixed(2)} Qtl
              </div>
            </div>
            <div className="bg-amber-50 dark:bg-amber-900/20 p-3.5 rounded-xl border border-amber-200 dark:border-amber-800">
              <div className="text-[11px] text-amber-700 dark:text-amber-300">एकूण देय रक्कम</div>
              <div className="text-lg font-extrabold text-amber-800 dark:text-amber-200">
                {formatRupees(paddySummary.grossAmount)}
              </div>
            </div>
            <div className="bg-indigo-50 dark:bg-indigo-900/20 p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800">
              <div className="text-[11px] text-indigo-700 dark:text-indigo-300">जमा झालेली रक्कम</div>
              <div className="text-lg font-extrabold text-indigo-800 dark:text-indigo-200">
                {formatRupees(paddySummary.paidAmount)}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-800 dark:text-white">माझी धान टोकन व पेमेंट यादी</h3>
              <span className="text-xs text-slate-500">हंगामनिहाय नोंदी</span>
            </div>
            {paddyTokens.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">तुमच्या नावावर कोणतेही धान टोकन आढळले नाही.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-3">हंगाम / टोकन क्र.</th>
                      <th className="p-3">दिनांक</th>
                      <th className="p-3 text-right">पोती</th>
                      <th className="p-3 text-right">वजन (Qtl)</th>
                      <th className="p-3 text-right">एकूण रक्कम</th>
                      <th className="p-3 text-right">जमा रक्कम</th>
                      <th className="p-3">पेमेंट स्थिती / UTR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                    {paddyTokens.map(t => (
                      <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/30">
                        <td className="p-3 font-bold">
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 mr-1.5">
                            {t.season}
                          </span>
                          #{t.tokenNumber}
                        </td>
                        <td className="p-3 whitespace-nowrap">{formatDateShort(t.purchaseDate)}</td>
                        <td className="p-3 text-right">{t.bags}</td>
                        <td className="p-3 text-right">{Number(t.weightQtl || 0).toFixed(2)}</td>
                        <td className="p-3 text-right font-semibold">{formatRupees(t.grossAmount)}</td>
                        <td className="p-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {formatRupees(t.paidAmount)}
                        </td>
                        <td className="p-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              t.paymentStatus === 'Paid'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                : t.paymentStatus === 'Partial'
                                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                                  : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                            }`}
                          >
                            {t.paymentStatus === 'Paid' ? (
                              <CheckCircle2 size={11} />
                            ) : t.paymentStatus === 'Partial' ? (
                              <Clock size={11} />
                            ) : (
                              <AlertCircle size={11} />
                            )}
                            {t.paymentStatus}
                          </span>
                          {t.utrOrRef && (
                            <div className="text-[10px] text-slate-500 mt-0.5 numerals-en">UTR: {t.utrOrRef}</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Land / 7/12 & NCL */}
      {activeTab === 'ncl' && (
        <div className="space-y-4">
          {paddyFarmerProfiles.length > 0 && (
            <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
              <h3 className="font-bold text-sm text-slate-800 dark:text-white">माझी ७/१२ व शेतकरी नोंद</h3>
              {paddyFarmerProfiles.map(fp => (
                <div
                  key={fp.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-2"
                >
                  <div className="flex flex-wrap gap-3 text-xs">
                    <span>हंगाम: <b>{fp.season}</b></span>
                    <span>धान Farmer ID: <b className="numerals-en">{fp.paddyFarmerId}</b></span>
                    {fp.govtFarmerId && <span>शासकीय ७/१२ ID: <b className="numerals-en">{fp.govtFarmerId}</b></span>}
                    <span>एकूण धान क्षेत्र: <b>{(fp.totalPaddyAreaHa || 0).toFixed(2)} Ha</b></span>
                  </div>
                  {fp.satbaraList && fp.satbaraList.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {fp.satbaraList.map(sb => (
                        <span
                          key={sb.id}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]"
                        >
                          गट क्र. {sb.gutNo} ({sb.paddyAreaHa} Ha)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
            <h3 className="font-bold text-sm text-slate-800 dark:text-white mb-3">कर्ज मर्यादा (NCL) तपशील</h3>
            {nclRecords.length === 0 ? (
              <p className="text-xs text-slate-500">NCL मर्यादा नोंद उपलब्ध नाही.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {nclRecords.map(r => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 text-xs space-y-1"
                  >
                    <div>महसूल मंडळ: <b>{r.revenueCircle}</b></div>
                    <div>एकूण क्षेत्र: <b>{r.landArea} एकर</b> (ओलिताखालील धान: {r.wetPaddyAcres} एकर)</div>
                    {r.recommendedCash !== undefined && (
                      <div>शिफारस मर्यादा: <b>{formatRupees(r.recommendedCash)}</b></div>
                    )}
                    {r.inspectorCash !== undefined && (
                      <div>मंजूर कर्ज मर्यादा: <b className="text-indigo-700 dark:text-indigo-300">{formatRupees(r.inspectorCash)}</b></div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MyAccount;
