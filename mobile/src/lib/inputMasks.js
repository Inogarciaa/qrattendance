const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25;

function digitsOnly(value, max) {
  return String(value ?? "").replace(/\D/g, "").slice(0, max);
}

/** Keeps a school ID in the 18-2469-353 shape while the person types. */
export function maskSchoolId(value) {
  const digits = digitsOnly(value, 9);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`;
}

/** Mirrors the API's rule: 9 digits, shown as 18-2469-353. */
export function schoolIdError(value) {
  const text = String(value ?? "").trim();
  if (!text) return "Enter your school ID.";
  if (!/^\d{2}-\d{4}-\d{3}$/.test(text)) return "School ID must be 9 digits, like 18-2469-353.";
  return "";
}

/** Mirrors the API: a real YYYY-MM-DD date for someone aged 10-100. */
export function birthdateError(value) {
  const text = String(value ?? "").trim();
  if (!text) return "Enter your birthdate.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return "Birthdate must be YYYY-MM-DD, like 2003-04-12.";
  }

  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    return "That date does not exist. Use YYYY-MM-DD, like 2003-04-12.";
  }

  const age = (Date.now() - date.getTime()) / MS_PER_YEAR;
  if (age < 10 || age > 100) return "Birthdate must be between 10 and 100 years ago.";
  return "";
}
