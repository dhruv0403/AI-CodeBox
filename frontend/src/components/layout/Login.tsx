import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../../services/authService';
import { useAuthStore } from '../../stores/authStore';
import { useToastStore } from '../ui/Toast';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const setAuth = useAuthStore((state) => state.setAuth);
  const toast = useToastStore((s) => s.addToast);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { access_token } = await authService.login(email, password);
      localStorage.setItem('token', access_token);
      const user = await authService.getMe();
      setAuth(user, access_token);
      toast('Welcome back!', 'success');
      navigate('/');
    } catch (err: any) {
      toast(err.response?.data?.detail || 'Login failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950">
      {/* Left: Branding */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-cyan-600 via-blue-600 to-purple-700" />
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-20 left-20 w-72 h-72 bg-white rounded-full blur-3xl" />
          <div className="absolute bottom-20 right-20 w-96 h-96 bg-cyan-300 rounded-full blur-3xl" />
        </div>
        <div className="relative z-10 flex flex-col justify-center px-16 text-white">
          <div className="mb-8">
            <h2 className="text-3xl font-bold tracking-tight">AI CodeBox</h2>
          </div>
          <h1 className="text-4xl font-bold mb-4">Code. Review. Ship.</h1>
          <p className="text-lg text-white/80 max-w-md">
            Your all-in-one AI dev workspace. Write code in a Monaco editor, chat with AI, run it in a terminal, review it automatically — powered by any LLM you choose.
          </p>
          <div className="mt-10 flex flex-wrap gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5"> Multi-LLM Chat</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5"> AI Agent</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5"> Multi-File Agent</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5"> AI Code Review</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5"> XTerm Terminal</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5"> Prompt Templates</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5"> Code Execution</div>
            <div className="px-3 py-1.5 rounded-lg bg-white/10 backdrop-blur text-sm flex items-center gap-1.5"> Dark Mode</div>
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

          <h2 className="text-2xl font-bold text-slate-800 dark:text-white mb-1">Welcome back</h2>
          <p className="text-slate-500 dark:text-slate-400 mb-8">Sign in to your account to continue.</p>

          <form onSubmit={handleSubmit} className="space-y-5">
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
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 text-white font-medium hover:from-cyan-700 hover:to-blue-700 disabled:opacity-50 transition shadow-sm"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
            Don't have an account?{' '}
            <a href="/register" className="text-cyan-600 hover:text-cyan-700 font-medium">
              Create one
            </a>
          </p>
        </div>
      </div>
    </div>
    </>
  );
}
