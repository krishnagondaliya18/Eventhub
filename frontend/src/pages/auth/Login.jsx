import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import './Login.css';

export const Login = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnUrl = searchParams.get('returnUrl') || '/';

  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    if (!email || !password) {
      setError('Please fill in both email and password.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await login(email, password);
      if (res.success) {
        navigate(returnUrl);
      } else {
        setError(res.message || 'Login failed. Please check your credentials.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      {/* LEFT VISUAL */}
      <div className="auth-left">
        <div className="auth-brand">
          <span>🎪</span> <span className="brand-name">EventHub</span>
        </div>
        <div className="auth-visual">
          <h2>Discover amazing events near you</h2>
          <p>Join thousands of people connecting through experiences.</p>
          <div className="event-previews">
            <div className="preview-card">🎵 Musical Fusion Festival</div>
            <div className="preview-card">🏃 Urban Marathon</div>
            <div className="preview-card">🎨 Oil Painting Odyssey</div>
          </div>
        </div>
      </div>

      {/* RIGHT AUTH BOX */}
      <div className="auth-right">
        <div className="auth-box">
          <h1>Welcome back</h1>
          <p className="auth-sub">Sign in to your EventHub account</p>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label>Email Address</label>
              <input
                className="form-control"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>Password</label>
              <input
                className="form-control"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg w-full"
              disabled={loading}
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          {/* OR CONTINUE WITH GOOGLE */}
          <div className="auth-divider">
            <span>OR CONTINUE WITH</span>
          </div>

          <GoogleAuthButton
            role="user"
            redirectTo={returnUrl}
            label="Continue with Google"
            mode="signin"
            disabled={loading}
            onError={setError}
          />

          <p className="auth-switch">
            Don't have an account? <Link to="/register">Create one →</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
