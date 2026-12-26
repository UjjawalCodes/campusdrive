import { useState, type FormEvent } from 'react';
import { ArrowRight, Cloud, Clock3, Layers, Lock, ShieldCheck } from 'lucide-react';
import { api, setStoredToken } from '../api';
import type { SessionData } from '../types';

type AuthMode = 'login' | 'create' | 'join';

const MODE_COPY: Record<AuthMode, { title: string; subtitle: string; cta: string }> = {
  login: {
    title: 'Welcome back',
    subtitle: 'Sign in to open your club’s shared vault.',
    cta: 'Sign in to workspace',
  },
  create: {
    title: 'Start a vault',
    subtitle: 'Create a tenant space for your club or department. You become the owner.',
    cta: 'Create tenant space',
  },
  join: {
    title: 'Join a vault',
    subtitle: 'Enter the invite code shared by your tenant owner.',
    cta: 'Join tenant space',
  },
};

export function AuthScreen({ onAuthenticated }: { onAuthenticated: (session: SessionData) => void }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [tenantName, setTenantName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = MODE_COPY[mode];

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      let session: SessionData;
      if (mode === 'create') {
        session = await api.registerTenant({ tenant_name: tenantName, name, email, password });
      } else if (mode === 'join') {
        session = await api.joinTenant({ invite_code: inviteCode, name, email, password });
      } else {
        session = await api.login({ email, password });
      }
      setStoredToken(session.token);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-visual">
        <div className="auth-visual-top">
          <div className="brand-mark">
            <Cloud size={21} strokeWidth={2.2} />
          </div>
          <span className="auth-brand-name">
            Campus<em>Drive</em>
          </span>
        </div>

        <div className="auth-visual-copy">
          <p className="eyebrow">Multi-tenant cloud vault</p>
          <h1 className="auth-headline">
            Every club file,
            <br />
            <em>calmly kept.</em>
          </h1>
          <p className="auth-lead">
            One shared vault for your club’s PDFs, posters and documents — with quotas,
            version history and expiring links built in.
          </p>
        </div>

        <div className="auth-chips">
          <span className="auth-chip">
            <ShieldCheck size={15} /> Private object storage
          </span>
          <span className="auth-chip">
            <Layers size={15} /> 3 versions per file
          </span>
          <span className="auth-chip">
            <Clock3 size={15} /> 10-min share links
          </span>
        </div>
      </section>

      <section className="auth-panel">
        <div className="auth-card">
          <div className="auth-card-head">
            <p className="eyebrow">CampusDrive access</p>
            <h1>{copy.title}</h1>
            <p>{copy.subtitle}</p>
          </div>

          <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={mode === 'login' ? 'active' : ''}
              onClick={() => switchMode('login')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'create'}
              className={mode === 'create' ? 'active' : ''}
              onClick={() => switchMode('create')}
            >
              Create tenant
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'join'}
              className={mode === 'join' ? 'active' : ''}
              onClick={() => switchMode('join')}
            >
              Join invite
            </button>
          </div>

          {error && (
            <div className="alert error auth-alert" role="alert">
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {mode === 'create' && (
              <div className="field">
                <label htmlFor="tenant-name">Club / Department Name</label>
                <input
                  id="tenant-name"
                  type="text"
                  required
                  placeholder="e.g. ABES Coding Club"
                  value={tenantName}
                  onChange={(e) => setTenantName(e.target.value)}
                />
              </div>
            )}

            {mode === 'join' && (
              <div className="field">
                <label htmlFor="invite-code">Tenant Invite Code</label>
                <input
                  id="invite-code"
                  type="text"
                  required
                  placeholder="e.g. A1B2C3D4"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                />
              </div>
            )}

            {mode !== 'login' && (
              <div className="field">
                <label htmlFor="full-name">Your Full Name</label>
                <input
                  id="full-name"
                  type="text"
                  required
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="email">Email Address</label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="name@abes.ac.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="Min 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-block auth-submit" disabled={loading}>
              {loading ? <Cloud size={15} /> : mode === 'login' ? <Lock size={14} /> : <ArrowRight size={15} />}
              {loading ? 'Please wait…' : copy.cta}
            </button>
          </form>

          <p className="auth-note">
            15 MB quota per tenant · 3 versions max · 10-min expiring share links
          </p>
        </div>
      </section>
    </div>
  );
}
