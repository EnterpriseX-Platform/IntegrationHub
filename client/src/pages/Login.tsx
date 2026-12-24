import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Form, Stack, TextInput, PasswordInput, InlineNotification } from '@carbon/react';
import { Button } from '../components/ui/Button';
import { BrandLogo } from '../components/ui/BrandLogo';
import { APP_NAME, APP_TAGLINE, applyBranding, type Branding } from '../config/brand';
import { API_URL } from '../config/api';

declare const __APP_VERSION__: string;

export default function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [branding, setBranding] = useState<Branding | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/auth/branding`)
      .then((r) => r.json())
      .then((r) => { if (r.success) { setBranding(r.data); applyBranding(r.data); } })
      .catch(() => { /* keep the built-in name */ });
  }, []);
  const tagline = branding?.tagline || APP_TAGLINE;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (data.success) {
        // Store token and user info
        localStorage.setItem('token', data.data.token);
        localStorage.setItem('user', JSON.stringify(data.data.user));
        // Back to the page that sent us here (e.g. a shared File Explorer link), else the dashboard
        const from = (location.state as { from?: string } | null)?.from
          ?? new URLSearchParams(location.search).get('from') ?? undefined;
        navigate(from && from.startsWith('/') && !from.startsWith('/login') ? from : '/dashboard', { replace: true });
      } else {
        setError(data.error || 'Invalid credentials');
      }
    } catch (err) {
      setError('Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="app-login">
      <section className="app-login__form">
        <p className="app-login__name"><BrandLogo size={28} /> {branding?.name || APP_NAME}</p>
        <div className="app-login__box">
          <h1>Sign in</h1>
          {tagline && <p>{tagline}</p>}
          <Form onSubmit={handleLogin}>
            <Stack gap={5}>
              {error && <InlineNotification kind="error" title={error} lowContrast hideCloseButton />}
              <TextInput
                id="login-username"
                labelText="Username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                autoFocus
                required
              />
              <PasswordInput
                id="login-password"
                labelText="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <Button type="submit" fullWidth size="md" isLoading={loading}>Sign in</Button>
            </Stack>
          </Form>
        </div>
        <small>Version {__APP_VERSION__}</small>
      </section>
      <section className="app-login__art" aria-hidden="true"><FlowDrawing /></section>
    </main>
  );
}

/** A small flow like the ones built here: one source, a check, two places to go. */
function FlowDrawing() {
  const step = (x: number, y: number, title: string, note: string, main = false) => (
    <g transform={`translate(${x} ${y})`} className={main ? 'is-main' : undefined}>
      <rect width="168" height="60" rx="8" />
      <circle cx="26" cy="30" r="7" />
      <text x="46" y="27">{title}</text>
      <text x="46" y="44" className="note">{note}</text>
    </g>
  );
  return (
    <svg viewBox="0 0 640 320">
      <path d="M176 160H232 M400 160H424C444 160 436 74 464 74 M400 160H424C444 160 436 246 464 246" />
      {step(8, 130, 'Read files', 'Every 15 minutes')}
      {step(232, 130, 'Check rows', 'Rules and types', true)}
      {step(464, 44, 'Database', 'Rows that pass')}
      {step(464, 216, 'Email', 'Rows that fail')}
    </svg>
  );
}
