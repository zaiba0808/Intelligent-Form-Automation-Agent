/**
 * FormPilot AI — Field Analyzer
 * Extracts form fields and their question text from Google Forms and Microsoft Forms.
 * Uses semantic detection: ARIA attributes, labels, DOM relationships, and data attributes.
 */

const FormPilotFieldAnalyzer = {
  /**
   * Extract all form fields from the current page.
   * @param {string} formType - 'google' or 'microsoft'
   * @returns {Array<Object>} Array of FormField objects
   */
  extractFields(formType) {
    if (formType === 'google') return this._extractGoogleFormFields();
    if (formType === 'microsoft') return this._extractMicrosoftFormFields();
    return [];
  },

  // ══════════════════════════════════════════════════
  //   GOOGLE FORMS
  // ══════════════════════════════════════════════════

  _extractGoogleFormFields() {
    const fields = [];

    // Google Forms wraps each question in a [role="listitem"] or similar container
    // Strategy 1: Find question containers via role="listitem"
    const listItems = document.querySelectorAll('[role="listitem"]');

    if (listItems.length > 0) {
      listItems.forEach((item, index) => {
        const field = this._parseGoogleQuestion(item, index);
        if (field) fields.push(field);
      });
    }

    // Strategy 2: Fallback — find all data-params items (Google's internal data attribute)
    if (fields.length === 0) {
      const paramItems = document.querySelectorAll('[data-params]');
      paramItems.forEach((item, index) => {
        const container = item.closest('[role="listitem"]') || item.parentElement;
        const field = this._parseGoogleQuestion(container, index);
        if (field) fields.push(field);
      });
    }

    // Strategy 3: Deep fallback — find inputs/textareas directly
    if (fields.length === 0) {
      const inputs = document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]), textarea');
      inputs.forEach((input, index) => {
        if (input.offsetParent === null) return; // hidden

        const questionText = this._findGoogleQuestionText(input);
        if (questionText) {
          fields.push({
            id: `google_field_${index}`,
            questionText: questionText,
            fieldType: input.tagName === 'TEXTAREA' ? 'paragraph' : 'short_answer',
            inputType: input.type || 'text',
            element: input,
            container: input.closest('[role="listitem"]') || input.parentElement,
            options: [],
            required: this._isRequired(input),
            description: ''
          });
        }
      });
    }

    return fields;
  },

  _parseGoogleQuestion(container, index) {
    if (!container) return null;

    // Find the question text
    // Google Forms typically uses [role="heading"] or specific class structure
    const questionEl =
      container.querySelector('[role="heading"]') ||
      container.querySelector('[data-initial-value]')?.closest('[role="listitem"]')?.querySelector('[role="heading"]') ||
      container.querySelector('span[class]');

    let questionText = '';
    if (questionEl) {
      // Get text, but exclude any "Required" indicator text
      questionText = questionEl.textContent.trim();
      // Clean up common suffixes
      questionText = questionText.replace(/\s*\*\s*$/, '').trim();
    }

    // If still no question text, look for aria-label on inputs
    if (!questionText) {
      const input = container.querySelector('input, textarea, [role="listbox"], [role="radiogroup"], [role="group"]');
      if (input) {
        questionText = input.getAttribute('aria-label') || '';
      }
    }

    if (!questionText) return null;

    // Determine field type and find the input element
    const fieldInfo = this._identifyGoogleFieldType(container);
    if (!fieldInfo) return null;

    // Get description (subtitle text under the question)
    const descEl = container.querySelector('[role="heading"] + div') ||
                   container.querySelector('.freebirdFormviewerComponentsQuestionBaseSubtitle');
    const description = descEl ? descEl.textContent.trim() : '';

    return {
      id: `google_field_${index}`,
      questionText: questionText,
      fieldType: fieldInfo.type,
      inputType: fieldInfo.inputType || 'text',
      element: fieldInfo.element,
      container: container,
      options: fieldInfo.options || [],
      required: this._isGoogleRequired(container),
      description: description
    };
  },

  _identifyGoogleFieldType(container) {
    // 1. Paragraph — textarea
    const textarea = container.querySelector('textarea');
    if (textarea) {
      return { type: 'paragraph', element: textarea, inputType: 'text' };
    }

    // 2. Multiple choice — radio buttons
    const radios = container.querySelectorAll('[role="radio"]');
    if (radios.length > 0) {
      const options = [];
      radios.forEach(radio => {
        const label = radio.getAttribute('aria-label') || radio.textContent.trim();
        if (label) options.push({ label, element: radio });
      });
      const radioGroup = container.querySelector('[role="radiogroup"]') || container;
      return { type: 'multiple_choice', element: radioGroup, options };
    }

    // 3. Checkboxes
    const checkboxes = container.querySelectorAll('[role="checkbox"]');
    if (checkboxes.length > 0) {
      const options = [];
      checkboxes.forEach(cb => {
        const label = cb.getAttribute('aria-label') || cb.textContent.trim();
        if (label) options.push({ label, element: cb });
      });
      const groupEl = container.querySelector('[role="group"]') || container;
      return { type: 'checkbox', element: groupEl, options };
    }

    // 4. Dropdown — listbox
    const listbox = container.querySelector('[role="listbox"]');
    if (listbox) {
      const options = [];
      listbox.querySelectorAll('[role="option"]').forEach(opt => {
        const label = opt.textContent.trim();
        if (label && label !== 'Choose') options.push({ label, element: opt });
      });
      return { type: 'dropdown', element: listbox, options };
    }

    // 5. Date with separate fields (Google's default date picker)
    const datePartInputs = Array.from(container.querySelectorAll('input')).filter(input => {
      const ariaLabel = (input.getAttribute('aria-label') || '').toLowerCase();
      const maxLen = input.getAttribute('maxlength');
      return ariaLabel.includes('day') || ariaLabel.includes('month') || ariaLabel.includes('year') ||
             maxLen === '2' || maxLen === '4';
    });
    if (datePartInputs.length > 0) {
      const parts = { day: null, month: null, year: null };
      datePartInputs.forEach(input => {
        const ariaLabel = (input.getAttribute('aria-label') || '').toLowerCase();
        const maxLen = input.getAttribute('maxlength');
        if (ariaLabel.includes('day') || maxLen === '2') {
          if (!parts.day) parts.day = input;
          else parts.month = input;
        } else if (ariaLabel.includes('month')) {
          parts.month = input;
        } else if (ariaLabel.includes('year') || maxLen === '4') {
          parts.year = input;
        }
      });
      return { type: 'date_parts', element: container, inputType: 'date', parts };
    }

    // 6. Date input — native date fields
    const dateInput = container.querySelector('input[type="date"]');
    if (dateInput) {
      return { type: 'date', element: dateInput, inputType: 'date' };
    }

    // 7. Time input
    const timeInputs = Array.from(container.querySelectorAll('input')).filter(input => {
      const ariaLabel = (input.getAttribute('aria-label') || '').toLowerCase();
      return ariaLabel.includes('hour') || ariaLabel.includes('minute');
    });
    if (timeInputs.length > 0) {
      return { type: 'time', element: container, inputType: 'time' };
    }

    // 8. Short answer — single-line text input
    const textInput = container.querySelector('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"])');
    if (textInput) {
      return { type: 'short_answer', element: textInput, inputType: textInput.type || 'text' };
    }

    return null;
  },

  _findGoogleQuestionText(input) {
    // Try aria-label
    const ariaLabel = input.getAttribute('aria-label');
    if (ariaLabel) return ariaLabel;

    // Try associated label
    const id = input.id;
    if (id) {
      const label = document.querySelector(`label[for="${id}"]`);
      if (label) return label.textContent.trim();
    }

    // Walk up the DOM to find question heading
    let parent = input.parentElement;
    for (let i = 0; i < 10 && parent; i++) {
      const heading = parent.querySelector('[role="heading"]');
      if (heading) return heading.textContent.trim().replace(/\s*\*\s*$/, '');
      parent = parent.parentElement;
    }

    // Try placeholder
    if (input.placeholder) return input.placeholder;

    return null;
  },

  _isGoogleRequired(container) {
    // Check for required indicator (asterisk or aria-required)
    const hasAsterisk = container.querySelector('[aria-label="Required question"]') ||
                       container.textContent.includes('*');
    const hasAriaRequired = container.querySelector('[aria-required="true"]') ||
                           container.querySelector('[required]');
    return !!(hasAsterisk || hasAriaRequired);
  },

  // ══════════════════════════════════════════════════
  //   MICROSOFT FORMS
  // ══════════════════════════════════════════════════

  _extractMicrosoftFormFields() {
    const fields = [];

    // Strategy 1: Use data-automation-id="questionItem" — the primary wrapper for each question
    // This is the most stable selector across all Microsoft Forms question types.
    const questionItems = document.querySelectorAll('[data-automation-id="questionItem"]');

    if (questionItems.length > 0) {
      questionItems.forEach((item, index) => {
        const field = this._parseMicrosoftQuestionItem(item, index);
        if (field) fields.push(field);
      });
    }

    // Strategy 2: Fallback — use data-automation-id="questionTitle" (older MS Forms versions)
    if (fields.length === 0) {
      const questionTitles = document.querySelectorAll('[data-automation-id="questionTitle"]');
      questionTitles.forEach((titleEl, index) => {
        const field = this._parseMicrosoftQuestion(titleEl, index);
        if (field) fields.push(field);
      });
    }

    // Strategy 3: Fallback — look for question containers by class name patterns
    if (fields.length === 0) {
      const questionContainers = document.querySelectorAll(
        '[class*="QuestionCard"], [class*="question-content"], [class*="question-container"]'
      );
      questionContainers.forEach((container, index) => {
        const titleEl = container.querySelector('span, label, [class*="title"]');
        if (titleEl) {
          const field = this._parseMicrosoftQuestionFromContainer(container, titleEl, index);
          if (field) fields.push(field);
        }
      });
    }

    // Strategy 4: Deep fallback — find all visible inputs
    if (fields.length === 0) {
      const inputs = document.querySelectorAll(
        'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]), textarea'
      );
      inputs.forEach((input, index) => {
        if (input.offsetParent === null) return;
        const questionText = this._findMicrosoftQuestionText(input);
        if (questionText) {
          fields.push({
            id: `ms_field_${index}`,
            questionText: questionText,
            fieldType: input.tagName === 'TEXTAREA' ? 'long_answer' : 'text',
            inputType: input.type || 'text',
            element: input,
            container: input.closest('[class*="question"]') || input.parentElement,
            options: [],
            required: input.required || input.getAttribute('aria-required') === 'true',
            description: ''
          });
        }
      });
    }

    return fields;
  },

  /**
   * Parse a Microsoft Forms question from a [data-automation-id="questionItem"] element.
   * This is the primary strategy for current Microsoft Forms.
   * @private
   */
  _parseMicrosoftQuestionItem(item, index) {
    // Extract question text — MS Forms nests text in a span inside the title region.
    // Try multiple selectors in order of specificity.
    const questionText = this._extractMicrosoftQuestionTitle(item);
    if (!questionText) return null;

    const fieldInfo = this._identifyMicrosoftFieldType(item);
    if (!fieldInfo) return null;

    // Get description / subtitle
    const descEl = item.querySelector(
      '[data-automation-id="questionSubTitle"], [class*="subtitle"], [class*="description"]'
    );
    const description = descEl ? descEl.textContent.trim() : '';

    return {
      id: `ms_field_${index}`,
      questionText,
      fieldType: fieldInfo.type,
      inputType: fieldInfo.inputType || 'text',
      element: fieldInfo.element,
      container: item,
      options: fieldInfo.options || [],
      required: this._isMicrosoftRequired(item),
      description
    };
  },

  /**
   * Extract the question title text from a MS Forms question container.
   * Tries multiple selectors to handle DOM variations across form types.
   * @private
   */
  _extractMicrosoftQuestionTitle(container) {
    // Most common: data-automation-id="questionTitle"
    const titleEl = container.querySelector('[data-automation-id="questionTitle"]');
    if (titleEl) {
      return titleEl.textContent
        .replace(/\s*\*\s*$/, '') // remove required asterisk
        .trim();
    }

    // Fluent UI label pattern: first visible text in a span with class containing 'title'
    const titleSpan = container.querySelector(
      'span[class*="title"], span[class*="Title"], div[class*="title"], div[class*="Title"]'
    );
    if (titleSpan && titleSpan.textContent.trim()) {
      return titleSpan.textContent.replace(/\s*\*\s*$/, '').trim();
    }

    // Role="heading" fallback
    const heading = container.querySelector('[role="heading"]');
    if (heading && heading.textContent.trim()) {
      return heading.textContent.replace(/\s*\*\s*$/, '').trim();
    }

    // aria-label on the container itself
    const ariaLabel = container.getAttribute('aria-label');
    if (ariaLabel) return ariaLabel.trim();

    // First visible span with substantial text
    const spans = container.querySelectorAll('span');
    for (const span of spans) {
      const text = span.textContent.trim();
      if (text.length > 3 && span.offsetParent !== null) {
        return text.replace(/\s*\*\s*$/, '').trim();
      }
    }

    return null;
  },

  _parseMicrosoftQuestion(titleEl, index) {
    const questionText = this._extractMicrosoftQuestionTitle(titleEl);
    if (!questionText) return null;

    // Find the question container (parent that holds both title and input)
    const container =
      titleEl.closest('[data-automation-id="questionItem"]') ||
      titleEl.closest('[class*="question"]') ||
      titleEl.closest('[data-automation-id]')?.parentElement?.parentElement ||
      titleEl.parentElement?.parentElement;

    if (!container) return null;

    const fieldInfo = this._identifyMicrosoftFieldType(container);
    if (!fieldInfo) return null;

    // Get description
    const descEl = container.querySelector('[data-automation-id="questionSubTitle"]');
    const description = descEl ? descEl.textContent.trim() : '';

    return {
      id: `ms_field_${index}`,
      questionText,
      fieldType: fieldInfo.type,
      inputType: fieldInfo.inputType || 'text',
      element: fieldInfo.element,
      container,
      options: fieldInfo.options || [],
      required: this._isMicrosoftRequired(container),
      description
    };
  },

  _parseMicrosoftQuestionFromContainer(container, titleEl, index) {
    const questionText = titleEl.textContent.trim();
    if (!questionText) return null;

    const fieldInfo = this._identifyMicrosoftFieldType(container);
    if (!fieldInfo) return null;

    return {
      id: `ms_field_${index}`,
      questionText: questionText,
      fieldType: fieldInfo.type,
      inputType: fieldInfo.inputType || 'text',
      element: fieldInfo.element,
      container: container,
      options: fieldInfo.options || [],
      required: this._isMicrosoftRequired(container),
      description: ''
    };
  },

  _identifyMicrosoftFieldType(container) {
    // 1. Choice (radio/checkbox) — check BEFORE text inputs to avoid grabbing hidden radio inputs
    const choiceContainer =
      container.querySelector('[data-automation-id="choiceGroup"]') ||
      container.querySelector('[role="radiogroup"]') ||
      container.querySelector('[role="group"]');
    if (choiceContainer) {
      const options = [];
      // choiceItem wraps each choice; the input inside is the radio/checkbox
      const choiceItems = choiceContainer.querySelectorAll('[data-automation-id="choiceItem"]');
      if (choiceItems.length > 0) {
        choiceItems.forEach(item => {
          // The visible label text is in a span/div sibling to the input
          const labelEl = item.querySelector('span, div:not([class*="hidden"])') ||
                         item.querySelector('label');
          const inputEl = item.querySelector('input[type="radio"], input[type="checkbox"]');
          const labelText = labelEl
            ? labelEl.textContent.trim()
            : (inputEl?.getAttribute('aria-label') || inputEl?.value || '');
          if (labelText) {
            options.push({ label: labelText, element: item, inputElement: inputEl });
          }
        });
        // Determine if radio or checkbox based on input type
        const firstInput = choiceContainer.querySelector('input');
        const isCheckbox = firstInput && firstInput.type === 'checkbox';
        return { type: isCheckbox ? 'checkbox' : 'choice', element: choiceContainer, options };
      }

      // Fallback: role="radio" or direct radio inputs
      const radioItems = choiceContainer.querySelectorAll('[role="radio"], input[type="radio"]');
      if (radioItems.length > 0) {
        const options = [];
        radioItems.forEach(item => {
          const label = item.getAttribute('aria-label') || item.textContent.trim() ||
                       item.closest('label')?.textContent.trim();
          if (label) options.push({ label, element: item });
        });
        return { type: 'choice', element: choiceContainer, options };
      }
    }

    // 2. Long answer — textarea (before text input to avoid fallthrough)
    const textarea =
      container.querySelector('[data-automation-id="textAreaInput"]') ||
      container.querySelector('textarea');
    if (textarea) {
      return { type: 'long_answer', element: textarea, inputType: 'text' };
    }

    // 3. Text input (short answer)
    const textInput =
      container.querySelector('[data-automation-id="textInput"]') ||
      container.querySelector(
        'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="date"]):not([type="file"])'
      );
    if (textInput) {
      return { type: 'text', element: textInput, inputType: textInput.type || 'text' };
    }

    // 4. Date picker
    const dateInput =
      container.querySelector('[data-automation-id="datePicker"]') ||
      container.querySelector('input[type="date"]');
    if (dateInput) {
      return { type: 'date', element: dateInput, inputType: 'date' };
    }

    // 5. Dropdown (Fluent UI combobox or native select)
    const dropdown =
      container.querySelector('[data-automation-id="dropdownSelect"]') ||
      container.querySelector('[role="combobox"]') ||
      container.querySelector('select') ||
      container.querySelector('[role="listbox"]');
    if (dropdown) {
      const options = [];
      const optionItems = dropdown.querySelectorAll('option, [role="option"]');
      optionItems.forEach(opt => {
        const label = opt.textContent.trim();
        if (label && label !== '--') options.push({ label, element: opt });
      });
      return { type: 'dropdown', element: dropdown, options };
    }

    // 6. Rating
    const rating =
      container.querySelector('[data-automation-id="ratingGroup"]') ||
      container.querySelector('[role="slider"]');
    if (rating) {
      return { type: 'rating', element: rating, inputType: 'number' };
    }

    // 7. Fallback — any visible input
    const anyInput = container.querySelector('input:not([type="hidden"]):not([type="submit"])');
    if (anyInput && anyInput.offsetParent !== null) {
      return { type: 'text', element: anyInput, inputType: anyInput.type || 'text' };
    }

    return null;
  },

  _findMicrosoftQuestionText(input) {
    const ariaLabel = input.getAttribute('aria-label');
    if (ariaLabel) return ariaLabel;

    const placeholder = input.placeholder;
    if (placeholder && placeholder !== 'Enter your answer') return placeholder;

    let parent = input.parentElement;
    for (let i = 0; i < 10 && parent; i++) {
      const title = parent.querySelector('[data-automation-id="questionTitle"]');
      if (title) return title.textContent.trim();
      const span = parent.querySelector('span[class*="title"], label');
      if (span) return span.textContent.trim();
      parent = parent.parentElement;
    }

    return null;
  },

  _isMicrosoftRequired(container) {
    return container.querySelector('[data-automation-id="requiredStar"]') !== null ||
           container.querySelector('[aria-required="true"]') !== null ||
           container.textContent.includes('*');
  },

  // ══════════════════════════════════════════════════
  //   SHARED UTILITIES
  // ══════════════════════════════════════════════════

  _isRequired(input) {
    return input.required || input.getAttribute('aria-required') === 'true';
  }
};

if (typeof window !== 'undefined') {
  window.FormPilotFieldAnalyzer = FormPilotFieldAnalyzer;
}
