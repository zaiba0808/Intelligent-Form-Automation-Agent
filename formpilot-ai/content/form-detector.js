/**
 * FormPilot AI — Form Detector
 * Detects whether the current page is a Google Form or Microsoft Form.
 * Uses URL patterns and DOM markers for robust detection.
 */

const FormPilotFormDetector = {
  /**
   * Detect the form type on the current page.
   * @returns {'google' | 'microsoft' | 'unknown'}
   */
  detect() {
    if (this.isGoogleForm()) return 'google';
    if (this.isMicrosoftForm()) return 'microsoft';
    return 'unknown';
  },

  /**
   * Check if the current page is a Google Form.
   * @returns {boolean}
   */
  isGoogleForm() {
    const url = window.location.href;

    // URL-based detection
    if (url.includes('docs.google.com/forms')) return true;

    // DOM-based detection (backup)
    // Google Forms uses specific form structure and ARIA roles
    const formBody = document.querySelector('[role="list"]');
    const formHeader = document.querySelector('[role="heading"]');
    const hasGoogleFormMeta = document.querySelector('meta[name="google"]') ||
                              document.querySelector('form[action*="google.com/forms"]');

    return !!(formBody && formHeader) || !!hasGoogleFormMeta;
  },

  /**
   * Check if the current page is a Microsoft Form.
   * @returns {boolean}
   */
  isMicrosoftForm() {
    const url = window.location.href;

    // URL-based detection
    if (url.includes('forms.office.com')) return true;
    if (url.includes('forms.microsoft.com')) return true;
    if (url.includes('forms.cloud.microsoft')) return true;

    // DOM-based detection (backup)
    const hasQuestionItem = document.querySelector('[data-automation-id="questionItem"]');
    const hasDataAutomation = document.querySelector('[data-automation-id="questionTitle"]');
    const hasFormContainer = document.querySelector('.office-form-question-content') ||
                             document.querySelector('[class*="FormQuestion"]');

    return !!(hasQuestionItem || hasDataAutomation || hasFormContainer);
  },

  /**
   * Get the form title if available.
   * @param {string} formType
   * @returns {string}
   */
  getFormTitle(formType) {
    try {
      if (formType === 'google') {
        // Google Forms title is typically in a specific heading
        const titleEl = document.querySelector('[role="heading"][aria-level="1"]') ||
                       document.querySelector('.freebirdFormviewerViewHeaderTitle') ||
                       document.querySelector('[data-item-id] [role="heading"]');
        if (titleEl) return titleEl.textContent.trim();

        // Fallback to document title
        const docTitle = document.title;
        if (docTitle && docTitle !== 'Google Forms') {
          return docTitle.replace(' - Google Forms', '').trim();
        }
      }

      if (formType === 'microsoft') {
        const titleEl = document.querySelector('[data-automation-id="formTitle"]') ||
                       document.querySelector('.office-form-title') ||
                       document.querySelector('h1');
        if (titleEl) return titleEl.textContent.trim();

        const docTitle = document.title;
        if (docTitle) {
          return docTitle.replace(' | Microsoft Forms', '').trim();
        }
      }

      return document.title || 'Untitled Form';
    } catch (e) {
      return 'Untitled Form';
    }
  }
};

if (typeof window !== 'undefined') {
  window.FormPilotFormDetector = FormPilotFormDetector;
}
