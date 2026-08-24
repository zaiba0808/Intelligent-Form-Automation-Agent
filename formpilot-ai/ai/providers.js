/**
 * FormPilot AI — AI Providers (content script side)
 * Handles communication with the service worker for AI queries.
 * Content scripts can't make cross-origin requests directly.
 */

const FormPilotProviders = {
  /**
   * Query the AI provider through the service worker.
   * Only called when deterministic matching fails or has low confidence.
   * @param {string} question - The form question text
   * @param {Array} fieldOptions - Available profile fields (paths + labels only, no values)
   * @returns {Promise<{fieldPath: string|null, confidence: number}>}
   */
  async query(question, fieldOptions) {
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'aiQuery',
        data: {
          question: question,
          fieldOptions: fieldOptions
        }
      });

      if (response && response.success && response.result) {
        return {
          fieldPath: response.result.fieldPath || null,
          confidence: response.result.confidence || 0
        };
      }

      return { fieldPath: null, confidence: 0 };
    } catch (e) {
      console.warn('FormPilot: AI query failed:', e.message);
      return { fieldPath: null, confidence: 0 };
    }
  },

  /**
   * Check if an AI provider is configured.
   * @returns {Promise<boolean>}
   */
  async isConfigured() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'getSettings' });
      if (response && response.success) {
        const ai = response.settings.ai;
        return ai && ai.provider !== 'none' && ai.apiKey;
      }
      return false;
    } catch (e) {
      return false;
    }
  }
};

if (typeof window !== 'undefined') {
  window.FormPilotProviders = FormPilotProviders;
}
