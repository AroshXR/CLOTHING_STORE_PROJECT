import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, RotateCcw } from 'lucide-react';
import axios from 'axios';
import { API_BASE_URL as API_ORIGIN } from '../config/api';
import OutfitCard from '../Components/pasindu/OutfitCard';
import Reveal from '../Components/Editorial/Reveal';
import EditorialPhoto from '../Components/Editorial/EditorialPhoto';
import '../Components/Editorial/Editorial.css';
import '../Components/Editorial/Commerce.css';
import './outfits.css';

const CATEGORIES = ['Party Dresses & Suits', 'Evening Gowns', 'Cocktail Dresses', 'Wedding & Bridal Wear', "Men's Tuxedos & Suits", 'Mini Dresses', 'Maxi Dresses', 'Top', 'Skirt & Top'];
const LOCATIONS = ['Colombo', 'Gampaha', 'Kadawatha', 'Rajagiriya'];

export default function Outfits() {
  const location = useLocation();
  const [input, setInput] = useState('');
  const [filteredOutfits, setFilteredOutfits] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(() => new URLSearchParams(location.search).get('category') || '');
  const [selectedLocation, setSelectedLocation] = useState('');
  const [priceRange, setPriceRange] = useState({ min: '', max: '' });
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const currency = process.env.REACT_APP_CURRENCY || 'LKR';

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (input) params.append('search', input);
        if (selectedCategory) params.append('category', selectedCategory);
        if (selectedLocation) params.append('location', selectedLocation);
        if (priceRange.min) params.append('minPrice', priceRange.min);
        if (priceRange.max) params.append('maxPrice', priceRange.max);
        const { data } = await axios.get(`${API_ORIGIN}/api/owner/all-outfits?${params}`, { signal: controller.signal });
        if (!data?.success || !Array.isArray(data.outfits)) throw new Error('Collection unavailable');
        if (!controller.signal.aborted) setFilteredOutfits(data.outfits);
      } catch (failure) {
        if (!controller.signal.aborted && failure.code !== 'ERR_CANCELED') setError('The rental collection could not be loaded. Please try again.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, input ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [input, selectedCategory, selectedLocation, priceRange, attempt]);

  useEffect(() => {
    setSelectedCategory(new URLSearchParams(location.search).get('category') || '');
  }, [location.search]);

  function resetFilters() {
    setInput(''); setSelectedCategory(''); setSelectedLocation(''); setPriceRange({ min: '', max: '' });
  }

  return <div className="ed-page ed-commerce rental-catalog">
    <section className="rental-catalog-hero ed-pad">
      <div className="ed-hero-meta"><span>Rentals / The collection</span><span>For every occasion.</span></div>
      <div className="rental-catalog-hero__grid">
        <Reveal><span className="ed-kicker">Find your perfect fit</span><h1>The<br />rental edit.</h1><p>Something for the celebration, the evening, the moment. Discover an outfit to rent and make the occasion your own.</p><Link to="/my-bookings" className="ed-text-link">Your bookings <ArrowUpRight size={18} /></Link></Reveal>
        <Reveal className="rental-catalog-hero__photo ed-fold-right" delay={.12}><EditorialPhoto panel={0} eager alt="Black tailoring — rental style inspiration" /></Reveal>
      </div>
    </section>

    <section className="ed-shop-filters ed-pad rental-catalog-filters" aria-label="Filter rental outfits">
      <div className="rental-catalog-filters__heading"><span className="ed-kicker">Find your next look</span><button type="button" className="ed-filter-reset" onClick={resetFilters}><RotateCcw size={13} /> Reset filters</button></div>
      <div className="rental-catalog-filters__grid">
        <label>Search rental outfits<input type="search" value={input} onChange={event => setInput(event.target.value)} placeholder="Brand, style or features" /></label>
        <label>Category<select aria-label="Rental category" value={selectedCategory} onChange={event => setSelectedCategory(event.target.value)}>
          <option value="">All categories</option>
          {selectedCategory && !CATEGORIES.includes(selectedCategory) && <option value={selectedCategory}>{selectedCategory}</option>}
          {CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}
        </select></label>
        <label>Location<select aria-label="Rental location" value={selectedLocation} onChange={event => setSelectedLocation(event.target.value)}><option value="">All locations</option>{LOCATIONS.map(city => <option key={city} value={city}>{city}</option>)}</select></label>
        <label>Min / day ({currency})<input type="number" min="0" step="any" placeholder="No minimum" aria-label="Minimum daily price" value={priceRange.min} onChange={event => setPriceRange(current => ({ ...current, min: event.target.value }))} /></label>
        <label>Max / day ({currency})<input type="number" min="0" step="any" placeholder="No maximum" aria-label="Maximum daily price" value={priceRange.max} onChange={event => setPriceRange(current => ({ ...current, max: event.target.value }))} /></label>
      </div>
    </section>

    <section className="rental-catalog-results ed-pad" aria-label="Rental outfit results" aria-busy={loading}>
      <div className="ed-section-heading rental-catalog-results__heading"><div><span className="ed-kicker">The rental collection</span><h2>A look for<br />your moment.</h2></div><span className="ed-kicker" aria-live="polite">{loading ? 'Finding your look…' : error ? 'Collection unavailable' : `${filteredOutfits.length} ${filteredOutfits.length === 1 ? 'outfit' : 'outfits'}`}</span></div>
      {loading ? <p className="ed-empty" role="status">Loading rental outfits…</p> : error ? <div className="ed-commerce-feedback" role="alert">{error}<button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></div> : filteredOutfits.length ? <div className="rental-catalog-grid">{filteredOutfits.map((outfit, index) => <Reveal key={outfit._id} delay={Math.min(index, 5) * .05}><OutfitCard outfit={outfit} /></Reveal>)}</div> : <div className="rental-catalog-empty"><h3>A different look awaits.</h3><p>No outfits match these filters. Try another style, location, or daily price.</p><button type="button" className="ed-button" onClick={resetFilters}>View all outfits <ArrowUpRight size={18} /></button></div>}
    </section>
  </div>;
}
