/**
 * FormPilot AI — Profile Schema
 * Defines the structure, categories, and metadata for user profiles.
 * No personal data is hard-coded here — all values come from user input.
 */

const PROFILE_SCHEMA = {
  personal: {
    label: 'Personal Information',
    icon: '👤',
    fields: {
      fullName:      { label: 'Full Name',       placeholder: 'Enter your full name',       type: 'text',   sensitive: false, required: true },
      firstName:     { label: 'First Name',       placeholder: 'Enter your first name',      type: 'text',   sensitive: false, required: false },
      middleName:    { label: 'Middle Name',      placeholder: 'Enter your middle name',     type: 'text',   sensitive: false, required: false },
      lastName:      { label: 'Last Name',        placeholder: 'Enter your last name',       type: 'text',   sensitive: false, required: false },
      preferredName: { label: 'Preferred Name',   placeholder: 'Name you go by',             type: 'text',   sensitive: false, required: false },
      dateOfBirth:   { label: 'Date of Birth',    placeholder: 'YYYY-MM-DD',                 type: 'date',   sensitive: false, required: false },
      gender:        { label: 'Gender',           placeholder: 'Enter your gender',          type: 'text',   sensitive: false, required: false },
      age:           { label: 'Age',              placeholder: 'Enter your age',             type: 'number', sensitive: false, required: false },
    }
  },

  education: {
    label: 'Education',
    icon: '🎓',
    fields: {
      usn:            { label: 'USN / Seat Number',    placeholder: 'University Seat Number',         type: 'text',   sensitive: false, required: false },
      college:        { label: 'College',              placeholder: 'Name of your college',           type: 'text',   sensitive: false, required: false },
      university:     { label: 'University',           placeholder: 'Name of your university',        type: 'text',   sensitive: false, required: false },
      course:         { label: 'Course',               placeholder: 'e.g., Bachelor of Engineering',  type: 'text',   sensitive: false, required: false },
      branch:         { label: 'Branch / Major',       placeholder: 'e.g., Computer Science',         type: 'text',   sensitive: false, required: false },
      department:     { label: 'Department',           placeholder: 'Your department',                type: 'text',   sensitive: false, required: false },
      semester:       { label: 'Semester',             placeholder: 'Current semester',               type: 'text',   sensitive: false, required: false },
      yearOfStudy:    { label: 'Year of Study',        placeholder: 'e.g., 3rd Year',                 type: 'text',   sensitive: false, required: false },
      graduationYear: { label: 'Graduation Year',      placeholder: 'Expected graduation year',       type: 'text',   sensitive: false, required: false },
    }
  },

  contact: {
    label: 'Contact Information',
    icon: '📞',
    fields: {
      email:          { label: 'Email Address',          placeholder: 'your.email@example.com',    type: 'email',  sensitive: false, required: false },
      phone:          { label: 'Mobile Number',          placeholder: '+91 XXXXX XXXXX',           type: 'tel',    sensitive: false, required: false },
      alternatePhone: { label: 'Alternate Mobile',       placeholder: '+91 XXXXX XXXXX',           type: 'tel',    sensitive: false, required: false },
    }
  },

  address: {
    label: 'Address',
    icon: '🏠',
    fields: {
      house:    { label: 'House / Building', placeholder: 'House no. or building name',  type: 'text', sensitive: false, required: false },
      street:   { label: 'Street',           placeholder: 'Street name',                 type: 'text', sensitive: false, required: false },
      area:     { label: 'Area / Locality',  placeholder: 'Area or locality',            type: 'text', sensitive: false, required: false },
      city:     { label: 'City',             placeholder: 'Your city',                   type: 'text', sensitive: false, required: false },
      district: { label: 'District',         placeholder: 'Your district',               type: 'text', sensitive: false, required: false },
      state:    { label: 'State',            placeholder: 'Your state',                  type: 'text', sensitive: false, required: false },
      country:  { label: 'Country',          placeholder: 'Your country',                type: 'text', sensitive: false, required: false },
      pincode:  { label: 'Pincode / ZIP',    placeholder: 'Postal code',                 type: 'text', sensitive: false, required: false },
    }
  },

  identity: {
    label: 'Identity Documents',
    icon: '🪪',
    fields: {
      aadhaar:    { label: 'Aadhaar Number',   placeholder: 'XXXX XXXX XXXX',        type: 'text', sensitive: true, required: false },
      passport:   { label: 'Passport Number',  placeholder: 'Passport number',       type: 'text', sensitive: true, required: false },
      studentId:  { label: 'Student ID',       placeholder: 'Student ID card number', type: 'text', sensitive: true, required: false },
      panNumber:  { label: 'PAN Number',       placeholder: 'ABCDE1234F',            type: 'text', sensitive: true, required: false },
      voterId:    { label: 'Voter ID',         placeholder: 'Voter ID number',       type: 'text', sensitive: true, required: false },
    }
  },

  custom: {
    label: 'Custom Fields',
    icon: '✏️',
    fields: {}
  }
};

/**
 * Onboarding steps configuration.
 * Maps wizard steps to profile categories.
 */
const ONBOARDING_STEPS = [
  { id: 'welcome',    label: 'Welcome',       category: null },
  { id: 'personal',   label: 'Personal',      category: 'personal' },
  { id: 'education',  label: 'Education',     category: 'education' },
  { id: 'contact',    label: 'Contact',       category: 'contact' },
  { id: 'address',    label: 'Address',       category: 'address' },
  { id: 'additional', label: 'Additional',    category: 'identity' },
  { id: 'review',     label: 'Review & Save', category: null },
];

/**
 * Creates an empty profile data object with all fields set to empty strings.
 * @param {string} name - Profile name
 * @returns {Object} Empty profile object
 */
function createEmptyProfile(name = 'Default') {
  const data = {};
  for (const [category, config] of Object.entries(PROFILE_SCHEMA)) {
    if (category === 'custom') {
      data[category] = {};
      continue;
    }
    data[category] = {};
    for (const fieldKey of Object.keys(config.fields)) {
      data[category][fieldKey] = '';
    }
  }
  return {
    id: generateProfileId(),
    name: name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    data: data
  };
}

/**
 * Generates a unique profile ID.
 * @returns {string} Unique ID
 */
function generateProfileId() {
  return 'profile_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
}

/**
 * Returns all non-sensitive field paths as a flat array.
 * @returns {Array<{path: string, label: string, category: string}>}
 */
function getAllFieldPaths() {
  const paths = [];
  for (const [category, config] of Object.entries(PROFILE_SCHEMA)) {
    if (category === 'custom') continue;
    for (const [fieldKey, fieldMeta] of Object.entries(config.fields)) {
      paths.push({
        path: `${category}.${fieldKey}`,
        label: fieldMeta.label,
        category: config.label,
        sensitive: fieldMeta.sensitive
      });
    }
  }
  return paths;
}

/**
 * Gets a profile field value by dot-notation path.
 * @param {Object} profileData - The profile data object
 * @param {string} path - Dot-notation path like "personal.fullName"
 * @returns {string} The field value or empty string
 */
function getFieldByPath(profileData, path) {
  const parts = path.split('.');
  let current = profileData;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = current[part];
    } else {
      return '';
    }
  }
  return typeof current === 'string' ? current : '';
}

/**
 * Sets a profile field value by dot-notation path.
 * @param {Object} profileData - The profile data object
 * @param {string} path - Dot-notation path like "personal.fullName"
 * @param {string} value - The value to set
 */
function setFieldByPath(profileData, path, value) {
  const parts = path.split('.');
  let current = profileData;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!(parts[i] in current)) {
      current[parts[i]] = {};
    }
    current = current[parts[i]];
  }
  current[parts[parts.length - 1]] = value;
}

// Make available in different contexts
if (typeof window !== 'undefined') {
  window.FormPilotSchema = {
    PROFILE_SCHEMA,
    ONBOARDING_STEPS,
    createEmptyProfile,
    generateProfileId,
    getAllFieldPaths,
    getFieldByPath,
    setFieldByPath
  };
}
