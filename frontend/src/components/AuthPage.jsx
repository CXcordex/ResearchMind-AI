import { useState } from 'react';
import { Eye, EyeOff, Loader2, LogIn, UserPlus, KeyRound } from 'lucide-react';
import { api, setToken } from '../api';

export default function AuthPage({ onAuthSuccess }) {
  const [tab, setTab] = useState('login'); // 'login' | 'signup' | 'forgot'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setError('');
    setSuccessMsg('');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }
    setLoading(true);
    try {
      const data = await api.login(email.trim(), password);
      setToken(data.access_token);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err.message || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!fullName.trim() || !email.trim() || !password) {
      setError('Please fill in all fields.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password.length > 72) {
      setError('Password must be 72 characters or fewer.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!agreedTerms) {
      setError('Please agree to the Terms of Service and Privacy Policy.');
      return;
    }

    setLoading(true);
    try {
      const data = await api.signup(fullName.trim(), email.trim(), password);
      setToken(data.access_token);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err.message || 'Could not create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!email.trim() || !password) {
      setError('Please enter your account email and new password.');
      return;
    }
    if (password.length < 8 || password.length > 72) {
      setError('New password must be between 8 and 72 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const data = await api.forgotPassword(email.trim(), password);
      setSuccessMsg(data.message || 'Password updated. You can now log in.');
      setPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err.message || 'Failed to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">
          <div className="auth-logo-icon">🧠</div>
          <div className="auth-logo-title">ResearchMind</div>
          <div className="auth-logo-sub">Multi-Agent AI Research Platform</div>
        </div>

        {tab !== 'forgot' && (
          <div className="auth-tabs">
            <button
              type="button"
              className={`auth-tab-btn ${tab === 'login' ? 'active' : ''}`}
              onClick={() => switchTab('login')}
            >
              Log In
            </button>
            <button
              type="button"
              className={`auth-tab-btn ${tab === 'signup' ? 'active' : ''}`}
              onClick={() => switchTab('signup')}
            >
              Sign Up
            </button>
          </div>
        )}

        {tab === 'login' && (
          <form onSubmit={handleLogin}>
            <div className="field-group">
              <label className="field-label" htmlFor="login-email">Email</label>
              <input
                id="login-email"
                type="email"
                className="input-box"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="login-password">Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input-box"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={72}
                  autoComplete="current-password"
                  style={{ paddingRight: '2.6rem' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute',
                    right: '0.75rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--muted)',
                    cursor: 'pointer',
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div style={{ textAlign: 'right', marginBottom: '1rem' }}>
              <button
                type="button"
                onClick={() => switchTab('forgot')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--accent2)',
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                Forgot password?
              </button>
            </div>

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? <Loader2 size={16} className="spin" /> : <LogIn size={16} />}
              {loading ? 'Signing in...' : 'Log In'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '0.82rem', color: 'var(--muted)' }}>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => switchTab('signup')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                Sign up free
              </button>
            </div>
          </form>
        )}

        {tab === 'signup' && (
          <form onSubmit={handleSignup}>
            <div className="field-group">
              <label className="field-label" htmlFor="signup-name">Full Name</label>
              <input
                id="signup-name"
                type="text"
                className="input-box"
                placeholder="Jane Smith"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="signup-email">Email</label>
              <input
                id="signup-email"
                type="email"
                className="input-box"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="signup-pass">Password</label>
              <input
                id="signup-pass"
                type={showPassword ? 'text' : 'password'}
                className="input-box"
                placeholder="Min. 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={72}
                autoComplete="new-password"
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="signup-pass2">Confirm Password</label>
              <input
                id="signup-pass2"
                type={showPassword ? 'text' : 'password'}
                className="input-box"
                placeholder="Repeat password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                maxLength={72}
                autoComplete="new-password"
              />
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.78rem',
                color: 'var(--text-dim)',
                marginBottom: '1.1rem',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={agreedTerms}
                onChange={(e) => setAgreedTerms(e.target.checked)}
              />
              I agree to the Terms of Service and Privacy Policy
            </label>

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? <Loader2 size={16} /> : <UserPlus size={16} />}
              {loading ? 'Creating account...' : 'Create Account'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '1.25rem', fontSize: '0.82rem', color: 'var(--muted)' }}>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => switchTab('login')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                Log in
              </button>
            </div>
          </form>
        )}

        {tab === 'forgot' && (
          <form onSubmit={handleForgot}>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-dim)', marginBottom: '1rem' }}>
              Enter your registered email and choose a new password to reset your account credentials.
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="forgot-email">Account Email</label>
              <input
                id="forgot-email"
                type="email"
                className="input-box"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="forgot-pass">New Password</label>
              <input
                id="forgot-pass"
                type="password"
                className="input-box"
                placeholder="Min. 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={72}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="forgot-pass2">Confirm New Password</label>
              <input
                id="forgot-pass2"
                type="password"
                className="input-box"
                placeholder="Repeat new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                maxLength={72}
              />
            </div>

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? <Loader2 size={16} /> : <KeyRound size={16} />}
              {loading ? 'Updating...' : 'Reset Password'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '1.1rem' }}>
              <button
                type="button"
                onClick={() => switchTab('login')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--accent2)',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                ← Back to Log In
              </button>
            </div>
          </form>
        )}

        {error && <div className="alert-error">⚠ {error}</div>}
        {successMsg && <div className="alert-success">✓ {successMsg}</div>}
      </div>
    </div>
  );
}
