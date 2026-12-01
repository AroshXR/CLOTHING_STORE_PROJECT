import React, { lazy, Suspense, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import GarmentPicker from './studio/GarmentPicker';
import { GARMENTS } from './studio/garments';
const ClothingStudio = lazy(() => import('./studio/ClothingStudio'));

export default function ClothCustomizer() {
  const { search } = useLocation(), params = new URLSearchParams(search);
  const page = useRef(null);
  useEffect(() => {
    page.current?.scrollIntoView?.({ block: 'start' });
    page.current?.focus({ preventScroll: true });
  }, [search]);
  const type = params.get('garment');
  const showStudio = params.get('edit') === 'true' || params.get('resume') === 'true' || GARMENTS.some(item => item.id === type);
  return <div ref={page} tabIndex={-1} style={{ scrollMarginTop: 90 }}>
    {showStudio ? <Suspense fallback={<div className="studio-loading" role="status">Preparing your design studio…</div>}><ClothingStudio key={search} /></Suspense> : <GarmentPicker />}
  </div>;
}
