/**
 * FormPilot AI — Question Mapper
 * Maps extracted form questions to profile fields using the AI engine.
 * Acts as the bridge between field-analyzer and agent.
 */

const FormPilotQuestionMapper = {
  /**
   * Map all extracted fields to profile fields.
   * @param {Array} fields - Extracted form fields from FieldAnalyzer
   * @param {Object} profileData - User's profile data
   * @param {Object} settings - Extension settings
   * @returns {Promise<Array>} Mapped results with confidence scores
   */
  async mapAll(fields, profileData, settings) {
    const results = [];

    for (const field of fields) {
      const mapping = await this.mapSingle(field, profileData, settings);
      results.push(mapping);
    }

    return results;
  },

  /**
   * Map a single form field to a profile field.
   * @param {Object} field - A FormField object
   * @param {Object} profileData - User's profile data
   * @param {Object} settings - Extension settings
   * @returns {Promise<Object>} Mapping result
   */
  async mapSingle(field, profileData, settings) {
    const question = field.questionText || '';

    // Step 1: Check for sensitive content
    if (FormPilotMatcher.isSensitive(question)) {
      return {
        field: field,
        profilePath: null,
        confidence: 0,
        action: 'sensitive',
        value: null,
        matchType: 'sensitive'
      };
    }

    // Step 2: Deterministic match
    const match = FormPilotMatcher.match(question);

    // Step 3: If we have a match, get the profile value
    if (match.field && match.confidence > 0) {
      const value = this._getValueByPath(profileData, match.field);

      // Adjust confidence based on whether we actually have the value
      let adjustedConfidence = match.confidence;
      if (!value || value.trim() === '') {
        adjustedConfidence = 0; // Can't fill if we don't have the data
      }

      // For choice/radio/checkbox/dropdown fields, try to match options
      if (field.fieldType === 'multiple_choice' || field.fieldType === 'choice' || field.fieldType === 'dropdown') {
        return this._handleChoiceField(field, profileData, match, adjustedConfidence, settings);
      }

      const thresholds = {
        AUTO_FILL: settings?.ai?.confidenceAutoFill || 95,
        REVIEW: settings?.ai?.confidenceReview || 80,
      };
      const action = FormPilotConfidence.classify(adjustedConfidence, thresholds);

      return {
        field: field,
        profilePath: match.field,
        confidence: adjustedConfidence,
        action: action,
        value: value,
        matchType: match.matchType
      };
    }

    // Step 4: No deterministic match — try AI if available
    const thresholds = {
      AUTO_FILL: settings?.ai?.confidenceAutoFill || 95,
      REVIEW: settings?.ai?.confidenceReview || 80,
    };

    return {
      field: field,
      profilePath: null,
      confidence: 0,
      action: 'skip',
      value: null,
      matchType: 'none'
    };
  },

  /**
   * Handle multiple-choice / radio button fields.
   * @private
   */
  _handleChoiceField(field, profileData, match, baseConfidence, settings) {
    const value = this._getValueByPath(profileData, match.field);
    if (!value) {
      return {
        field: field,
        profilePath: match.field,
        confidence: 0,
        action: 'skip',
        value: null,
        matchType: match.matchType
      };
    }

    // If options is empty (like dynamic dropdowns in Microsoft Forms), we can't match options in advance.
    // However, we still want to map it so it can be filled dynamically at fill-time.
    if (!field.options || field.options.length === 0) {
      const thresholds = {
        AUTO_FILL: settings?.ai?.confidenceAutoFill || 95,
        REVIEW: settings?.ai?.confidenceReview || 80,
      };
      const action = FormPilotConfidence.classify(baseConfidence, thresholds);
      return {
        field: field,
        profilePath: match.field,
        confidence: baseConfidence,
        action: action,
        value: value,
        matchType: match.matchType
      };
    }

    // Try to find the option that matches the profile value
    const normalizedValue = value.toLowerCase().trim();

    let bestOption = null;
    let bestScore = 0;

    for (const option of field.options) {
      const normalizedOption = option.label.toLowerCase().trim();

      // Exact match
      if (normalizedOption === normalizedValue) {
        bestOption = option;
        bestScore = 100;
        break;
      }

      // Partial match (option contains value or vice versa)
      if (normalizedOption.includes(normalizedValue) || normalizedValue.includes(normalizedOption)) {
        const score = 85;
        if (score > bestScore) {
          bestOption = option;
          bestScore = score;
        }
      }

      // Gender-specific matching
      if (match.field === 'personal.gender') {
        const genderMap = {
          'male': ['male', 'm', 'man', 'boy'],
          'female': ['female', 'f', 'woman', 'girl'],
          'other': ['other', 'non-binary', 'prefer not to say', 'non binary']
        };
        for (const [key, aliases] of Object.entries(genderMap)) {
          if (aliases.includes(normalizedValue) && aliases.includes(normalizedOption)) {
            bestOption = option;
            bestScore = 95;
            break;
          }
        }
      }
    }

    // Also try "yes/no" inference
    if (!bestOption && field.options.length <= 3) {
      const inferredAnswer = FormPilotMatcher.inferChoiceAnswer(field.questionText, profileData);
      if (inferredAnswer) {
        for (const option of field.options) {
          if (option.label.toLowerCase().trim() === inferredAnswer) {
            bestOption = option;
            bestScore = 80;
            break;
          }
        }
      }
    }

    return {
      field: field,
      profilePath: match.field,
      confidence: bestScore,
      action: bestScore >= 80 ? 'review' : (bestScore > 0 ? 'ask' : 'skip'),
      value: bestOption ? bestOption.label : value,
      selectedOption: bestOption,
      matchType: match.matchType
    };
  },

  /**
   * Get a value from profile data by dot-notation path.
   * @private
   */
  _getValueByPath(profileData, path) {
    if (!path || !profileData) return null;

    // Handle custom fields
    if (path.startsWith('custom.')) {
      const key = path.substring(7);
      const custom = profileData.custom || {};
      const entry = custom[key];
      return entry ? (typeof entry === 'object' ? entry.value : entry) : null;
    }

    const parts = path.split('.');
    let current = profileData;
    for (const part of parts) {
      if (current && typeof current === 'object' && part in current) {
        current = current[part];
      } else {
        return null;
      }
    }
    return typeof current === 'string' ? current : null;
  }
};

if (typeof window !== 'undefined') {
  window.FormPilotQuestionMapper = FormPilotQuestionMapper;
}
