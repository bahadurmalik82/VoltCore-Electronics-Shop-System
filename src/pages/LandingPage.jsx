import React, { useState, useEffect } from 'react';
import { MapPin, Phone, Mail, Store, ChevronUp, Wrench, Package, ShoppingBag, Zap, CalendarDays } from 'lucide-react';
import { logoWhite } from '../assets/logo.js';
import { ownerPhoto } from '../assets/ownerPhoto.js';
import { shopBg } from '../assets/shopBg.js';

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
    <div className={`landing-root landing-v4 ${opening ? 'landing-opening' : ''}`}>
      <div className="landing-photo-bg" style={{ backgroundImage: `url(${shopBg})` }} aria-hidden="true" />
      <div className="landing-photo-overlay" aria-hidden="true" />

      <header className="landing-topbar">
        <img src={logoWhite} alt="M. Yasir Electronics" className="landing-top-logo landing-logo-small" />
      </header>

      <main className="landing-v4-stack">
        {/* Top row: Dua element + date/time element */}
        <div className="landing-v4-top">
          <section className="landing-glass landing-v4-dua">
            <p className="landing-v4-bismillah" dir="rtl" lang="ar">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</p>
            <p className="landing-v4-dua-line" dir="rtl" lang="ar">
              بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ، اللَّهُمَّ إِنِّي أَسْأَلُكَ رِزْقًا طَيِّبًا وَعَمَلًا مُتَقَبَّلًا
            </p>
            <p className="landing-v4-dua-translation">
              “In the name of Allah, the Most Gracious, the Most Merciful. In the name of Allah,
              I place my trust in Allah. O Allah, I ask You for pure provision and accepted work.”
            </p>
          </section>

          <section className="landing-glass landing-v4-datetime">
            <CalendarDays className="w-6 h-6 landing-v4-gold" />
            <p className="landing-v4-date">
              {now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </p>
            <p className="landing-v4-time">
              {now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}
            </p>
          </section>
        </div>

        {/* Middle element: owner left, note right */}
        <section className="landing-glass landing-v4-middle">
          <div className="landing-v4-owner">
            <img src={ownerPhoto} alt="Shop Owner" className="landing-v4-owner-photo" />
            <p className="landing-owner-role">Owner</p>
            <h1 className="landing-v4-shop-name">
              {shopInfo?.shopName || 'Malik Yasir Electronics & Electric Store'}
            </h1>
          </div>
          <div className="landing-v4-note">
            <h2 className="landing-card-title">A Note From the Owner</h2>
            <p className="landing-note">
              Assalam-o-Alaikum and welcome to our shop. We have all kinds of electric appliances
              available — fans, air conditioners, heaters, ovens, washing machines, refrigerators
              and every small electric item for your home and business. We also repair appliances
              with honest work and fair rates. Whether you buy one piece or in bulk, you will get
              quality items, true rates and respectful service, In Sha Allah.
            </p>
            <div className="landing-services landing-v4-services">
              <span><Package className="w-4 h-4" /> Wholesale</span>
              <span><ShoppingBag className="w-4 h-4" /> Retail</span>
              <span><Wrench className="w-4 h-4" /> Repairing</span>
              <span><Zap className="w-4 h-4" /> All Electronic Items</span>
            </div>
          </div>
        </section>

        {/* Contact element */}
        <section className="landing-glass landing-v4-contact">
          <div className="landing-v4-contact-item">
            <h3><Phone className="w-4 h-4" /> Contact</h3>
            {phones.map((ph) => <p key={ph}>{ph}</p>)}
          </div>
          <div className="landing-v4-contact-item">
            <h3><Mail className="w-4 h-4" /> Email</h3>
            <p>{shopInfo?.shopEmail || '—'}</p>
          </div>
          <div className="landing-v4-contact-item">
            <h3><MapPin className="w-4 h-4" /> Shop Address</h3>
            <p>{shopInfo?.shopAddress || 'Main Road Near Al Habib Bank, Ubauro, Ghotki'}</p>
          </div>
        </section>

        {/* Large premium Enter button */}
        <button type="button" onClick={enter} className="landing-v4-enter" disabled={opening}>
          <Store className="w-6 h-6" />
          {opening ? 'Opening the Shop...' : 'Enter the Shop'}
          <ChevronUp className={`w-6 h-6 ${opening ? '' : 'landing-bounce'}`} />
        </button>
      </main>
    </div>
  );
}
