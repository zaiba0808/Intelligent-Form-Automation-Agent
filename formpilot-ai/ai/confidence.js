/**
 * FormPilot AI — Confidence Scorer
 * Calculates and calibrates confidence scores for field-question matches.
 */

const FormPilotConfidence = {
  /**
   * Default thresholds (can be overridden by settings).
   */
  THRESHOLDS: {
    AUTO_FILL: 95,
    REVIEW: 80,
  },

  /**
   * Classify a match result into an action category.
   * @param {number} confidence - The confidence score (0-100)
   * @param {Object} thresholds - Optional custom thresholds
   * @returns {'auto' | 'review' | 'ask' | 'skip'}
   */
  classify(confidence, thresholds = null) {
    const t = thresholds || this.THRESHOLDS;

    if (confidence >= t.AUTO_FILL) return 'auto';
    if (confidence >= t.REVIEW)    return 'review';
    if (confidence > 0)            return 'ask';
    return 'skip';
  },

  /**
   * Adjust confidence based on additional context signals.
   * @param {number} baseConfidence - Initial confidence from matcher
   * @param {Object} context - Additional signals
   * @param {string} context.questionText - Original question text
   * @param {string} context.fieldType - HTML field type (text, email, tel, date, etc.)
   * @param {string} context.profileFieldPath - Matched profile field path
   * @param {string} context.profileValue - The value from the profile
   * @returns {number} Adjusted confidence (0-100)
   */
  adjust(baseConfidence, context = {}) {
    let adjusted = baseConfidence;

    // Boost: field type matches expected type
    const typeBoosts = {
      'contact.email': ['email'],
      'contact.phone': ['tel', 'number'],
      'contact.alternatePhone': ['tel', 'number'],
      'personal.dateOfBirth': ['date'],
      'personal.age': ['number'],
      'address.pincode': ['number', 'tel'],
    };

    const expectedTypes = typeBoosts[context.profileFieldPath];
    if (expectedTypes && expectedTypes.includes(context.fieldType)) {
      adjusted = Math.min(100, adjusted + 5);
    }

    // Penalize: empty profile value
    if (!context.profileValue || context.profileValue.trim() === '') {
      adjusted = 0; // Can't fill what we don't have
    }

    // Penalize: very short question text (likely label fragment)
    if (context.questionText && context.questionText.length < 3) {
      adjusted = Math.max(0, adjusted - 20);
    }

    // Boost: question contains "your" (more likely user-directed)
    if (context.questionText && context.questionText.toLowerCase().includes('your')) {
      adjusted = Math.min(100, adjusted + 3);
    }

    return Math.round(adjusted);
  },

  /**
   * Calculate a combined confidence when multiple signals are available.
   * @param {number[]} scores - Array of confidence scores from different methods
   * @returns {number} Combined confidence
   */
  combine(scores) {
    if (!scores || scores.length === 0) return 0;
    if (scores.length === 1) return scores[0];

    // Use the highest score as primary, with a small boost from agreement
    const sorted = [...scores].sort((a, b) => b - a);
    const primary = sorted[0];
    const agreement = sorted.slice(1).filter(s => s > 50).length;
    const boost = agreement * 3;

    return Math.min(100, primary + boost);
  }
};

if (typeof window !== 'undefined') {
  window.FormPilotConfidence = FormPilotConfidence;
}
