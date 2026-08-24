/**
 * FormPilot AI — Options Page Controller
 * Manages the onboarding wizard, profile editing, settings, and data management.
 */

(function () {
  'use strict';

  // ── State ──
  let currentStep = 0;
  let wizardProfile = null;
  let currentPage = 'onboarding';

  const STEPS = [
    { id: 'welcome',    label: 'Welcome',       desc: 'Get started with FormPilot AI' },
    { id: 'personal',   label: 'Personal',      desc: 'Your basic information' },
    { id: 'education',  label: 'Education',     desc: 'Academic details' },
    { id: 'contact',    label: 'Contact',       desc: 'How to reach you' },
    { id: 'address',    label: 'Address',       desc: 'Where you live' },
    { id: 'additional', label: 'Additional',    desc: 'Identity documents & custom fields' },
    { id: 'review',     label: 'Review & Save', desc: 'Review your information' },
  ];

  // ── Initialization ──
  document.addEventListener('DOMContentLoaded', async () => {
    await initTheme();
    await checkFirstRun();
    setupNavigation();
    setupWizard();
    setupSettings();
    setupDataManagement();
    setupVisibilityToggles();
    setupCustomFields();
  });

  // ── Theme ──
  async function initTheme() {
    try {
      const settings = await SettingsStore.getAll();
      applyTheme(settings.appearance.theme);
    } catch (e) {
      applyTheme('dark');
    }
  }

  function applyTheme(theme) {
    if (theme === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
    }
  }

  // ── First Run Check ──
  async function checkFirstRun() {
    try {
      const isFirst = await ProfileStore.isFirstRun();
      if (isFirst) {
        wizardProfile = FormPilotSchema.createEmptyProfile('Default');
        navigateTo('onboarding');
      } else {
        navigateTo('profiles');
        loadProfiles();
      }
    } catch (e) {
      // Extension context may not be available in development
      wizardProfile = FormPilotSchema.createEmptyProfile('Default');
      navigateTo('onboarding');
    }
  }

  // ── Navigation ──
  function setupNavigation() {
    document.querySelectorAll('.nav-item[data-page]').forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        const page = item.getAttribute('data-page');
        navigateTo(page);
      });
    });
  }

  function navigateTo(page) {
    currentPage = page;

    // Update nav active state
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    const navItem = document.querySelector(`.nav-item[data-page="${page}"]`);
    if (navItem) navItem.classList.add('active');

    // Show page section
    document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
    const section = document.getElementById(`page-${page}`);
    if (section) section.classList.add('active');

    // Load data for specific pages
    if (page === 'profiles') loadProfiles();
    if (page === 'edit-profile') loadEditProfile();
    if (page === 'history') loadHistory();
    if (page === 'settings-general') loadGeneralSettings();
    if (page === 'settings-ai') loadAISettings();
    if (page === 'settings-privacy') loadPrivacySettings();
    if (page === 'settings-appearance') loadAppearanceSettings();
  }

  // ── Wizard ──
  function setupWizard() {
    renderWizardProgress();
    showWizardStep(0);

    document.getElementById('wizardBackBtn').addEventListener('click', () => {
      if (currentStep > 0) {
        collectStepData();
        currentStep--;
        showWizardStep(currentStep);
      }
    });

    document.getElementById('wizardNextBtn').addEventListener('click', async () => {
      collectStepData();
      if (currentStep < STEPS.length - 1) {
        currentStep++;
        showWizardStep(currentStep);
      } else {
        await saveWizardProfile();
      }
    });

    document.getElementById('wizardSkipBtn').addEventListener('click', () => {
      if (currentStep < STEPS.length - 1) {
        currentStep++;
        showWizardStep(currentStep);
      }
    });
  }

  function renderWizardProgress() {
    const container = document.getElementById('wizardProgress');
    container.innerHTML = '';
    STEPS.forEach((_, i) => {
      const dot = document.createElement('div');
      dot.className = 'wizard-step-dot';
      container.appendChild(dot);
    });
  }

  function showWizardStep(index) {
    currentStep = index;
    const step = STEPS[index];

    // Update progress dots
    document.querySelectorAll('.wizard-step-dot').forEach((dot, i) => {
      dot.className = 'wizard-step-dot';
      if (i < index) dot.classList.add('completed');
      if (i === index) dot.classList.add('active');
    });

    // Update step info
    const info = document.getElementById('wizardStepInfo');
    info.querySelector('.step-label').textContent = `Step ${index + 1} of ${STEPS.length}`;
    info.querySelector('h3').textContent = step.label;
    info.querySelector('p').textContent = step.desc;

    // Show/hide panels
    document.querySelectorAll('.wizard-panel').forEach(p => p.style.display = 'none');
    const panel = document.querySelector(`.wizard-panel[data-step="${step.id}"]`);
    if (panel) {
      panel.style.display = 'block';
      panel.style.animation = 'none';
      panel.offsetHeight; // Trigger reflow
      panel.style.animation = 'slideIn 0.35s ease forwards';
    }

    // If review step, build review content
    if (step.id === 'review') {
      buildReviewContent();
    }

    // Populate fields from wizardProfile
    if (wizardProfile && step.id !== 'welcome' && step.id !== 'review') {
      populateStepFields(step.id);
    }

    // Update nav buttons
    const backBtn = document.getElementById('wizardBackBtn');
    const skipBtn = document.getElementById('wizardSkipBtn');
    const nextBtn = document.getElementById('wizardNextBtn');

    backBtn.style.visibility = index === 0 ? 'hidden' : 'visible';
    skipBtn.style.display = (index === 0 || index === STEPS.length - 1) ? 'none' : 'inline-flex';

    if (index === STEPS.length - 1) {
      nextBtn.textContent = '✓ Save Profile';
      nextBtn.classList.remove('btn-primary');
      nextBtn.classList.add('btn-primary');
    } else if (index === 0) {
      nextBtn.textContent = "Let's Begin →";
    } else {
      nextBtn.textContent = 'Next →';
    }
  }

  function populateStepFields(stepId) {
    if (!wizardProfile) return;
    const panel = document.querySelector(`.wizard-panel[data-step="${stepId}"]`);
    if (!panel) return;

    panel.querySelectorAll('[data-field]').forEach(input => {
      const path = input.getAttribute('data-field');
      const value = FormPilotSchema.getFieldByPath(wizardProfile.data, path);
      if (value) input.value = value;
    });
  }

  function collectStepData() {
    if (!wizardProfile) return;
    const step = STEPS[currentStep];
    const panel = document.querySelector(`.wizard-panel[data-step="${step.id}"]`);
    if (!panel) return;

    panel.querySelectorAll('[data-field]').forEach(input => {
      const path = input.getAttribute('data-field');
      const value = input.value.trim();
      FormPilotSchema.setFieldByPath(wizardProfile.data, path, value);
    });
  }

  function buildReviewContent() {
    if (!wizardProfile) return;
    const container = document.getElementById('reviewContent');
    const schema = FormPilotSchema.PROFILE_SCHEMA;
    let html = '';

    for (const [category, config] of Object.entries(schema)) {
      if (category === 'custom') {
        // Show custom fields if any
        const customData = wizardProfile.data.custom || {};
        const customEntries = Object.entries(customData);
        if (customEntries.length > 0) {
          html += `
            <div class="review-section">
              <div class="review-section-header">
                <div class="review-section-title">${config.icon} ${config.label}</div>
              </div>
              <div class="review-fields">
                ${customEntries.map(([key, val]) => {
                  const displayVal = typeof val === 'object' ? val.value : val;
                  const displayLabel = typeof val === 'object' ? val.label : key;
                  return `
                    <div class="review-field">
                      <div class="review-field-label">${displayLabel}</div>
                      <div class="review-field-value">${displayVal || '<span class="empty">Not set</span>'}</div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          `;
        }
        continue;
      }

      const fields = Object.entries(config.fields);
      const hasData = fields.some(([key]) => {
        const val = wizardProfile.data[category] && wizardProfile.data[category][key];
        return val && val.toString().trim() !== '';
      });

      html += `
        <div class="review-section">
          <div class="review-section-header">
            <div class="review-section-title">${config.icon} ${config.label}</div>
            ${hasData ? '<span class="badge badge-success">✓ Filled</span>' : '<span class="badge badge-warning">Skipped</span>'}
          </div>
          <div class="review-fields">
            ${fields.map(([key, meta]) => {
              const val = wizardProfile.data[category] && wizardProfile.data[category][key];
              const displayVal = meta.sensitive && val ? ProfileStore.maskValue(val) : (val || '');
              return `
                <div class="review-field">
                  <div class="review-field-label">${meta.label}</div>
                  <div class="review-field-value ${!displayVal ? 'empty' : ''}">${displayVal || 'Not set'}</div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    container.innerHTML = html;
  }

  async function saveWizardProfile() {
    collectStepData();
    try {
      await ProfileStore.saveProfile(wizardProfile);
      showToast('Profile saved successfully!', 'success');
      navigateTo('profiles');
    } catch (e) {
      showToast('Failed to save profile: ' + e.message, 'error');
    }
  }

  // ── Profiles Page ──
  async function loadProfiles() {
    try {
      const profiles = await ProfileStore.getAllProfiles();
      const activeId = await ProfileStore.getActiveProfileId();
      const container = document.getElementById('profilesList');

      if (profiles.length === 0) {
        container.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">👤</div>
            <h4>No profiles yet</h4>
            <p>Create your first profile to get started.</p>
          </div>
        `;
        return;
      }

      container.innerHTML = profiles.map(p => `
        <div class="profile-item ${p.id === activeId ? 'active' : ''}" data-profile-id="${p.id}">
          <div class="profile-item-info">
            <div class="profile-avatar">${(p.name || 'P')[0].toUpperCase()}</div>
            <div>
              <div class="profile-item-name">${escapeHtml(p.name)} ${p.id === activeId ? '<span class="badge badge-success">Active</span>' : ''}</div>
              <div class="profile-item-date">Updated ${formatDate(p.updatedAt)}</div>
            </div>
          </div>
          <div class="profile-actions">
            <button class="btn btn-ghost btn-sm profile-activate-btn" data-id="${p.id}" title="Set as active">✓</button>
            <button class="btn btn-ghost btn-sm profile-edit-btn" data-id="${p.id}" title="Edit">✏️</button>
            <button class="btn btn-ghost btn-sm profile-duplicate-btn" data-id="${p.id}" title="Duplicate">📋</button>
            <button class="btn btn-ghost btn-sm profile-delete-btn" data-id="${p.id}" title="Delete" style="color:var(--fp-error);">🗑️</button>
          </div>
        </div>
      `).join('');

      // Attach event listeners
      container.querySelectorAll('.profile-activate-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await ProfileStore.setActiveProfile(btn.dataset.id);
          showToast('Profile activated', 'success');
          loadProfiles();
        });
      });

      container.querySelectorAll('.profile-edit-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await ProfileStore.setActiveProfile(btn.dataset.id);
          navigateTo('edit-profile');
        });
      });

      container.querySelectorAll('.profile-duplicate-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const profiles = await ProfileStore.getAllProfiles();
          const orig = profiles.find(p => p.id === btn.dataset.id);
          await ProfileStore.duplicateProfile(btn.dataset.id, (orig?.name || 'Profile') + ' (Copy)');
          showToast('Profile duplicated', 'success');
          loadProfiles();
        });
      });

      container.querySelectorAll('.profile-delete-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          showConfirmModal('Delete Profile', 'Are you sure you want to delete this profile? This cannot be undone.', async () => {
            await ProfileStore.deleteProfile(btn.dataset.id);
            showToast('Profile deleted', 'success');
            loadProfiles();
          });
        });
      });
    } catch (e) {
      console.error('Failed to load profiles:', e);
    }
  }

  document.getElementById('createProfileBtn')?.addEventListener('click', async () => {
    wizardProfile = FormPilotSchema.createEmptyProfile('New Profile');
    currentStep = 0;
    navigateTo('onboarding');
    showWizardStep(0);
  });

  // ── Edit Profile ──
  async function loadEditProfile() {
    try {
      const profile = await ProfileStore.getActiveProfile();
      if (!profile) {
        document.getElementById('editProfileContent').innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">✏️</div>
            <h4>No active profile</h4>
            <p>Create or select a profile first.</p>
          </div>
        `;
        return;
      }

      const schema = FormPilotSchema.PROFILE_SCHEMA;
      let html = `
        <div class="form-group" style="margin-bottom:24px;">
          <label class="form-label" for="edit-profileName">Profile Name</label>
          <input class="form-input" type="text" id="edit-profileName" value="${escapeHtml(profile.name)}" />
        </div>
      `;

      for (const [category, config] of Object.entries(schema)) {
        if (category === 'custom') continue;

        html += `<div class="card"><div class="card-header"><div class="card-title">${config.icon} ${config.label}</div></div>`;

        const fieldEntries = Object.entries(config.fields);
        for (let i = 0; i < fieldEntries.length; i += 2) {
          html += '<div class="form-row">';
          for (let j = i; j < Math.min(i + 2, fieldEntries.length); j++) {
            const [key, meta] = fieldEntries[j];
            const value = profile.data[category]?.[key] || '';
            const inputType = meta.sensitive ? 'password' : (meta.type === 'date' ? 'date' : meta.type === 'number' ? 'number' : 'text');

            html += `
              <div class="form-group">
                <label class="form-label" for="edit-${category}-${key}">${meta.label}${meta.sensitive ? ' 🔒' : ''}</label>
                <div class="form-input-group">
                  <input class="form-input ${meta.sensitive ? 'masked' : ''}" type="${inputType}" id="edit-${category}-${key}" 
                    data-edit-field="${category}.${key}" value="${escapeHtml(value)}" placeholder="${meta.placeholder}" />
                  ${meta.sensitive ? `<button class="toggle-visibility" type="button" data-target="edit-${category}-${key}" title="Toggle visibility">👁️</button>` : ''}
                </div>
              </div>
            `;
          }
          html += '</div>';
        }
        html += '</div>';
      }

      // Custom fields section
      html += `
        <div class="card">
          <div class="card-header"><div class="card-title">✏️ Custom Fields</div></div>
          <div id="editCustomFieldsList"></div>
          <div class="custom-field-row">
            <div class="form-group">
              <label class="form-label" for="editCustomFieldName">Field Name</label>
              <input class="form-input" type="text" id="editCustomFieldName" placeholder="e.g., LinkedIn URL" />
            </div>
            <div class="form-group">
              <label class="form-label" for="editCustomFieldValue">Value</label>
              <input class="form-input" type="text" id="editCustomFieldValue" placeholder="Your answer" />
            </div>
            <button class="btn btn-secondary btn-sm" type="button" id="editAddCustomFieldBtn">+ Add</button>
          </div>
        </div>
      `;

      html += `
        <div style="margin-top:24px;">
          <button class="btn btn-primary btn-lg" id="saveEditProfileBtn" type="button">💾 Save Changes</button>
        </div>
      `;

      document.getElementById('editProfileContent').innerHTML = html;

      // Render custom fields
      renderEditCustomFields(profile);

      // Setup visibility toggles for edit fields
      setupVisibilityToggles();

      // Save handler
      document.getElementById('saveEditProfileBtn').addEventListener('click', async () => {
        const activeProfile = await ProfileStore.getActiveProfile();
        if (!activeProfile) return;

        // Update profile name
        const nameInput = document.getElementById('edit-profileName');
        if (nameInput) activeProfile.name = nameInput.value.trim() || activeProfile.name;

        // Update all fields
        document.querySelectorAll('[data-edit-field]').forEach(input => {
          const path = input.getAttribute('data-edit-field');
          FormPilotSchema.setFieldByPath(activeProfile.data, path, input.value.trim());
        });

        await ProfileStore.saveProfile(activeProfile);
        showToast('Profile updated successfully!', 'success');
      });

      // Custom field add
      document.getElementById('editAddCustomFieldBtn')?.addEventListener('click', async () => {
        const nameInput = document.getElementById('editCustomFieldName');
        const valueInput = document.getElementById('editCustomFieldValue');
        const name = nameInput.value.trim();
        const value = valueInput.value.trim();
        if (!name) { showToast('Enter a field name', 'warning'); return; }

        const key = name.toLowerCase().replace(/[^a-z0-9]/g, '_');
        await ProfileStore.addCustomField(key, value, name);
        nameInput.value = '';
        valueInput.value = '';
        showToast('Custom field added', 'success');
        loadEditProfile();
      });

    } catch (e) {
      console.error('Failed to load edit profile:', e);
    }
  }

  function renderEditCustomFields(profile) {
    const container = document.getElementById('editCustomFieldsList');
    if (!container) return;
    const custom = profile.data.custom || {};
    const entries = Object.entries(custom);

    if (entries.length === 0) {
      container.innerHTML = '<p style="font-size:0.85rem; color:var(--fp-text-tertiary); margin-bottom:12px;">No custom fields added.</p>';
      return;
    }

    container.innerHTML = entries.map(([key, val]) => {
      const label = typeof val === 'object' ? val.label : key;
      const value = typeof val === 'object' ? val.value : val;
      return `
        <div class="custom-field-row" style="margin-bottom:8px;">
          <div class="form-group">
            <input class="form-input" type="text" value="${escapeHtml(label)}" disabled style="opacity:0.7;" />
          </div>
          <div class="form-group">
            <input class="form-input" type="text" value="${escapeHtml(value)}" disabled style="opacity:0.7;" />
          </div>
          <button class="btn btn-danger btn-sm edit-remove-custom" data-key="${key}" type="button">✕</button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.edit-remove-custom').forEach(btn => {
      btn.addEventListener('click', async () => {
        await ProfileStore.removeCustomField(btn.dataset.key);
        showToast('Custom field removed', 'success');
        loadEditProfile();
      });
    });
  }

  // ── Settings Loaders ──
  async function loadGeneralSettings() {
    try {
      const settings = await SettingsStore.getAll();
      document.getElementById('setting-autoDetect').checked = settings.general.autoDetect;
      document.getElementById('setting-autoFill').checked = settings.general.autoFill;
      document.getElementById('setting-confirmationLevel').value = settings.general.confirmationLevel;

      // Save on change
      ['setting-autoDetect', 'setting-autoFill'].forEach(id => {
        document.getElementById(id).addEventListener('change', async function () {
          const s = await SettingsStore.getAll();
          s.general[id.replace('setting-', '')] = this.checked;
          await SettingsStore.update(s);
          showToast('Setting saved', 'success');
        });
      });
      document.getElementById('setting-confirmationLevel').addEventListener('change', async function () {
        const s = await SettingsStore.getAll();
        s.general.confirmationLevel = this.value;
        await SettingsStore.update(s);
        showToast('Setting saved', 'success');
      });
    } catch (e) { /* ignore in dev */ }
  }

  async function loadAISettings() {
    try {
      const settings = await SettingsStore.getAll();
      const providerSelect = document.getElementById('setting-aiProvider');
      const apiKeyGroup = document.getElementById('apiKeyGroup');
      const modelGroup = document.getElementById('modelGroup');

      providerSelect.value = settings.ai.provider;
      document.getElementById('setting-apiKey').value = settings.ai.apiKey || '';
      document.getElementById('setting-model').value = settings.ai.model || '';

      const toggleAPIFields = () => {
        const show = providerSelect.value !== 'none';
        apiKeyGroup.style.display = show ? 'block' : 'none';
        modelGroup.style.display = show ? 'block' : 'none';
      };
      toggleAPIFields();

      providerSelect.addEventListener('change', async function () {
        toggleAPIFields();
        const s = await SettingsStore.getAll();
        s.ai.provider = this.value;
        await SettingsStore.update(s);
        showToast('AI provider updated', 'success');
      });

      document.getElementById('setting-apiKey').addEventListener('change', async function () {
        const s = await SettingsStore.getAll();
        s.ai.apiKey = this.value;
        await SettingsStore.update(s);
      });

      document.getElementById('setting-model').addEventListener('change', async function () {
        const s = await SettingsStore.getAll();
        s.ai.model = this.value;
        await SettingsStore.update(s);
      });

      // Confidence sliders
      const autoFillSlider = document.getElementById('setting-confidenceAutoFill');
      const reviewSlider = document.getElementById('setting-confidenceReview');
      const autoFillValue = document.getElementById('autoFillValue');
      const reviewValue = document.getElementById('reviewValue');

      autoFillSlider.value = settings.ai.confidenceAutoFill;
      reviewSlider.value = settings.ai.confidenceReview;
      autoFillValue.textContent = settings.ai.confidenceAutoFill;
      reviewValue.textContent = settings.ai.confidenceReview;

      autoFillSlider.addEventListener('input', function () {
        autoFillValue.textContent = this.value;
      });
      autoFillSlider.addEventListener('change', async function () {
        const s = await SettingsStore.getAll();
        s.ai.confidenceAutoFill = parseInt(this.value);
        await SettingsStore.update(s);
      });

      reviewSlider.addEventListener('input', function () {
        reviewValue.textContent = this.value;
      });
      reviewSlider.addEventListener('change', async function () {
        const s = await SettingsStore.getAll();
        s.ai.confidenceReview = parseInt(this.value);
        await SettingsStore.update(s);
      });
    } catch (e) { /* ignore in dev */ }
  }

  async function loadPrivacySettings() {
    try {
      const settings = await SettingsStore.getAll();
      document.getElementById('setting-saveHistory').checked = settings.privacy.saveHistory;
      document.getElementById('setting-askBeforeSave').checked = !settings.privacy.autoSaveNewInfo;
      document.getElementById('setting-requireReview').checked = settings.privacy.requireReviewBeforeFill;
      document.getElementById('setting-sensitiveProtection').checked = settings.privacy.sensitiveFieldProtection;

      const saveOnChange = (id, path, invert) => {
        document.getElementById(id).addEventListener('change', async function () {
          const s = await SettingsStore.getAll();
          const parts = path.split('.');
          let target = s;
          for (let i = 0; i < parts.length - 1; i++) target = target[parts[i]];
          target[parts[parts.length - 1]] = invert ? !this.checked : this.checked;
          await SettingsStore.update(s);
          showToast('Privacy setting saved', 'success');
        });
      };

      saveOnChange('setting-saveHistory', 'privacy.saveHistory', false);
      saveOnChange('setting-askBeforeSave', 'privacy.autoSaveNewInfo', true);
      saveOnChange('setting-requireReview', 'privacy.requireReviewBeforeFill', false);
      saveOnChange('setting-sensitiveProtection', 'privacy.sensitiveFieldProtection', false);
    } catch (e) { /* ignore in dev */ }
  }

  async function loadAppearanceSettings() {
    try {
      const settings = await SettingsStore.getAll();
      const themeSelect = document.getElementById('setting-theme');
      themeSelect.value = settings.appearance.theme;

      themeSelect.addEventListener('change', async function () {
        applyTheme(this.value);
        const s = await SettingsStore.getAll();
        s.appearance.theme = this.value;
        await SettingsStore.update(s);
        showToast('Theme updated', 'success');
      });
    } catch (e) { /* ignore in dev */ }
  }

  function setupSettings() {
    // Settings auto-save is handled per page load
  }

  // ── History ──
  async function loadHistory() {
    try {
      const history = await HistoryStore.getAll();
      const listEl = document.getElementById('historyList');
      const emptyEl = document.getElementById('historyEmpty');

      if (history.length === 0) {
        listEl.style.display = 'none';
        emptyEl.style.display = 'block';
        return;
      }

      listEl.style.display = 'flex';
      emptyEl.style.display = 'none';

      listEl.innerHTML = history.map(entry => `
        <div class="history-item">
          <div class="history-item-info">
            <div class="history-type-badge ${entry.formType}">${entry.formType === 'google' ? '📝' : '📄'}</div>
            <div>
              <div class="history-item-title">${escapeHtml(entry.title)}</div>
              <div class="history-item-meta">${entry.formType === 'google' ? 'Google Form' : 'Microsoft Form'} · ${formatDate(entry.date)}</div>
            </div>
          </div>
          <div class="history-item-stats">
            <div class="history-stat filled">✓ ${entry.fieldsFilled} filled</div>
            ${entry.fieldsReview > 0 ? `<div class="history-stat">⚠ ${entry.fieldsReview} reviewed</div>` : ''}
          </div>
        </div>
      `).join('');
    } catch (e) {
      console.error('Failed to load history:', e);
    }
  }

  document.getElementById('clearHistoryBtn')?.addEventListener('click', () => {
    showConfirmModal('Clear History', 'Are you sure you want to clear all form history?', async () => {
      await HistoryStore.clearAll();
      showToast('History cleared', 'success');
      loadHistory();
    });
  });

  // ── Data Management ──
  function setupDataManagement() {
    document.getElementById('exportProfileBtn')?.addEventListener('click', async () => {
      try {
        const activeId = await ProfileStore.getActiveProfileId();
        if (!activeId) { showToast('No active profile to export', 'warning'); return; }
        const data = await ProfileStore.exportProfile(activeId);
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `formpilot-profile-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Profile exported!', 'success');
      } catch (e) {
        showToast('Export failed: ' + e.message, 'error');
      }
    });

    document.getElementById('importProfileBtn')?.addEventListener('click', () => {
      document.getElementById('importFileInput').click();
    });

    document.getElementById('importFileInput')?.addEventListener('change', async function () {
      const file = this.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        await ProfileStore.importProfile(data);
        showToast('Profile imported!', 'success');
        this.value = '';
        loadProfiles();
      } catch (e) {
        showToast('Import failed: ' + e.message, 'error');
      }
    });

    document.getElementById('deleteAllDataBtn')?.addEventListener('click', () => {
      showConfirmModal(
        'Delete All Data',
        'This will permanently delete ALL profiles, settings, and history. This cannot be undone. Are you absolutely sure?',
        async () => {
          await ProfileStore.deleteAllData();
          showToast('All data deleted', 'success');
          setTimeout(() => location.reload(), 1000);
        }
      );
    });
  }

  // ── Visibility Toggles ──
  function setupVisibilityToggles() {
    document.querySelectorAll('.toggle-visibility').forEach(btn => {
      // Remove existing listeners by cloning
      const newBtn = btn.cloneNode(true);
      btn.parentNode.replaceChild(newBtn, btn);

      newBtn.addEventListener('click', () => {
        const targetId = newBtn.getAttribute('data-target');
        const input = document.getElementById(targetId);
        if (!input) return;
        if (input.type === 'password') {
          input.type = 'text';
          newBtn.textContent = '🔒';
        } else {
          input.type = 'password';
          newBtn.textContent = '👁️';
        }
      });
    });
  }

  // ── Custom Fields (Wizard) ──
  function setupCustomFields() {
    document.getElementById('addCustomFieldBtn')?.addEventListener('click', () => {
      const nameInput = document.getElementById('customFieldName');
      const valueInput = document.getElementById('customFieldValue');
      const name = nameInput.value.trim();
      const value = valueInput.value.trim();
      if (!name) { showToast('Enter a field name', 'warning'); return; }

      const key = name.toLowerCase().replace(/[^a-z0-9]/g, '_');
      if (!wizardProfile.data.custom) wizardProfile.data.custom = {};
      wizardProfile.data.custom[key] = { value, label: name };

      nameInput.value = '';
      valueInput.value = '';
      renderWizardCustomFields();
      showToast('Custom field added', 'success');
    });
  }

  function renderWizardCustomFields() {
    const container = document.getElementById('customFieldsList');
    if (!container || !wizardProfile) return;
    const custom = wizardProfile.data.custom || {};
    const entries = Object.entries(custom);

    if (entries.length === 0) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = entries.map(([key, val]) => {
      const label = typeof val === 'object' ? val.label : key;
      const value = typeof val === 'object' ? val.value : val;
      return `
        <div class="custom-field-row" style="margin-bottom:8px;">
          <div class="form-group">
            <input class="form-input" type="text" value="${escapeHtml(label)}" disabled style="opacity:0.7;" />
          </div>
          <div class="form-group">
            <input class="form-input" type="text" value="${escapeHtml(value)}" disabled style="opacity:0.7;" />
          </div>
          <button class="btn btn-danger btn-sm remove-custom-btn" data-key="${key}" type="button">✕</button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.remove-custom-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        delete wizardProfile.data.custom[btn.dataset.key];
        renderWizardCustomFields();
        showToast('Custom field removed', 'success');
      });
    });
  }

  // ── Toasts ──
  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };
    toast.innerHTML = `<span>${icons[type] || 'ℹ'}</span> ${escapeHtml(message)}`;

    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(40px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  // ── Confirm Modal ──
  function showConfirmModal(title, message, onConfirm) {
    const container = document.getElementById('modalContainer');
    container.innerHTML = `
      <div class="modal-overlay" id="confirmModal">
        <div class="modal">
          <h3>${escapeHtml(title)}</h3>
          <p>${escapeHtml(message)}</p>
          <div class="btn-group" style="justify-content:flex-end;">
            <button class="btn btn-secondary" id="modalCancelBtn" type="button">Cancel</button>
            <button class="btn btn-danger" id="modalConfirmBtn" type="button">Confirm</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById('modalCancelBtn').addEventListener('click', () => {
      container.innerHTML = '';
    });

    document.getElementById('confirmModal').addEventListener('click', (e) => {
      if (e.target.id === 'confirmModal') container.innerHTML = '';
    });

    document.getElementById('modalConfirmBtn').addEventListener('click', () => {
      container.innerHTML = '';
      onConfirm();
    });
  }

  // ── Utilities ──
  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffMs = now - date;
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      if (diffDays === 0) return 'Today';
      if (diffDays === 1) return 'Yesterday';
      if (diffDays < 7) return `${diffDays} days ago`;
      return date.toLocaleDateString();
    } catch (e) {
      return dateStr;
    }
  }
})();
