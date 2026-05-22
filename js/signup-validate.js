(function (root) {
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function validateSignup(form) {
    const errors = {};
    const email = String(form.email || '').trim();
    if (!email) {
      errors.email = 'signup_error_required';
    } else if (!EMAIL_RE.test(email) || email.length > 254) {
      errors.email = 'signup_error_invalid_email';
    }

    for (const [field, max] of [['firstName', 100], ['lastName', 100], ['companyName', 255]]) {
      const v = String(form[field] || '').trim();
      if (!v || v.length > max) errors[field] = 'signup_error_required';
    }

    return { ok: Object.keys(errors).length === 0, errors };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { validateSignup };
  } else if (typeof window !== 'undefined') {
    root.validateSignup = validateSignup;
  }
})(typeof window !== 'undefined' ? window : globalThis);
