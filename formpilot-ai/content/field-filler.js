/**
 * FormPilot AI — Field Filler
 * Fills form fields with profile values, handling React-controlled inputs
 * and native form elements for both Google Forms and Microsoft Forms.
 */

const FormPilotFieldFiller = {
  /**
   * Fill a form field with a value.
   * @param {Object} field - The FormField object from FieldAnalyzer
   * @param {string} value - The value to fill
   * @param {string} formType - 'google' or 'microsoft'
   * @param {string} status - 'filled' or 'review'
   * @returns {boolean} Whether the fill was successful
   */
  fillField(field, value, formType, status = 'filled') {
    if (!field || !field.element || !value) return false;

    try {
      let success = false;

      switch (field.fieldType) {
        case 'short_answer':
        case 'text':
          success = this._fillTextInput(field.element, value);
          break;

        case 'paragraph':
        case 'long_answer':
          success = this._fillTextInput(field.element, value);
          break;

        case 'multiple_choice':
        case 'choice':
          success = this._fillChoice(field, value, formType);
          break;

        case 'checkbox':
          success = this._fillCheckbox(field, value, formType);
          break;

        case 'dropdown':
          success = this._fillDropdown(field, value, formType);
          break;

        case 'date':
          success = this._fillDateInput(field.element, value);
          break;

        case 'date_parts':
          success = this._fillDateParts(field, value);
          break;

        case 'rating':
          success = this._fillRating(field, value);
          break;

        default:
          success = this._fillTextInput(field.element, value);
      }

      // Visual feedback
      if (success) {
        this._highlightField(field.container || field.element, status);
      }

      return success;
    } catch (e) {
      console.warn('FormPilot: Failed to fill field:', e);
      return false;
    }
  },

  /**
   * Fill a text input or textarea (React-compatible).
   * Uses the native value setter to bypass React's controlled component wrapper,
   * then dispatches the proper event sequence.
   * @private
   */
  _fillTextInput(element, value) {
    if (!element) return false;

    // Sanitization for numeric fields
    let cleanValue = value;
    if (element.tagName === 'INPUT' && element.type === 'number') {
      // Extract only digits, decimal dots, and minuses
      cleanValue = value.replace(/[^\d.-]/g, '');
    }

    // Focus the element first
    element.focus();
    element.dispatchEvent(new Event('focus', { bubbles: true }));

    // Get the previous value (needed for React tracker reset)
    const oldValue = element.value;

    // Use native prototype setter to bypass React's controlled component wrapper.
    // This works for both React 16 and 17+.
    const isTextarea = element.tagName === 'TEXTAREA';
    const prototype = isTextarea ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;

    const nativeSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
    if (nativeSetter) {
      nativeSetter.call(element, cleanValue);
    } else {
      element.value = cleanValue;
    }

    // React 16+ value tracking bypass: reset the tracker so React detects a "change"
    const tracker = element._valueTracker;
    if (tracker) {
      tracker.setValue(oldValue);
    }

    // Dispatch InputEvent (React 17+ requires this for synthetic event handling)
    // Fall back to plain Event if InputEvent is not available
    try {
      element.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: cleanValue }));
    } catch (_) {
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }
    element.dispatchEvent(new Event('change', { bubbles: true }));

    // Keyboard events for extra compatibility (some forms listen for keydown)
    element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'a' }));
    element.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'a' }));

    // Blur to finalize
    element.dispatchEvent(new Event('blur', { bubbles: true }));

    return element.value === cleanValue || element.value !== '';
  },

  _fillChoice(field, value, formType) {
    if (!field.options || field.options.length === 0) return false;

    // Find the matching option (case-insensitive)
    const normalizedValue = value.toLowerCase().trim();
    const matchingOption = field.options.find(opt => {
      const normalizedLabel = opt.label.toLowerCase().trim();
      // Exact match
      if (normalizedLabel === normalizedValue) return true;
      // Option label is a substring of profile value (avoid 'male' matching 'female')
      if (normalizedValue.includes(normalizedLabel)) {
        if (normalizedLabel === 'male' && normalizedValue === 'female') return false;
        return true;
      }
      // Profile value is a substring of option label
      if (normalizedLabel.includes(normalizedValue)) return true;
      return false;
    });

    // Also check if field has a selectedOption from the mapper
    const optionToSelect = field.selectedOption || matchingOption;

    if (optionToSelect && optionToSelect.element) {
      const el = optionToSelect.element; // the choiceItem wrapper div or radio element
      const inputEl = optionToSelect.inputElement; // the actual input[type="radio"] if available

      if (formType === 'google') {
        // Google Forms uses div[role="radio"] — click to select
        el.click();
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        // Also try clicking the parent label
        const label = el.closest('label') || el.closest('[data-value]');
        if (label && label !== el) label.click();
      } else {
        // Microsoft Forms: click the wrapper div, then also click/check the input inside
        el.click();
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));

        // If we have a direct reference to the input element, use it
        const radioInput = inputEl || el.querySelector('input[type="radio"], input[type="checkbox"]');
        if (radioInput) {
          radioInput.focus();
          radioInput.click();
          radioInput.checked = true;
          radioInput.dispatchEvent(new Event('change', { bubbles: true }));
          radioInput.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }

        // Also try the label wrapper
        const wrapper =
          el.closest('[data-automation-id="choiceItem"]') ||
          el.closest('label');
        if (wrapper && wrapper !== el) {
          wrapper.click();
          wrapper.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }
      }
      return true;
    }

    return false;
  },

  /**
   * Fill a checkbox field.
   * @private
   */
  _fillCheckbox(field, value, formType) {
    if (!field.options || field.options.length === 0) return false;

    // Value could be a comma-separated list
    const valuesToCheck = value.split(',').map(v => v.toLowerCase().trim());
    let anyChecked = false;

    for (const option of field.options) {
      const optionLabel = option.label.toLowerCase().trim();
      const shouldCheck = valuesToCheck.some(v =>
        optionLabel === v || optionLabel.includes(v) || v.includes(optionLabel)
      );

      if (shouldCheck && option.element) {
        const el = option.element;
        const inputEl = option.inputElement; // direct reference to input[type="checkbox"] if available

        // Check the actual input
        const checkboxInput = inputEl || el.querySelector('input[type="checkbox"]');
        const isChecked =
          (checkboxInput && checkboxInput.checked) ||
          el.getAttribute('aria-checked') === 'true';

        if (!isChecked) {
          // Click the wrapper first
          el.click();
          el.dispatchEvent(new MouseEvent('click', { bubbles: true }));

          const wrapper =
            el.closest('[data-automation-id="choiceItem"]') || el.closest('label');
          if (wrapper && wrapper !== el) {
            wrapper.click();
            wrapper.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          }

          // Directly set the input if available
          if (checkboxInput) {
            checkboxInput.focus();
            checkboxInput.click();
            checkboxInput.checked = true;
            checkboxInput.dispatchEvent(new Event('change', { bubbles: true }));
          }
        }
        anyChecked = true;
      }
    }

    return anyChecked;
  },

  /**
   * Fill a dropdown/select field.
   * @private
   */
  _fillDropdown(field, value, formType) {
    const element = field.element;
    if (!element) return false;

    if (element.tagName === 'SELECT') {
      // Standard HTML select
      const normalizedValue = value.toLowerCase().trim();
      const options = Array.from(element.options);
      const match = options.find(opt =>
        opt.text.toLowerCase().trim() === normalizedValue ||
        opt.text.toLowerCase().trim().includes(normalizedValue)
      );

      if (match) {
        element.value = match.value;
        element.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
      return false;
    }

    if (formType === 'microsoft') {
      const normalizedValue = value.toLowerCase().trim();

      // Fluent UI combobox: the element might be a div[role="combobox"] or a button
      // Click to open the dropdown panel
      element.click();
      element.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      // If there's an inner button or trigger, click that too
      const trigger = element.querySelector('button, [role="combobox"], [aria-haspopup]');
      if (trigger) {
        trigger.click();
        trigger.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      }

      setTimeout(() => {
        // Fluent UI renders dropdown options in a portal appended to document.body
        // Try all common option selectors
        const optionSelectors = [
          '[data-automation-id="dropdownOption"]',
          '[role="option"]',
          '.ms-Dropdown-item',
          '.ms-Dropdown-option',
          '.ms-ComboBox-option',
          '[class*="dropdownOption"]',
          '[class*="listOption"]',
        ];
        const allOptions = document.querySelectorAll(optionSelectors.join(', '));
        for (const option of allOptions) {
          const optionText = option.textContent.toLowerCase().trim();
          if (optionText === normalizedValue || optionText.includes(normalizedValue)) {
            option.click();
            option.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            break;
          }
        }
      }, 300); // slightly longer delay for portal to render
      return true;
    }

    if (element.getAttribute('role') === 'listbox') {
      // Custom dropdown (Google Forms style)
      // Open the dropdown first
      element.click();

      // Wait a tick for the dropdown to open
      setTimeout(() => {
        const normalizedValue = value.toLowerCase().trim();
        const options = element.querySelectorAll('[role="option"]');
        for (const option of options) {
          if (option.textContent.toLowerCase().trim().includes(normalizedValue)) {
            option.click();
            break;
          }
        }
      }, 100);
      return true;
    }

    return false;
  },

  /**
   * Fill a date input field.
   * @private
   */
  _fillDateInput(element, value) {
    if (!element) return false;

    // Try to parse the date value
    let dateStr = value;

    // If the value is in DD/MM/YYYY or DD-MM-YYYY format, convert to YYYY-MM-DD
    const dmyMatch = value.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmyMatch) {
      dateStr = `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    }

    return this._fillTextInput(element, dateStr);
  },

  /**
   * Fill separate day/month/year date fields (Google Forms date picker).
   * @private
   */
  _fillDateParts(field, value) {
    if (!field.parts) return false;

    // Parse the date
    let day, month, year;
    const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dmyMatch = value.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);

    if (isoMatch) {
      year = isoMatch[1];
      month = isoMatch[2];
      day = isoMatch[3];
    } else if (dmyMatch) {
      day = dmyMatch[1];
      month = dmyMatch[2];
      year = dmyMatch[3];
    } else {
      return false;
    }

    let success = true;
    if (field.parts.day) success = this._fillTextInput(field.parts.day, day) && success;
    if (field.parts.month) success = this._fillTextInput(field.parts.month, month) && success;
    if (field.parts.year) success = this._fillTextInput(field.parts.year, year) && success;

    return success;
  },

  /**
   * Fill a rating field (star buttons) for Microsoft Forms.
   * @private
   */
  _fillRating(field, value) {
    const container = field.element;
    if (!container) return false;

    // Parse the value as a number
    let num = parseInt(value, 10);
    if (isNaN(num)) {
      // Try mapping written numbers
      const words = { 'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5, 'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10 };
      num = words[value.toLowerCase().trim()] || 0;
    }

    if (num <= 0) return false;

    // Find rating items (buttons, stars)
    const items = container.querySelectorAll('button, [role="radio"], [role="button"], [class*="Rating-button"], [class*="star"]');
    if (items.length > 0 && num <= items.length) {
      const targetItem = items[num - 1];
      targetItem.click();
      targetItem.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      return true;
    }

    return false;
  },

  /**
   * Add visual highlight to a filled field.
   * @private
   */
  _highlightField(element, status) {
    if (!element) return;

    // Create or update the indicator
    const indicatorClass = 'formpilot-indicator';
    let indicator = element.querySelector(`.${indicatorClass}`);

    if (!indicator) {
      indicator = document.createElement('div');
      indicator.className = indicatorClass;
      element.style.position = element.style.position || 'relative';

      // Only append if the element can contain children
      try {
        element.appendChild(indicator);
      } catch (e) {
        // For input elements, add to parent
        if (element.parentElement) {
          element.parentElement.style.position = element.parentElement.style.position || 'relative';
          element.parentElement.appendChild(indicator);
        }
      }
    }

    if (status === 'filled') {
      indicator.textContent = '✓ FormPilot';
      indicator.style.cssText = `
        position: absolute; top: -8px; right: -8px; z-index: 10000;
        background: #10b981; color: #fff; font-size: 10px; font-weight: 600;
        padding: 2px 8px; border-radius: 10px; font-family: Inter, sans-serif;
        box-shadow: 0 2px 6px rgba(16,185,129,0.3);
        animation: formpilotFadeIn 0.4s ease;
        pointer-events: none;
      `;

      // Also briefly highlight the container
      const originalBg = element.style.backgroundColor;
      element.style.transition = 'background-color 0.5s ease';
      element.style.backgroundColor = 'rgba(16, 185, 129, 0.05)';
      setTimeout(() => {
        element.style.backgroundColor = originalBg || '';
      }, 2000);

    } else if (status === 'review') {
      indicator.textContent = '⚠ Review';
      indicator.style.cssText = `
        position: absolute; top: -8px; right: -8px; z-index: 10000;
        background: #f59e0b; color: #fff; font-size: 10px; font-weight: 600;
        padding: 2px 8px; border-radius: 10px; font-family: Inter, sans-serif;
        box-shadow: 0 2px 6px rgba(245,158,11,0.3);
        animation: formpilotFadeIn 0.4s ease;
        pointer-events: none;
      `;

      element.style.transition = 'background-color 0.5s ease';
      element.style.backgroundColor = 'rgba(245, 158, 11, 0.05)';
      setTimeout(() => {
        element.style.backgroundColor = '';
      }, 2000);
    }

    // Auto-remove indicator after 8 seconds
    setTimeout(() => {
      if (indicator.parentElement) {
        indicator.style.opacity = '0';
        indicator.style.transition = 'opacity 0.5s ease';
        setTimeout(() => indicator.remove(), 500);
      }
    }, 8000);
  },

  /**
   * Clear all FormPilot indicators from the page.
   */
  clearAllIndicators() {
    document.querySelectorAll('.formpilot-indicator').forEach(el => el.remove());
  }
};

if (typeof window !== 'undefined') {
  window.FormPilotFieldFiller = FormPilotFieldFiller;
}
