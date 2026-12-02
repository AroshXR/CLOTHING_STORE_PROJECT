import React from 'react';
import { NavLink } from 'react-router-dom';
import './Editorial.css';
import './AccountPages.css';

export default function AccountPage({ title, description, actions, children, className = '' }) {
  return <div className={`ed-page ed-account ${className}`}>
    <header className="ed-pad account-heading">
      <div><span className="ed-kicker">Your account / Your collection</span><h1>{title}</h1><p>{description}</p></div>
      {actions && <div className="account-heading-actions">{actions}</div>}
    </header>
    <nav className="ed-pad account-links" aria-label="Account pages">
      <NavLink to="/saved-designs">Saved designs</NavLink>
      <NavLink to="/my-bookings">My bookings</NavLink>
      <NavLink to="/user/account">Account settings</NavLink>
    </nav>
    <div className="ed-pad account-body">{children}</div>
  </div>;
}
