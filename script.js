/* ==========================================================================
   QUANTUM SNIPPER — Interactive Scripts
   ========================================================================== */

(function () {
  'use strict';

  const IB_BROKER_URL = 'https://login.kiramarkets.com/links/go/149';

  // Elements
  const freeModal = document.getElementById('freeEaModal');
  const premiumModal = document.getElementById('premiumEaModal');
  const premiumCard = document.getElementById('service-premium');
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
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

  // Wire Get Free EA buttons -> Show Official Kira Markets IB Broker Link Modal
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

  // Wire Hero / Header Buy Premium EA buttons -> Scroll to $200 Service 01 & highlight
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
      void premiumCard.offsetWidth; // trigger reflow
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
    }
  });

  // Copy IB link inside Free EA modal
  copyIbLinkBtn?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(IB_BROKER_URL);
      showToast('Official IB Broker Link copied to clipboard!');
    } catch {
      showToast('IB Link: ' + IB_BROKER_URL);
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
      'Please share your Kira Markets account ID / email registered via the IB link for Free EA + VPS activation...'
    );
  });

  proceedPremiumOrderBtn?.addEventListener('click', () => {
    jumpToSupportWithService(
      'Premium EA – Direct Ownership ($200)',
      'Requesting invoice / payment details for Premium EA ($200 One-Time)...'
    );
  });

  // Mobile Menu Toggle
  mobileMenuBtn?.addEventListener('click', () => {
    if (!mobileNav) return;
    const isHidden = mobileNav.hidden;
    mobileNav.hidden = !isHidden;
    mobileMenuBtn.setAttribute('aria-expanded', String(isHidden));
  });

  document.querySelectorAll('.mobile-link').forEach((link) => {
    link.addEventListener('click', () => {
      if (mobileNav) mobileNav.hidden = true;
      mobileMenuBtn?.setAttribute('aria-expanded', 'false');
    });
  });

  // FAQ Accordion
  const faqItems = document.querySelectorAll('.faq-item');
  faqItems.forEach((item) => {
    const btn = item.querySelector('.faq-question');
    btn?.addEventListener('click', () => {
      const wasOpen = item.classList.contains('is-open');
      faqItems.forEach((el) => {
        el.classList.remove('is-open');
        el.querySelector('.faq-question')?.setAttribute('aria-expanded', 'false');
      });
      if (!wasOpen) {
        item.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });

  // Support Inquiry Form Handler
  supportForm?.addEventListener('submit', (e) => {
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
    const mailtoUrl = `mailto:quantumsniper@gmail.com?subject=${subject}&body=${body}`;

    if (formFeedback) {
      formFeedback.className = 'form-feedback is-success';
      formFeedback.innerHTML = `Request prepared for <strong>${service}</strong>. Opening your email client — or <a href="${mailtoUrl}" style="color:#00e5ff;text-decoration:underline;">click here to send via email</a> to quantumsniper@gmail.com.`;
    }

    showToast('Support request ready to send!');
    window.location.href = mailtoUrl;
  });

  // Interactive Cursor Spotlight on Glass & Service Cards
  document.querySelectorAll('.card-glass, .service-card, .why-card').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      card.style.setProperty('--mx', `${x.toFixed(1)}%`);
      card.style.setProperty('--my', `${y.toFixed(1)}%`);
    });
  });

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
})();
