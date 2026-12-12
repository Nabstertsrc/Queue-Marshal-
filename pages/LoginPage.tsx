
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { UserRole } from '../types';
import { LogoIcon } from '../components/icons/LogoIcon';
import AnimatedBackground from '../components/AnimatedBackground';

const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(UserRole.REQUESTER);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, signInWithGoogle } = useAuth();
  const navigate = useNavigate();

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle(role);
      navigate(role === UserRole.ADMIN ? '/admin' : '/');
    } catch (err: any) {
      setError(err.message || 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password, role);
      navigate(role === UserRole.ADMIN ? '/admin' : '/');
    } catch (err: any) {
      setError(err.message || 'Failed to log in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <AnimatedBackground />
      <div
        className="min-h-[100dvh] bg-transparent flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8"
        style={{
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 32px)',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 32px)'
        }}
      >
        <div className="sm:mx-auto sm:w-full sm:max-w-md animate-slide-up">
          <div className="flex justify-center">
            <LogoIcon className="h-12 w-auto sm:h-14" />
          </div>
          <h2 className="mt-4 sm:mt-6 text-center text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Welcome back
          </h2>
          <p className="mt-1 text-center text-sm text-dark-200">
            Sign in to your account
          </p>
        </div>

        <div className="mt-6 sm:mt-8 sm:mx-auto sm:w-full sm:max-w-md animate-slide-up" style={{ animationDelay: '0.1s' }}>
          <div className="glass rounded-2xl py-6 sm:py-8 px-5 sm:px-10 shadow-2xl">
            <form className="space-y-4 sm:space-y-5" onSubmit={handleSubmit}>
              {error && (
                <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-xl text-sm animate-fade-in" role="alert">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="email" className="block text-sm font-medium text-dark-100 mb-1.5">Email</label>
                <input id="email" name="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-4 py-3 bg-dark-700 border border-dark-500 rounded-xl text-white placeholder-dark-300 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all duration-200 text-sm" />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label htmlFor="password" className="block text-sm font-medium text-dark-100">Password</label>
                  <Link to="/reset-password" className="text-xs font-medium text-primary hover:text-primary-300 transition-colors">
                    Forgot password?
                  </Link>
                </div>
                <input id="password" name="password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 bg-dark-700 border border-dark-500 rounded-xl text-white placeholder-dark-300 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all duration-200 text-sm" />
              </div>

              {/* Role Selection */}
              <div>
                <label className="block text-sm font-medium text-dark-100 mb-2">I am a</label>
                <div className="flex bg-dark-700 rounded-xl p-1 border border-dark-500">
                  <button
                    type="button"
                    onClick={() => setRole(UserRole.REQUESTER)}
                    className={`flex-1 py-2.5 text-xs sm:text-sm font-medium rounded-lg transition-all duration-200 ${role === UserRole.REQUESTER
                      ? 'bg-primary text-dark-900 shadow-lg shadow-primary/25'
                      : 'text-dark-200 hover:text-white'
                      }`}
                  >
                    Requester
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole(UserRole.MARSHAL)}
                    className={`flex-1 py-2.5 text-xs sm:text-sm font-medium rounded-lg transition-all duration-200 ${role === UserRole.MARSHAL
                      ? 'bg-primary text-dark-900 shadow-lg shadow-primary/25'
                      : 'text-dark-200 hover:text-white'
                      }`}
                  >
                    Marshal
                  </button>
                </div>
              </div>

              <button type="submit" disabled={loading}
                className="w-full py-3 sm:py-3.5 px-4 bg-primary text-dark-900 font-semibold rounded-xl shadow-lg shadow-primary/25 hover:bg-primary-400 focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 text-sm">
                {loading ? (
                  <span className="flex items-center justify-center space-x-2">
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.37 0 0 5.37 0 12h4z" /></svg>
                    <span>Signing in...</span>
                  </span>
                ) : 'Sign In'}
              </button>
            </form>

            <div className="mt-5">
              <div className="relative mb-4">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-dark-500"></div>
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="px-3 bg-transparent text-dark-300">or</span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleGoogle}
                disabled={loading}
                className="w-full py-3 px-4 bg-white text-dark-900 font-semibold rounded-xl hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 flex items-center justify-center gap-3 text-sm"
              >
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                </svg>
                Continue with Google
              </button>
            </div>

            <div className="mt-5 sm:mt-6">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-dark-500"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-3 bg-transparent text-dark-300">New here?</span>
                </div>
              </div>
              <div className="mt-3 sm:mt-4">
                <Link to="/register" className="w-full flex justify-center py-2.5 sm:py-3 px-4 border border-dark-400 rounded-xl text-sm font-medium text-white hover:bg-dark-600 transition-all duration-200">
                  Create an account
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default LoginPage;