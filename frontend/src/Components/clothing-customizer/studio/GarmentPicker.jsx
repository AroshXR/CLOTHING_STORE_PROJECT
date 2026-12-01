import React from 'react';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { GARMENTS } from './garments';
import GarmentIllustration from './GarmentIllustration';
import './Studio.css';

const referenceImages = {
  'bucket-hat': '/garments/reference-bucket-hat.jpg',
  'oversized-tshirt': '/garments/reference-oversized-tshirt.jpg',
  hoodie: '/garments/reference-hoodie.webp',
  shorts: '/garments/reference-shorts.jpg',
  shirt: '/garments/reference-shirt-short.jpg',
  'crop-top': '/garments/reference-crop-top.jpg',
  cap: '/garments/reference-cap.jpg'
};

export default function GarmentPicker() {
  return <div className="custom-studio garment-picker">
    <header className="studio-header"><div><span className="studio-eyebrow">YOUR IDEAS. YOUR EVERYDAY WEAR.</span><h1>Start with your canvas.</h1><p>Choose a piece, then make it yours in the customizer studio.</p></div><Link className="ui-button" to="/orderManagement"><ShoppingBag size={17} /> Your cart</Link></header>
    <div className="garment-picker-intro"><h2>What will you create?</h2><span>01 Choose your piece <ArrowRight size={14} /> 02 Make it yours</span></div>
    <div className="garment-picker-grid">{GARMENTS.map((garment, index) => <article className="garment-option" key={garment.id}>
      <Link className="garment-option-main" to={'/customizer?garment=' + garment.id} aria-label={'Customize ' + garment.label}>
      <div className={'garment-option-image' + (referenceImages[garment.id] ? ' garment-option-image--reference' : '')} style={{ '--garment-tone': garment.tone }}><span className="garment-option-number">{String(index + 1).padStart(2, '0')}</span>{referenceImages[garment.id] ? <img src={referenceImages[garment.id]} alt={garment.label} loading="lazy" /> : <GarmentIllustration type={garment.id} color={garment.tone} />}<span className="garment-option-tag">CUSTOMIZABLE</span></div>
      <div className="garment-option-copy"><h3>{garment.label}</h3><p>{garment.description}</p><span className="garment-option-action">Open studio <ArrowRight size={17} /></span></div>
      </Link>
      {garment.id === 'shirt' && <nav className="garment-shirt-variants" aria-label="Shirt sleeve options"><Link to="/customizer?garment=shirt&sleeve=short" aria-label="Customize short sleeve shirt">Short sleeve <ArrowRight size={14} /></Link><Link to="/customizer?garment=shirt&sleeve=long" aria-label="Customize long sleeve shirt">Long sleeve <ArrowRight size={14} /></Link></nav>}
    </article>)}</div>
    <p className="garment-picker-note">Your colours. Your artwork. Your message. Every piece is a blank canvas.</p>
  </div>;
}
