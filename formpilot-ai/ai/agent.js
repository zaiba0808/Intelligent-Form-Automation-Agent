/**
 * FormPilot AI — Agent Orchestrator
 * The main AI agent that coordinates form detection, analysis, matching, and filling.
 * Implements the full agent workflow:
 *   Detect → Extract → Match → Classify → Fill/Ask → Review
 */

const FormPilotAgent = {
  /**
   * Run the full agent pipeline on the current page.
   * @param {string} formType - 'google' or 'microsoft'
   * @param {Object} profileData - The user's profile data
   * @param {Object} settings - Extension settings
   * @returns {Promise<Object>} Analysis and fill results
   */
  async analyze(formType, profileData, settings) {
    const thresholds = {
      AUTO_FILL: settings?.ai?.confidenceAutoFill || 95,
      REVIEW: settings?.ai?.confidenceReview || 80,
    };

    // Step 1: Extract all form fields
    const fields = FormPilotFieldAnalyzer.extractFields(formType);

    if (fields.length === 0) {
      return {
        success: false,
        error: 'No form fields found',
        totalFields: 0,
        autoFillable: 0,
        needsReview: 0,
        needsInput: 0,
        matches: []
      };
    }

    // Step 2: Match each field to profile data
    const matches = [];
    const aiConfigured = await FormPilotProviders.isConfigured();

    for (const field of fields) {
      const matchResult = await this._matchField(field, profileData, thresholds, aiConfigured);
      matches.push(matchResult);
    }

    // Step 3: Classify results
    const autoFillable = matches.filter(m => m.action === 'auto');
    const needsReview = matches.filter(m => m.action === 'review');
    const needsInput = matches.filter(m => m.action === 'ask');
    const sensitive = matches.filter(m => m.action === 'sensitive');
    const skipped = matches.filter(m => m.action === 'skip');

    return {
      success: true,
      totalFields: fields.length,
      autoFillable: autoFillable.length,
      needsReview: needsReview.length,
      needsInput: needsInput.length + sensitive.length,
      sensitive: sensitive.length,
      skipped: skipped.length,
      matches: matches
    };
  },

  /**
   * Fill the form based on analysis results.
   * @param {string} formType - 'google' or 'microsoft'
   * @param {Object} profileData - User's profile data
   * @param {Object[]} matches - Results from analyze()
   * @param {Object} settings - Extension settings
   * @returns {Object} Fill results
   */
  async fill(formType, profileData, matches, settings) {
    let filledCount = 0;
    let reviewCount = 0;
    let missingCount = 0;

    for (const match of matches) {
      if (match.action === 'auto' || match.action === 'review') {
        const value = this._getProfileValue(profileData, match.fieldPath);
        if (value) {
          if (match.selectedOption) {
            match.field.selectedOption = match.selectedOption;
          }
          const success = FormPilotFieldFiller.fillField(
            match.field, value, formType, match.action === 'auto' ? 'filled' : 'review'
          );
          if (success) {
            if (match.action === 'auto') filledCount++;
            else reviewCount++;
          }
        } else {
          missingCount++;
        }
      } else if (match.action === 'ask' || match.action === 'skip') {
        missingCount++;
      } else if (match.action === 'sensitive') {
        // Don't fill, mark for manual entry
        missingCount++;
      }
    }

    return {
      filledCount,
      reviewCount,
      missingCount,
      totalProcessed: matches.length
    };
  },

  /**
   * Match a single form field to a profile field.
   * @private
   */
  async _matchField(field, profileData, thresholds, aiConfigured) {
    const question = field.questionText || '';

    // Step 1: Deterministic match
    const deterMatch = FormPilotMatcher.match(question);

    // Handle sensitive fields
    if (deterMatch.matchType === 'sensitive') {
      return {
        field: field,
        fieldPath: null,
        confidence: 0,
        action: 'sensitive',
        matchType: 'sensitive',
        questionText: question,
        suggestedValue: null
      };
    }

    if (deterMatch.matchType === 'confirmation') {
      return {
        field: field,
        fieldPath: null,
        confidence: 0,
        action: 'sensitive',
        matchType: 'confirmation',
        questionText: question,
        suggestedValue: null
      };
    }

    // Step 2: Adjust confidence with context
    let finalConfidence = deterMatch.confidence;
    let finalField = deterMatch.field;
    let matchType = deterMatch.matchType;

    if (finalField) {
      const profileValue = this._getProfileValue(profileData, finalField);
      finalConfidence = FormPilotConfidence.adjust(finalConfidence, {
        questionText: question,
        fieldType: field.inputType || 'text',
        profileFieldPath: finalField,
        profileValue: profileValue
      });
    }

    // Step 3: If deterministic confidence is low and AI is available, try AI
    if (finalConfidence < thresholds.REVIEW && aiConfigured) {
      try {
        const fieldOptions = this._getFieldOptions();
        const aiResult = await FormPilotProviders.query(question, fieldOptions);

        if (aiResult.fieldPath && aiResult.confidence > finalConfidence) {
          // Verify the AI suggestion has a profile value
          const aiValue = this._getProfileValue(profileData, aiResult.fieldPath);
          if (aiValue) {
            finalField = aiResult.fieldPath;
            finalConfidence = FormPilotConfidence.combine([finalConfidence, aiResult.confidence]);
            matchType = 'ai';
          }
        }
      } catch (e) {
        // AI failed, fall back to deterministic result
        console.warn('FormPilot: AI fallback failed:', e);
      }
    }

    // Step 4: Classify action
    const action = finalField
      ? FormPilotConfidence.classify(finalConfidence, thresholds)
      : 'skip';

    const suggestedValue = finalField ? this._getProfileValue(profileData, finalField) : null;

    return {
      field: field,
      fieldPath: finalField,
      confidence: finalConfidence,
      action: action,
      matchType: matchType,
      questionText: question,
      suggestedValue: suggestedValue
    };
  },

  /**
   * Get a profile value by path.
   * @private
   */
  _getProfileValue(profileData, path) {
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
    return typeof current === 'string' && current.trim() !== '' ? current : null;
  },

  /**
   * Get available field options for AI queries (paths + labels, no values).
   * @private
   */
  _getFieldOptions() {
    if (typeof FormPilotSchema !== 'undefined') {
      return FormPilotSchema.getAllFieldPaths().map(f => ({
        path: f.path,
        label: f.label
      }));
    }

    // Fallback if schema not loaded
    return [
      { path: 'personal.fullName', label: 'Full Name' },
      { path: 'personal.firstName', label: 'First Name' },
      { path: 'personal.lastName', label: 'Last Name' },
      { path: 'personal.dateOfBirth', label: 'Date of Birth' },
      { path: 'personal.gender', label: 'Gender' },
      { path: 'personal.age', label: 'Age' },
      { path: 'education.usn', label: 'USN' },
      { path: 'education.college', label: 'College' },
      { path: 'education.university', label: 'University' },
      { path: 'education.course', label: 'Course' },
      { path: 'education.branch', label: 'Branch' },
      { path: 'education.department', label: 'Department' },
      { path: 'education.semester', label: 'Semester' },
      { path: 'education.yearOfStudy', label: 'Year of Study' },
      { path: 'education.graduationYear', label: 'Graduation Year' },
      { path: 'contact.email', label: 'Email' },
      { path: 'contact.phone', label: 'Phone' },
      { path: 'contact.alternatePhone', label: 'Alternate Phone' },
      { path: 'address.house', label: 'House/Building' },
      { path: 'address.street', label: 'Street' },
      { path: 'address.area', label: 'Area/Locality' },
      { path: 'address.city', label: 'City' },
      { path: 'address.district', label: 'District' },
      { path: 'address.state', label: 'State' },
      { path: 'address.country', label: 'Country' },
      { path: 'address.pincode', label: 'Pincode' },
    ];
  }
};

if (typeof window !== 'undefined') {
  window.FormPilotAgent = FormPilotAgent;
}
