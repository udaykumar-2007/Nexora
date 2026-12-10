import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext.jsx';

export default function VerifyOtpPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { verifyOtp, resendOtp } = useAuth();

  const [email, setEmail] = useState(location.state?.email || '');
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(location.state?.cooldown ?? 60);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleVerify = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!email.trim()) {
      setErrorMsg('Please enter your email address.');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setErrorMsg('Please enter the 6-digit numeric verification code.');
      return;
    }

    setVerifying(true);
    try {
      await verifyOtp({ email: email.trim(), otp: otp.trim() });
      toast.success('Email verified! Welcome to Nexora AI');
      navigate('/dashboard');
    } catch (err) {
      setErrorMsg(err.friendlyMessage || 'OTP verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) {
      setErrorMsg('Please enter your email address first.');
      return;
    }
    setErrorMsg('');
    setResending(true);
    try {
      const res = await resendOtp(email.trim());
      toast.success(res.message || 'New OTP sent');
      setCooldown(res.resendCooldownSeconds || 60);
    } catch (err) {
      const retryAfter = err?.response?.data?.details?.retryAfterSeconds;
      if (retryAfter) setCooldown(retryAfter);
      setErrorMsg(err.friendlyMessage || 'Could not resend verification code.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 bg-slate-50 dark:bg-[#0B0D12]">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center mb-7">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-500 flex items-center justify-center shadow-glow mb-4">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Verify Your Email</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 text-center">
            Enter the 6-digit OTP code sent to your inbox
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#171D29] border border-slate-200 dark:border-white/10 shadow-xl p-6 sm:p-8">
          {errorMsg && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-sm text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleVerify} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                6-Digit OTP Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full text-center font-mono text-2xl tracking-[0.5em] py-3 px-4 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:outline-none focus:border-violet-500"
              />
            </div>

            <button
              type="submit"
              disabled={verifying}
              className="w-full py-2.5 px-4 rounded-xl font-semibold text-sm text-white bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-glow flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{verifying ? 'Verifying...' : 'Verify & Activate Account'}</span>
            </button>
          </form>

          <div className="mt-5 pt-5 border-t border-slate-200 dark:border-white/10 flex items-center justify-between text-xs">
            <Link
              to="/login"
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Login
            </Link>

            <button
              type="button"
              onClick={handleResend}
              disabled={cooldown > 0 || resending}
              className="inline-flex items-center gap-1.5 font-semibold text-violet-600 dark:text-cyan-400 hover:underline disabled:opacity-50 disabled:no-underline"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
              {cooldown > 0 ? `Resend in ${cooldown}s` : resending ? 'Sending...' : 'Resend OTP'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
