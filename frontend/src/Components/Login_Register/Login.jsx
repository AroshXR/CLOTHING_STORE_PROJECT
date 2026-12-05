import { API_BASE_URL as API_ORIGIN } from '../../config/api';
import React, { useState } from 'react'


import axios from 'axios';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../AuthGuard/authGuard';
import PasswordField from './PasswordField';
import AuthPage from './AuthPage';

function LoginPage() {

  const history = useNavigate();
  const location = useLocation();
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [user, setUser] = useState({
    username: '',
    password: '',
    type: ''
  });
  const { login } = useAuth();

  const handleChange = (e) => {
    const { name, value } = e.target;
    setUser((prev) => ({
      ...prev,
      [name]: value
    }));
    setError('');
  };

  const sendRequest = async () => {
    try {
      const response = await axios.post(`${API_ORIGIN}/login`, {
        username: user.username,
        password: user.password,
        type: user.type
      });
      return response.data;
    } catch (error) {
      if (error.response?.data?.message) {
        throw new Error(error.response.data.message);
      } else if (error.response?.status === 400) {
        throw new Error('Invalid login data. Please check your information.');
      } else if (error.response?.status === 500) {
        throw new Error('Server error. Please try again later.');
      } else if (error.code === 'ECONNREFUSED') {
        throw new Error('Cannot connect to server. Please check if the backend is running.');
      } else {
        throw new Error('Login failed. Please check your connection and try again.');
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!user.username || !user.password || !user.type) {
      setError('Please fill in all fields');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const response = await sendRequest();

      if (response?.status === 'ok') {
        const { token, user: userData } = response.data || {};
        if (typeof token !== 'string' || !token.trim() || !['Admin', 'Customer', 'Applicant'].includes(userData?.type)) {
          throw new Error('The login response was incomplete. Please try again.');
        }
        login(token, userData);
        setError('');
        history('/home', { replace: true });
      } else {
        setError(response?.message || 'Login failed');
      }
    } catch (error) {
      setError(error.message);
    } finally {
      setIsSubmitting(false);
    }

  };

  return (
    <AuthPage title="Welcome Back!" description="Please login to continue" formTitle="Login">
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="type">As a:</label>
              <select id="type" name="type" value={user.type} onChange={handleChange} required>
                <option value="">Select</option>
                <option value="Customer">Customer</option>
                <option value="Applicant">Applicant</option>
                <option value="Admin">Admin</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="username">Username:</label>
              <input type="text" id="username" name="username" value={user.username} onChange={handleChange} required />
            </div>
            <PasswordField id="password" name="password" label="Password:" value={user.password}
              onChange={handleChange} autoComplete="current-password" error={error} />
            <button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Logging in...' : 'Login'}
            </button>
            <small className="register-link" >
              Don't have an account? <Link to="/register" state={location.state}>Register here</Link>
            </small>
          </form>
    </AuthPage>
  )
}

export default LoginPage
