import {
  CLUB_TEMPLATE_KEYS,
  LEADERSHIP_ROLE_TIERS,
  WEBSITE_SECTION_TYPES,
} from '../api/clubPlatform.js';

export function isValidOptionalHttpUrl(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return true;
  if (cleaned.length > 500) return false;
  try {
    const parsed = new URL(cleaned);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function reorderItems(list = [], fromIndex, toIndex) {
  const items = Array.isArray(list) ? [...list] : [];
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items;
  }
  const [moved] = items.splice(fromIndex, 1);
  items.splice(toIndex, 0, moved);
  return items.map((item, idx) => ({ ...item, display_order: idx }));
}

export function createEmptyWebsiteSection(index = 0) {
  return {
    id: `sec-${Date.now()}-${index}`,
    type: 'ABOUT',
    title: 'New Section',
    body: '',
    image_url: '',
    visible: true,
    display_order: index,
  };
}

export function validateWebsiteDraftPayload({
  templateKey = 'minimal',
  coverImageUrl = '',
  contactEmail = '',
  socialLinks = {},
  sections = [],
} = {}) {
  const errors = [];
  if (!CLUB_TEMPLATE_KEYS.includes(templateKey)) {
    errors.push('Select a valid club template.');
  }
  if (!isValidOptionalHttpUrl(coverImageUrl)) {
    errors.push('Cover image URL must be a valid http:// or https:// URL (max 500 chars).');
  }

  const cleanedSocials = {};
  for (const [key, val] of Object.entries(socialLinks || {})) {
    const cleanedKey = String(key || '').trim().toLowerCase();
    const cleanedVal = String(val || '').trim();
    if (!cleanedKey || !cleanedVal) continue;
    if (!isValidOptionalHttpUrl(cleanedVal)) {
      errors.push(`Social link "${cleanedKey}" must be a valid http:// or https:// URL.`);
    } else {
      cleanedSocials[cleanedKey] = cleanedVal;
    }
  }

  const cleanedSections = (Array.isArray(sections) ? sections : []).map((s, idx) => {
    const type = WEBSITE_SECTION_TYPES.includes(s?.type) ? s.type : 'CUSTOM';
    const title = String(s?.title || '').trim();
    const body = String(s?.body || '').trim();
    const imageUrl = String(s?.image_url || '').trim();

    if (!title) {
      errors.push(`Section #${idx + 1} requires a title.`);
    }
    if (!isValidOptionalHttpUrl(imageUrl)) {
      errors.push(`Section #${idx + 1} image URL must be a valid http:// or https:// URL.`);
    }
    return {
      id: String(s?.id || `sec-${idx}`).slice(0, 64),
      type,
      title,
      body: body || null,
      image_url: imageUrl || null,
      visible: Boolean(s?.visible ?? true),
      display_order: idx,
    };
  });

  if (errors.length > 0) {
    return { valid: false, payload: null, errors };
  }

  return {
    valid: true,
    payload: {
      template_key: templateKey,
      cover_image_url: String(coverImageUrl || '').trim() || null,
      contact_email: String(contactEmail || '').trim() || null,
      social_links: cleanedSocials,
      theme: {},
      sections: cleanedSections,
    },
    errors: [],
  };
}

export function validateLeadershipPayload({
  fullName = '',
  roleTitle = '',
  roleTier = 'BOARD',
  bio = '',
  photoUrl = '',
  contactEmail = '',
  displayOrder = 0,
  isActive = true,
} = {}) {
  const errors = [];
  const cleanedName = String(fullName || '').trim();
  const cleanedRole = String(roleTitle || '').trim();
  const cleanedBio = String(bio || '').trim();
  const cleanedPhoto = String(photoUrl || '').trim();
  const cleanedEmail = String(contactEmail || '').trim();

  if (cleanedName.length < 2) {
    errors.push('Full name must be at least 2 characters.');
  }
  if (cleanedRole.length < 2) {
    errors.push('Role title must be at least 2 characters.');
  }
  if (!LEADERSHIP_ROLE_TIERS.includes(roleTier)) {
    errors.push('Select a valid role tier (PRESIDENT, MANAGER, or BOARD).');
  }
  if (!isValidOptionalHttpUrl(cleanedPhoto)) {
    errors.push('Profile photo URL must be a valid http:// or https:// URL.');
  }

  if (errors.length > 0) {
    return { valid: false, payload: null, errors };
  }

  return {
    valid: true,
    payload: {
      full_name: cleanedName,
      role_title: cleanedRole,
      role_tier: roleTier,
      bio: cleanedBio || null,
      photo_url: cleanedPhoto || null,
      contact_email: cleanedEmail || null,
      display_order: Math.max(0, Number.parseInt(displayOrder, 10) || 0),
      is_active: Boolean(isActive),
    },
    errors: [],
  };
}

export function sortLeadershipMembers(members = []) {
  const rank = { PRESIDENT: 0, MANAGER: 1, BOARD: 2 };
  return [...(Array.isArray(members) ? members : [])].sort((a, b) => {
    const rDiff = (rank[a?.role_tier] ?? 99) - (rank[b?.role_tier] ?? 99);
    if (rDiff !== 0) return rDiff;
    const oDiff = (a?.display_order ?? 0) - (b?.display_order ?? 0);
    if (oDiff !== 0) return oDiff;
    return String(a?.full_name || '').localeCompare(String(b?.full_name || ''));
  });
}

export function validateEventLocationsPayload(locations = []) {
  const errors = [];
  const cleaned = (Array.isArray(locations) ? locations : []).map((loc, idx) => {
    const name = String(loc?.name || '').trim();
    const address = String(loc?.address || '').trim();
    const mapUrl = String(loc?.map_url || '').trim();
    const latRaw = String(loc?.latitude ?? '').trim();
    const lngRaw = String(loc?.longitude ?? '').trim();

    if (!name) {
      errors.push(`Location #${idx + 1} requires a name.`);
    }
    if (!isValidOptionalHttpUrl(mapUrl)) {
      errors.push(`Location #${idx + 1} map URL must be a valid http:// or https:// URL.`);
    }

    let lat = null;
    if (latRaw !== '') {
      const n = Number(latRaw);
      if (Number.isNaN(n) || n < -90 || n > 90) {
        errors.push(`Location #${idx + 1} latitude must be between -90 and 90.`);
      } else {
        lat = n;
      }
    }

    let lng = null;
    if (lngRaw !== '') {
      const n = Number(lngRaw);
      if (Number.isNaN(n) || n < -180 || n > 180) {
        errors.push(`Location #${idx + 1} longitude must be between -180 and 180.`);
      } else {
        lng = n;
      }
    }

    return {
      name,
      address: address || null,
      map_url: mapUrl || null,
      latitude: lat,
      longitude: lng,
      display_order: idx,
    };
  });

  if (errors.length > 0) {
    return { valid: false, locations: null, errors };
  }
  return { valid: true, locations: cleaned, errors: [] };
}
