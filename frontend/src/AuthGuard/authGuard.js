import { API_BASE_URL as API_ORIGIN } from '../config/api';
import React, { createContext, useState, useContext, useEffect, useMemo } from 'react';
import axios from 'axios';

const AuthContext = createContext();
const TOKEN_STORAGE_KEY = 'token';
const USER_STORAGE_KEY = 'authUser';

const normalizeUser = (user) => {
    if (!user) {
        return null;
    }

    return {
        ...user,
        id: user.id || user._id || user?.userId
    };
};

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
    const [currentUser, setCurrentUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [token, setToken] = useState(null);

    const clearAuthState = () => {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        localStorage.removeItem(USER_STORAGE_KEY);
        setToken(null);
        setCurrentUser(null);
    };

    const persistSession = (sessionToken, userData) => {
        const normalizedUser = normalizeUser(userData);
        localStorage.setItem(TOKEN_STORAGE_KEY, sessionToken);
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(normalizedUser));
        setToken(sessionToken);
        setCurrentUser(normalizedUser);
    };

    const refreshAuth = async (_userId, sessionToken = token) => {
        const effectiveToken = sessionToken || token;
        const storedUserRaw = localStorage.getItem(USER_STORAGE_KEY);

        if (!effectiveToken || !storedUserRaw) {
            clearAuthState();
            return false;
        }

        try {
            const authHeader = `Bearer ${effectiveToken}`;
            const response = await axios.get(`${API_ORIGIN}/users/me`, {
                headers: {
                    Authorization: authHeader
                }
            });

            if (response.data?.status === 'ok' && response.data.user) {
                const updatedUser = normalizeUser(response.data.user);
                localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(updatedUser));
                setCurrentUser(updatedUser);
            }

            setToken(effectiveToken);
            return true;
        } catch (error) {
            console.error('Failed to refresh auth state', { status: error?.response?.status });
            if (error?.response?.status === 401) {
                clearAuthState();
            }
            return false;
        }
    };

    useEffect(() => {
        const initialiseAuth = async () => {
            const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
            const storedUserRaw = localStorage.getItem(USER_STORAGE_KEY);

            if (!storedToken || !storedUserRaw) {
                clearAuthState();
                setLoading(false);
                return;
            }

            try {
                const parsedUser = normalizeUser(JSON.parse(storedUserRaw));
                setToken(storedToken);
                setCurrentUser(parsedUser);

                await refreshAuth(parsedUser.id, storedToken);
            } catch (error) {
                console.error('Failed to restore session');
                clearAuthState();
            } finally {
                setLoading(false);
            }
        };

        initialiseAuth();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const login = (sessionToken, userData) => {
        if (!sessionToken || !userData) {
            throw new Error('Token and user data are required to establish a session');
        }
        persistSession(sessionToken, userData);
    };

    const logout = () => {
        clearAuthState();
        ['outletCart', 'editItemData', 'jobApplications'].forEach((key) => {
            try { localStorage.removeItem(key); } catch (_) {}
        });
        ['directPurchase', 'customizer-draft'].forEach((key) => {
            try { sessionStorage.removeItem(key); } catch (_) {}
        });
    };

    const isAuthenticated = () => Boolean(token && currentUser);

    const getToken = () => token || localStorage.getItem(TOKEN_STORAGE_KEY);

    const updateStoredUser = (updates) => {
        setCurrentUser((prev) => {
            const merged = normalizeUser({ ...prev, ...updates });
            localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(merged));
            return merged;
        });
    };

    const value = useMemo(() => ({
        currentUser,
        token,
        login,
        logout,
        loading,
        isAuthenticated,
        getToken,
        refreshAuth,
        updateStoredUser
    }), [currentUser, token, loading]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};
