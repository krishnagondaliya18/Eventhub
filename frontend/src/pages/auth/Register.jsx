import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import GoogleAuthButton from '../../components/GoogleAuthButton';
import './Register.css';

export const Register = () => {
  const navigate = useNavigate();
  const { register } = useAuth();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    role: 'user'
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleRegister = async (e) => {
    if (e) e.preventDefault();
    if (!form.name || !form.email || !form.password) {
      setError('Please fill in all required fields (Name, Email, Password).');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const res = await register(form);
      if (res.success) {
        navigate('/');
      } else {
        setError(res.message || 'Registration failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed.');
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
          <h2>Join the EventHub community</h2>
          <p>Create your account and start exploring events.</p>
        </div>
      </div>

      {/* RIGHT AUTH BOX */}
      <div className="auth-right">
        <div className="auth-box">
          <h1>Create account</h1>
          <p className="auth-sub">Join EventHub for free today</p>

          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleRegister}>
            <div className="form-row">
              <div className="form-group">
                <label>Full Name *</label>
                <input
                  className="form-control"
                  type="text"
                  placeholder="John Doe"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Email *</label>
                <input
                  className="form-control"
                  type="email"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Password *</label>
                <input
                  className="form-control"
                  type="password"
                  placeholder="Min 6 characters"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Phone Number</label>
                <input
                  className="form-control"
                  type="tel"
                  placeholder="+91 9876543210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
            </div>

            {/* ROLE SELECTOR */}
            <div className="form-group">
              <label>I want to join as *</label>
              <div className="role-selector-grid">
                <label className={`role-card ${form.role === 'user' ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="role"
                    value="user"
                    checked={form.role === 'user'}
                    onChange={() => setForm({ ...form, role: 'user' })}
                    className="hidden-radio"
                  />
                  <span className="role-icon">🎟️</span>
                  <div>
                    <strong>Attendee / User</strong>
                    <p>Discover events &amp; book tickets</p>
                  </div>
                </label>
                <label className={`role-card ${form.role === 'organizer' ? 'selected' : ''}`}>
                  <input
                    type="radio"
                    name="role"
                    value="organizer"
                    checked={form.role === 'organizer'}
                    onChange={() => setForm({ ...form, role: 'organizer' })}
                    className="hidden-radio"
                  />
                  <span className="role-icon">🎪</span>
                  <div>
                    <strong>Event Organizer</strong>
                    <p>Host &amp; manage public events</p>
                  </div>
                </label>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-lg w-full"
              disabled={loading}
            >
              {loading
                ? 'Creating Account...'
                : form.role === 'organizer'
                ? 'Join as Organizer'
                : 'Create User Account'}
            </button>
          </form>

          {/* OR CONTINUE WITH GOOGLE */}
          <div className="auth-divider">
            <span>OR CONTINUE WITH</span>
          </div>

          <GoogleAuthButton
            role={form.role}
            redirectTo="/"
            label={
              form.role === 'organizer'
                ? 'Continue as Organizer with Google'
                : 'Continue with Google'
            }
            mode="signup"
            disabled={loading}
            onError={setError}
          />

          <p className="auth-switch">
            Already have an account? <Link to="/login">Sign in →</Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Register;
