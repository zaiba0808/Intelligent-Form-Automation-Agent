/**
 * FormPilot AI — Settings Store
 * Manages extension settings with sensible defaults.
 */

const SettingsStore = {
  STORAGE_KEY: 'formpilot_settings',

  DEFAULTS: {
    general: {
      autoDetect: true,
      autoFill: false,
      confirmationLevel: 'balanced', // 'strict', 'balanced', 'relaxed'
    },
    ai: {
      provider: 'none', // 'none', 'gemini', 'openai'
      apiKey: '',
      model: '',
      confidenceAutoFill: 95,    // Auto-fill threshold
      confidenceReview: 80,       // Review threshold
      confidenceAsk: 0,           // Below this, always ask (0 = ask for everything below review)
    },
    privacy: {
      localStorageOnly: true,
      saveHistory: true,
      autoSaveNewInfo: false,
      sensitiveFieldProtection: true,
      requireReviewBeforeFill: true,
    },
    appearance: {
      theme: 'system', // 'light', 'dark', 'system'
    }
  },

  /**
   * Get all settings, merged with defaults.
   * @returns {Promise<Object>}
   */
  async getAll() {
    const result = await chrome.storage.local.get(this.STORAGE_KEY);
    const stored = result[this.STORAGE_KEY] || {};
    return this._deepMerge(this.DEFAULTS, stored);
  },

  /**
   * Get a specific setting by path.
   * @param {string} path - Dot-notation path like "ai.provider"
   * @returns {Promise<*>}
   */
  async get(path) {
    const settings = await this.getAll();
    const parts = path.split('.');
    let current = settings;
    for (const part of parts) {
      if (current && typeof current === 'object' && part in current) {
        current = current[part];
      } else {
        return undefined;
      }
    }
    return current;
  },

  /**
   * Update settings (partial update).
   * @param {Object} updates - Partial settings object
   * @returns {Promise<void>}
   */
  async update(updates) {
    const current = await this.getAll();
    const merged = this._deepMerge(current, updates);
    await chrome.storage.local.set({ [this.STORAGE_KEY]: merged });
  },

  /**
   * Reset all settings to defaults.
   * @returns {Promise<void>}
   */
  async reset() {
    await chrome.storage.local.set({ [this.STORAGE_KEY]: this.DEFAULTS });
  },

  /**
   * Deep merge two objects.
   * @private
   */
  _deepMerge(target, source) {
    const result = { ...target };
    for (const key of Object.keys(source)) {
      if (
        source[key] &&
        typeof source[key] === 'object' &&
        !Array.isArray(source[key]) &&
        target[key] &&
        typeof target[key] === 'object'
      ) {
        result[key] = this._deepMerge(target[key], source[key]);
      } else {
        result[key] = source[key];
      }
    }
    return result;
  }
};

if (typeof window !== 'undefined') {
  window.SettingsStore = SettingsStore;
}
