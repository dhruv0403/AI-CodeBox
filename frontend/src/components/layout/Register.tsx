import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../../services/authService';
import { useToastStore } from '../ui/Toast';

export default function Register() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const toast = useToastStore((s) => s.addToast);

  const passwordStrength = password.length === 0 ? 0 : password.length < 6 ? 1 : password.length < 10 ? 2 : 3;
  const strengthLabels = ['', 'Weak', 'Good', 'Strong'];
  const strengthColors = ['', 'bg-rose-500', 'bg-amber-500', 'bg-emerald-500'];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await authService.register(username, email, password);
      toast('Account created! Redirecting to login...', 'success');
      setTimeout(() => navigate('/login'), 1500);
    } catch (err: any) {
      toast(err.response?.data?.detail || 'Registration failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950">
      {/* Left: Branding */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-purple-600 via-blue-600 to-cyan-600" />
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-32 left-16 w-80 h-80 bg-white rounded-full blur-3xl" />
          <div className="absolute bottom-16 right-16 w-64 h-64 bg-purple-300 rounded-full blur-3xl" />
        </div>
        <div className="relative z-10 flex flex-col justify-center px-16 text-white">
          <div className="mb-8">
            <h2 className="text-3xl font-bold tracking-tight">AI CodeBox</h2>
          </div>
          <h1 className="text-4xl font-bold mb-4">Start building today.</h1>
          <p className="text-lg text-white/80 max-w-md">
            Join developers using AI to write, review, and ship code faster. Multi-LLM chat, AI agents, code review, terminal — all in one place.
          </p>
          <div className="mt-10 flex flex-wrap gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5">🤖 Multi-LLM Chat</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5">🧠 AI Agent</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5">📁 Multi-File Agent</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5">🔍 AI Code Review</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5">⌨️ XTerm Terminal</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5">📋 Prompt Templates</div>
          </div>
        </div>
      </div>

      {/* Right: Form */}
      <div className="flex-1 flex items-center justify-center px-6">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <span className="text-2xl font-bold bg-gradient-to-r from-cyan-600 to-blue-600 bg-clip-text text-transparent">
              AI CodeBox
            </span>
          </div>

          <h2 className="text-2xl font-bold text-slate-800 dark:text-white mb-1">Create your account</h2>
          <p className="text-slate-500 dark:text-slate-400 mb-8">Get started with AI CodeBox in seconds.</p>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 transition"
                placeholder="johndoe"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 transition"
                placeholder="you@example.com"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 transition"
                placeholder="••••••••"
                required
                minLength={6}
              />
              {password.length > 0 && (
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${strengthColors[passwordStrength]}`}
                      style={{ width: `${(passwordStrength / 3) * 100}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-500">{strengthLabels[passwordStrength]}</span>
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 text-white font-medium hover:from-cyan-700 hover:to-blue-700 disabled:opacity-50 transition shadow-sm"
            >
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Already have an account?{' '}
            <a href="/login" className="text-cyan-600 hover:text-cyan-700 font-medium">
              Sign in
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
