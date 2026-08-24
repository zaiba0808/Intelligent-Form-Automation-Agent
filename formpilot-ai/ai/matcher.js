/**
 * FormPilot AI — Deterministic Pattern Matcher
 * Maps form question text to profile field paths using keyword patterns.
 * This handles ~90% of form questions without any API call.
 */

const FormPilotMatcher = {
  /**
   * Pattern database: maps normalized question patterns to profile field paths.
   * Organized by category. Each pattern has keywords and the target field path.
   * Patterns are checked in order — more specific patterns should come first.
   */
  PATTERNS: [
    // ── SENSITIVE / NEVER AUTO-FILL ──
    // These are detected first and blocked from auto-filling
    { keywords: ['password'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['otp'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['one', 'time', 'password'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['credit', 'card'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['debit', 'card'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['cvv'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['bank', 'account'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['ifsc'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['captcha'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['security', 'question'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['signature'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['consent'], field: '__CONFIRM__', category: 'blocked' },
    { keywords: ['agree'], field: '__CONFIRM__', category: 'blocked' },
    { keywords: ['declaration'], field: '__CONFIRM__', category: 'blocked' },
    { keywords: ['i', 'hereby'], field: '__CONFIRM__', category: 'blocked' },
    { keywords: ['medical', 'condition'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['blood', 'group'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['disability'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['salary'], field: '__SENSITIVE__', category: 'blocked' },
    { keywords: ['income'], field: '__SENSITIVE__', category: 'blocked' },

    // ── PERSONAL: Full Name ──
    { keywords: ['full', 'name'], field: 'personal.fullName', score: 100 },
    { keywords: ['complete', 'name'], field: 'personal.fullName', score: 98 },
    { keywords: ['candidate', 'name'], field: 'personal.fullName', score: 95 },
    { keywords: ['applicant', 'name'], field: 'personal.fullName', score: 95 },
    { keywords: ['student', 'name'], field: 'personal.fullName', score: 93 },
    { keywords: ['participant', 'name'], field: 'personal.fullName', score: 93 },
    { keywords: ['your', 'name'], field: 'personal.fullName', score: 92 },
    { keywords: ['enter', 'name'], field: 'personal.fullName', score: 90 },

    // ── PERSONAL: First/Middle/Last Name ──
    { keywords: ['first', 'name'], field: 'personal.firstName', score: 100 },
    { keywords: ['given', 'name'], field: 'personal.firstName', score: 98 },
    { keywords: ['middle', 'name'], field: 'personal.middleName', score: 100 },
    { keywords: ['last', 'name'], field: 'personal.lastName', score: 100 },
    { keywords: ['surname'], field: 'personal.lastName', score: 98 },
    { keywords: ['family', 'name'], field: 'personal.lastName', score: 97 },
    { keywords: ['preferred', 'name'], field: 'personal.preferredName', score: 98 },
    { keywords: ['nick', 'name'], field: 'personal.preferredName', score: 90 },

    // ── PERSONAL: Date of Birth ──
    { keywords: ['date', 'birth'], field: 'personal.dateOfBirth', score: 100 },
    { keywords: ['dob'], field: 'personal.dateOfBirth', score: 100 },
    { keywords: ['birth', 'date'], field: 'personal.dateOfBirth', score: 98 },
    { keywords: ['birthday'], field: 'personal.dateOfBirth', score: 95 },
    { keywords: ['born'], field: 'personal.dateOfBirth', score: 85 },

    // ── PERSONAL: Gender ──
    { keywords: ['gender'], field: 'personal.gender', score: 100 },
    { keywords: ['sex'], field: 'personal.gender', score: 90 },
    { keywords: ['male', 'female'], field: 'personal.gender', score: 88 },

    // ── PERSONAL: Age ──
    { keywords: ['age'], field: 'personal.age', score: 90 },
    { keywords: ['your', 'age'], field: 'personal.age', score: 95 },

    // ── EDUCATION: USN ──
    { keywords: ['usn'], field: 'education.usn', score: 100 },
    { keywords: ['university', 'seat', 'number'], field: 'education.usn', score: 100 },
    { keywords: ['seat', 'number'], field: 'education.usn', score: 92 },
    { keywords: ['vtu', 'usn'], field: 'education.usn', score: 100 },
    { keywords: ['student', 'usn'], field: 'education.usn', score: 98 },
    { keywords: ['roll', 'number'], field: 'education.usn', score: 88 },
    { keywords: ['enrollment', 'number'], field: 'education.usn', score: 85 },
    { keywords: ['registration', 'number'], field: 'education.usn', score: 78 },

    // ── EDUCATION: College ──
    { keywords: ['college', 'name'], field: 'education.college', score: 100 },
    { keywords: ['institution', 'name'], field: 'education.college', score: 92 },
    { keywords: ['college'], field: 'education.college', score: 90 },
    { keywords: ['institution'], field: 'education.college', score: 85 },
    { keywords: ['school', 'name'], field: 'education.college', score: 80 },

    // ── EDUCATION: University ──
    { keywords: ['university', 'name'], field: 'education.university', score: 100 },
    { keywords: ['university'], field: 'education.university', score: 88 },
    { keywords: ['affiliated', 'university'], field: 'education.university', score: 95 },

    // ── EDUCATION: Course ──
    { keywords: ['course', 'name'], field: 'education.course', score: 100 },
    { keywords: ['course'], field: 'education.course', score: 90 },
    { keywords: ['degree'], field: 'education.course', score: 88 },
    { keywords: ['program'], field: 'education.course', score: 82 },
    { keywords: ['qualification'], field: 'education.course', score: 78 },
    { keywords: ['current', 'qualification'], field: 'education.course', score: 82 },

    // ── EDUCATION: Branch ──
    { keywords: ['branch'], field: 'education.branch', score: 95 },
    { keywords: ['major'], field: 'education.branch', score: 88 },
    { keywords: ['specialization'], field: 'education.branch', score: 90 },
    { keywords: ['stream'], field: 'education.branch', score: 85 },
    { keywords: ['discipline'], field: 'education.branch', score: 82 },

    // ── EDUCATION: Department ──
    { keywords: ['department'], field: 'education.department', score: 95 },
    { keywords: ['dept'], field: 'education.department', score: 92 },

    // ── EDUCATION: Semester ──
    { keywords: ['semester'], field: 'education.semester', score: 100 },
    { keywords: ['current', 'semester'], field: 'education.semester', score: 100 },
    { keywords: ['sem'], field: 'education.semester', score: 90 },

    // ── EDUCATION: Year of Study ──
    { keywords: ['year', 'study'], field: 'education.yearOfStudy', score: 100 },
    { keywords: ['current', 'year'], field: 'education.yearOfStudy', score: 90 },
    { keywords: ['academic', 'year'], field: 'education.yearOfStudy', score: 85 },

    // ── EDUCATION: Graduation Year ──
    { keywords: ['graduation', 'year'], field: 'education.graduationYear', score: 100 },
    { keywords: ['year', 'graduation'], field: 'education.graduationYear', score: 98 },
    { keywords: ['passing', 'year'], field: 'education.graduationYear', score: 92 },
    { keywords: ['expected', 'graduation'], field: 'education.graduationYear', score: 95 },
    { keywords: ['batch'], field: 'education.graduationYear', score: 75 },

    // ── CONTACT: Email ──
    { keywords: ['email', 'address'], field: 'contact.email', score: 100 },
    { keywords: ['email', 'id'], field: 'contact.email', score: 100 },
    { keywords: ['e-mail'], field: 'contact.email', score: 100 },
    { keywords: ['email'], field: 'contact.email', score: 95 },
    { keywords: ['mail', 'id'], field: 'contact.email', score: 92 },
    { keywords: ['mail'], field: 'contact.email', score: 78 },

    // ── CONTACT: Phone ──
    { keywords: ['mobile', 'number'], field: 'contact.phone', score: 100 },
    { keywords: ['phone', 'number'], field: 'contact.phone', score: 100 },
    { keywords: ['contact', 'number'], field: 'contact.phone', score: 95 },
    { keywords: ['mobile'], field: 'contact.phone', score: 92 },
    { keywords: ['phone'], field: 'contact.phone', score: 90 },
    { keywords: ['cell'], field: 'contact.phone', score: 85 },
    { keywords: ['whatsapp', 'number'], field: 'contact.phone', score: 95 },
    { keywords: ['whatsapp'], field: 'contact.phone', score: 90 },
    { keywords: ['telephone'], field: 'contact.phone', score: 88 },

    // ── CONTACT: Alternate Phone ──
    { keywords: ['alternate', 'phone'], field: 'contact.alternatePhone', score: 100 },
    { keywords: ['alternate', 'mobile'], field: 'contact.alternatePhone', score: 100 },
    { keywords: ['secondary', 'phone'], field: 'contact.alternatePhone', score: 95 },
    { keywords: ['parent', 'phone'], field: 'contact.alternatePhone', score: 95 },
    { keywords: ['parents', 'phone'], field: 'contact.alternatePhone', score: 95 },
    { keywords: ['parent', 'number'], field: 'contact.alternatePhone', score: 95 },
    { keywords: ['parents', 'number'], field: 'contact.alternatePhone', score: 95 },
    { keywords: ['parent', 'mobile'], field: 'contact.alternatePhone', score: 95 },
    { keywords: ['parents', 'mobile'], field: 'contact.alternatePhone', score: 95 },
    { keywords: ['parent', 'contact'], field: 'contact.alternatePhone', score: 95 },
    { keywords: ['parents', 'contact'], field: 'contact.alternatePhone', score: 95 },
    { keywords: ['guardian', 'phone'], field: 'contact.alternatePhone', score: 85 },
    { keywords: ['emergency', 'contact', 'number'], field: 'contact.alternatePhone', score: 80 },

    // ── ADDRESS: House ──
    { keywords: ['house', 'number'], field: 'address.house', score: 100 },
    { keywords: ['flat', 'number'], field: 'address.house', score: 95 },
    { keywords: ['building', 'name'], field: 'address.house', score: 92 },
    { keywords: ['door', 'number'], field: 'address.house', score: 90 },
    { keywords: ['house'], field: 'address.house', score: 82 },

    // ── ADDRESS: Street ──
    { keywords: ['street'], field: 'address.street', score: 95 },
    { keywords: ['road'], field: 'address.street', score: 82 },
    { keywords: ['lane'], field: 'address.street', score: 80 },

    // ── ADDRESS: Area ──
    { keywords: ['area'], field: 'address.area', score: 88 },
    { keywords: ['locality'], field: 'address.area', score: 90 },
    { keywords: ['neighborhood'], field: 'address.area', score: 85 },

    // ── ADDRESS: City ──
    { keywords: ['city'], field: 'address.city', score: 100 },
    { keywords: ['town'], field: 'address.city', score: 88 },
    { keywords: ['place'], field: 'address.city', score: 85 },
    { keywords: ['location'], field: 'address.city', score: 85 },

    // ── ADDRESS: District ──
    { keywords: ['district'], field: 'address.district', score: 100 },

    // ── ADDRESS: State ──
    { keywords: ['state'], field: 'address.state', score: 95 },
    { keywords: ['province'], field: 'address.state', score: 90 },

    // ── ADDRESS: Country ──
    { keywords: ['country'], field: 'address.country', score: 100 },
    { keywords: ['nation'], field: 'address.country', score: 85 },
    { keywords: ['nationality'], field: 'address.country', score: 80 },

    // ── ADDRESS: Pincode ──
    { keywords: ['pincode'], field: 'address.pincode', score: 100 },
    { keywords: ['pin', 'code'], field: 'address.pincode', score: 100 },
    { keywords: ['postal', 'code'], field: 'address.pincode', score: 100 },
    { keywords: ['zip', 'code'], field: 'address.pincode', score: 100 },
    { keywords: ['zip'], field: 'address.pincode', score: 90 },

    // ── ADDRESS: Full Address ──
    { keywords: ['full', 'address'], field: 'address.house', score: 78 },
    { keywords: ['address'], field: 'address.house', score: 72 },
    { keywords: ['residential', 'address'], field: 'address.house', score: 80 },
    { keywords: ['permanent', 'address'], field: 'address.house', score: 80 },
    { keywords: ['correspondence', 'address'], field: 'address.house', score: 78 },

    // ── IDENTITY: Aadhaar ──
    { keywords: ['aadhaar'], field: 'identity.aadhaar', score: 100 },
    { keywords: ['aadhar'], field: 'identity.aadhaar', score: 100 },
    { keywords: ['aadhaar', 'number'], field: 'identity.aadhaar', score: 100 },
    { keywords: ['uid', 'number'], field: 'identity.aadhaar', score: 82 },

    // ── IDENTITY: Passport ──
    { keywords: ['passport', 'number'], field: 'identity.passport', score: 100 },
    { keywords: ['passport'], field: 'identity.passport', score: 88 },

    // ── IDENTITY: Student ID ──
    { keywords: ['student', 'id'], field: 'identity.studentId', score: 95 },
    { keywords: ['id', 'card', 'number'], field: 'identity.studentId', score: 82 },

    // ── IDENTITY: PAN ──
    { keywords: ['pan', 'number'], field: 'identity.panNumber', score: 100 },
    { keywords: ['pan', 'card'], field: 'identity.panNumber', score: 98 },
    { keywords: ['pan'], field: 'identity.panNumber', score: 82 },

    // ── IDENTITY: Voter ID ──
    { keywords: ['voter', 'id'], field: 'identity.voterId', score: 100 },
    { keywords: ['voter'], field: 'identity.voterId', score: 78 },

    // ── Generic "Name" (lower priority — last) ──
    { keywords: ['name'], field: 'personal.fullName', score: 90 },
  ],

  /**
   * Normalize a question string for matching.
   * @param {string} question - Raw question text
   * @returns {string} Normalized question
   */
  normalize(question) {
    if (!question) return '';
    return question
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')   // Remove special chars
      .replace(/\s+/g, ' ')            // Collapse whitespace
      .trim();
  },

  /**
   * Tokenize a normalized question into keywords.
   * @param {string} normalized - Normalized question text
   * @returns {string[]} Array of meaningful keywords
   */
  tokenize(normalized) {
    const stopWords = new Set([
      'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been',
      'do', 'does', 'did', 'have', 'has', 'had', 'will', 'would',
      'shall', 'should', 'may', 'might', 'can', 'could', 'must',
      'of', 'in', 'to', 'for', 'with', 'on', 'at', 'from', 'by',
      'up', 'about', 'into', 'through', 'during', 'before', 'after',
      'it', 'its', 'this', 'that', 'these', 'those', 'what', 'which',
      'who', 'whom', 'how', 'please', 'provide', 'mention', 'write',
      'fill', 'type', 'enter', 'select', 'choose', 'specify', 'give',
      'below', 'above', 'here', 'there', 'if', 'or', 'and', 'but',
      'not', 'no', 'yes', 'so', 'as', 'than', 'then', 'only', 'just'
    ]);

    return normalized.split(' ').filter(w => w.length > 0 && !stopWords.has(w));
  },

  /**
   * Match a question to a profile field.
   * @param {string} question - The form question text
   * @returns {{ field: string, confidence: number, matchType: string }}
   */
  match(question) {
    const normalized = this.normalize(question);
    const tokens = this.tokenize(normalized);

    if (tokens.length === 0) {
      return { field: null, confidence: 0, matchType: 'none' };
    }

    let bestMatch = null;
    let bestScore = 0;

    for (const pattern of this.PATTERNS) {
      // Check if all pattern keywords appear in the normalized text
      const allMatch = pattern.keywords.every(kw => normalized.includes(kw));
      if (!allMatch) continue;

      // Check for sensitive/blocked fields
      if (pattern.field === '__SENSITIVE__') {
        return { field: '__SENSITIVE__', confidence: 100, matchType: 'sensitive' };
      }
      if (pattern.field === '__CONFIRM__') {
        return { field: '__CONFIRM__', confidence: 100, matchType: 'confirmation' };
      }

      // Calculate match score based on:
      // 1. Base pattern score
      // 2. How many pattern keywords match (specificity)
      // 3. Ratio of matched keywords to total tokens
      const baseScore = pattern.score || 80;
      const specificityBonus = (pattern.keywords.length / Math.max(tokens.length, 1)) * 10;
      const score = Math.min(100, baseScore + specificityBonus);

      if (score > bestScore) {
        bestScore = score;
        bestMatch = pattern.field;
      }
    }

    if (bestMatch) {
      return {
        field: bestMatch,
        confidence: Math.round(bestScore),
        matchType: 'deterministic'
      };
    }

    // No match found
    return { field: null, confidence: 0, matchType: 'none' };
  },

  /**
   * Check if a question is about sensitive/blocked content.
   * @param {string} question - The form question text
   * @returns {boolean}
   */
  isSensitive(question) {
    const result = this.match(question);
    return result.matchType === 'sensitive' || result.matchType === 'confirmation';
  },

  /**
   * Check if a question likely asks about being a student (for choice matching).
   * @param {string} question
   * @returns {string|null} - 'yes' if the profile indicates student status
   */
  inferChoiceAnswer(question, profileData) {
    const normalized = this.normalize(question);

    // "Are you a student?" type questions
    if (normalized.includes('student') && (normalized.includes('are you') || normalized.includes('currently'))) {
      if (profileData.education && (profileData.education.college || profileData.education.semester)) {
        return 'yes';
      }
    }

    return null;
  }
};

// Make available in content script context
if (typeof window !== 'undefined') {
  window.FormPilotMatcher = FormPilotMatcher;
}
