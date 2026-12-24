/* ==========================================================================
   QUANTUM SNIPPER — CMS Admin Panel Controller
   ========================================================================== */
(function () {
  'use strict';

  let cmsData = null;
  let mediaFiles = [];
  let submissions = [];
  let activeTab = 'settings';
  let isDirty = false;
  let pickerCallback = null;
  let storageMode = 'local';

  const loginView = document.getElementById('loginView');
  const dashboardView = document.getElementById('dashboardView');
  const loginForm = document.getElementById('loginForm');
  const loginError = document.getElementById('loginError');
  const panelTitle = document.getElementById('panelTitle');
  const panelContent = document.getElementById('panelContent');
  const saveStatus = document.getElementById('saveStatus');
  const saveAllBtn = document.getElementById('saveAllBtn');
  const reloadBtn = document.getElementById('reloadBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  const loggedUserLabel = document.getElementById('loggedUserLabel');
  const newLeadsBadge = document.getElementById('newLeadsBadge');
  const adminToast = document.getElementById('adminToast');

  const mediaPickerModal = document.getElementById('mediaPickerModal');
  const closePickerBtn = document.getElementById('closePickerBtn');
  const pickerFileInput = document.getElementById('pickerFileInput');
  const pickerGrid = document.getElementById('pickerGrid');

  const TAB_TITLES = {
    settings: 'Brand & Global Settings',
    hero: 'Hero Section (Homepage Top)',
    about: 'About Us & What We Provide',
    services: 'Services & Pricing Plans',
    whyUs: 'Why Choose Us Cards',
    faq: 'FAQ Manager',
    contact: 'Contact Section Copy',
    pages: 'Custom Dynamic Pages',
    media: 'Media Library & Image Uploads',
    submissions: 'Client Inquiries & Activation Requests',
    security: 'Admin Login Credentials',
  };

  let toastTimer = null;
  function showToast(msg) {
    adminToast.textContent = msg;
    adminToast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      adminToast.hidden = true;
    }, 3200);
  }

  function markDirty() {
    isDirty = true;
    saveStatus.textContent = 'Unsaved changes — click "Save & Publish Changes"';
    saveStatus.className = 'save-status is-dirty';
  }

  function markClean(text) {
    isDirty = false;
    if (storageMode === 'ephemeral') {
      saveStatus.textContent =
        text || '⚠️ Temporary Vercel storage — connect Upstash Redis in Vercel Storage for permanent saves';
      saveStatus.className = 'save-status is-dirty';
      return;
    }
    saveStatus.textContent =
      text || (storageMode === 'redis' ? 'All changes synced with Cloud Redis' : 'All changes saved & live on website');
    saveStatus.className = 'save-status';
  }

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  // ------------------------------------------------------------------------
  // Auth Bootstrap
  // ------------------------------------------------------------------------
  async function checkSession() {
    try {
      const me = await api('/api/admin/me');
      storageMode = me.storageMode || 'local';
      loggedUserLabel.textContent = me.username;
      await loadAllAdminData();
      loginView.hidden = true;
      dashboardView.hidden = false;
    } catch {
      dashboardView.hidden = true;
      loginView.hidden = false;
    }
  }

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    const loginBtn = document.getElementById('loginBtn');
    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value;
    try {
      if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.textContent = 'Signing in...';
      }
      const res = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      loggedUserLabel.textContent = res.username;
      storageMode = res.storageMode || 'local';
      await loadAllAdminData();
      loginView.hidden = true;
      dashboardView.hidden = false;
      showToast('Signed in to Quantum Snipper CMS');
    } catch (err) {
      dashboardView.hidden = true;
      loginView.hidden = false;
      loginError.textContent = err.message;
      loginError.hidden = false;
    } finally {
      if (loginBtn) {
        loginBtn.disabled = false;
        loginBtn.textContent = 'Sign In to Admin Panel';
      }
    }
  });

  logoutBtn.addEventListener('click', async () => {
    await api('/api/admin/logout', { method: 'POST' }).catch(() => {});
    loginError.hidden = true;
    dashboardView.hidden = true;
    loginView.hidden = false;
    document.getElementById('loginPassword').value = '';
  });

  // ------------------------------------------------------------------------
  // Load Data
  // ------------------------------------------------------------------------
  async function loadAllAdminData() {
    const [content, mediaRes, subsRes] = await Promise.all([
      api('/api/admin/content'),
      api('/api/admin/media'),
      api('/api/admin/submissions'),
    ]);
    cmsData = content;
    mediaFiles = mediaRes.files || [];
    submissions = subsRes.submissions || [];
    updateLeadsBadge();
    markClean();
    renderTab();
  }

  function updateLeadsBadge() {
    const newCount = submissions.filter((s) => s.status === 'New').length;
    newLeadsBadge.textContent = newCount;
    newLeadsBadge.hidden = newCount === 0;
  }

  // ------------------------------------------------------------------------
  // Save CMS Content
  // ------------------------------------------------------------------------
  async function saveCmsData() {
    try {
      saveAllBtn.disabled = true;
      saveAllBtn.textContent = 'Saving...';
      await api('/api/admin/content', {
        method: 'PUT',
        body: JSON.stringify(cmsData),
      });
      markClean(`Saved & published at ${new Date().toLocaleTimeString()}`);
      showToast('Website updated and published!');
    } catch (err) {
      showToast('Save error: ' + err.message);
    } finally {
      saveAllBtn.disabled = false;
      saveAllBtn.textContent = '💾 Save & Publish Changes';
    }
  }

  saveAllBtn.addEventListener('click', saveCmsData);
  reloadBtn.addEventListener('click', async () => {
    await loadAllAdminData();
    showToast('Reloaded saved content from server');
  });

  // Tab Switching
  document.querySelectorAll('#sidebarNav .nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#sidebarNav .nav-tab').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      activeTab = btn.dataset.tab;
      panelTitle.textContent = TAB_TITLES[activeTab] || 'CMS';
      renderTab();
    });
  });

  // ------------------------------------------------------------------------
  // Path Binder Helper
  // ------------------------------------------------------------------------
  function getAt(obj, pathStr) {
    return pathStr.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
  }

  function setAt(obj, pathStr, value) {
    const keys = pathStr.split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      if (cur[keys[i]] == null) cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
  }

  function fieldHtml(label, path, type = 'text', rows = 3) {
    const val = getAt(cmsData, path) ?? '';
    if (type === 'textarea') {
      return `
        <div class="field">
          <label>${esc(label)}</label>
          <textarea rows="${rows}" data-bind="${esc(path)}">${esc(val)}</textarea>
        </div>`;
    }
    return `
      <div class="field">
        <label>${esc(label)}</label>
        <input type="${type}" value="${esc(val)}" data-bind="${esc(path)}" />
      </div>`;
  }

  function imageFieldHtml(label, path) {
    const val = getAt(cmsData, path) || '';
    const previewSrc = val ? `/${val.replace(/^\/+/, '')}` : '/logo.svg';
    return `
      <div class="field">
        <label>${esc(label)}</label>
        <div class="image-picker-row">
          <img src="${esc(previewSrc)}" alt="" class="image-thumb" data-thumb-for="${esc(path)}" />
          <div class="image-picker-controls">
            <input type="text" value="${esc(val)}" data-bind="${esc(path)}" placeholder="image filename or uploads/..." />
            <button type="button" class="btn btn-sm btn-outline js-open-picker" data-target-path="${esc(path)}">🖼️ Choose / Upload</button>
          </div>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------------------
  // Media Picker & Upload
  // ------------------------------------------------------------------------
  async function uploadImageFile(file) {
    if (!file) return null;
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
    const res = await api('/api/admin/upload', {
      method: 'POST',
      body: JSON.stringify({ filename: file.name, dataUrl }),
    });
    const mediaRes = await api('/api/admin/media');
    mediaFiles = mediaRes.files || [];
    showToast(`Uploaded ${res.name}`);
    return res.url;
  }

  function openMediaPicker(onSelect) {
    pickerCallback = onSelect;
    renderPickerGrid();
    mediaPickerModal.hidden = false;
  }

  function renderPickerGrid() {
    pickerGrid.innerHTML = mediaFiles
      .map(
        (f) => `
        <div class="media-card">
          <img src="/${esc(f.url)}" alt="${esc(f.name)}" />
          <div class="media-name">${esc(f.url)}</div>
          <button type="button" class="btn btn-sm btn-primary js-pick-file" data-url="${esc(f.url)}">Select Image</button>
        </div>`
      )
      .join('');

    pickerGrid.querySelectorAll('.js-pick-file').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (pickerCallback) pickerCallback(btn.dataset.url);
        mediaPickerModal.hidden = true;
      });
    });
  }

  closePickerBtn.addEventListener('click', () => {
    mediaPickerModal.hidden = true;
  });

  pickerFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadImageFile(file);
      renderPickerGrid();
      if (pickerCallback && url) {
        pickerCallback(url);
        mediaPickerModal.hidden = true;
      }
    } catch (err) {
      showToast(err.message);
    } finally {
      pickerFileInput.value = '';
    }
  });

  // ------------------------------------------------------------------------
  // Tab Renderers
  // ------------------------------------------------------------------------
  function renderTab() {
    if (!cmsData) return;

    if (activeTab === 'settings') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>Brand Identity &amp; Logo</h3>
          <div class="grid-2">
            ${fieldHtml('Brand Name', 'settings.brandName')}
            ${fieldHtml('Brand Tagline (Header)', 'settings.brandSub')}
          </div>
          ${fieldHtml('Browser Tab Page Title', 'settings.siteTitle')}
          ${fieldHtml('SEO Meta Description', 'settings.metaDescription', 'textarea', 2)}
          <div class="grid-2">
            ${imageFieldHtml('Top-Left Logo Image', 'settings.logoUrl')}
            ${imageFieldHtml('Browser Favicon Image', 'settings.faviconUrl')}
          </div>
          <div class="grid-2">
            ${fieldHtml('Header Buy Button Text', 'settings.headerBuyText')}
            ${fieldHtml('Header Free EA Button Text', 'settings.headerFreeText')}
          </div>
        </div>

        <div class="editor-card">
          <h3>Broker IB Link &amp; Support Contacts</h3>
          <div class="grid-2">
            ${fieldHtml('IB Broker Display Name', 'settings.ibBrokerName')}
            ${fieldHtml('Official IB Referral URL', 'settings.ibBrokerUrl', 'url')}
          </div>
          <div class="grid-2">
            ${fieldHtml('Support Email', 'settings.supportEmail', 'email')}
            ${fieldHtml('Support Business Hours', 'settings.supportHours')}
          </div>
          <div class="grid-2">
            ${fieldHtml('WhatsApp Display Label / Number', 'settings.whatsappLabel')}
            ${fieldHtml('WhatsApp Link (e.g. https://wa.me/91...)', 'settings.whatsappUrl')}
          </div>
          ${fieldHtml('Telegram Channel URL (optional)', 'settings.telegramUrl')}
        </div>

        <div class="editor-card">
          <h3>Footer &amp; Risk Disclaimer</h3>
          ${fieldHtml('Risk Disclaimer Text', 'settings.riskDisclaimer', 'textarea', 3)}
          ${fieldHtml('Copyright Text', 'settings.copyrightText')}
        </div>
      `;
    } else if (activeTab === 'hero') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>Homepage Hero Text &amp; Buttons</h3>
          ${fieldHtml('Top Eyebrow Pill', 'hero.eyebrow')}
          <div class="grid-2">
            ${fieldHtml('Main Hero Heading', 'hero.title')}
            ${fieldHtml('Hero Tagline', 'hero.tagline')}
          </div>
          ${fieldHtml('Primary Description', 'hero.description1', 'textarea', 2)}
          ${fieldHtml('Secondary Description', 'hero.description2', 'textarea', 2)}
          <div class="grid-2">
            ${fieldHtml('Buy Button Text', 'hero.buyButtonText')}
            ${fieldHtml('Buy Button Price Badge', 'hero.buyButtonBadge')}
          </div>
          <div class="grid-2">
            ${fieldHtml('Free EA Button Text', 'hero.freeButtonText')}
            ${fieldHtml('Free EA Button Badge', 'hero.freeButtonBadge')}
          </div>
        </div>

        <div class="editor-card">
          <h3>Hero Showcase Card &amp; Artwork</h3>
          <div class="grid-2">
            ${fieldHtml('Console Header Title', 'hero.consoleTitle')}
            ${fieldHtml('Console Status Chip', 'hero.consoleStatus')}
          </div>
          ${imageFieldHtml('Hero Showcase Image', 'hero.heroImageUrl')}
          <div class="grid-2">
            ${fieldHtml('Artwork Overlay Badge', 'hero.imageBadgeText')}
            ${fieldHtml('Console Footer Right Label', 'hero.consoleFooterRight')}
          </div>
        </div>

        <div class="editor-card">
          <h3>Hero Trust Badges (Below Buttons)</h3>
          <div class="repeater-list" id="trustItemsList"></div>
          <button type="button" class="btn btn-sm btn-outline" id="addTrustBtn">+ Add Trust Badge</button>
        </div>
      `;
      renderEmojiList('trustItemsList', cmsData.hero.trustItems, 'addTrustBtn', { emoji: '✨', text: 'New feature highlight' });
    } else if (activeTab === 'about') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>About Us Story, Mission &amp; Vision</h3>
          <div class="grid-2">
            ${fieldHtml('Section Kicker', 'about.kicker')}
            ${fieldHtml('Section Heading', 'about.title')}
          </div>
          ${fieldHtml('Section Subtitle', 'about.subtitle')}
          ${fieldHtml('Lead Paragraph', 'about.leadText', 'textarea', 2)}
          ${fieldHtml('Body Paragraph', 'about.bodyText', 'textarea', 3)}
          <div class="grid-2">
            <div>
              ${fieldHtml('Mission Heading', 'about.missionTitle')}
              ${fieldHtml('Mission Text', 'about.missionText', 'textarea', 3)}
            </div>
            <div>
              ${fieldHtml('Vision Heading', 'about.visionTitle')}
              ${fieldHtml('Vision Text', 'about.visionText', 'textarea', 3)}
            </div>
          </div>
        </div>

        <div class="editor-card">
          <h3>What We Provide &amp; Visual Banner</h3>
          ${imageFieldHtml('VPS / Automation Banner Image', 'about.visualImageUrl')}
          <div class="grid-2">
            ${fieldHtml('List Kicker', 'about.providesKicker')}
            ${fieldHtml('List Heading', 'about.providesHeading')}
          </div>
          <div class="repeater-list" id="providesListEditor"></div>
          <button type="button" class="btn btn-sm btn-outline" id="addProvideBtn">+ Add Item</button>
        </div>
      `;
      renderEmojiList('providesListEditor', cmsData.about.providesItems, 'addProvideBtn', { emoji: '⚡', text: 'New service capability' });
    } else if (activeTab === 'services') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>Services Section Header</h3>
          <div class="grid-2">
            ${fieldHtml('Kicker', 'services.kicker')}
            ${fieldHtml('Main Heading', 'services.title')}
          </div>
          ${fieldHtml('Subtitle', 'services.subtitle')}
        </div>

        <div class="editor-card">
          <h3>Service 01 — Premium EA</h3>
          <div class="grid-2">
            ${fieldHtml('Service Label', 'services.premium.numLabel')}
            ${fieldHtml('Badge Pill', 'services.premium.badge')}
          </div>
          ${fieldHtml('Service Title', 'services.premium.title')}
          <div class="grid-2">
            ${fieldHtml('Price Label', 'services.premium.priceLabel')}
            ${fieldHtml('Price Value', 'services.premium.priceValue')}
          </div>
          ${imageFieldHtml('Service 01 Emblem Image', 'services.premium.imageUrl')}
          ${fieldHtml('Description', 'services.premium.description', 'textarea', 2)}
          <div class="grid-2">
            ${fieldHtml('Button Text', 'services.premium.buttonText')}
            ${fieldHtml('Footer Note', 'services.premium.note')}
          </div>
          <label style="display:block;font-size:0.85rem;color:var(--text-dim);margin:12px 0 8px;">Features List</label>
          <div class="repeater-list" id="premiumFeaturesList"></div>
          <button type="button" class="btn btn-sm btn-outline" id="addPremiumFeatBtn">+ Add Feature</button>
        </div>

        <div class="editor-card">
          <h3>Service 02 — Free EA + Free VPS</h3>
          ${fieldHtml('Top Ribbon Text', 'services.free.ribbon')}
          <div class="grid-2">
            ${fieldHtml('Service Label', 'services.free.numLabel')}
            ${fieldHtml('Badge Pill', 'services.free.badge')}
          </div>
          <div class="grid-2">
            ${fieldHtml('Service Title', 'services.free.title')}
            ${fieldHtml('Price Highlight', 'services.free.priceValue')}
          </div>
          ${imageFieldHtml('Service 02 Image', 'services.free.imageUrl')}
          ${fieldHtml('Description', 'services.free.description', 'textarea', 2)}
          ${fieldHtml('Highlight Note', 'services.free.highlightNote')}
          <div class="grid-2">
            ${fieldHtml('Button Text', 'services.free.buttonText')}
            ${fieldHtml('Footer Note', 'services.free.note')}
          </div>
          <label style="display:block;font-size:0.85rem;color:var(--text-dim);margin:12px 0 8px;">Features List</label>
          <div class="repeater-list" id="freeFeaturesList"></div>
          <button type="button" class="btn btn-sm btn-outline" id="addFreeFeatBtn">+ Add Feature</button>

          <div style="margin-top:18px;">
            ${fieldHtml('How to Get Started Heading', 'services.free.stepsHeading')}
            <div class="repeater-list" id="freeStepsList"></div>
            <button type="button" class="btn btn-sm btn-outline" id="addFreeStepBtn">+ Add Step</button>
          </div>
        </div>
      `;
      renderEmojiList('premiumFeaturesList', cmsData.services.premium.features, 'addPremiumFeatBtn', { emoji: '✨', text: 'New premium feature' });
      renderEmojiList('freeFeaturesList', cmsData.services.free.features, 'addFreeFeatBtn', { emoji: '🎁', text: 'New free feature' });
      renderStringList('freeStepsList', cmsData.services.free.steps, 'addFreeStepBtn', 'New onboarding step');
    } else if (activeTab === 'whyUs') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>Why Choose Us Header</h3>
          <div class="grid-2">
            ${fieldHtml('Kicker', 'whyUs.kicker')}
            ${fieldHtml('Heading', 'whyUs.title')}
          </div>
          ${fieldHtml('Subtitle', 'whyUs.subtitle')}
        </div>

        <div class="editor-card">
          <h3>Benefit Cards</h3>
          <div class="repeater-list" id="whyCardsList"></div>
          <button type="button" class="btn btn-sm btn-outline" id="addWhyCardBtn">+ Add Benefit Card</button>
        </div>
      `;
      renderWhyCards();
    } else if (activeTab === 'faq') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>FAQ Section Header</h3>
          <div class="grid-2">
            ${fieldHtml('Kicker', 'faq.kicker')}
            ${fieldHtml('Heading', 'faq.title')}
          </div>
          ${fieldHtml('Subtitle', 'faq.subtitle')}
        </div>

        <div class="editor-card">
          <h3>Questions &amp; Answers</h3>
          <div class="repeater-list" id="faqItemsList"></div>
          <button type="button" class="btn btn-sm btn-outline" id="addFaqBtn">+ Add FAQ Question</button>
        </div>
      `;
      renderFaqItems();
    } else if (activeTab === 'contact') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>Contact Section Copy</h3>
          <div class="grid-2">
            ${fieldHtml('Kicker', 'contact.kicker')}
            ${fieldHtml('Heading', 'contact.title')}
          </div>
          ${fieldHtml('Subtitle', 'contact.subtitle')}
          ${fieldHtml('Lead Text', 'contact.leadText', 'textarea', 2)}
          ${fieldHtml('Body Text', 'contact.bodyText', 'textarea', 2)}
          <div class="grid-2">
            ${fieldHtml('Form Title', 'contact.formTitle')}
            ${fieldHtml('Submit Button Text', 'contact.submitButtonText')}
          </div>
          ${fieldHtml('Form Subtitle', 'contact.formSub')}
          <p class="hint-text">To edit Email, WhatsApp, Telegram, or Support Hours, use the <strong>Brand &amp; Settings</strong> tab.</p>
        </div>
      `;
    } else if (activeTab === 'pages') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
            <h3 style="margin:0;">Custom Website Pages</h3>
            <button type="button" class="btn btn-primary btn-sm" id="addPageBtn">+ Create New Page</button>
          </div>
          <p class="hint-text" style="margin-bottom:16px;">
            Create extra pages (like Trading Rules, Live Results, Terms, or Setup Guides). Toggle <strong>Show in Top Navbar</strong> to automatically add them to your site menu.
          </p>
          <div class="repeater-list" id="pagesList"></div>
        </div>
      `;
      renderPagesEditor();
    } else if (activeTab === 'media') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>Upload &amp; Manage Images</h3>
          <div class="picker-upload-bar">
            <label class="btn btn-primary">
              ⬆️ Upload New Image
              <input type="file" id="libraryFileInput" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" hidden />
            </label>
            <span class="hint-text">Uploaded images are saved on the server and ready to use anywhere on your site.</span>
          </div>
          <div class="media-grid" id="libraryMediaGrid"></div>
        </div>
      `;
      renderMediaLibrary();
    } else if (activeTab === 'submissions') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>Client Support &amp; Activation Requests</h3>
          <div class="repeater-list" id="submissionsList"></div>
        </div>
      `;
      renderSubmissions();
    } else if (activeTab === 'security') {
      panelContent.innerHTML = `
        <div class="editor-card">
          <h3>Change Admin Username &amp; Password</h3>
          <form id="changePasswordForm" style="max-width:440px;">
            <div class="field">
              <label for="secNewUser">Admin Username</label>
              <input type="text" id="secNewUser" value="${esc(loggedUserLabel.textContent)}" required />
            </div>
            <div class="field">
              <label for="secCurrentPass">Current Password</label>
              <input type="password" id="secCurrentPass" required />
            </div>
            <div class="field">
              <label for="secNewPass">New Password (min 6 characters)</label>
              <input type="password" id="secNewPass" minlength="6" required />
            </div>
            <button type="submit" class="btn btn-primary">Update Credentials</button>
          </form>
        </div>
      `;
      document.getElementById('changePasswordForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api('/api/admin/password', {
            method: 'POST',
            body: JSON.stringify({
              newUsername: document.getElementById('secNewUser').value.trim(),
              currentPassword: document.getElementById('secCurrentPass').value,
              newPassword: document.getElementById('secNewPass').value,
            }),
          });
          loggedUserLabel.textContent = res.username;
      storageMode = res.storageMode || 'local';
          e.target.reset();
          document.getElementById('secNewUser').value = res.username;
          showToast('Admin credentials updated!');
        } catch (err) {
          showToast('Error: ' + err.message);
        }
      });
    }

    wireBoundInputs();
  }

  function wireBoundInputs() {
    panelContent.querySelectorAll('[data-bind]').forEach((el) => {
      el.addEventListener('input', () => {
        const path = el.dataset.bind;
        setAt(cmsData, path, el.value);
        markDirty();
        const thumb = panelContent.querySelector(`[data-thumb-for="${CSS.escape(path)}"]`);
        if (thumb && el.value.trim()) {
          thumb.src = '/' + el.value.trim().replace(/^\/+/, '');
        }
      });
    });

    panelContent.querySelectorAll('.js-open-picker').forEach((btn) => {
      btn.addEventListener('click', () => {
        const path = btn.dataset.targetPath;
        openMediaPicker((selectedUrl) => {
          setAt(cmsData, path, selectedUrl);
          markDirty();
          renderTab();
        });
      });
    });
  }

  function renderEmojiList(containerId, list, addBtnId, defaultItem) {
    const container = document.getElementById(containerId);
    const draw = () => {
      container.innerHTML = list
        .map(
          (item, i) => `
          <div class="repeater-item">
            <div class="row-compact">
              <div class="field" style="margin:0;">
                <input type="text" value="${esc(item.emoji)}" data-idx="${i}" data-key="emoji" placeholder="Emoji" />
              </div>
              <div class="field" style="margin:0;">
                <input type="text" value="${esc(item.text)}" data-idx="${i}" data-key="text" placeholder="Text" />
              </div>
              <button type="button" class="btn btn-sm btn-danger-outline js-del" data-idx="${i}">Delete</button>
            </div>
          </div>`
        )
        .join('');

      container.querySelectorAll('input[data-idx]').forEach((inp) => {
        inp.addEventListener('input', () => {
          list[Number(inp.dataset.idx)][inp.dataset.key] = inp.value;
          markDirty();
        });
      });
      container.querySelectorAll('.js-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          list.splice(Number(btn.dataset.idx), 1);
          markDirty();
          draw();
        });
      });
    };
    draw();

    document.getElementById(addBtnId)?.addEventListener('click', () => {
      list.push({ ...defaultItem });
      markDirty();
      draw();
    });
  }

  function renderStringList(containerId, list, addBtnId, placeholder) {
    const container = document.getElementById(containerId);
    const draw = () => {
      container.innerHTML = list
        .map(
          (text, i) => `
          <div class="repeater-item">
            <div class="field-inline">
              <strong style="font-family:var(--font-mono);color:var(--emerald);min-width:24px;">${i + 1}.</strong>
              <input type="text" value="${esc(text)}" data-idx="${i}" style="flex:1;background:#060b16;border:1px solid var(--border);border-radius:8px;padding:9px 12px;color:var(--text);" />
              <button type="button" class="btn btn-sm btn-danger-outline js-del" data-idx="${i}">Delete</button>
            </div>
          </div>`
        )
        .join('');

      container.querySelectorAll('input[data-idx]').forEach((inp) => {
        inp.addEventListener('input', () => {
          list[Number(inp.dataset.idx)] = inp.value;
          markDirty();
        });
      });
      container.querySelectorAll('.js-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          list.splice(Number(btn.dataset.idx), 1);
          markDirty();
          draw();
        });
      });
    };
    draw();

    document.getElementById(addBtnId)?.addEventListener('click', () => {
      list.push(placeholder);
      markDirty();
      draw();
    });
  }

  function renderWhyCards() {
    const container = document.getElementById('whyCardsList');
    const list = cmsData.whyUs.cards;
    const draw = () => {
      container.innerHTML = list
        .map(
          (c, i) => `
          <div class="repeater-item">
            <div class="repeater-head">
              <strong>CARD #${i + 1}</strong>
              <button type="button" class="btn btn-sm btn-danger-outline js-del" data-idx="${i}">Delete</button>
            </div>
            <div class="grid-2">
              <div class="field"><label>Icon Emoji</label><input type="text" value="${esc(c.emoji)}" data-idx="${i}" data-k="emoji" /></div>
              <div class="field"><label>Accent Color</label>
                <select data-idx="${i}" data-k="accent">
                  <option value="cyan" ${c.accent === 'cyan' ? 'selected' : ''}>Cyan</option>
                  <option value="emerald" ${c.accent === 'emerald' ? 'selected' : ''}>Emerald</option>
                </select>
              </div>
            </div>
            <div class="field"><label>Card Title</label><input type="text" value="${esc(c.title)}" data-idx="${i}" data-k="title" /></div>
            <div class="field" style="margin:0;"><label>Description</label><textarea rows="2" data-idx="${i}" data-k="description">${esc(c.description)}</textarea></div>
          </div>`
        )
        .join('');

      container.querySelectorAll('[data-idx][data-k]').forEach((el) => {
        el.addEventListener('input', () => {
          list[Number(el.dataset.idx)][el.dataset.k] = el.value;
          markDirty();
        });
      });
      container.querySelectorAll('.js-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          list.splice(Number(btn.dataset.idx), 1);
          markDirty();
          draw();
        });
      });
    };
    draw();

    document.getElementById('addWhyCardBtn').addEventListener('click', () => {
      list.push({ emoji: '⚡', accent: 'cyan', title: 'New Benefit', description: 'Describe why clients love this feature.' });
      markDirty();
      draw();
    });
  }

  function renderFaqItems() {
    const container = document.getElementById('faqItemsList');
    const list = cmsData.faq.items;
    const draw = () => {
      container.innerHTML = list
        .map(
          (item, i) => `
          <div class="repeater-item">
            <div class="repeater-head">
              <strong>FAQ #${i + 1}</strong>
              <button type="button" class="btn btn-sm btn-danger-outline js-del" data-idx="${i}">Delete</button>
            </div>
            <div class="field"><label>Question</label><input type="text" value="${esc(item.question)}" data-idx="${i}" data-k="question" /></div>
            <div class="field" style="margin:0;"><label>Answer</label><textarea rows="2" data-idx="${i}" data-k="answer">${esc(item.answer)}</textarea></div>
          </div>`
        )
        .join('');

      container.querySelectorAll('[data-idx][data-k]').forEach((el) => {
        el.addEventListener('input', () => {
          list[Number(el.dataset.idx)][el.dataset.k] = el.value;
          markDirty();
        });
      });
      container.querySelectorAll('.js-del').forEach((btn) => {
        btn.addEventListener('click', () => {
          list.splice(Number(btn.dataset.idx), 1);
          markDirty();
          draw();
        });
      });
    };
    draw();

    document.getElementById('addFaqBtn').addEventListener('click', () => {
      list.push({ question: `${list.length + 1}. New question?`, answer: 'Write the clear answer here.' });
      markDirty();
      draw();
    });
  }

  function renderPagesEditor() {
    const container = document.getElementById('pagesList');
    if (!Array.isArray(cmsData.pages)) cmsData.pages = [];
    const pages = cmsData.pages;

    const draw = () => {
      if (!pages.length) {
        container.innerHTML = `<p class="hint-text">No custom pages yet. Click "+ Create New Page" to add one.</p>`;
        return;
      }

      container.innerHTML = pages
        .map(
          (p, i) => `
          <div class="repeater-item">
            <div class="repeater-head">
              <strong>PAGE: /page/${esc(p.slug)}</strong>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <a href="/page/${esc(p.slug)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline">Preview ↗</a>
                <button type="button" class="btn btn-sm btn-danger-outline js-del-page" data-idx="${i}">Delete Page</button>
              </div>
            </div>
            <div class="grid-2">
              <div class="field"><label>Page Title</label><input type="text" value="${esc(p.title)}" data-pidx="${i}" data-pk="title" /></div>
              <div class="field"><label>URL Slug (letters, numbers, hyphens)</label><input type="text" value="${esc(p.slug)}" data-pidx="${i}" data-pk="slug" /></div>
            </div>
            <div class="grid-2">
              <div class="field"><label>Navbar Menu Label</label><input type="text" value="${esc(p.navLabel || p.title)}" data-pidx="${i}" data-pk="navLabel" /></div>
              <div class="field"><label>Subtitle</label><input type="text" value="${esc(p.subtitle || '')}" data-pidx="${i}" data-pk="subtitle" /></div>
            </div>
            <div class="field">
              <label>Banner Image</label>
              <div class="image-picker-row">
                <img src="/${esc((p.imageUrl || 'vps-infrastructure.svg').replace(/^\/+/, ''))}" alt="" class="image-thumb" />
                <div class="image-picker-controls">
                  <input type="text" value="${esc(p.imageUrl || '')}" data-pidx="${i}" data-pk="imageUrl" placeholder="Optional banner image" />
                  <button type="button" class="btn btn-sm btn-outline js-pick-page-img" data-pidx="${i}">🖼️ Choose / Upload</button>
                </div>
              </div>
            </div>
            <div class="field">
              <label>Page Content (Use "### Heading" for subheadings, "- item" or "1. item" for lists)</label>
              <textarea rows="6" data-pidx="${i}" data-pk="content">${esc(p.content || '')}</textarea>
            </div>
            <div class="grid-2">
              <div class="field"><label>Optional CTA Button Text</label><input type="text" value="${esc(p.ctaText || '')}" data-pidx="${i}" data-pk="ctaText" /></div>
              <div class="field"><label>Optional CTA Button URL</label><input type="text" value="${esc(p.ctaUrl || '')}" data-pidx="${i}" data-pk="ctaUrl" /></div>
            </div>
            <div style="display:flex;gap:22px;flex-wrap:wrap;margin-top:6px;">
              <label class="check-row"><input type="checkbox" data-pidx="${i}" data-pchk="published" ${p.published !== false ? 'checked' : ''} /> Published (Visible to Visitors)</label>
              <label class="check-row"><input type="checkbox" data-pidx="${i}" data-pchk="showInNavbar" ${p.showInNavbar ? 'checked' : ''} /> Show in Top Navbar</label>
            </div>
          </div>`
        )
        .join('');

      container.querySelectorAll('[data-pidx][data-pk]').forEach((el) => {
        el.addEventListener('input', () => {
          const idx = Number(el.dataset.pidx);
          const key = el.dataset.pk;
          let val = el.value;
          if (key === 'slug') {
            val = val.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
          }
          pages[idx][key] = val;
          markDirty();
        });
      });

      container.querySelectorAll('[data-pidx][data-pchk]').forEach((chk) => {
        chk.addEventListener('change', () => {
          pages[Number(chk.dataset.pidx)][chk.dataset.pchk] = chk.checked;
          markDirty();
        });
      });

      container.querySelectorAll('.js-pick-page-img').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.pidx);
          openMediaPicker((url) => {
            pages[idx].imageUrl = url;
            markDirty();
            draw();
          });
        });
      });

      container.querySelectorAll('.js-del-page').forEach((btn) => {
        btn.addEventListener('click', () => {
          pages.splice(Number(btn.dataset.idx), 1);
          markDirty();
          draw();
        });
      });
    };
    draw();

    document.getElementById('addPageBtn').addEventListener('click', () => {
      const n = pages.length + 1;
      pages.push({
        id: `page-${Date.now()}`,
        slug: `new-page-${n}`,
        title: `Custom Page ${n}`,
        navLabel: `Page ${n}`,
        showInNavbar: true,
        published: true,
        subtitle: 'Add a clear description for your visitors.',
        imageUrl: 'hero-forex-gold.jpg',
        content: '### Overview\nWrite your page details here.\n\n- Key point 1\n- Key point 2',
        ctaText: 'GET FREE EA',
        ctaUrl: cmsData.settings.ibBrokerUrl,
      });
      markDirty();
      draw();
    });
  }

  function renderMediaLibrary() {
    const grid = document.getElementById('libraryMediaGrid');
    const input = document.getElementById('libraryFileInput');

    const drawGrid = () => {
      grid.innerHTML = mediaFiles
        .map(
          (f) => `
          <div class="media-card">
            <img src="/${esc(f.url)}" alt="${esc(f.name)}" />
            <div class="media-name">${esc(f.url)}</div>
            <div class="media-actions">
              <button type="button" class="btn btn-sm btn-outline js-copy-url" data-url="${esc(f.url)}">Copy Path</button>
              ${f.deletable ? `<button type="button" class="btn btn-sm btn-danger-outline js-del-media" data-url="${esc(f.url)}">Delete</button>` : ''}
            </div>
          </div>`
        )
        .join('');

      grid.querySelectorAll('.js-copy-url').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await navigator.clipboard?.writeText(btn.dataset.url).catch(() => {});
          showToast(`Copied: ${btn.dataset.url}`);
        });
      });

      grid.querySelectorAll('.js-del-media').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await api(`/api/admin/media?url=${encodeURIComponent(btn.dataset.url)}`, { method: 'DELETE' });
          const res = await api('/api/admin/media');
          mediaFiles = res.files || [];
          drawGrid();
          showToast('Deleted uploaded image');
        });
      });
    };

    drawGrid();

    input.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await uploadImageFile(file);
        drawGrid();
      } catch (err) {
        showToast(err.message);
      } finally {
        input.value = '';
      }
    });
  }

  function renderSubmissions() {
    const container = document.getElementById('submissionsList');
    if (!submissions.length) {
      container.innerHTML = `<p class="hint-text">No client inquiries yet. Submissions from the website's Contact Support form will appear here automatically.</p>`;
      return;
    }

    container.innerHTML = submissions
      .map(
        (s) => `
        <div class="repeater-item">
          <div class="repeater-head">
            <strong>${esc(s.name)} — ${esc(s.service)}</strong>
            <div style="display:flex;gap:8px;align-items:center;">
              <select class="js-sub-status" data-id="${esc(s.id)}" style="background:#060b16;color:var(--text);border:1px solid var(--border);border-radius:6px;padding:4px 8px;">
                <option value="New" ${s.status === 'New' ? 'selected' : ''}>New</option>
                <option value="Contacted" ${s.status === 'Contacted' ? 'selected' : ''}>Contacted</option>
                <option value="Completed" ${s.status === 'Completed' ? 'selected' : ''}>Completed</option>
              </select>
              <button type="button" class="btn btn-sm btn-danger-outline js-del-sub" data-id="${esc(s.id)}">Delete</button>
            </div>
          </div>
          <p style="margin:4px 0;font-size:0.9rem;"><strong>Email:</strong> ${esc(s.email)} &nbsp;|&nbsp; <strong>WhatsApp/TG:</strong> ${esc(s.contact)}</p>
          <p style="margin:6px 0 4px;color:var(--text-dim);font-size:0.9rem;">${esc(s.message || '(No message)')}</p>
          <small style="font-family:var(--font-mono);color:var(--text-dim);">${new Date(s.createdAt).toLocaleString()}</small>
        </div>`
      )
      .join('');

    container.querySelectorAll('.js-sub-status').forEach((sel) => {
      sel.addEventListener('change', async () => {
        await api(`/api/admin/submissions/${encodeURIComponent(sel.dataset.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: sel.value }),
        });
        const found = submissions.find((x) => x.id === sel.dataset.id);
        if (found) found.status = sel.value;
        updateLeadsBadge();
        showToast('Inquiry status updated');
      });
    });

    container.querySelectorAll('.js-del-sub').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api(`/api/admin/submissions/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
        submissions = submissions.filter((x) => x.id !== btn.dataset.id);
        updateLeadsBadge();
        renderSubmissions();
        showToast('Inquiry deleted');
      });
    });
  }

  window.addEventListener('beforeunload', (e) => {
    if (isDirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  checkSession();
})();
