import React from 'react';
import { ArrowRight, ArrowUpRight, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { GARMENTS } from './garments';
import GarmentIllustration from './GarmentIllustration';
import '../../Editorial/Editorial.css';
import './GarmentPicker.css';

const referenceImages = {
  tshirt: { src: '/garments/reference-tshirt.webp', background: '#d8d5cf', fit: 'cover' },
  'bucket-hat': { src: '/garments/reference-bucket-hat.jpg', background: '#ffffff', fit: 'cover', position: 'center top' },
  'oversized-tshirt': { src: '/garments/reference-oversized-tshirt.jpg', background: '#c2c5ca' },
  hoodie: { src: '/garments/reference-hoodie.webp', background: '#d2d2d2' },
  shorts: { src: '/garments/reference-shorts.jpg', background: '#ffffff' },
  shirt: { src: '/garments/reference-shirt-short.jpg', background: '#e6e1de' },
  'crop-top': { src: '/garments/reference-crop-top.jpg', background: '#ffffff', fit: 'cover' },
  cap: { src: '/garments/reference-cap.jpg', background: '#ffffff' }
};

export default function GarmentPicker() {
  return <div className="ed-page ed-customizer garment-picker">
    <section className="ed-customizer-hero ed-pad"><div className="ed-hero-meta"><span>Customizer / Your own creation</span><span>Individual by design.</span></div><div className="ed-customizer-hero__grid"><div><span className="ed-kicker">Your ideas. Your everyday wear.</span><h1>Start with your canvas.</h1><p>Choose a piece, then make it yours in the customizer studio.</p></div><div className="ed-customizer-actions"><Link className="ed-button" to="/saved-designs">Saved designs <ArrowUpRight size={18} /></Link><Link className="ed-text-link" to="/orderManagement"><ShoppingBag size={16} /> Your cart <ArrowUpRight size={17} /></Link></div></div></section>
    <section className="ed-customizer-steps ed-pad" aria-label="How to customize"><article><span>01</span><div><h2>Choose your piece</h2><p>Find a blank canvas that feels like you.</p></div></article><article><span>02</span><div><h2>Make it yours</h2><p>Add your colours, artwork and message.</p></div></article><article><span>03</span><div><h2>Keep your creation</h2><p>Save a draft or add your design to the cart.</p></div></article></section>
    <section className="ed-customizer-collection ed-pad" aria-label="Choose a garment">
    <div className="garment-picker-intro"><div><span className="ed-kicker">The starting point</span><h2>What will you create?</h2></div><span>{GARMENTS.length} customizable pieces</span></div>
    <div className="garment-picker-grid">{GARMENTS.map((garment, index) => {
      const image = referenceImages[garment.id];
      return <article className="garment-option" key={garment.id}>
      <Link className="garment-option-main" to={'/customizer?garment=' + garment.id} aria-label={'Customize ' + garment.label}>
      <div className={'garment-option-image' + (image ? ' garment-option-image--reference' : '')} style={{
        '--garment-tone': garment.tone,
        '--garment-photo-background': image?.background,
        '--garment-photo-fit': image?.fit,
        '--garment-photo-position': image?.position
      }}><span className="garment-option-number">{String(index + 1).padStart(2, '0')}</span>{image ? <img src={image.src} alt={garment.label} loading="lazy" /> : <GarmentIllustration type={garment.id} color={garment.tone} />}<span className="garment-option-tag">CUSTOMIZABLE</span></div>
      <div className="garment-option-copy"><h3>{garment.label}</h3><p>{garment.description}</p><span className="garment-option-action">Open studio <ArrowUpRight size={17} /></span></div>
      </Link>
      {garment.id === 'shirt' && <nav className="garment-shirt-variants" aria-label="Shirt sleeve options"><Link to="/customizer?garment=shirt&sleeve=short" aria-label="Customize short sleeve shirt">Short sleeve <ArrowRight size={14} /></Link><Link to="/customizer?garment=shirt&sleeve=long" aria-label="Customize long sleeve shirt">Long sleeve <ArrowRight size={14} /></Link></nav>}
    </article>;
    })}</div>
    <p className="garment-picker-note">Your colours. Your artwork. Your message. Every piece is a blank canvas.</p>
    </section>
  </div>;
}
