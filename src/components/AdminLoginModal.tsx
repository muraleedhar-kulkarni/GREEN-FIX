import { useEffect, useRef, useState, type FormEvent } from 'react';
import { describeAuthError, signInAdminWithCredentials } from '../firebase/client';

interface AdminLoginModalProps {
  open: boolean;
  reducedMotion: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function AdminLoginModal({
  open,
  reducedMotion,
  onClose,
  onSuccess,
}: AdminLoginModalProps) {
  const [rendered, setRendered] = useState(open);
  const [shown, setShown] = useState(open);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shaking, setShaking] = useState(false);
  const emailRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setRendered(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => setShown(true));
      });
      const focusTimer = window.setTimeout(() => emailRef.current?.focus(), 60);
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onClose();
      };
      window.addEventListener('keydown', onKeyDown);
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
        window.clearTimeout(focusTimer);
        window.removeEventListener('keydown', onKeyDown);
      };
    }

    setShown(false);
    setEmail('');
    setPassword('');
    setError('');
    setBusy(false);
    setShaking(false);
    if (reducedMotion) {
      setRendered(false);
      return;
    }
    const closeTimer = window.setTimeout(() => setRendered(false), 240);
    return () => window.clearTimeout(closeTimer);
  }, [open, reducedMotion, onClose]);

  if (!rendered) return null;

  const triggerShake = () => {
    setShaking(false);
    window.requestAnimationFrame(() => setShaking(true));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter your admin email and password.');
      triggerShake();
      return;
    }
    setBusy(true);
    setError('');
    try {
      await signInAdminWithCredentials(trimmedEmail, password);
      setEmail('');
      setPassword('');
      onSuccess();
    } catch (err) {
      setError(describeAuthError(err));
      triggerShake();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`modal-backdrop${shown ? ' open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-login-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`panel modal-card${shaking ? ' shake' : ''}`}
        onAnimationEnd={(e) => {
          if (e.animationName === 'shakeX') setShaking(false);
        }}
      >
        <h3 id="admin-login-title">Admin sign in</h3>
        <form onSubmit={handleSubmit}>
          <label className="fld" htmlFor="admin-email">
            Email
            <input
              ref={emailRef}
              id="admin-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="fld" htmlFor="admin-password">
            Password
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error ? (
            <p className="card-err" role="alert">
              {error}
            </p>
          ) : null}
          <div className="modal-acts">
            <button className="btn" type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            <button className="btn ghost" type="button" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
