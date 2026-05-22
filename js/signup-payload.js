(function (root) {
  const NULL_FIELDS = ['website', 'phone', 'primaryContactEmail', 'addressLine1', 'addressLine2', 'city', 'stateRegion', 'postalCode', 'taxId'];

  function emptyToNull(v) {
    if (v === undefined || v === null) return null;
    const t = String(v).trim();
    return t === '' ? null : t;
  }

  function buildSignupPayload(form, timezone) {
    const payload = {
      email: String(form.email || '').trim().toLowerCase(),
      firstName: String(form.firstName || '').trim(),
      lastName: String(form.lastName || '').trim(),
      companyName: String(form.companyName || '').trim(),
      industry: emptyToNull(form.industry),
      companySize: emptyToNull(form.companySize),
      country: emptyToNull(form.country),
      language: emptyToNull(form.language),
      timezone: emptyToNull(timezone),
    };
    for (const k of NULL_FIELDS) payload[k] = null;
    return payload;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buildSignupPayload };
  } else if (typeof window !== 'undefined') {
    root.buildSignupPayload = buildSignupPayload;
  }
})(typeof window !== 'undefined' ? window : globalThis);
