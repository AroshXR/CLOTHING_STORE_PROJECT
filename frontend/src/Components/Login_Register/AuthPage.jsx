import React from 'react';
import './LoginPage.css';

export default function AuthPage({ title, description, formTitle, children }) {
  return <div className="auth-page" data-auth-layout="system">
    <div className="loginPage-container">
      <section className="login-header" aria-label="Account introduction">
        <h1>{title}</h1><p>{description}</p>
        <div className="auth-editorial-image" role="img" aria-label="Custom clothing in the studio" />
      </section>
      <section className="login-container" aria-labelledby="auth-form-title">
        <h2 id="auth-form-title">{formTitle}</h2>
        {children}
      </section>
    </div>
  </div>;
}
