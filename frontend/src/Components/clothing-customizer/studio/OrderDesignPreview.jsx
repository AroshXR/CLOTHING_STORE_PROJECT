import React, { useState } from 'react';
import StudioWorkspace from './StudioWorkspace';
import { PANELS } from './design';
import { getGarment } from './garments';
import './Studio.css';

export default function OrderDesignPreview({ design }) {
  const [panel, setPanel] = useState('front');
  const panels = PANELS.filter(item => getGarment(design.clothingType).panels.includes(item.id));
  return <div className="custom-studio order-design-preview">
    <div className="order-preview-panels" role="group" aria-label="Inspect garment panels">
      {panels.map(item => <button type="button" key={item.id} aria-pressed={panel === item.id} onClick={() => setPanel(item.id)}>{item.label}</button>)}
    </div>
    <StudioWorkspace design={design} panel={panel} viewMode="3d" readOnly />
  </div>;
}
