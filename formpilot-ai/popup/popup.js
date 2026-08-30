/**
 * FormPilot AI — Popup Controller
 * Manages the extension popup: status display, profile switching,
 * form detection, and triggering fill operations.
 */

(function () {
  'use strict';

  let currentFormType = null;
  let analysisResult = null;

  document.addEventListener('DOMContentLoaded', async () => {
    await initTheme();
    await loadProfileState();
    await detectCurrentPage();
    setupEventListeners();
  });

  // ── Theme ──
  async function initTheme() {
    try {
      const settings = await SettingsStore.getAll();
      const theme = settings.appearance.theme;
      if (theme === 'system') {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
      } else {
        document.documentElement.setAttribute('data-theme', theme);
      }
    } catch (e) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }

  // ── Profile State ──
  async function loadProfileState() {
    try {
      const profiles = await ProfileStore.getAllProfiles();
      const activeId = await ProfileStore.getActiveProfileId();

      if (profiles.length === 0) {
        document.getElementById('noProfileState').style.display = 'block';
        document.getElementById('mainState').style.display = 'none';
        setStatus('no-profile', 'No profile configured');
        return;
      }

      document.getElementById('noProfileState').style.display = 'none';
      document.getElementById('mainState').style.display = 'block';

      // Populate profile dropdown
      const dropdown = document.getElementById('profileDropdown');
      dropdown.innerHTML = profiles.map(p =>
        `<option value="${p.id}" ${p.id === activeId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`
      ).join('');
    } catch (e) {
      console.error('Error loading profiles:', e);
      setStatus('error', 'Error loading profiles');
    }
  }

  // ── Page Detection ──
  async function detectCurrentPage() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.url) {
        setPageInfo('none', 'No active tab');
        return;
      }

      const url = tab.url;

      if (url.includes('docs.google.com/forms')) {
        currentFormType = 'google';
        setPageInfo('google', 'Google Form');
        setStatus('detected', 'Google Form detected');
        enableFormActions();
      } else if (url.includes('forms.office.com') || url.includes('forms.microsoft.com') || url.includes('forms.cloud.microsoft')) {
        currentFormType = 'microsoft';
        setPageInfo('microsoft', 'Microsoft Form');
        setStatus('detected', 'Microsoft Form detected');
        enableFormActions();
      } else {
        currentFormType = null;
        setPageInfo('none', 'Not a supported form');
        setStatus('ready', 'Navigate to a Google or Microsoft Form');
        disableFormActions();
      }
    } catch (e) {
      setPageInfo('none', 'Unable to detect page');
      setStatus('ready', 'Ready');
    }
  }

  function setPageInfo(type, text) {
    const badge = document.getElementById('pageInfoBadge');
    badge.className = `page-info-badge ${type}`;
    badge.textContent = text;
  }

  function setStatus(state, text) {
    const dot = document.getElementById('statusDot');
    dot.className = `status-dot ${state}`;
    document.getElementById('statusText').textContent = text;
  }

  function enableFormActions() {
    const fillBtn = document.getElementById('fillFormBtn');
    const analyzeBtn = document.getElementById('analyzeBtn');
    fillBtn.disabled = false;
    analyzeBtn.style.display = 'flex';
  }

  function disableFormActions() {
    const fillBtn = document.getElementById('fillFormBtn');
    const analyzeBtn = document.getElementById('analyzeBtn');
    fillBtn.disabled = true;
    analyzeBtn.style.display = 'none';
    document.getElementById('analysisSummary').style.display = 'none';
  }

  // ── Event Listeners ──
  function setupEventListeners() {
    // Settings
    document.getElementById('settingsBtn').addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
    });

    // Setup profile
    document.getElementById('setupProfileBtn')?.addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
    });

    // Profile switch
    document.getElementById('profileDropdown').addEventListener('change', async function () {
      try {
        await ProfileStore.setActiveProfile(this.value);
      } catch (e) {
        console.error('Error switching profile:', e);
      }
    });

    // Analyze form
    document.getElementById('analyzeBtn').addEventListener('click', async () => {
      await analyzeForm();
    });

    // Fill form
    document.getElementById('fillFormBtn').addEventListener('click', async () => {
      await fillForm();
    });

    // Quick links
    document.getElementById('linkProfile').addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
    });

    document.getElementById('linkHistory').addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
    });

    document.getElementById('linkPrivacy').addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
    });
  }

  // ── Analyze Form ──
  async function analyzeForm() {
    if (!currentFormType) return;

    setStatus('filling', 'Analyzing form...');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;

      // Send message to content script to analyze
      const response = await chrome.tabs.sendMessage(tab.id, {
        action: 'analyzeForm',
        formType: currentFormType
      });

      if (response && response.success) {
        analysisResult = response;
        showAnalysisSummary(response);
        setStatus('detected', `${response.totalFields} questions found`);
      } else {
        setStatus('error', response?.error || 'Analysis failed');
      }
    } catch (e) {
      console.error('Analyze error:', e);
      setStatus('error', 'Cannot communicate with page. Refresh and try again.');
    }
  }

  function showAnalysisSummary(result) {
    const summary = document.getElementById('analysisSummary');
    summary.style.display = 'block';

    document.getElementById('totalQuestions').textContent = result.totalFields || 0;
    document.getElementById('autoFillCount').textContent = result.autoFillable || 0;
    document.getElementById('reviewCount').textContent = result.needsReview || 0;
    document.getElementById('missingCount').textContent = result.needsInput || 0;
  }

  // ── Fill Form ──
  async function fillForm() {
    if (!currentFormType) return;

    setStatus('filling', 'Filling form...');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;

      // Get active profile data
      const profile = await ProfileStore.getActiveProfile();
      if (!profile) {
        setStatus('error', 'No active profile');
        return;
      }

      // Send message to content script to fill
      const response = await chrome.tabs.sendMessage(tab.id, {
        action: 'fillForm',
        formType: currentFormType,
        profileData: profile.data
      });

      if (response && response.success) {
        setStatus('detected', `✓ ${response.filledCount} fields filled`);
        showAnalysisSummary({
          totalFields: response.totalFields,
          autoFillable: response.filledCount,
          needsReview: response.reviewCount,
          needsInput: response.missingCount
        });
      } else {
        setStatus('error', response?.error || 'Fill failed');
      }
    } catch (e) {
      console.error('Fill error:', e);
      setStatus('error', 'Cannot communicate with page. Refresh and try again.');
    }
  }

  // ── Utilities ──
  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
})();
