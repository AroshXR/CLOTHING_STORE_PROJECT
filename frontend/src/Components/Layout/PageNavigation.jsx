import React from 'react';
import { ArrowLeft, ArrowUp, ArrowDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import './PageNavigation.css';

export function PageBackButton() {
  const navigate = useNavigate();

  function goBack() {
    // BrowserRouter's index counts entries within this app's history.
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/home');
  }

  return <button type="button" className="ui-page-back" onClick={goBack} aria-label="Go back" title="Go back">
    <ArrowLeft size={18} aria-hidden="true" /><span>Back</span>
  </button>;
}

export default function PageNavigation({ reducedMotion = false }) {
  const behavior = reducedMotion ? 'instant' : 'smooth';

  function goToBottom() {
    const height = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    window.scrollTo({ top: Math.max(0, height - window.innerHeight), behavior });
  }

  return <nav className="ui-page-navigation" aria-label="Page navigation">
    <div className="ui-page-navigation__scroll">
      <button type="button" onClick={() => window.scrollTo({ top: 0, behavior })} aria-label="Go to top" title="Go to top">
        <ArrowUp size={19} aria-hidden="true" />
      </button>
      <button type="button" onClick={goToBottom} aria-label="Go to bottom" title="Go to bottom">
        <ArrowDown size={19} aria-hidden="true" />
      </button>
    </div>
  </nav>;
}
