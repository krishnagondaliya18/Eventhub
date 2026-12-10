import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import authService from '../services/authService';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const GoogleLogo = ({ className = 'google-icon' }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
    />
  </svg>
);

export const GoogleAuthButton = ({
  role = 'user',
  redirectTo = '/',
  label = 'Continue with Google',
  mode = 'signin',
  disabled = false,
  onError
}) => {
  const navigate = useNavigate();
  const { loginWithGoogle } = useAuth();

  const [clientId, setClientId] = useState(import.meta.env.VITE_GOOGLE_CLIENT_ID || '');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleName, setGoogleName] = useState('');
  const [modalError, setModalError] = useState('');

  useEffect(() => {
    if (clientId) return;
    let cancelled = false;
    authService
      .getGoogleConfig()
      .then((cfg) => {
        if (!cancelled && cfg?.enabled && cfg?.clientId) {
          setClientId(cfg.clientId);
        }
      })
      .catch(() => {
        // Fallback email modal remains available when OAuth Client ID is not configured
      });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  useEffect(() => {
    if (!showModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showModal]);

  const reportError = (msg) => {
    if (onError) onError(msg);
    setModalError(msg);
  };

  const completeGoogleAuth = async (payload) => {
    setGoogleLoading(true);
    setModalError('');
    if (onError) onError('');

    try {
      const res = await loginWithGoogle({ ...payload, role });
      if (res.success) {
        setShowModal(false);
        setGoogleEmail('');
        setGoogleName('');
        navigate(redirectTo);
      } else {
        reportError(res.message || 'Continue with Google failed. Please try again.');
      }
    } catch (err) {
      reportError(err.response?.data?.message || 'Continue with Google failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleContinueWithGoogle = () => {
    if (onError) onError('');
    setModalError('');

    const oauth2 = window.google?.accounts?.oauth2;
    if (clientId && oauth2) {
      setGoogleLoading(true);
      try {
        const tokenClient = oauth2.initTokenClient({
          client_id: clientId,
          scope: 'openid email profile',
          callback: async (tokenResponse) => {
            if (tokenResponse?.error || !tokenResponse?.access_token) {
              setGoogleLoading(false);
              if (tokenResponse?.error && tokenResponse.error !== 'popup_closed_by_user') {
                reportError('Google Sign-In was cancelled or failed. Please try again.');
              }
              return;
            }
            await completeGoogleAuth({ accessToken: tokenResponse.access_token });
          },
          error_callback: () => {
            setGoogleLoading(false);
            reportError('Could not open Google Sign-In popup. Allow popups and try again.');
          }
        });
        tokenClient.requestAccessToken({ prompt: 'select_account' });
        return;
      } catch {
        setGoogleLoading(false);
      }
    }

    setShowModal(true);
  };

  const handleEmailContinue = async (e) => {
    e.preventDefault();
    const trimmedEmail = googleEmail.trim();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setModalError('Please enter a valid Google email address.');
      return;
    }

    await completeGoogleAuth({
      email: trimmedEmail,
      name: googleName.trim() || undefined
    });
  };

  return (
    <>
      <button
        type="button"
        className="btn-google"
        onClick={handleContinueWithGoogle}
        disabled={disabled || googleLoading}
      >
        <GoogleLogo className="google-icon" />
        <span>{googleLoading ? 'Connecting to Google...' : label}</span>
      </button>

      {showModal && (
        <div className="google-modal-backdrop" onClick={() => !googleLoading && setShowModal(false)}>
          <div className="google-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="google-modal-header">
              <GoogleLogo className="google-icon-large" />
              <h3>Continue with Google</h3>
              <p className="google-sub">
                {mode === 'signup' ? (
                  <>
                    Creating account as:{' '}
                    <strong>{role === 'organizer' ? '🎪 Event Organizer' : '🎟️ Attendee'}</strong>
                  </>
                ) : (
                  <>
                    Enter your Google account to continue to <strong>EventHub</strong>
                  </>
                )}
              </p>
            </div>

            <form className="google-account-list" onSubmit={handleEmailContinue} noValidate>
              {modalError && <div className="google-modal-error">{modalError}</div>}

              <div className="google-custom-box">
                <div className="google-field">
                  <label htmlFor="google-email-input">Google Email</label>
                  <input
                    id="google-email-input"
                    type="email"
                    value={googleEmail}
                    onChange={(e) => {
                      setGoogleEmail(e.target.value);
                      if (modalError) setModalError('');
                    }}
                    placeholder="you@gmail.com"
                    autoComplete="email"
                    autoFocus
                    required
                  />
                </div>

                <div className="google-field">
                  <label htmlFor="google-name-input">Full Name (optional for existing users)</label>
                  <input
                    id="google-name-input"
                    type="text"
                    value={googleName}
                    onChange={(e) => setGoogleName(e.target.value)}
                    placeholder="Your full name"
                    autoComplete="name"
                  />
                </div>
              </div>

              <div className="google-modal-actions">
                <button
                  type="submit"
                  className="btn btn-primary w-full"
                  disabled={!googleEmail.trim() || googleLoading}
                >
                  {googleLoading ? 'Continuing with Google...' : 'Continue with Google'}
                </button>
              </div>
            </form>

            <button
              type="button"
              className="google-cancel-btn"
              onClick={() => setShowModal(false)}
              disabled={googleLoading}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default GoogleAuthButton;
