import { API_BASE_URL as API_ORIGIN } from '../../config/api';
﻿import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import PasswordField from './PasswordField';
import AuthPage from './AuthPage';

const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

function RegisterPage() {
    const history = useNavigate();
    const location = useLocation();

    const [user, setUser] = useState({
        username: '',
        address: '',
        email: '',
        password: '',
        confirmPassword: '',
        type: 'Customer'
    });

    const [error, setError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);


    const handleChange = (e) => {
        const { name, value } = e.target;
        setUser((prev) => ({
            ...prev,
            [name]: value
        }));
        if (error) setError('');
    };

    const passwordsMatch = user.password === user.confirmPassword;

    const sendRequest = async () => {
        try {
            const response = await axios.post(`${API_ORIGIN}/register`, {
                username: user.username,
                address: user.address,
                email: user.email,
                password: user.password,
                type: user.type || 'Customer'
            });
            return response.data;
        } catch (error) {
            if (error.response?.data?.message) {
                throw new Error(error.response.data.message);
            } else if (error.response?.status === 400) {
                throw new Error('Invalid registration data. Please check your information.');
            } else if (error.response?.status === 500) {
                throw new Error('Server error. Please try again later.');
            } else {
                throw new Error('Registration failed. Please check your connection and try again.');
            }
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (!passwordRegex.test(user.password)) {
            setError(
                'Password must have at least 8 characters, including 1 uppercase letter, 1 lowercase letter, and 1 number.'
            );
            return;
        }

        if (!passwordsMatch) {
            setError('Passwords do not match');
            return;
        }

        if (user.password.length < 8) {
            setError('Password must be at least 8 characters long');
            return;
        }

        setIsSubmitting(true);
        setError('');

        try {
            const result = await sendRequest();

            if (result.status === 'ok') {
                alert('Registration successful! Please login with your new account.');
                history('/login', { state: location.state });
            } else {
                setError(result.message || 'Registration failed');
            }
        } catch (error) {
            setError(error.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (

        <AuthPage title="Create an Account" description="Please fill in the details to register" formTitle="Register">


                    <form onSubmit={handleSubmit}>
                        <div className="form-group">
                            <label htmlFor="userType">Registering as:</label>
                            <select id="userType" name="type" value={user.type} onChange={handleChange}>
                                <option value="Customer">Customer</option><option value="Applicant">Applicant</option>
                            </select>
                        </div>
                        <div className="form-group">
                            <label htmlFor="username">Username:</label>
                            <input type="text" id="username" name="username" value={user.username} onChange={handleChange} required />
                        </div>
                        <div className="form-group">
                            <label htmlFor="address">Address:</label>
                            <input type="text" id="address" name="address" value={user.address} onChange={handleChange} required />
                        </div>
                        <div className="form-group">
                            <label htmlFor="email">Email:</label>
                            <input type="email" id="email" name="email" value={user.email} onChange={handleChange} required />
                        </div>
                        <PasswordField id="password" name="password" label="Password:" value={user.password}
                            onChange={handleChange} autoComplete="new-password" error={error}
                            invalid={Boolean(error) && !passwordRegex.test(user.password)} />
                        <PasswordField id="confirmPassword" name="confirmPassword" label="Confirm Password:"
                            value={user.confirmPassword} onChange={handleChange} autoComplete="new-password"
                            error={!passwordsMatch && user.confirmPassword ? 'Passwords do not match' : ''}
                            invalid={!passwordsMatch && Boolean(user.confirmPassword)} />
                        <button type="submit" disabled={!passwordsMatch || isSubmitting}>
                            {isSubmitting ? 'Registering...' : 'Register'}
                        </button>
                        <small className="register-link" >
                            Already have an account? <Link to="/login" state={location.state}>Login here</Link>
                        </small>
                    </form>
        </AuthPage>


    );
}

export default RegisterPage;
