import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import Reveal from './Reveal';
import './ColourGuideTeaser.css';

export default function ColourGuideTeaser() {
  return <section className="ed-colour-teaser ed-pad" aria-label="Discover the colour guide">
    <Reveal><span className="ed-kicker">Make room for your own style</span><h2>Find your<br />colour.</h2></Reveal>
    <Reveal delay={.1}><p>Need a little colour inspiration? Explore palettes, compare shades, and find a starting point for your next look.</p><Link className="ed-text-link" to="/color-guide">Explore the colour guide <ArrowUpRight size={19} /></Link></Reveal>
  </section>;
}
