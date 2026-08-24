/**
 * FormPilot AI — Profile Store
 * Manages user profiles in chrome.storage.local.
 * Supports multiple profiles, export/import, and sensitive field encryption.
 */

const ProfileStore = {
  STORAGE_KEYS: {
    PROFILES: 'formpilot_profiles',
    ACTIVE_PROFILE_ID: 'formpilot_active_profile_id',
    PIN_HASH: 'formpilot_pin_hash',
    ENCRYPTION_SALT: 'formpilot_encryption_salt',
  },

  /**
   * Get all stored profiles.
   * @returns {Promise<Object[]>} Array of profile objects
   */
  async getAllProfiles() {
    const result = await chrome.storage.local.get(this.STORAGE_KEYS.PROFILES);
    return result[this.STORAGE_KEYS.PROFILES] || [];
  },

  /**
   * Get the active profile ID.
   * @returns {Promise<string|null>}
   */
  async getActiveProfileId() {
    const result = await chrome.storage.local.get(this.STORAGE_KEYS.ACTIVE_PROFILE_ID);
    return result[this.STORAGE_KEYS.ACTIVE_PROFILE_ID] || null;
  },

  /**
   * Get the currently active profile.
   * @returns {Promise<Object|null>}
   */
  async getActiveProfile() {
    const profiles = await this.getAllProfiles();
    const activeId = await this.getActiveProfileId();
    if (!activeId || profiles.length === 0) return null;
    return profiles.find(p => p.id === activeId) || profiles[0] || null;
  },

  /**
   * Save a new profile or update an existing one.
   * @param {Object} profile - The profile object (must have an id)
   * @returns {Promise<void>}
   */
  async saveProfile(profile) {
    profile.updatedAt = new Date().toISOString();
    const profiles = await this.getAllProfiles();
    const index = profiles.findIndex(p => p.id === profile.id);
    if (index >= 0) {
      profiles[index] = profile;
    } else {
      profiles.push(profile);
    }
    await chrome.storage.local.set({ [this.STORAGE_KEYS.PROFILES]: profiles });

    // If this is the first profile, set it as active
    const activeId = await this.getActiveProfileId();
    if (!activeId) {
      await this.setActiveProfile(profile.id);
    }
  },

  /**
   * Set the active profile by ID.
   * @param {string} profileId
   * @returns {Promise<void>}
   */
  async setActiveProfile(profileId) {
    await chrome.storage.local.set({ [this.STORAGE_KEYS.ACTIVE_PROFILE_ID]: profileId });
  },

  /**
   * Delete a profile by ID.
   * @param {string} profileId
   * @returns {Promise<void>}
   */
  async deleteProfile(profileId) {
    let profiles = await this.getAllProfiles();
    profiles = profiles.filter(p => p.id !== profileId);
    await chrome.storage.local.set({ [this.STORAGE_KEYS.PROFILES]: profiles });

    // If we deleted the active profile, switch to the first remaining
    const activeId = await this.getActiveProfileId();
    if (activeId === profileId) {
      const newActiveId = profiles.length > 0 ? profiles[0].id : null;
      if (newActiveId) {
        await this.setActiveProfile(newActiveId);
      } else {
        await chrome.storage.local.remove(this.STORAGE_KEYS.ACTIVE_PROFILE_ID);
      }
    }
  },

  /**
   * Duplicate a profile with a new name.
   * @param {string} profileId - ID of the profile to duplicate
   * @param {string} newName - Name for the duplicate
   * @returns {Promise<Object>} The new profile
   */
  async duplicateProfile(profileId, newName) {
    const profiles = await this.getAllProfiles();
    const original = profiles.find(p => p.id === profileId);
    if (!original) throw new Error('Profile not found');

    const duplicate = JSON.parse(JSON.stringify(original));
    duplicate.id = 'profile_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    duplicate.name = newName;
    duplicate.createdAt = new Date().toISOString();
    duplicate.updatedAt = new Date().toISOString();

    await this.saveProfile(duplicate);
    return duplicate;
  },

  /**
   * Update a single field in the active profile.
   * @param {string} path - Dot-notation path like "personal.fullName"
   * @param {string} value - The value to set
   * @returns {Promise<void>}
   */
  async updateField(path, value) {
    const profile = await this.getActiveProfile();
    if (!profile) throw new Error('No active profile');

    const parts = path.split('.');
    let current = profile.data;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!(parts[i] in current)) {
        current[parts[i]] = {};
      }
      current = current[parts[i]];
    }
    current[parts[parts.length - 1]] = value;

    await this.saveProfile(profile);
  },

  /**
   * Add a custom field to the active profile.
   * @param {string} key - Field key
   * @param {string} value - Field value
   * @param {string} label - Display label
   * @returns {Promise<void>}
   */
  async addCustomField(key, value, label) {
    const profile = await this.getActiveProfile();
    if (!profile) throw new Error('No active profile');

    if (!profile.data.custom) profile.data.custom = {};
    profile.data.custom[key] = { value, label };
    await this.saveProfile(profile);
  },

  /**
   * Remove a custom field from the active profile.
   * @param {string} key - Field key to remove
   * @returns {Promise<void>}
   */
  async removeCustomField(key) {
    const profile = await this.getActiveProfile();
    if (!profile) throw new Error('No active profile');

    if (profile.data.custom && key in profile.data.custom) {
      delete profile.data.custom[key];
      await this.saveProfile(profile);
    }
  },

  /**
   * Export profile as a JSON object (for download).
   * @param {string} profileId
   * @returns {Promise<Object>}
   */
  async exportProfile(profileId) {
    const profiles = await this.getAllProfiles();
    const profile = profiles.find(p => p.id === profileId);
    if (!profile) throw new Error('Profile not found');

    return {
      exportVersion: 1,
      exportedAt: new Date().toISOString(),
      profile: profile
    };
  },

  /**
   * Import a profile from a JSON object.
   * @param {Object} importData - The imported data
   * @returns {Promise<Object>} The imported profile
   */
  async importProfile(importData) {
    if (!importData || !importData.profile) {
      throw new Error('Invalid import data');
    }

    const profile = importData.profile;
    // Assign a new ID to avoid conflicts
    profile.id = 'profile_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    profile.name = profile.name + ' (Imported)';
    profile.updatedAt = new Date().toISOString();

    await this.saveProfile(profile);
    return profile;
  },

  /**
   * Delete all stored data.
   * @returns {Promise<void>}
   */
  async deleteAllData() {
    await chrome.storage.local.clear();
  },

  /**
   * Check if this is the first run (no profiles exist).
   * @returns {Promise<boolean>}
   */
  async isFirstRun() {
    const profiles = await this.getAllProfiles();
    return profiles.length === 0;
  },

  /**
   * Set an optional PIN for sensitive field protection.
   * Stores a hash of the PIN, not the PIN itself.
   * @param {string} pin - The PIN to set
   * @returns {Promise<void>}
   */
  async setPIN(pin) {
    const encoder = new TextEncoder();
    const data = encoder.encode(pin);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

    await chrome.storage.local.set({ [this.STORAGE_KEYS.PIN_HASH]: hashHex });
  },

  /**
   * Verify a PIN.
   * @param {string} pin - The PIN to verify
   * @returns {Promise<boolean>}
   */
  async verifyPIN(pin) {
    const result = await chrome.storage.local.get(this.STORAGE_KEYS.PIN_HASH);
    const storedHash = result[this.STORAGE_KEYS.PIN_HASH];
    if (!storedHash) return true; // No PIN set

    const encoder = new TextEncoder();
    const data = encoder.encode(pin);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

    return hashHex === storedHash;
  },

  /**
   * Check if a PIN is set.
   * @returns {Promise<boolean>}
   */
  async hasPIN() {
    const result = await chrome.storage.local.get(this.STORAGE_KEYS.PIN_HASH);
    return !!result[this.STORAGE_KEYS.PIN_HASH];
  },

  /**
   * Remove the PIN.
   * @returns {Promise<void>}
   */
  async removePIN() {
    await chrome.storage.local.remove([this.STORAGE_KEYS.PIN_HASH, this.STORAGE_KEYS.ENCRYPTION_SALT]);
  },

  /**
   * Mask a sensitive value for display.
   * @param {string} value - The value to mask
   * @returns {string} Masked value
   */
  maskValue(value) {
    if (!value || value.length <= 4) return '••••';
    const visible = value.slice(-4);
    const masked = '•'.repeat(Math.min(value.length - 4, 8));
    return masked + visible;
  }
};

// Make available in different contexts
if (typeof window !== 'undefined') {
  window.ProfileStore = ProfileStore;
}
