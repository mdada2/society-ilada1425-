import React, { useState } from 'react';
import { calculateLoanInterest } from '../utils/loanCalculator';
import { format, subMonths } from 'date-fns';
import { Calculator, IndianRupee, Sprout, Info, Coins, Calendar, Clock, Percent } from 'lucide-react';
import { useApp } from '../context/AppContext';
import StickyPageHeader from '../components/StickyPageHeader';

const LoanCalculatorPage = () => {
    const { settings } = useApp();
    const [activeTab, setActiveTab] = useState<'standard' | 'incentive' | 'monthly'>('standard');

    // Standard Calculator State
    const [principal, setPrincipal] = useState<number | ''>(50000);
    const [startDate, setStartDate] = useState('2022-04-01');
    const [endDate, setEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
    const [result, setResult] = useState<{ interest: number; breakdown: string[] } | null>(null);

    // Incentive Calculator State
    const [incPrincipal, setIncPrincipal] = useState<number | ''>(10000);
    const [incStartDate, setIncStartDate] = useState('2025-07-15');
    const [incEndDate, setIncEndDate] = useState('2026-06-30'); // Extended Default Date
    const [incResult, setIncResult] = useState<{ days: number; product: number; incentive: number } | null>(null);

    // Monthly / Rural Interest Calculator State
    const [monthlyPrincipal, setMonthlyPrincipal] = useState<number | ''>(100);
    const [monthlyRate, setMonthlyRate] = useState<number | ''>(5); // e.g. 5 Rs per 100 per month (5%)
    const [durationMode, setDurationMode] = useState<'months_days' | 'dates'>('months_days');
    const [inputMonths, setInputMonths] = useState<number | ''>(1);
    const [inputDays, setInputDays] = useState<number | ''>('');
    const [mStartDate, setMStartDate] = useState(format(subMonths(new Date(), 1), 'yyyy-MM-dd'));
    const [mEndDate, setMEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
    const [monthlyResult, setMonthlyResult] = useState<{
        principal: number;
        rate: number;
        months: number;
        days: number;
        totalDays: number;
        monthlyInterest: number;
        dailyInterest: number;
        totalInterest: number;
        totalAmount: number;
        annualRate: number;
    } | null>({
        principal: 100,
        rate: 5,
        months: 1,
        days: 0,
        totalDays: 30,
        monthlyInterest: 5,
        dailyInterest: 5 / 30,
        totalInterest: 5,
        totalAmount: 105,
        annualRate: 60,
    });

    const handleCalculate = (e: React.FormEvent) => {
        e.preventDefault();
        const p = Number(principal) || 0;
        const res = calculateLoanInterest(
            p,
            startDate,
            endDate,
            settings.financialYearStart,
            settings.financialYearEnd,
            false, // Show interest calculations for user reference
            startDate, // Use start date as original loan date for calculator
            settings.firstYearInterestRate || 6,
            settings.subsequentYearInterestRate || 12
        );
        setResult(res);
    };

    const handleIncentiveCalculate = (e: React.FormEvent) => {
        e.preventDefault();

        const p = Number(incPrincipal) || 0;
        const start = new Date(incStartDate);
        const end = new Date(incEndDate);
        const diffTime = Math.abs(end.getTime() - start.getTime());
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        const product = p * diffDays;
        // Formula: (Product * 3) / 36500
        const incentive = Math.round((product * 3) / 36500);

        setIncResult({
            days: diffDays,
            product: product,
            incentive: incentive
        });
    };

    const handleMonthlyCalculate = (e?: React.FormEvent) => {
        if (e) e.preventDefault();

        const p = Math.max(0, Number(monthlyPrincipal) || 0);
        const r = Math.max(0, Number(monthlyRate) || 0);

        let computedMonths = 0;
        let computedDays = 0;
        let computedTotalDays = 0;

        if (durationMode === 'months_days') {
            computedMonths = Math.max(0, Number(inputMonths) || 0);
            computedDays = Math.max(0, Number(inputDays) || 0);
            computedTotalDays = (computedMonths * 30) + computedDays;
        } else {
            const start = new Date(mStartDate);
            const end = new Date(mEndDate);
            if (end < start) {
                alert('समाप्ती तारीख (End Date) ही सुरुवात तारखेच्या नंतरची असावी!');
                return;
            }

            const diffTime = Math.abs(end.getTime() - start.getTime());
            computedTotalDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            let m = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
            let tempDate = new Date(start);
            tempDate.setMonth(tempDate.getMonth() + m);
            if (tempDate > end) {
                m--;
                tempDate = new Date(start);
                tempDate.setMonth(tempDate.getMonth() + m);
            }
            computedMonths = Math.max(0, m);
            computedDays = Math.max(0, Math.round((end.getTime() - tempDate.getTime()) / (1000 * 60 * 60 * 24)));
        }

        const mInterest = (p * r) / 100;
        const dInterest = mInterest / 30;
        const totInterest = Math.round(((computedMonths * mInterest) + (computedDays * dInterest)) * 100) / 100;
        const totAmount = Math.round((p + totInterest) * 100) / 100;

        setMonthlyResult({
            principal: p,
            rate: r,
            months: computedMonths,
            days: computedDays,
            totalDays: computedTotalDays,
            monthlyInterest: Math.round(mInterest * 100) / 100,
            dailyInterest: Math.round(dInterest * 100) / 100,
            totalInterest: totInterest,
            totalAmount: totAmount,
            annualRate: r * 12
        });
    };

    return (
        <div className="w-full min-w-0 p-3 sm:p-4 md:p-6 md:pt-1 pb-36 md:pb-10 max-w-3xl mx-auto overflow-x-clip">
            <StickyPageHeader
                className="-mx-3 sm:-mx-4 md:-mx-6 px-3 sm:px-4 md:px-6 pt-3 pb-2.5 mb-2"
                scrolledClassName="bg-slate-50/75 dark:bg-slate-900/75 backdrop-blur-lg border-b border-slate-200/80 dark:border-slate-700/80 shadow-md"
            >
                <h2 className="text-xl sm:text-2xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                    <Calculator className="text-blue-600 shrink-0" /> Calculators (कर्ज व्याज गणक)
                </h2>
            </StickyPageHeader>

            {/* Tabs */}
            <div className="flex flex-wrap sm:flex-nowrap gap-1.5 sm:gap-2 mb-4 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-xl border dark:border-slate-700">
                <button
                    onClick={() => setActiveTab('standard')}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 ${activeTab === 'standard' ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700/50'}`}
                >
                    <Calculator size={16} /> <span>Loan Interest (Liability)</span>
                </button>
                <button
                    onClick={() => setActiveTab('incentive')}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 ${activeTab === 'incentive' ? 'bg-white dark:bg-slate-700 text-amber-600 dark:text-amber-400 shadow-sm' : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700/50'}`}
                >
                    <Sprout size={16} /> <span>Dr. P. Deshmukh (Incentive)</span>
                </button>
                <button
                    onClick={() => {
                        setActiveTab('monthly');
                        handleMonthlyCalculate();
                    }}
                    className={`flex-1 py-2 px-3 rounded-lg text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 ${activeTab === 'monthly' ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm' : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700/50'}`}
                >
                    <Coins size={16} /> <span>दरमहा शेकडा व्याज (Monthly)</span>
                </button>
            </div>

            {activeTab === 'standard' && (
                <div className="animate-fade-in">
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-4 bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg border border-blue-100 dark:border-blue-800 flex gap-2">
                        <Info size={16} className="shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                        <span>Calculates interest payable by member. Uses FY settings ({format(new Date(settings.financialYearStart), 'dd-MM-yyyy')} to {format(new Date(settings.financialYearEnd), 'dd-MM-yyyy')}) for 0% logic.</span>
                    </p>

                    <div className="bg-white dark:bg-slate-800 p-4 md:p-6 rounded-xl shadow-sm border dark:border-slate-700 mb-4">
                        <form onSubmit={handleCalculate} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Principal Amount (₹)</label>
                                <div className="relative">
                                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                    <input
                                        type="number"
                                        value={principal === '' || principal === 0 ? '' : principal}
                                        onChange={(e) => setPrincipal(e.target.value === '' ? '' : Number(e.target.value))}
                                        onFocus={(e) => e.target.select()}
                                        placeholder="0"
                                        className="w-full pl-10 p-3 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none font-bold"
                                        min="0"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Start Date</label>
                                    <input
                                        type="date"
                                        value={startDate}
                                        onChange={(e) => setStartDate(e.target.value)}
                                        className="w-full p-3 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">End Date</label>
                                    <input
                                        type="date"
                                        value={endDate}
                                        onChange={(e) => setEndDate(e.target.value)}
                                        className="w-full p-3 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                className="w-full py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-bold transition shadow-lg"
                            >
                                Calculate Interest
                            </button>
                        </form>
                    </div>

                    {result && (
                        <div className="bg-white dark:bg-slate-800 p-4 md:p-6 rounded-xl shadow-sm border dark:border-slate-700 animate-fade-in">
                            <h3 className="text-lg font-bold text-slate-700 dark:text-slate-200 mb-4 border-b dark:border-slate-700 pb-2">Calculation Result</h3>

                            <div className="flex justify-between items-center mb-4 p-4 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-100 dark:border-green-800">
                                <span className="text-green-800 dark:text-green-300 font-medium">Total Interest Payable</span>
                                <span className="text-2xl font-bold text-green-700 dark:text-green-400">₹{result.interest.toLocaleString()}</span>
                            </div>

                            <div className="flex justify-between items-center mb-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-100 dark:border-blue-800">
                                <span className="text-blue-800 dark:text-blue-300 font-medium">Total Amount (Prin + Int)</span>
                                <span className="text-2xl font-bold text-blue-700 dark:text-blue-400">₹{((Number(principal) || 0) + result.interest).toLocaleString()}</span>
                            </div>

                            <div className="space-y-2">
                                <p className="text-xs font-bold text-slate-500 uppercase">Calculation Breakdown</p>
                                {result.breakdown.length === 0 ? (
                                    <p className="text-sm text-slate-500 italic">No interest accrued for this period.</p>
                                ) : (
                                    result.breakdown.map((line, idx) => (
                                        <div key={idx} className="text-sm text-slate-600 dark:text-slate-300 font-mono bg-slate-50 dark:bg-slate-900 p-2 rounded border dark:border-slate-700">
                                            {line}
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {activeTab === 'incentive' && (
                <div className="animate-fade-in">
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-4 bg-amber-50 dark:bg-amber-900/20 p-3 rounded-lg border border-amber-100 dark:border-amber-800 flex gap-2">
                        <Info size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                        <span>Calculates the 3% Incentive amount given to member. Formula: (Principal × Days × 3) / 36500.</span>
                    </p>

                    <div className="bg-white dark:bg-slate-800 p-4 md:p-6 rounded-xl shadow-sm border dark:border-slate-700 mb-4 border-l-4 border-l-amber-500">
                        <form onSubmit={handleIncentiveCalculate} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Loan Principal (मुद्दल)</label>
                                <div className="relative">
                                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                    <input
                                        type="number"
                                        value={incPrincipal === '' || incPrincipal === 0 ? '' : incPrincipal}
                                        onChange={(e) => setIncPrincipal(e.target.value === '' ? '' : Number(e.target.value))}
                                        onFocus={(e) => e.target.select()}
                                        placeholder="0"
                                        className="w-full pl-10 p-3 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 outline-none font-bold"
                                        min="0"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Loan Taken Date (उचल दिनांक)</label>
                                    <input
                                        type="date"
                                        value={incStartDate}
                                        onChange={(e) => setIncStartDate(e.target.value)}
                                        className="w-full p-3 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1 text-slate-700 dark:text-slate-300">Repayment Date (भरणा दिनांक)</label>
                                    <input
                                        type="date"
                                        value={incEndDate}
                                        onChange={(e) => setIncEndDate(e.target.value)}
                                        className="w-full p-3 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500 outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                    />
                                </div>
                            </div>

                            <button
                                type="submit"
                                className="w-full py-3 bg-amber-600 text-white rounded-lg hover:bg-amber-700 font-bold transition shadow-lg"
                            >
                                Calculate Incentive
                            </button>
                        </form>
                    </div>

                    {incResult && (
                        <div className="bg-white dark:bg-slate-800 p-4 md:p-6 rounded-xl shadow-sm border dark:border-slate-700 animate-fade-in">
                            <h3 className="text-lg font-bold text-slate-700 dark:text-slate-200 mb-4 border-b dark:border-slate-700 pb-2">Incentive Result</h3>

                            <div className="grid grid-cols-2 gap-4 mb-4">
                                <div className="p-3 bg-slate-50 dark:bg-slate-700 rounded-lg border dark:border-slate-600">
                                    <p className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase">Total Days</p>
                                    <p className="text-xl font-bold text-slate-800 dark:text-white">{incResult.days}</p>
                                </div>
                                <div className="p-3 bg-slate-50 dark:bg-slate-700 rounded-lg border dark:border-slate-600">
                                    <p className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase">Product (Prin × Days)</p>
                                    <p className="text-xl font-bold text-slate-800 dark:text-white">{incResult.product.toLocaleString()}</p>
                                </div>
                            </div>

                            <div className="flex justify-between items-center mb-2 p-4 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-100 dark:border-amber-800">
                                <div>
                                    <span className="text-amber-800 dark:text-amber-300 font-bold block">3% Incentive Amount</span>
                                    <span className="text-xs text-amber-700 dark:text-amber-400">(परत मिळणारे व्याज अनुदान)</span>
                                </div>
                                <span className="text-3xl font-bold text-amber-600 dark:text-amber-400">₹{incResult.incentive.toLocaleString()}</span>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {activeTab === 'monthly' && (
                <div className="animate-fade-in">
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-4 bg-emerald-50 dark:bg-emerald-900/20 p-3 rounded-lg border border-emerald-100 dark:border-emerald-800 flex gap-2">
                        <Info size={16} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                        <span>
                            <strong>दरमहा शेकडा व्याज गणक:</strong> स्थानिक/ग्रामीण व्यवहारांसाठी (उदा. ₹100 चे दरमहा ₹5 व्याज = एका महिन्यात मुद्दल + व्याज ₹105).
                        </span>
                    </p>

                    <div className="bg-white dark:bg-slate-800 p-4 md:p-6 rounded-xl shadow-sm border dark:border-slate-700 mb-4 border-l-4 border-l-emerald-500">
                        <form onSubmit={handleMonthlyCalculate} className="space-y-4">
                            {/* Principal Input */}
                            <div>
                                <label className="block text-sm font-bold mb-1 text-slate-700 dark:text-slate-300">
                                    मुद्दल रक्कम (Principal Amount ₹)
                                </label>
                                <div className="relative mb-2">
                                    <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                    <input
                                        type="number"
                                        value={monthlyPrincipal === '' || monthlyPrincipal === 0 ? '' : monthlyPrincipal}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setMonthlyPrincipal(val === '' ? '' : Number(val));
                                        }}
                                        onFocus={(e) => e.target.select()}
                                        placeholder="0"
                                        className="w-full pl-10 p-3 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none font-bold text-lg"
                                        min="0"
                                    />
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {[100, 500, 1000, 5000, 10000, 50000, 100000].map((amt) => (
                                        <button
                                            key={amt}
                                            type="button"
                                            onClick={() => setMonthlyPrincipal(amt)}
                                            className={`text-xs px-2.5 py-1 rounded-md font-semibold border transition ${
                                                monthlyPrincipal === amt
                                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-300 dark:border-emerald-700'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-600'
                                            }`}
                                        >
                                            ₹{amt >= 1000 ? `${amt / 1000}k` : amt}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Interest Rate Input */}
                            <div>
                                <label className="block text-sm font-bold mb-1 text-slate-700 dark:text-slate-300">
                                    दरमहा शेकडा व्याज दर (₹ Per ₹100 / Month)
                                </label>
                                <div className="relative mb-2">
                                    <Percent className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                    <input
                                        type="number"
                                        step="0.1"
                                        value={monthlyRate === '' || monthlyRate === 0 ? '' : monthlyRate}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setMonthlyRate(val === '' ? '' : Number(val));
                                        }}
                                        onFocus={(e) => e.target.select()}
                                        placeholder="0"
                                        className="w-full pl-10 p-3 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none font-bold text-lg"
                                        min="0"
                                    />
                                </div>
                                <div className="flex flex-wrap gap-1.5 items-center">
                                    <span className="text-xs text-slate-500 dark:text-slate-400 mr-1 font-medium">लोकप्रिय दर:</span>
                                    {[1, 1.5, 2, 2.5, 3, 5, 10, 15].map((rt) => (
                                        <button
                                            key={rt}
                                            type="button"
                                            onClick={() => setMonthlyRate(rt)}
                                            className={`text-xs px-2.5 py-1 rounded-md font-semibold border transition ${
                                                monthlyRate === rt
                                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-600'
                                            }`}
                                        >
                                            शेकडा ₹{rt}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Duration Mode Selection */}
                            <div className="pt-2">
                                <label className="block text-sm font-bold mb-2 text-slate-700 dark:text-slate-300">
                                    कालावधी पद्धत (Calculation By)
                                </label>
                                <div className="grid grid-cols-2 gap-2 mb-3">
                                    <button
                                        type="button"
                                        onClick={() => setDurationMode('months_days')}
                                        className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold border transition flex items-center justify-center gap-1.5 ${
                                            durationMode === 'months_days'
                                                ? 'bg-emerald-50 border-emerald-500 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-500 dark:text-emerald-300'
                                                : 'bg-slate-50 border-slate-200 text-slate-600 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-300'
                                        }`}
                                    >
                                        <Clock size={16} /> महिने व दिवस (Months & Days)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDurationMode('dates')}
                                        className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-bold border transition flex items-center justify-center gap-1.5 ${
                                            durationMode === 'dates'
                                                ? 'bg-emerald-50 border-emerald-500 text-emerald-700 dark:bg-emerald-900/30 dark:border-emerald-500 dark:text-emerald-300'
                                                : 'bg-slate-50 border-slate-200 text-slate-600 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-300'
                                        }`}
                                    >
                                        <Calendar size={16} /> तारखांनुसार (Date Range)
                                    </button>
                                </div>

                                {durationMode === 'months_days' ? (
                                    <div className="space-y-2">
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                                    महिने (Months)
                                                </label>
                                                <input
                                                    type="number"
                                                    value={inputMonths === '' || inputMonths === 0 ? '' : inputMonths}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        setInputMonths(val === '' ? '' : Number(val));
                                                    }}
                                                    onFocus={(e) => e.target.select()}
                                                    placeholder="0"
                                                    className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                                                    min="0"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                                    दिवस (Days)
                                                </label>
                                                <input
                                                    type="number"
                                                    value={inputDays === '' || inputDays === 0 ? '' : inputDays}
                                                    onChange={(e) => {
                                                        const val = e.target.value;
                                                        setInputDays(val === '' ? '' : Number(val));
                                                    }}
                                                    onFocus={(e) => e.target.select()}
                                                    placeholder="0"
                                                    className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                                                    min="0"
                                                    max="30"
                                                />
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {[
                                                { label: '१ महिना', m: 1, d: 0 },
                                                { label: '२ महिने', m: 2, d: 0 },
                                                { label: '३ महिने', m: 3, d: 0 },
                                                { label: '६ महिने', m: 6, d: 0 },
                                                { label: '१ वर्ष (१२ महिने)', m: 12, d: 0 },
                                            ].map((preset) => (
                                                <button
                                                    key={preset.label}
                                                    type="button"
                                                    onClick={() => {
                                                        setInputMonths(preset.m);
                                                        setInputDays('');
                                                    }}
                                                    className="text-xs px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-medium transition"
                                                >
                                                    {preset.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                                उचल / सुरुवात दिनांक (Start Date)
                                            </label>
                                            <input
                                                type="date"
                                                value={mStartDate}
                                                onChange={(e) => setMStartDate(e.target.value)}
                                                className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-emerald-500 [color-scheme:light] dark:[color-scheme:dark]"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                                                परतफेड / समाप्ती दिनांक (End Date)
                                            </label>
                                            <input
                                                type="date"
                                                value={mEndDate}
                                                onChange={(e) => setMEndDate(e.target.value)}
                                                className="w-full p-2.5 border dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white font-bold outline-none focus:ring-2 focus:ring-emerald-500 [color-scheme:light] dark:[color-scheme:dark]"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>

                            <button
                                type="submit"
                                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold transition shadow-lg flex items-center justify-center gap-2 text-base mt-2"
                            >
                                <Coins size={18} /> व्याज काढा (Calculate Interest)
                            </button>
                        </form>
                    </div>

                    {/* Results Display */}
                    {monthlyResult && (
                        <div className="bg-white dark:bg-slate-800 p-4 md:p-6 rounded-xl shadow-sm border dark:border-slate-700 animate-fade-in space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b dark:border-slate-700 pb-3">
                                <h3 className="text-base sm:text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                                    <Coins className="text-emerald-600 shrink-0" size={20} />
                                    <span>हिशोब तपशील <span className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">(Calculation Result)</span></span>
                                </h3>
                                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 shrink-0">
                                    दरमहा {monthlyResult.rate}% (₹{monthlyResult.rate} शेकडा)
                                </span>
                            </div>

                            {/* 4 Cards Grid */}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                <div className="p-3 bg-slate-50 dark:bg-slate-700/50 rounded-xl border dark:border-slate-700">
                                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">मुद्दल (Principal)</p>
                                    <p className="text-xl font-bold text-slate-800 dark:text-white mt-1">
                                        ₹{monthlyResult.principal.toLocaleString('en-IN')}
                                    </p>
                                </div>

                                <div className="p-3 bg-slate-50 dark:bg-slate-700/50 rounded-xl border dark:border-slate-700">
                                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">१ महिन्याचे व्याज</p>
                                    <p className="text-xl font-bold text-blue-600 dark:text-blue-400 mt-1">
                                        ₹{monthlyResult.monthlyInterest.toLocaleString('en-IN')}
                                    </p>
                                </div>

                                <div className="p-3 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-800">
                                    <p className="text-xs font-bold text-amber-800 dark:text-amber-300">एकूण व्याज (Interest)</p>
                                    <p className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1">
                                        ₹{monthlyResult.totalInterest.toLocaleString('en-IN')}
                                    </p>
                                </div>

                                <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 rounded-xl border border-emerald-200 dark:border-emerald-800">
                                    <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300">एकूण देय (Total)</p>
                                    <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                                        ₹{monthlyResult.totalAmount.toLocaleString('en-IN')}
                                    </p>
                                </div>
                            </div>

                            {/* Summary Highlight Banner */}
                            <div className="p-3.5 sm:p-4 bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-blue-500/10 rounded-xl border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                                <div>
                                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                                        कालावधी: <span className="font-bold text-slate-800 dark:text-slate-200">{monthlyResult.months} महिने {monthlyResult.days} दिवस</span>
                                        {monthlyResult.totalDays > 0 && <span className="text-slate-500"> (एकूण {monthlyResult.totalDays} दिवस)</span>}
                                    </p>
                                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                                        वार्षिक समतुल्य दर: <span className="font-bold text-slate-700 dark:text-slate-300">{monthlyResult.annualRate}% प्रति वर्ष</span> | एका दिवसाचे व्याज: <span className="font-bold text-slate-700 dark:text-slate-300">₹{monthlyResult.dailyInterest}</span>
                                    </p>
                                </div>
                                <div className="w-full sm:w-auto flex items-center justify-between sm:block sm:text-right border-t sm:border-t-0 border-emerald-200/70 dark:border-emerald-800/50 pt-2.5 sm:pt-0 shrink-0">
                                    <span className="text-xs font-medium text-slate-500 sm:block">मुद्दल + व्याज परतफेड</span>
                                    <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                                        ₹{monthlyResult.totalAmount.toLocaleString('en-IN')}
                                    </span>
                                </div>
                            </div>

                            {/* Breakdown Steps */}
                            <div className="space-y-1.5 pt-1">
                                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">हिशोबाची पायरीवार फोड (Step-by-Step Breakdown)</p>
                                <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 font-mono bg-slate-50 dark:bg-slate-900 p-3 rounded-lg border dark:border-slate-700 space-y-1.5 break-words">
                                    <div>१) १ महिन्याचे व्याज = मुद्दल (₹{monthlyResult.principal.toLocaleString('en-IN')}) × दर ({monthlyResult.rate}%) = <span className="font-bold text-blue-600">₹{monthlyResult.monthlyInterest}</span></div>
                                    {monthlyResult.days > 0 && (
                                        <div>२) १ दिवसाचे व्याज = महिन्याचे व्याज (₹{monthlyResult.monthlyInterest}) ÷ ३० दिवस = <span className="font-bold">₹{monthlyResult.dailyInterest}</span> प्रति दिवस</div>
                                    )}
                                    <div>
                                        {monthlyResult.days > 0 ? '३)' : '२)'} एकूण व्याज = ({monthlyResult.months} महिने × ₹{monthlyResult.monthlyInterest}) {monthlyResult.days > 0 ? `+ (${monthlyResult.days} दिवस × ₹${monthlyResult.dailyInterest})` : ''} = <span className="font-bold text-amber-600">₹{monthlyResult.totalInterest.toLocaleString('en-IN')}</span>
                                    </div>
                                    <div className="pt-1 border-t dark:border-slate-700 font-bold text-emerald-600 dark:text-emerald-400">
                                        👉 एकूण परतफेड रक्कम = मुद्दल (₹{monthlyResult.principal.toLocaleString('en-IN')}) + एकूण व्याज (₹{monthlyResult.totalInterest.toLocaleString('en-IN')}) = ₹{monthlyResult.totalAmount.toLocaleString('en-IN')}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default LoanCalculatorPage;
