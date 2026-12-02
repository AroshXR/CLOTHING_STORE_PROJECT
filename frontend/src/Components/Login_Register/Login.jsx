import { API_BASE_URL as API_ORIGIN } from '../../config/api';
import MediaImage from '../MediaImage';
import React, { useState } from 'react'
import './LoginPage.css';
import loginImage from '../images/login-img.jpg';


import axios from 'axios';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../AuthGuard/authGuard';
import PasswordField from './PasswordField';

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

  const getDefaultRoute = (userType) => {
    switch (userType) {
      case 'Admin':
        return '/admin-hub';
      case 'Applicant':
        return '/userHome';
      case 'Customer':
      default:
        return '/home';
    }
  };

  const resolveRedirect = (userData) => {
    const userType = typeof userData === 'string' ? userData : userData?.type;
    const userRole = typeof userData === 'object' ? userData?.role : undefined;
    const requestedPath = location.state?.from?.pathname;
    const defaultRoute = getDefaultRoute(userType);

    if (!requestedPath || !requestedPath.startsWith('/') || requestedPath.startsWith('//')) {
      return defaultRoute;
    }

    // A studio sign-in explicitly returns to the preserved garment. Ordinary
    // sign-ins continue using the user's normal home/workspace destination.
    if (requestedPath === '/customizer' || requestedPath === '/saved-designs') {
      const search = location.state?.from?.search;
      return requestedPath + (typeof search === 'string' && search.startsWith('?') ? search : '');
    }

    if (userType === 'Admin' || userRole === 'admin') {
      const allowedAdminPrefixes = ['/admin', '/supplierManagement', '/inventoryManagement', '/clothing-inventory', '/paymentDetails', '/orderSummary', '/owner'];
      return allowedAdminPrefixes.some((prefix) => requestedPath === prefix || requestedPath.startsWith(prefix + '/'))
        ? requestedPath
        : defaultRoute;
    }

    if (userRole === 'owner' && (requestedPath === '/owner' || requestedPath.startsWith('/owner/'))) {
      return requestedPath;
    }
    if (userType === 'Customer' || userType === 'Applicant') {
      const disallowedPrefixes = ['/admin', '/supplierManagement', '/inventoryManagement', '/clothing-inventory', '/paymentDetails', '/orderSummary'];
      const isAllowed = !disallowedPrefixes.some((prefix) => requestedPath === prefix || requestedPath.startsWith(prefix + '/'));
      return isAllowed ? requestedPath : defaultRoute;
    }

    return defaultRoute;
  };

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
      console.log('Sending login request:', { username: user.username, type: user.type });
      const response = await axios.post(`${API_ORIGIN}/login`, {
        username: user.username,
        password: user.password,
        type: user.type
      });
      console.log('Raw login response:', response);
      return response.data;
    } catch (error) {
      console.error('Login request failed:', error);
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

      if (response.status === 'ok') {
        const { token, user: userData } = response.data;
        login(token, userData);

        setError('');
        const redirectPath = resolveRedirect(userData);
        history(redirectPath, { replace: true });
      } else {
        setError(response.message || 'Login failed');
      }
    } catch (error) {
      console.error('Login failed:', error);
      setError(error.message);
    } finally {
      setIsSubmitting(false);
    }

  };

  return (
    <div className="w-full flex flex-col"> 
      

      <div className="loginPage-container">

        <div className="login-header">
          <h1>Welcome Back!</h1>
          <p>Please login to continue</p>
          <MediaImage className='loginImage' src={loginImage} alt="Login Illustration" />
        </div>

        <div className="login-container">
          <h2>Login</h2>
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
        </div>
      </div>


      
    </div>
  )
}

export default LoginPage
