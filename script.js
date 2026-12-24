/* ==========================================================================
   QUANTUM SNIPPER — Dynamic CMS Frontend & Interactive Scripts
   ========================================================================== */

(function () {
  'use strict';

  let ibBrokerUrl = 'https://login.kiramarkets.com/links/go/149';
  let supportEmail = 'quantumsniper@gmail.com';

  // Elements
  const freeModal = document.getElementById('freeEaModal');
  const premiumModal = document.getElementById('premiumEaModal');
  const premiumCard = document.getElementById('service-premium');
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileCloseBtn = document.getElementById('mobileCloseBtn');
  const mobileNav = document.getElementById('mobileNav');
  const copyIbLinkBtn = document.getElementById('copyIbLinkBtn');
  const activateFreeSupportBtn = document.getElementById('activateFreeSupportBtn');
  const proceedPremiumOrderBtn = document.getElementById('proceedPremiumOrderBtn');
  const supportForm = document.getElementById('supportForm');
  const serviceSelect = document.getElementById('serviceType');
  const messageInput = document.getElementById('clientMessage');
  const formFeedback = document.getElementById('formFeedback');
  const toastEl = document.getElementById('toast');
  const yearEl = document.getElementById('currentYear');

  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

  function escHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function resolveAssetUrl(u) {
    if (!u) return '';
    if (/^https?:\/\//i.test(u) || u.startsWith('/')) return u;
    return '/' + u.replace(/^\.?\//, '');
  }

  function getAtPath(obj, pathStr) {
    return pathStr.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
  }

  // Toast helper
  let toastTimer = null;
  function showToast(text) {
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3200);
  }

  // Modal helpers
  function openModal(modal) {
    if (!modal) return;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeAllModals() {
    [freeModal, premiumModal].forEach((m) => {
      if (m) m.hidden = true;
    });
    document.body.style.overflow = '';
  }

  // Wire Get Free EA buttons -> Show Official IB Broker Link Modal
  document.querySelectorAll('.js-open-free-modal').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (mobileNav && !mobileNav.hidden) {
        mobileNav.hidden = true;
        mobileMenuBtn?.setAttribute('aria-expanded', 'false');
      }
      openModal(freeModal);
    });
  });

  // Wire Service 01 Buy Premium EA button -> Open $200 Purchase Modal
  document.querySelectorAll('.js-open-premium-modal').forEach((btn) => {
    btn.addEventListener('click', () => {
      openModal(premiumModal);
    });
  });

  // Wire Hero / Header Buy Premium EA buttons -> Scroll to Service 01 & highlight
  document.querySelectorAll('.js-scroll-premium').forEach((link) => {
    link.addEventListener('click', (e) => {
      if (!premiumCard) return;
      e.preventDefault();
      if (mobileNav && !mobileNav.hidden) {
        mobileNav.hidden = true;
        mobileMenuBtn?.setAttribute('aria-expanded', 'false');
      }
      premiumCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      premiumCard.classList.remove('is-highlighted');
      void premiumCard.offsetWidth;
      premiumCard.classList.add('is-highlighted');
    });
  });

  // Close modal triggers
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });

  [freeModal, premiumModal].forEach((backdrop) => {
    backdrop?.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        closeAllModals();
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllModals();
      closeMobileNav();
    }
  });

  // Copy IB link inside Free EA modal
  copyIbLinkBtn?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(ibBrokerUrl);
      showToast('Official IB Broker Link copied to clipboard!');
    } catch {
      showToast('IB Link: ' + ibBrokerUrl);
    }
  });

  // Jump from modal into Support Form pre-filled
  function jumpToSupportWithService(serviceValue, placeholderNote) {
    closeAllModals();
    if (serviceSelect) {
      serviceSelect.value = serviceValue;
    }
    if (messageInput && placeholderNote && !messageInput.value.trim()) {
      messageInput.placeholder = placeholderNote;
    }
    const contactSection = document.getElementById('contact');
    contactSection?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => {
      document.getElementById('clientName')?.focus();
    }, 550);
  }

  activateFreeSupportBtn?.addEventListener('click', () => {
    jumpToSupportWithService(
      'Free EA + Free VPS Activation (Kira Markets IB)',
      'Please share your broker account ID / email registered via the IB link for Free EA + VPS activation...'
    );
  });

  proceedPremiumOrderBtn?.addEventListener('click', () => {
    jumpToSupportWithService(
      'Premium EA – Direct Ownership ($200)',
      'Requesting invoice / payment details for Premium EA...'
    );
  });

  function closeMobileNav() {
    if (!mobileNav) return;
    mobileNav.hidden = true;
    mobileMenuBtn?.setAttribute('aria-expanded', 'false');
    mobileMenuBtn?.setAttribute('aria-label', 'Open menu');
  }

  function openMobileNav() {
    if (!mobileNav) return;
    mobileNav.hidden = false;
    mobileMenuBtn?.setAttribute('aria-expanded', 'true');
    mobileMenuBtn?.setAttribute('aria-label', 'Close menu');
  }

  // Mobile Menu Toggle & Cancel (X) Button
  mobileMenuBtn?.addEventListener('click', () => {
    if (!mobileNav) return;
    if (mobileNav.hidden) {
      openMobileNav();
    } else {
      closeMobileNav();
    }
  });

  mobileCloseBtn?.addEventListener('click', closeMobileNav);

  // Bind clicks on static + dynamically injected mobile links
  mobileNav?.addEventListener('click', (e) => {
    if (e.target.closest('.mobile-link')) {
      closeMobileNav();
    }
  });

  // FAQ Accordion Binder (re-runnable after CMS hydration)
  function bindFaqAccordion() {
    const faqItems = document.querySelectorAll('.faq-item');
    faqItems.forEach((item) => {
      const btn = item.querySelector('.faq-question');
      if (!btn) return;
      btn.onclick = () => {
        const wasOpen = item.classList.contains('is-open');
        faqItems.forEach((el) => {
          el.classList.remove('is-open');
          el.querySelector('.faq-question')?.setAttribute('aria-expanded', 'false');
        });
        if (!wasOpen) {
          item.classList.add('is-open');
          btn.setAttribute('aria-expanded', 'true');
        }
      };
    });
  }
  bindFaqAccordion();

  // Support Inquiry Form Handler (Saves to CMS Server + Mailto option)
  supportForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('clientName')?.value.trim() || '';
    const email = document.getElementById('clientEmail')?.value.trim() || '';
    const contact = document.getElementById('clientWhatsapp')?.value.trim() || '';
    const service = serviceSelect?.value || 'General Inquiry';
    const message = messageInput?.value.trim() || '';

    if (!name || !email || !contact) {
      if (formFeedback) {
        formFeedback.textContent = 'Please fill in your name, email address, and WhatsApp/Telegram handle.';
        formFeedback.className = 'form-feedback is-error';
      }
      return;
    }

    const subject = encodeURIComponent(`[Quantum Snipper] ${service} - ${name}`);
    const body = encodeURIComponent(
      `Name: ${name}\nEmail: ${email}\nWhatsApp / Telegram: ${contact}\nService: ${service}\n\nDetails:\n${message || 'N/A'}`
    );
    const mailtoUrl = `mailto:${supportEmail}?subject=${subject}&body=${body}`;

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, contact, service, message }),
      });
      if (res.ok) {
        if (formFeedback) {
          formFeedback.className = 'form-feedback is-success';
          formFeedback.innerHTML = `✅ Request received for <strong>${escHtml(service)}</strong>! Our team will contact you shortly. (<a href="${mailtoUrl}" style="color:#00e5ff;text-decoration:underline;">Also send via email</a>)`;
        }
        supportForm.reset();
        showToast('Support request submitted successfully!');
        return;
      }
    } catch {
      // Static fallback if no server running
    }

    if (formFeedback) {
      formFeedback.className = 'form-feedback is-success';
      formFeedback.innerHTML = `Request prepared for <strong>${escHtml(service)}</strong>. <a href="${mailtoUrl}" style="color:#00e5ff;text-decoration:underline;">Click here to send via email</a> to ${escHtml(supportEmail)}.`;
    }
    showToast('Support request ready to send!');
    window.location.href = mailtoUrl;
  });

  // Interactive Cursor Spotlight on Glass & Service Cards
  function bindSpotlights() {
    document.querySelectorAll('.card-glass, .service-card, .why-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        card.style.setProperty('--mx', `${x.toFixed(1)}%`);
        card.style.setProperty('--my', `${y.toFixed(1)}%`);
      });
    });
  }
  bindSpotlights();

  // Smooth Scroll-Reveal Entrance
  const revealTargets = document.querySelectorAll(
    '.about-story, .about-provides, .service-card, .why-card, .faq-item, .contact-info, .contact-form-card'
  );
  if ('IntersectionObserver' in window && revealTargets.length) {
    revealTargets.forEach((el) => el.classList.add('reveal-target'));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );
    revealTargets.forEach((el) => observer.observe(el));
  }

  // Active Navbar Link Scroll-Spy & Back to Top Button
  const backToTopBtn = document.getElementById('backToTopBtn');
  const navLinks = document.querySelectorAll('.nav-links a[href^="#"]');
  const sections = Array.from(navLinks)
    .map((link) => document.querySelector(link.getAttribute('href')))
    .filter(Boolean);

  function updateScrollUI() {
    const scrollY = window.scrollY || window.pageYOffset;
    if (backToTopBtn) {
      backToTopBtn.hidden = scrollY < 420;
    }

    let currentId = '';
    const offset = 150;
    sections.forEach((sec) => {
      if (sec.offsetTop - offset <= scrollY) {
        currentId = sec.id;
      }
    });

    navLinks.forEach((link) => {
      const targetId = link.getAttribute('href').slice(1);
      link.classList.toggle('is-active', targetId === currentId);
    });
  }

  window.addEventListener('scroll', updateScrollUI, { passive: true });
  updateScrollUI();

  backToTopBtn?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ------------------------------------------------------------------------
  // Dynamic CMS Hydration from /api/content
  // ------------------------------------------------------------------------
  function applyCmsContent(data) {
    if (!data || typeof data !== 'object') return;
    const s = data.settings || {};

    if (s.siteTitle) document.title = s.siteTitle;
    if (s.metaDescription) {
      const meta = document.querySelector('meta[name="description"]');
      if (meta) meta.setAttribute('content', s.metaDescription);
    }
    if (s.faviconUrl) {
      const fav = document.getElementById('cmsFavicon');
      if (fav) fav.href = resolveAssetUrl(s.faviconUrl);
    }
    if (s.logoUrl) {
      const logo = document.getElementById('cmsLogoImg');
      if (logo) logo.src = resolveAssetUrl(s.logoUrl);
    }
    if (s.ibBrokerUrl) {
      ibBrokerUrl = s.ibBrokerUrl;
      const ibAnchor = document.getElementById('ibLinkAnchor');
      const openBtn = document.getElementById('openBrokerAccountBtn');
      if (ibAnchor) {
        ibAnchor.href = ibBrokerUrl;
        ibAnchor.textContent = ibBrokerUrl;
      }
      if (openBtn) openBtn.href = ibBrokerUrl;
    }
    if (s.supportEmail) {
      supportEmail = s.supportEmail;
      const emailLink = document.getElementById('cmsEmailLink');
      const contactBtn = document.getElementById('cmsContactEmailBtn');
      const footerEmail = document.getElementById('cmsFooterEmail');
      const modalEmailBtn = document.getElementById('cmsModalEmailBtn');
      if (emailLink) emailLink.href = `mailto:${supportEmail}`;
      if (contactBtn) contactBtn.href = `mailto:${supportEmail}?subject=${encodeURIComponent(s.brandName || 'Quantum Snipper')} Support Request`;
      if (footerEmail) footerEmail.href = `mailto:${supportEmail}`;
      if (modalEmailBtn) {
        modalEmailBtn.href = `mailto:${supportEmail}?subject=Buy%20Premium%20EA`;
        modalEmailBtn.textContent = `EMAIL SUPPORT DIRECTLY (${supportEmail})`;
      }
    }
    if (s.whatsappUrl) {
      const wa = document.getElementById('cmsWhatsappLink');
      if (wa) {
        wa.href = s.whatsappUrl;
        if (/^https?:\/\//i.test(s.whatsappUrl)) {
          wa.target = '_blank';
          wa.rel = 'noopener noreferrer';
        }
      }
    }

    // Hydrate all [data-cms] text slots
    document.querySelectorAll('[data-cms]').forEach((el) => {
      const val = getAtPath(data, el.dataset.cms);
      if (typeof val === 'string') {
        el.textContent = val;
      }
    });

    // Hydrate dynamic images
    if (data.hero?.heroImageUrl) {
      const img = document.getElementById('cmsHeroImage');
      if (img) img.src = resolveAssetUrl(data.hero.heroImageUrl);
    }
    if (data.about?.visualImageUrl) {
      const img = document.getElementById('cmsAboutImage');
      if (img) img.src = resolveAssetUrl(data.about.visualImageUrl);
    }
    if (data.services?.premium?.imageUrl) {
      const img = document.getElementById('cmsPremiumImg');
      if (img) img.src = resolveAssetUrl(data.services.premium.imageUrl);
    }
    if (data.services?.free?.imageUrl) {
      const img = document.getElementById('cmsFreeImg');
      if (img) img.src = resolveAssetUrl(data.services.free.imageUrl);
    }

    // Hydrate Hero Mini-Tier cards
    const miniGold = document.querySelector('.mini-tier--gold');
    if (miniGold && data.services?.premium) {
      miniGold.querySelector('.mini-tier-label').textContent = data.services.premium.numLabel || 'SERVICE 01';
      miniGold.querySelector('.mini-tier-price').textContent = data.services.premium.priceValue || '$200';
    }
    const miniFree = document.querySelector('.mini-tier--emerald');
    if (miniFree && data.services?.free) {
      miniFree.querySelector('.mini-tier-label').textContent = data.services.free.numLabel || 'SERVICE 02';
    }

    // Hydrate Hero Telemetry Pills
    const telemetryEl = document.getElementById('telemetryStrip');
    if (telemetryEl && Array.isArray(data.hero?.telemetryPills)) {
      telemetryEl.innerHTML = data.hero.telemetryPills
        .map((t) => `<span class="telemetry-pill">${escHtml(t)}</span>`)
        .join('');
    }

    // Hydrate Hero Trust Badges
    const trustEl = document.getElementById('heroTrustRow');
    if (trustEl && Array.isArray(data.hero?.trustItems)) {
      trustEl.innerHTML = data.hero.trustItems
        .map(
          (item) => `
          <div class="trust-item">
            <span class="trust-emoji" aria-hidden="true">${escHtml(item.emoji)}</span>
            <span>${escHtml(item.text)}</span>
          </div>`
        )
        .join('');
    }

    // Hydrate About "What We Provide"
    const providesEl = document.getElementById('providesList');
    if (providesEl && Array.isArray(data.about?.providesItems)) {
      providesEl.innerHTML = data.about.providesItems
        .map(
          (item) => `
          <li>
            <span class="emoji-badge" aria-hidden="true">${escHtml(item.emoji)}</span>
            <span>${escHtml(item.text)}</span>
          </li>`
        )
        .join('');
    }

    // Hydrate Service 01 Features
    const premFeatEl = document.getElementById('premiumFeaturesList');
    if (premFeatEl && Array.isArray(data.services?.premium?.features)) {
      premFeatEl.innerHTML = data.services.premium.features
        .map(
          (f) => `
          <li>
            <span class="emoji-badge emoji-badge--gold" aria-hidden="true">${escHtml(f.emoji)}</span>
            <span>${escHtml(f.text)}</span>
          </li>`
        )
        .join('');
    }

    // Hydrate Service 02 Features & Steps
    const freeFeatEl = document.getElementById('freeFeaturesList');
    if (freeFeatEl && Array.isArray(data.services?.free?.features)) {
      freeFeatEl.innerHTML = data.services.free.features
        .map(
          (f) => `
          <li>
            <span class="emoji-badge emoji-badge--emerald" aria-hidden="true">${escHtml(f.emoji)}</span>
            <span>${escHtml(f.text)}</span>
          </li>`
        )
        .join('');
    }

    const freeStepsEl = document.getElementById('freeStepsList');
    if (freeStepsEl && Array.isArray(data.services?.free?.steps)) {
      freeStepsEl.innerHTML = data.services.free.steps
        .map((step, idx) => `<li><span>${idx + 1}</span>${escHtml(step)}</li>`)
        .join('');
    }

    // Hydrate Why Choose Us Cards
    const whyGridEl = document.getElementById('whyGrid');
    if (whyGridEl && Array.isArray(data.whyUs?.cards)) {
      whyGridEl.innerHTML = data.whyUs.cards
        .map(
          (c) => `
          <div class="why-card">
            <div class="why-icon ${c.accent === 'emerald' ? 'why-icon--emerald' : ''}" aria-hidden="true">
              <span style="font-size:1.35rem;line-height:1;">${escHtml(c.emoji || '⚡')}</span>
            </div>
            <h3>${escHtml(c.title)}</h3>
            <p>${escHtml(c.description)}</p>
          </div>`
        )
        .join('');
      bindSpotlights();
    }

    // Hydrate FAQ Items
    const faqListEl = document.getElementById('faqList');
    if (faqListEl && Array.isArray(data.faq?.items)) {
      faqListEl.innerHTML = data.faq.items
        .map(
          (item, i) => `
          <div class="faq-item ${i === 0 ? 'is-open' : ''}">
            <button type="button" class="faq-question" aria-expanded="${i === 0 ? 'true' : 'false'}">
              <span>${escHtml(item.question)}</span>
              <span class="faq-chevron" aria-hidden="true">+</span>
            </button>
            <div class="faq-answer">
              <p>${escHtml(item.answer)}</p>
            </div>
          </div>`
        )
        .join('');
      bindFaqAccordion();
    }

    // Inject Custom Published Pages into Navbar & Footer
    if (Array.isArray(data.pages)) {
      const navPages = data.pages.filter((p) => p.published !== false && p.showInNavbar);
      const primaryNav = document.getElementById('primaryNav');
      if (primaryNav) {
        primaryNav.querySelectorAll('.js-custom-nav-link').forEach((n) => n.remove());
        navPages.forEach((p) => {
          const a = document.createElement('a');
          a.href = `/page/${encodeURIComponent(p.slug)}`;
          a.textContent = p.navLabel || p.title;
          a.className = 'js-custom-nav-link';
          primaryNav.appendChild(a);
        });
      }

      const mobileInner = document.querySelector('#mobileNav .mobile-nav-inner');
      const mobileCtas = mobileInner?.querySelector('.mobile-nav-ctas');
      if (mobileInner && mobileCtas) {
        mobileInner.querySelectorAll('.js-custom-nav-link').forEach((n) => n.remove());
        navPages.forEach((p) => {
          const a = document.createElement('a');
          a.href = `/page/${encodeURIComponent(p.slug)}`;
          a.textContent = p.navLabel || p.title;
          a.className = 'mobile-link js-custom-nav-link';
          mobileInner.insertBefore(a, mobileCtas);
        });
      }

      const footerLinks = document.getElementById('footerLinks');
      if (footerLinks) {
        footerLinks.querySelectorAll('.js-custom-nav-link').forEach((n) => n.remove());
        const adminLink = footerLinks.querySelector('a[href="/admin"]');
        navPages.forEach((p) => {
          const a = document.createElement('a');
          a.href = `/page/${encodeURIComponent(p.slug)}`;
          a.textContent = p.navLabel || p.title;
          a.className = 'js-custom-nav-link';
          if (adminLink) {
            footerLinks.insertBefore(a, adminLink);
          } else {
            footerLinks.appendChild(a);
          }
        });
      }
    }
  }

  fetch('/api/content', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data) applyCmsContent(data);
    })
    .catch(() => {
      // Static HTML fallback remains active if opened directly without Node server
    });
})();
