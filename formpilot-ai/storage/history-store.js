/**
 * FormPilot AI — History Store
 * Stores lightweight form-fill history without sensitive data.
 */

const HistoryStore = {
  STORAGE_KEY: 'formpilot_history',
  MAX_ENTRIES: 100,

  /**
   * Get all history entries.
   * @returns {Promise<Object[]>}
   */
  async getAll() {
    const result = await chrome.storage.local.get(this.STORAGE_KEY);
    return result[this.STORAGE_KEY] || [];
  },

  /**
   * Add a new history entry.
   * @param {Object} entry
   * @param {string} entry.url - The form URL
   * @param {string} entry.title - Form title if detected
   * @param {string} entry.formType - 'google' or 'microsoft'
   * @param {number} entry.fieldsFilled - Number of fields filled
   * @param {number} entry.fieldsReview - Number of fields needing review
   * @param {number} entry.fieldsTotal - Total number of fields detected
   * @returns {Promise<void>}
   */
  async addEntry(entry) {
    const history = await this.getAll();

    history.unshift({
      id: 'hist_' + Date.now(),
      url: entry.url || '',
      title: entry.title || 'Untitled Form',
      formType: entry.formType || 'unknown',
      fieldsFilled: entry.fieldsFilled || 0,
      fieldsReview: entry.fieldsReview || 0,
      fieldsTotal: entry.fieldsTotal || 0,
      date: new Date().toISOString(),
      profileUsed: entry.profileUsed || 'Default'
    });

    // Trim to max entries
    if (history.length > this.MAX_ENTRIES) {
      history.length = this.MAX_ENTRIES;
    }

    await chrome.storage.local.set({ [this.STORAGE_KEY]: history });
  },

  /**
   * Clear all history.
   * @returns {Promise<void>}
   */
  async clearAll() {
    await chrome.storage.local.set({ [this.STORAGE_KEY]: [] });
  },

  /**
   * Delete a specific history entry.
   * @param {string} entryId
   * @returns {Promise<void>}
   */
  async deleteEntry(entryId) {
    let history = await this.getAll();
    history = history.filter(e => e.id !== entryId);
    await chrome.storage.local.set({ [this.STORAGE_KEY]: history });
  },

  /**
   * Get history stats.
   * @returns {Promise<Object>}
   */
  async getStats() {
    const history = await this.getAll();
    return {
      totalForms: history.length,
      totalFieldsFilled: history.reduce((sum, e) => sum + (e.fieldsFilled || 0), 0),
      googleForms: history.filter(e => e.formType === 'google').length,
      microsoftForms: history.filter(e => e.formType === 'microsoft').length,
    };
  }
};

if (typeof window !== 'undefined') {
  window.HistoryStore = HistoryStore;
}
