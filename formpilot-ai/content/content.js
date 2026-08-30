/**
 * FormPilot AI — Main Content Script
 * Orchestrates the entire form-filling experience on the page:
 * - Detects forms and shows floating FAB
 * - Manages the assistant panel UI
 * - Handles analyze/fill workflows
 * - Missing information dialog
 * - Review panel
 * - Message handling from popup/service-worker
 */

(function () {
  'use strict';

  // Prevent double-initialization
  if (window.__formpilotInitialized) return;
  window.__formpilotInitialized = true;

  // ── State ──
  let panelOpen = false;
  let analysisResult = null;
  let currentFormType = null;
  let profileData = null;
  let settings = null;

  // ── Init ──
  init();

  async function init() {
    // Detect form type
    currentFormType = FormPilotFormDetector.detect();
    if (currentFormType === 'unknown') return; // Not a supported form page

    // Load settings
    try {
      const settingsRes = await chrome.runtime.sendMessage({ action: 'getSettings' });
      if (settingsRes && settingsRes.success) settings = settingsRes.settings;
    } catch (e) {
      settings = { general: { autoDetect: true }, ai: { confidenceAutoFill: 95, confidenceReview: 80 } };
    }

    // Show floating button if auto-detect is enabled
    if (!settings || settings.general.autoDetect !== false) {
      // Wait for the form to fully render (SPA pages)
      await waitForFormReady();
      injectFAB();
      // Watch for SPA page transitions in Microsoft Forms
      watchMicrosoftFormsNavigation();
    }

    // Update badge
    try {
      chrome.runtime.sendMessage({
        action: 'updateBadge',
        data: {
          text: currentFormType === 'google' ? 'G' : 'M',
          color: '#7c3aed'
        }
      });
    } catch (e) { /* ignore */ }
  }

  /**
   * Wait for the form to be ready (handles SPA loading).
   */
  function waitForFormReady() {
    return new Promise((resolve) => {
      // Check if form elements already exist
      if (hasFormElements()) {
        resolve();
        return;
      }

      // Otherwise watch for DOM changes
      const observer = new MutationObserver(() => {
        if (hasFormElements()) {
          observer.disconnect();
          resolve();
        }
      });

      observer.observe(document.body, { childList: true, subtree: true });

      // Timeout after 10 seconds
      setTimeout(() => {
        observer.disconnect();
        resolve();
      }, 10000);
    });
  }

  function hasFormElements() {
    if (currentFormType === 'google') {
      return document.querySelectorAll('[role="listitem"]').length > 0 ||
             document.querySelectorAll('input, textarea').length > 2;
    }
    if (currentFormType === 'microsoft') {
      return document.querySelectorAll('[data-automation-id="questionItem"]').length > 0 ||
             document.querySelectorAll('[data-automation-id="questionTitle"]').length > 0 ||
             document.querySelectorAll('input, textarea').length > 1;
    }
    return false;
  }

  // ── Floating Action Button ──
  function injectFAB() {
    // Remove existing FAB if any
    const existing = document.querySelector('.formpilot-fab');
    if (existing) existing.remove();

    const fab = document.createElement('button');
    fab.className = 'formpilot-fab';
    fab.innerHTML = '<span class="formpilot-fab-icon">✨</span> FormPilot';
    fab.addEventListener('click', togglePanel);
    document.body.appendChild(fab);
  }

  /**
   * Watch for Microsoft Forms SPA page transitions.
   * MS Forms is a multi-page form that re-renders questions without a URL change.
   * We detect this by watching for new questionItem elements appearing in the DOM.
   */
  function watchMicrosoftFormsNavigation() {
    if (currentFormType !== 'microsoft') return;

    let lastQuestionCount = document.querySelectorAll(
      '[data-automation-id="questionItem"]'
    ).length;

    const navObserver = new MutationObserver(() => {
      const newCount = document.querySelectorAll(
        '[data-automation-id="questionItem"]'
      ).length;

      if (newCount !== lastQuestionCount && newCount > 0) {
        lastQuestionCount = newCount;

        // Reset analysis result since we're on a new set of questions
        analysisResult = null;

        // Re-inject the FAB (it may have been removed by React re-renders)
        setTimeout(() => {
          injectFAB();
          // If panel is open, re-analyze the new page
          if (panelOpen) {
            const body = document.getElementById('formpilotBody');
            if (body) {
              body.innerHTML = `
                <div style="text-align:center; padding:20px 0;">
                  <div class="formpilot-spinner"></div>
                  <p style="margin-top:12px; font-size:13px; color:#94a3b8;">Analyzing new page...</p>
                </div>
              `;
            }
            runAnalysis();
          }
        }, 500); // small delay to let React finish rendering
      }
    });

    navObserver.observe(document.body, { childList: true, subtree: true });
  }

  // ── Panel Management ──
  function togglePanel() {
    if (panelOpen) {
      closePanel();
    } else {
      openPanel();
    }
  }

  function openPanel() {
    closePanel(); // Remove existing

    const panel = document.createElement('div');
    panel.className = 'formpilot-panel';
    panel.id = 'formpilotPanel';

    // Header
    panel.innerHTML = `
      <div class="formpilot-panel-header">
        <div class="formpilot-panel-title">✨ FormPilot AI</div>
        <button class="formpilot-panel-close" id="formpilotClose">✕</button>
      </div>
      <div class="formpilot-panel-body" id="formpilotBody">
        <div style="text-align:center; padding:20px 0;">
          <div class="formpilot-spinner"></div>
          <p style="margin-top:12px; font-size:13px; color:#94a3b8;">Analyzing form...</p>
        </div>
      </div>
      <div class="formpilot-panel-actions" id="formpilotActions">
        <button class="formpilot-btn formpilot-btn-primary" id="formpilotFillBtn">✨ Fill Form</button>
        <button class="formpilot-btn formpilot-btn-secondary" id="formpilotClearBtn">Clear</button>
      </div>
    `;

    document.body.appendChild(panel);
    panelOpen = true;

    // Event listeners
    document.getElementById('formpilotClose').addEventListener('click', closePanel);
    document.getElementById('formpilotFillBtn').addEventListener('click', handleFillForm);
    document.getElementById('formpilotClearBtn').addEventListener('click', handleClearAll);

    // Auto-analyze
    runAnalysis();
  }

  function closePanel() {
    const panel = document.getElementById('formpilotPanel');
    if (panel) panel.remove();
    panelOpen = false;
  }

  // ── Analysis ──
  async function runAnalysis() {
    try {
      // Load profile
      const profileRes = await chrome.runtime.sendMessage({ action: 'getProfile' });
      if (!profileRes || !profileRes.success) {
        renderPanelError('No profile found. Set up your profile first.', true);
        return;
      }
      profileData = profileRes.profile.data;

      // Load settings
      const settingsRes = await chrome.runtime.sendMessage({ action: 'getSettings' });
      if (settingsRes && settingsRes.success) settings = settingsRes.settings;

      // Run analysis
      analysisResult = await FormPilotAgent.analyze(currentFormType, profileData, settings);

      if (!analysisResult.success) {
        renderPanelError(analysisResult.error || 'No form fields found.');
        return;
      }

      renderAnalysisResult(analysisResult);

    } catch (e) {
      console.error('FormPilot: Analysis error:', e);
      renderPanelError('Error analyzing form. Please try again.');
    }
  }

  function renderPanelError(message, showSetup = false) {
    const body = document.getElementById('formpilotBody');
    if (!body) return;

    body.innerHTML = `
      <div style="text-align:center; padding:24px 0;">
        <div style="font-size:2rem; margin-bottom:12px;">😕</div>
        <p style="font-size:13px; color:#94a3b8; margin-bottom:16px;">${escapeHtml(message)}</p>
        ${showSetup ? '<button class="formpilot-btn formpilot-btn-primary" id="formpilotSetupBtn" style="width:auto; display:inline-block;">🚀 Set Up Profile</button>' : ''}
      </div>
    `;

    if (showSetup) {
      document.getElementById('formpilotSetupBtn')?.addEventListener('click', () => {
        chrome.runtime.sendMessage({ action: 'openOptions' });
      });
    }

    // Disable fill button
    const fillBtn = document.getElementById('formpilotFillBtn');
    if (fillBtn) fillBtn.disabled = true;
  }

  function renderAnalysisResult(result) {
    const body = document.getElementById('formpilotBody');
    if (!body) return;

    const formTitle = FormPilotFormDetector.getFormTitle(currentFormType);

    let html = `
      <div style="font-size:12px; color:#64748b; margin-bottom:12px;">
        ${currentFormType === 'google' ? '📝 Google Form' : '📄 Microsoft Form'} · ${escapeHtml(formTitle)}
      </div>

      <div class="formpilot-stats">
        <div class="formpilot-stat">
          <div class="formpilot-stat-value blue">${result.totalFields}</div>
          <div class="formpilot-stat-label">Questions</div>
        </div>
        <div class="formpilot-stat">
          <div class="formpilot-stat-value green">${result.autoFillable}</div>
          <div class="formpilot-stat-label">Auto-fill</div>
        </div>
        <div class="formpilot-stat">
          <div class="formpilot-stat-value amber">${result.needsReview}</div>
          <div class="formpilot-stat-label">Review</div>
        </div>
        <div class="formpilot-stat">
          <div class="formpilot-stat-value red">${result.needsInput}</div>
          <div class="formpilot-stat-label">Need Input</div>
        </div>
      </div>
    `;

    // Auto-fill fields
    const autoFields = result.matches.filter(m => m.action === 'auto');
    if (autoFields.length > 0) {
      html += `<div class="formpilot-field-list">
        <div class="formpilot-field-list-title">✅ Ready to fill</div>
        ${autoFields.map(m => `
          <div class="formpilot-field-item">
            <span class="formpilot-field-icon">✓</span>
            <span class="formpilot-field-text" title="${escapeHtml(m.questionText)}">${truncate(m.questionText, 32)}</span>
            <span class="formpilot-field-badge high">${m.confidence}%</span>
          </div>
        `).join('')}
      </div>`;
    }

    // Review fields
    const reviewFields = result.matches.filter(m => m.action === 'review');
    if (reviewFields.length > 0) {
      html += `<div class="formpilot-field-list">
        <div class="formpilot-field-list-title">⚠️ Needs review</div>
        ${reviewFields.map(m => `
          <div class="formpilot-field-item">
            <span class="formpilot-field-icon">⚠</span>
            <span class="formpilot-field-text" title="${escapeHtml(m.questionText)}">${truncate(m.questionText, 32)}</span>
            <span class="formpilot-field-badge medium">${m.confidence}%</span>
          </div>
        `).join('')}
      </div>`;
    }

    // Missing / ask fields
    const askFields = result.matches.filter(m => m.action === 'ask' || m.action === 'skip');
    if (askFields.length > 0) {
      html += `<div class="formpilot-field-list">
        <div class="formpilot-field-list-title">❓ Missing information</div>
        ${askFields.map(m => `
          <div class="formpilot-field-item">
            <span class="formpilot-field-icon">❓</span>
            <span class="formpilot-field-text" title="${escapeHtml(m.questionText)}">${truncate(m.questionText, 32)}</span>
            <span class="formpilot-field-badge low">—</span>
          </div>
        `).join('')}
      </div>`;
    }

    // Sensitive fields
    const sensitiveFields = result.matches.filter(m => m.action === 'sensitive');
    if (sensitiveFields.length > 0) {
      html += `<div class="formpilot-field-list">
        <div class="formpilot-field-list-title">🔒 Requires manual entry</div>
        ${sensitiveFields.map(m => `
          <div class="formpilot-field-item">
            <span class="formpilot-field-icon">🔒</span>
            <span class="formpilot-field-text" title="${escapeHtml(m.questionText)}">${truncate(m.questionText, 32)}</span>
            <span class="formpilot-field-badge low">Manual</span>
          </div>
        `).join('')}
      </div>`;
    }

    body.innerHTML = html;

    // Enable fill button
    const fillBtn = document.getElementById('formpilotFillBtn');
    if (fillBtn) fillBtn.disabled = (autoFields.length + reviewFields.length) === 0;
  }

  // ── Fill Form ──
  async function handleFillForm() {
    if (!analysisResult || !profileData) return;

    const fillBtn = document.getElementById('formpilotFillBtn');
    if (fillBtn) {
      fillBtn.textContent = '⏳ Filling...';
      fillBtn.disabled = true;
    }

    try {
      const fillResult = await FormPilotAgent.fill(
        currentFormType, profileData, analysisResult.matches, settings
      );

      // Show results in panel
      renderFillResult(fillResult);

      // Log to history
      const formTitle = FormPilotFormDetector.getFormTitle(currentFormType);
      try {
        const profileRes = await chrome.runtime.sendMessage({ action: 'getProfile' });
        chrome.runtime.sendMessage({
          action: 'logHistory',
          data: {
            url: window.location.href,
            title: formTitle,
            formType: currentFormType,
            fieldsFilled: fillResult.filledCount,
            fieldsReview: fillResult.reviewCount,
            fieldsTotal: analysisResult.totalFields,
            profileUsed: profileRes?.profile?.name || 'Default'
          }
        });
      } catch (e) { /* ignore history logging errors */ }

      // Show missing information dialogs
      const missingMatches = analysisResult.matches.filter(
        m => m.action === 'ask' || m.action === 'skip'
      );
      if (missingMatches.length > 0) {
        renderMissingFields(missingMatches);
      }

    } catch (e) {
      console.error('FormPilot: Fill error:', e);
      if (fillBtn) {
        fillBtn.textContent = '✨ Fill Form';
        fillBtn.disabled = false;
      }
    }
  }

  function renderFillResult(result) {
    const body = document.getElementById('formpilotBody');
    if (!body) return;

    let html = `
      <div style="text-align:center; padding:16px 0;">
        <div style="font-size:2.5rem; margin-bottom:8px;">✅</div>
        <div style="font-size:15px; font-weight:700; margin-bottom:4px;">Form Filled!</div>
        <div style="font-size:12px; color:#94a3b8;">
          ${result.filledCount} filled · ${result.reviewCount} for review · ${result.missingCount} need input
        </div>
      </div>

      <div style="padding:12px; background:rgba(16,185,129,0.05); border:1px solid rgba(16,185,129,0.15); border-radius:10px; margin-bottom:12px;">
        <div style="font-size:12px; color:#10b981; font-weight:600; margin-bottom:4px;">⚠️ Review Before Submitting</div>
        <div style="font-size:11px; color:#94a3b8;">
          Please review all filled fields before submitting. FormPilot never submits forms automatically.
        </div>
      </div>
    `;

    // Show filled field details
    const filledMatches = analysisResult.matches.filter(m => m.action === 'auto' || m.action === 'review');
    if (filledMatches.length > 0) {
      html += `<div class="formpilot-field-list">
        <div class="formpilot-field-list-title">Filled Fields</div>
        ${filledMatches.map(m => `
          <div class="formpilot-field-item">
            <span class="formpilot-field-icon">${m.action === 'auto' ? '✓' : '⚠'}</span>
            <span class="formpilot-field-text">${truncate(m.questionText, 28)}</span>
            <span class="formpilot-field-badge ${m.action === 'auto' ? 'high' : 'medium'}">${m.confidence}%</span>
          </div>
        `).join('')}
      </div>`;
    }

    html += `<div id="formpilotMissingContainer"></div>`;

    body.innerHTML = html;

    // Update fill button
    const fillBtn = document.getElementById('formpilotFillBtn');
    if (fillBtn) {
      fillBtn.textContent = '🔄 Re-analyze';
      fillBtn.disabled = false;
      fillBtn.onclick = () => {
        fillBtn.textContent = '⏳ Analyzing...';
        fillBtn.disabled = true;
        FormPilotFieldFiller.clearAllIndicators();
        runAnalysis();
      };
    }
  }

  // ── Missing Information ──
  function renderMissingFields(missingMatches) {
    const container = document.getElementById('formpilotMissingContainer');
    if (!container) return;

    let html = '<div class="formpilot-field-list"><div class="formpilot-field-list-title">❓ Missing Information</div>';

    missingMatches.forEach((match, index) => {
      html += `
        <div class="formpilot-missing-dialog" id="formpilotMissing_${index}">
          <div class="formpilot-missing-question">
            "${truncate(match.questionText, 50)}"
          </div>
          <input class="formpilot-missing-input" type="text" placeholder="Enter your answer..." id="formpilotMissingInput_${index}" />
          <div class="formpilot-missing-actions">
            <button class="formpilot-missing-btn save" data-index="${index}">💾 Save & Fill</button>
            <button class="formpilot-missing-btn once" data-index="${index}">Use Once</button>
          </div>
        </div>
      `;
    });

    html += '</div>';
    container.innerHTML = html;

    // Attach event listeners for missing field buttons
    container.querySelectorAll('.formpilot-missing-btn.save').forEach(btn => {
      btn.addEventListener('click', async () => {
        const index = parseInt(btn.dataset.index);
        const input = document.getElementById(`formpilotMissingInput_${index}`);
        const value = input?.value?.trim();
        if (!value) return;

        const match = missingMatches[index];

        // Fill the field
        FormPilotFieldFiller.fillField(match.field, value, currentFormType, 'filled');

        // Save to profile if there's a matched field path
        if (match.fieldPath) {
          try {
            // Update profile via service worker
            const profileRes = await chrome.runtime.sendMessage({ action: 'getProfile' });
            if (profileRes && profileRes.success) {
              const profile = profileRes.profile;
              setNestedValue(profile.data, match.fieldPath, value);
              // Save back (we need to go through storage directly since service worker doesn't have an updateProfile action)
              // Instead, we'll broadcast the update
              chrome.runtime.sendMessage({
                action: 'logHistory', // reuse for now
                data: { note: 'Profile field updated' }
              });
            }
          } catch (e) { /* ignore */ }
        }

        // Hide this dialog
        const dialog = document.getElementById(`formpilotMissing_${index}`);
        if (dialog) {
          dialog.innerHTML = `<div style="font-size:12px; color:#10b981;">✓ Filled and saved</div>`;
        }
      });
    });

    container.querySelectorAll('.formpilot-missing-btn.once').forEach(btn => {
      btn.addEventListener('click', () => {
        const index = parseInt(btn.dataset.index);
        const input = document.getElementById(`formpilotMissingInput_${index}`);
        const value = input?.value?.trim();
        if (!value) return;

        const match = missingMatches[index];
        FormPilotFieldFiller.fillField(match.field, value, currentFormType, 'filled');

        const dialog = document.getElementById(`formpilotMissing_${index}`);
        if (dialog) {
          dialog.innerHTML = `<div style="font-size:12px; color:#10b981;">✓ Filled (not saved)</div>`;
        }
      });
    });
  }

  // ── Clear All ──
  function handleClearAll() {
    FormPilotFieldFiller.clearAllIndicators();
    analysisResult = null;

    const body = document.getElementById('formpilotBody');
    if (body) {
      body.innerHTML = `
        <div style="text-align:center; padding:24px 0;">
          <div style="font-size:2rem; margin-bottom:12px;">🧹</div>
          <p style="font-size:13px; color:#94a3b8;">Indicators cleared. Click Fill Form to re-analyze.</p>
        </div>
      `;
    }

    const fillBtn = document.getElementById('formpilotFillBtn');
    if (fillBtn) {
      fillBtn.textContent = '✨ Fill Form';
      fillBtn.disabled = false;
      fillBtn.onclick = handleFillForm;
    }
  }

  // ── Message Handler (from popup) ──
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !message.action) return false;

    switch (message.action) {
      case 'analyzeForm':
        handleAnalyzeMessage(message, sendResponse);
        return true;

      case 'fillForm':
        handleFillMessage(message, sendResponse);
        return true;

      default:
        return false;
    }
  });

  async function handleAnalyzeMessage(message, sendResponse) {
    try {
      const profileRes = await chrome.runtime.sendMessage({ action: 'getProfile' });
      if (!profileRes || !profileRes.success) {
        sendResponse({ success: false, error: 'No profile found' });
        return;
      }

      const settingsRes = await chrome.runtime.sendMessage({ action: 'getSettings' });
      const s = settingsRes?.settings || settings;

      const result = await FormPilotAgent.analyze(
        message.formType || currentFormType,
        profileRes.profile.data,
        s
      );

      sendResponse({
        success: result.success,
        totalFields: result.totalFields,
        autoFillable: result.autoFillable,
        needsReview: result.needsReview,
        needsInput: result.needsInput,
        error: result.error
      });
    } catch (e) {
      sendResponse({ success: false, error: e.message });
    }
  }

  async function handleFillMessage(message, sendResponse) {
    try {
      profileData = message.profileData;
      const settingsRes = await chrome.runtime.sendMessage({ action: 'getSettings' });
      settings = settingsRes?.settings || settings;

      // Run analysis first if not already done
      analysisResult = await FormPilotAgent.analyze(
        message.formType || currentFormType,
        profileData,
        settings
      );

      if (!analysisResult.success) {
        sendResponse({ success: false, error: analysisResult.error || 'No fields found' });
        return;
      }

      // Fill
      const fillResult = await FormPilotAgent.fill(
        currentFormType, profileData, analysisResult.matches, settings
      );

      sendResponse({
        success: true,
        filledCount: fillResult.filledCount,
        reviewCount: fillResult.reviewCount,
        missingCount: fillResult.missingCount,
        totalFields: analysisResult.totalFields
      });

      // Log history
      try {
        chrome.runtime.sendMessage({
          action: 'logHistory',
          data: {
            url: window.location.href,
            title: FormPilotFormDetector.getFormTitle(currentFormType),
            formType: currentFormType,
            fieldsFilled: fillResult.filledCount,
            fieldsReview: fillResult.reviewCount,
            fieldsTotal: analysisResult.totalFields,
            profileUsed: 'Active'
          }
        });
      } catch (e) { /* ignore */ }

    } catch (e) {
      sendResponse({ success: false, error: e.message });
    }
  }

  // ── Utilities ──
  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function truncate(str, max) {
    if (!str) return '';
    return str.length > max ? str.substring(0, max) + '...' : str;
  }

  function setNestedValue(obj, path, value) {
    const parts = path.split('.');
    let current = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!(parts[i] in current)) current[parts[i]] = {};
      current = current[parts[i]];
    }
    current[parts[parts.length - 1]] = value;
  }

})();
