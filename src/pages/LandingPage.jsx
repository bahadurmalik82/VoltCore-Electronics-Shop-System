import React, { useState, useEffect } from 'react';
import { MapPin, Phone, Store, ChevronUp, Wrench, Package, ShoppingBag, Zap } from 'lucide-react';
import { logoWhite } from '../assets/logo.js';
import { ownerPhoto } from '../assets/ownerPhoto.js';
import { shopBg } from '../assets/shopBg.js';

function greeting(date) {
  const h = date.getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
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
    setTimeout(onEnter, 750);
  };

  const phones = shopInfo?.shopPhones?.length ? shopInfo.shopPhones : [shopInfo?.shopPhone].filter(Boolean);

  return (
    <div className={`landing-root ${opening ? 'landing-opening' : ''}`}>
      {/* Premium shop photograph background with dark navy overlay */}
      <div className="landing-photo-bg" style={{ backgroundImage: `url(${shopBg})` }} aria-hidden="true" />
      <div className="landing-photo-overlay" aria-hidden="true" />

      {/* Top bar: logo left, Enter button right */}
      <header className="landing-topbar">
        <img src={logoWhite} alt="M. Yasir Electronics" className="landing-top-logo" />
        <button type="button" onClick={enter} className="landing-enter-top" disabled={opening}>
          <Store className="w-5 h-5" />
          {opening ? 'Opening...' : 'Enter the Shop'}
          <ChevronUp className={`w-5 h-5 ${opening ? '' : 'landing-bounce'}`} />
        </button>
      </header>

      <main className="landing-premium">
        {/* Left: greeting, Dua, owner */}
        <section className="landing-glass landing-left">
          <p className="landing-greeting">
            {greeting(now)} <span className="landing-gold-dot">•</span>{' '}
            {now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
          <div className="landing-gold-line" />
          <p className="landing-dua-arabic" dir="rtl" lang="ar">
            بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ، اللَّهُمَّ إِنِّي أَسْأَلُكَ رِزْقًا طَيِّبًا وَعَمَلًا مُتَقَبَّلًا
          </p>
          <p className="landing-dua-text">
            “In the name of Allah, I place my trust in Allah. O Allah, I ask You for pure
            provision and accepted work.”
          </p>

          <div className="landing-owner-row">
            <img src={ownerPhoto} alt="Shop Owner" className="landing-owner-photo" />
            <div className="min-w-0">
              <p className="landing-owner-role">Owner</p>
              <h1 className="landing-shop-name">
                {shopInfo?.shopName || 'Malik Yasir Electronics & Electric Store'}
              </h1>
              <p className="landing-clock">
                {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}
              </p>
            </div>
          </div>
        </section>

        {/* Right: note, services, contact, address */}
        <section className="landing-right">
          <div className="landing-glass">
            <h2 className="landing-card-title">A Note From the Owner</h2>
            <p className="landing-note">
              Assalam-o-Alaikum and welcome to our shop. We have all kinds of electric appliances
              available — fans, air conditioners, heaters, ovens, washing machines, refrigerators
              and every small electric item for your home and business. We also repair appliances
              with honest work and fair rates. Whether you buy one piece or in bulk, you will get
              quality items, true rates and respectful service, In Sha Allah.
            </p>
            <div className="landing-services">
              <span><Package className="w-4 h-4" /> Wholesale</span>
              <span><ShoppingBag className="w-4 h-4" /> Retail</span>
              <span><Wrench className="w-4 h-4" /> Repairing</span>
              <span><Zap className="w-4 h-4" /> All Electronic Items</span>
            </div>
          </div>

          <div className="landing-contact-row">
            <div className="landing-glass landing-contact-card">
              <h3 className="landing-contact-title"><Phone className="w-4 h-4" /> Contact Details</h3>
              {phones.map((ph) => (
                <p key={ph} className="landing-contact-line">{ph}</p>
              ))}
            </div>
            <div className="landing-glass landing-contact-card">
              <h3 className="landing-contact-title"><MapPin className="w-4 h-4" /> Shop Address</h3>
              <p className="landing-contact-line">
                {shopInfo?.shopAddress || 'Main Road Near Al Habib Bank, Ubauro, Ghotki'}
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
