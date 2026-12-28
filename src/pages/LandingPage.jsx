import React, { useState, useEffect } from 'react';
import {
  Fan, AirVent, Heater, WashingMachine, Refrigerator, Tv, Lightbulb,
  Plug, Cable, Zap, ToggleLeft, MapPin, Phone, Store, ChevronUp, Sparkles,
} from 'lucide-react';
import { logoWhite } from '../assets/logo.js';
import { ownerPhoto } from '../assets/ownerPhoto.js';

/* Floating appliances — only in the empty left/right space, behind the panel */
const LEFT_FLOATERS = [
  { Icon: Fan, label: 'Ceiling Fan', top: '8%', left: '4%', size: 54, delay: '0s', spin: true },
  { Icon: AirVent, label: 'Air Conditioner', top: '30%', left: '9%', size: 46, delay: '0.8s' },
  { Icon: WashingMachine, label: 'Washing Machine', top: '54%', left: '3%', size: 50, delay: '1.6s' },
  { Icon: Lightbulb, label: 'LED Bulb', top: '78%', left: '10%', size: 40, delay: '0.4s', glow: true },
];
const RIGHT_FLOATERS = [
  { Icon: Refrigerator, label: 'Refrigerator', top: '10%', right: '5%', size: 50, delay: '0.5s' },
  { Icon: Heater, label: 'Heater', top: '32%', right: '10%', size: 44, delay: '1.2s' },
  { Icon: Tv, label: 'LED TV', top: '55%', right: '4%', size: 52, delay: '0.2s' },
  { Icon: Cable, label: 'Wires & Cables', top: '79%', right: '11%', size: 42, delay: '1.9s' },
];
const SMALL_FLOATERS = [
  { Icon: Plug, top: '18%', left: '17%', size: 26, delay: '1s' },
  { Icon: ToggleLeft, top: '68%', left: '18%', size: 26, delay: '2.2s' },
  { Icon: Zap, top: '20%', right: '18%', size: 26, delay: '0.6s', glow: true },
  { Icon: Plug, top: '70%', right: '17%', size: 26, delay: '1.4s' },
];

function Floater({ Icon, label, size, delay, spin, glow, style }) {
  return (
    <div className="landing-floater" style={{ ...style, animationDelay: delay }} aria-hidden="true">
      <div className="landing-floater-card">
        <Icon
          style={{ width: size, height: size }}
          className={`${spin ? 'landing-spin-slow' : ''} ${glow ? 'text-amber-300' : 'text-sky-200'}`}
          strokeWidth={1.4}
        />
        {label && <span>{label}</span>}
      </div>
    </div>
  );
}

export default function LandingPage({ shopInfo, onEnter }) {
  const [opening, setOpening] = useState(false);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const enter = () => {
    if (opening) return;
    setOpening(true);
    setTimeout(onEnter, 1150); // shutter rolls up, then lock screen
  };

  const phones = shopInfo?.shopPhones?.length ? shopInfo.shopPhones : [shopInfo?.shopPhone].filter(Boolean);

  return (
    <div className={`landing-root ${opening ? 'landing-opening' : ''}`}>
      {/* Background glow */}
      <div className="landing-bg" aria-hidden="true">
        <div className="landing-glow landing-glow-a" />
        <div className="landing-glow landing-glow-b" />
        <div className="landing-glow landing-glow-c" />
      </div>

      {/* Floating appliances in empty side space */}
      {LEFT_FLOATERS.map((f, i) => (
        <Floater key={`l${i}`} {...f} style={{ top: f.top, left: f.left }} />
      ))}
      {RIGHT_FLOATERS.map((f, i) => (
        <Floater key={`r${i}`} {...f} style={{ top: f.top, right: f.right }} />
      ))}
      {SMALL_FLOATERS.map((f, i) => (
        <Floater key={`s${i}`} {...f} style={{ top: f.top, left: f.left, right: f.right }} />
      ))}

      {/* Shutter slats that roll up on Enter */}
      <div className="landing-shutter" aria-hidden="true">
        {Array.from({ length: 14 }).map((_, i) => (
          <div key={i} className="landing-slat" style={{ transitionDelay: `${i * 28}ms` }} />
        ))}
      </div>

      {/* Center glass panel */}
      <main className="landing-panel">
        <img src={logoWhite} alt="M. Yasir Electronics" className="landing-logo" />

        <div className="landing-dua">
          <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
          <div>
            <p className="landing-dua-arabic" dir="rtl" lang="ar">
              بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ، اللَّهُمَّ إِنِّي أَسْأَلُكَ رِزْقًا طَيِّبًا وَعَمَلًا مُتَقَبَّلًا
            </p>
            <p className="landing-dua-text">
              “In the name of Allah, I place my trust in Allah. O Allah, I ask You for pure
              provision and accepted work.” — Dua before starting the day's business
            </p>
          </div>
        </div>

        <div className="landing-owner">
          <img src={ownerPhoto} alt="Shop Owner" className="landing-owner-photo" />
          <div className="min-w-0">
            <p className="landing-owner-role">Owner</p>
            <h1 className="landing-shop-name">{shopInfo?.shopName || 'Malik Yasir Electronics & Electric Store'}</h1>
            <p className="landing-shop-line">
              <MapPin className="w-3.5 h-3.5" /> {shopInfo?.shopAddress || 'Main Road Near Al Habib Bank, Ubauro, Ghotki'}
            </p>
            {phones.map((ph) => (
              <p key={ph} className="landing-shop-line"><Phone className="w-3.5 h-3.5" /> {ph}</p>
            ))}
            <div className="landing-badges">
              <span>Wholesale</span><span>Retail</span><span>All Electric Items</span>
            </div>
          </div>
        </div>

        <button type="button" onClick={enter} className="landing-enter" disabled={opening}>
          <Store className="w-5 h-5" />
          {opening ? 'Opening the Shop...' : 'Enter the Shop'}
          <ChevronUp className={`w-5 h-5 ${opening ? '' : 'landing-bounce'}`} />
        </button>

        <p className="landing-clock">
          {now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          {'  •  '}
          {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}
        </p>
      </main>
    </div>
  );
}
