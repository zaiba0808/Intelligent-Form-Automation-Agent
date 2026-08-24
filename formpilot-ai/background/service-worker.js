/**
 * FormPilot AI — Service Worker (Background Script)
 * Event-driven architecture for Manifest V3.
 * Handles: first-run detection, message routing, AI API proxying, history logging.
 */

// ── First Run Detection ──
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    // Open onboarding wizard on first install
    chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html') });
  }
});

// ── Message Routing ──
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.action) return false;

  switch (message.action) {
    case 'getProfile':
      handleGetProfile(sendResponse);
      return true; // async response

    case 'getSettings':
      handleGetSettings(sendResponse);
      return true;

    case 'logHistory':
      handleLogHistory(message.data, sendResponse);
      return true;

    case 'aiQuery':
      handleAIQuery(message.data, sendResponse);
      return true;

    case 'openOptions':
      chrome.runtime.openOptionsPage();
      sendResponse({ success: true });
      return false;

    case 'updateBadge':
      updateBadge(message.data);
      sendResponse({ success: true });
      return false;

    default:
      return false;
  }
});

// ── Profile Retrieval ──
async function handleGetProfile(sendResponse) {
  try {
    const result = await chrome.storage.local.get(['formpilot_profiles', 'formpilot_active_profile_id']);
    const profiles = result.formpilot_profiles || [];
    const activeId = result.formpilot_active_profile_id || null;

    if (profiles.length === 0) {
      sendResponse({ success: false, error: 'No profiles found' });
      return;
    }

    const active = profiles.find(p => p.id === activeId) || profiles[0];
    sendResponse({ success: true, profile: active });
  } catch (e) {
    sendResponse({ success: false, error: e.message });
  }
}

// ── Settings Retrieval ──
async function handleGetSettings(sendResponse) {
  try {
    const result = await chrome.storage.local.get('formpilot_settings');
    const defaults = {
      general: { autoDetect: true, autoFill: false, confirmationLevel: 'balanced' },
      ai: { provider: 'none', apiKey: '', model: '', confidenceAutoFill: 95, confidenceReview: 80 },
      privacy: { localStorageOnly: true, saveHistory: true, autoSaveNewInfo: false, sensitiveFieldProtection: true, requireReviewBeforeFill: true },
      appearance: { theme: 'system' }
    };
    const stored = result.formpilot_settings || {};
    const settings = deepMerge(defaults, stored);
    sendResponse({ success: true, settings });
  } catch (e) {
    sendResponse({ success: false, error: e.message });
  }
}

// ── History Logging ──
async function handleLogHistory(data, sendResponse) {
  try {
    const result = await chrome.storage.local.get('formpilot_settings');
    const settings = result.formpilot_settings || {};
    if (settings.privacy && settings.privacy.saveHistory === false) {
      sendResponse({ success: true, skipped: true });
      return;
    }

    const histResult = await chrome.storage.local.get('formpilot_history');
    const history = histResult.formpilot_history || [];

    history.unshift({
      id: 'hist_' + Date.now(),
      url: data.url || '',
      title: data.title || 'Untitled Form',
      formType: data.formType || 'unknown',
      fieldsFilled: data.fieldsFilled || 0,
      fieldsReview: data.fieldsReview || 0,
      fieldsTotal: data.fieldsTotal || 0,
      date: new Date().toISOString(),
      profileUsed: data.profileUsed || 'Default'
    });

    // Cap at 100 entries
    if (history.length > 100) history.length = 100;

    await chrome.storage.local.set({ formpilot_history: history });
    sendResponse({ success: true });
  } catch (e) {
    sendResponse({ success: false, error: e.message });
  }
}

// ── AI API Proxying ──
// Content scripts can't make cross-origin requests, so they proxy through the service worker.
async function handleAIQuery(data, sendResponse) {
  try {
    const settingsResult = await chrome.storage.local.get('formpilot_settings');
    const settings = settingsResult.formpilot_settings || {};
    const aiConfig = settings.ai || {};

    if (!aiConfig.provider || aiConfig.provider === 'none' || !aiConfig.apiKey) {
      sendResponse({ success: false, error: 'No AI provider configured' });
      return;
    }

    const question = data.question || '';
    const fieldOptions = data.fieldOptions || [];

    // Build minimal prompt — only send question text, never profile values
    const prompt = buildAIPrompt(question, fieldOptions);

    let result;
    if (aiConfig.provider === 'gemini') {
      result = await queryGemini(aiConfig, prompt);
    } else if (aiConfig.provider === 'openai') {
      result = await queryOpenAI(aiConfig, prompt);
    } else {
      sendResponse({ success: false, error: 'Unknown AI provider' });
      return;
    }

    sendResponse({ success: true, result });
  } catch (e) {
    sendResponse({ success: false, error: e.message });
  }
}

function buildAIPrompt(question, fieldOptions) {
  const fieldList = fieldOptions.map(f => `- ${f.path}: ${f.label}`).join('\n');
  return `You are a form-filling assistant. Given a form question, determine which profile field it maps to.

Form question: "${question}"

Available profile fields:
${fieldList}

Respond with ONLY a JSON object in this exact format:
{"fieldPath": "category.fieldName", "confidence": 85}

If no field matches well, respond with:
{"fieldPath": null, "confidence": 0}

Rules:
- confidence should be 0-100
- Only return the JSON, no other text
- Be conservative with confidence scores`;
}

async function queryGemini(config, prompt) {
  const model = config.model || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 100 }
    })
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return parseAIResponse(text);
}

async function queryOpenAI(config, prompt) {
  const model = config.model || 'gpt-4o-mini';
  const url = 'https://api.openai.com/v1/chat/completions';

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`
    },
    body: JSON.stringify({
      model: model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.1,
      max_tokens: 100
    })
  });

  if (!response.ok) {
    throw new Error(`OpenAI API error: ${response.status}`);
  }

  const data = await response.json();
  const text = data.choices?.[0]?.message?.content || '';
  return parseAIResponse(text);
}

function parseAIResponse(text) {
  try {
    // Extract JSON from response (handle markdown code blocks)
    const jsonMatch = text.match(/\{[\s\S]*?\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    return { fieldPath: null, confidence: 0 };
  } catch (e) {
    return { fieldPath: null, confidence: 0 };
  }
}

// ── Badge Updates ──
function updateBadge(data) {
  try {
    if (data.text) {
      chrome.action.setBadgeText({ text: data.text });
      chrome.action.setBadgeBackgroundColor({ color: data.color || '#7c3aed' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  } catch (e) {
    // Ignore badge errors
  }
}

// ── Deep Merge Utility ──
function deepMerge(target, source) {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key]) && target[key] && typeof target[key] === 'object') {
      result[key] = deepMerge(target[key], source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}
