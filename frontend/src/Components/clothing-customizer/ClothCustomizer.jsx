import React, { lazy, Suspense, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import GarmentPicker from './studio/GarmentPicker';
import { isStudioQuery } from './studio/garments';
const ClothingStudio = lazy(() => import('./studio/ClothingStudio'));

export default function ClothCustomizer() {
  const { search } = useLocation();
  const page = useRef(null);
  useEffect(() => {
    page.current?.focus({ preventScroll: true });
  }, [search]);
  const showStudio = isStudioQuery(search);
  return <div className="customizer-page" ref={page} tabIndex={-1}>
    {showStudio ? <Suspense fallback={<div className="studio-loading" role="status">Preparing your design studio…</div>}><ClothingStudio key={search} /></Suspense> : <GarmentPicker />}
  </div>;
}
