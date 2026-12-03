import React, { useEffect, useRef } from 'react';
import { motion, MotionConfig, useReducedMotion } from 'framer-motion';
import { useBranding } from '../../config/branding';
import { useTheme } from '../../config/theme';
import { matchPath, useLocation } from 'react-router-dom';
import NavBar from '../NavBar/navBar';
import Footer from '../Footer/Footer';
import PageBoundary from './PageBoundary';
import PageNavigation, { PageBackButton } from './PageNavigation';
import pages from '../../config/pages.json';
import { isStudioQuery } from '../clothing-customizer/studio/garments';
import './ui.css';
import '@fontsource-variable/syne';
import './fashion-theme.css';
import './Theme.css';
import './AdminTheme.css';

export function pageForPath(pathname) {
  return pages.find(page => matchPath({ path: page.path, end: true }, pathname)) || { id: 'not-found', layout: 'content' };
}
export default function AppShell({ children }) {
  const { pathname, search } = useLocation(), content = useRef(null);
  const routePage = pageForPath(pathname);
  const page = routePage.id === 'customizer' && !isStudioQuery(search)
    ? { ...routePage, id: 'customizer-catalog', layout: 'landing' }
    : routePage;
  const navigationKey = routePage.id === 'customizer' ? pathname + search : pathname;
  const previousPath = useRef(navigationKey);
  const { branding } = useBranding(), reduced = useReducedMotion();
  const { theme } = useTheme();
  useEffect(() => {
    if (previousPath.current !== navigationKey) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      content.current?.focus({ preventScroll: true });
      previousPath.current = navigationKey;
    }
  }, [navigationKey]);
  return <MotionConfig reducedMotion="user"><div className="ui-app" data-theme={theme} data-appearance={branding.appearanceMode || 'monochrome'} data-surface={page.layout === 'landing' ? 'editorial' : 'workspace'}>
    <a className="ui-skip-link" href="#main-content">Skip to content</a>
    <NavBar />
    <main id="main-content" ref={content} tabIndex={-1} className={'ui-page ui-page--' + page.layout} data-page={page.id}>
      <div className="ui-page-back-row"><PageBackButton /></div>
      <motion.div className="ui-route" initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .35, ease: [.22, 1, .36, 1] }}><PageBoundary resetKey={pathname}>{children}</PageBoundary></motion.div>
    </main>
    <Footer />
    <PageNavigation reducedMotion={reduced} />
  </div></MotionConfig>;
}
