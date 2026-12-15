const mongoose = require("mongoose");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validationError(message, details = []) {
  const err = new Error(message);
  err.statusCode = 400;
  if (details.length > 0) err.details = details;
  return err;
}

function validateObjectIdParams(...paramNames) {
  return (req, _res, next) => {
    for (const param of paramNames) {
      const value = req.params?.[param];
      if (!value || !mongoose.isValidObjectId(String(value))) {
        return next(validationError(`Invalid ${param} identifier.`));
      }
    }
    return next();
  };
}

function validateField(key, value, rule) {
  if (value === undefined || value === null) {
    if (rule.required) {
      return `${key} is required.`;
    }
    return null;
  }

  switch (rule.type) {
    case "string": {
      if (typeof value !== "string") return `${key} must be a string.`;
      const val = rule.trim ? value.trim() : value;
      if (rule.required && val.length === 0) return `${key} cannot be empty.`;
      if (rule.minLength !== undefined && val.length < rule.minLength) {
        return `${key} must be at least ${rule.minLength} characters.`;
      }
      if (rule.maxLength !== undefined && val.length > rule.maxLength) {
        return `${key} cannot exceed ${rule.maxLength} characters.`;
      }
      if (rule.pattern && !rule.pattern.test(val)) {
        return rule.patternMessage || `${key} has an invalid format.`;
      }
      if (rule.enum && !rule.enum.includes(val)) {
        return `${key} must be one of: ${rule.enum.join(", ")}.`;
      }
      return null;
    }
    case "email": {
      if (typeof value !== "string") return `${key} must be a valid email address.`;
      const trimmed = value.trim().toLowerCase();
      if (trimmed.length === 0 || trimmed.length > 254 || !EMAIL_RE.test(trimmed)) {
        return `${key} must be a valid email address.`;
      }
      return null;
    }
    case "number": {
      const num = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(num)) return `${key} must be a finite number.`;
      if (rule.integer && !Number.isInteger(num)) return `${key} must be an integer.`;
      if (rule.min !== undefined && num < rule.min) return `${key} must be >= ${rule.min}.`;
      if (rule.max !== undefined && num > rule.max) return `${key} must be <= ${rule.max}.`;
      return null;
    }
    case "boolean": {
      if (typeof value !== "boolean") return `${key} must be a boolean.`;
      return null;
    }
    case "objectId": {
      if (typeof value !== "string" || !mongoose.isValidObjectId(value)) {
        return `${key} must be a valid ID.`;
      }
      return null;
    }
    case "stringArray": {
      if (!Array.isArray(value)) return `${key} must be an array of strings.`;
      if (rule.maxItems !== undefined && value.length > rule.maxItems) {
        return `${key} supports at most ${rule.maxItems} items.`;
      }
      for (const item of value) {
        if (typeof item !== "string") return `Each entry in ${key} must be a string.`;
        if (rule.itemMaxLength && item.length > rule.itemMaxLength) {
          return `Entries in ${key} cannot exceed ${rule.itemMaxLength} characters.`;
        }
      }
      return null;
    }
    case "date": {
      if (value === "") return null;
      const d = new Date(value);
      if (Number.isNaN(d.getTime())) return `${key} must be a valid date.`;
      return null;
    }
    default:
      return null;
  }
}

/**
 * Schema validation middleware for req.body.
 * @param {Record<string, object>} fields
 * @param {{ rejectUnknown?: boolean, forbidFields?: string[] }} [options]
 */
function validateBody(fields, options = {}) {
  const { rejectUnknown = false, forbidFields = [] } = options;

  return (req, _res, next) => {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return next(validationError("Request body must be a JSON object."));
    }

    for (const forbidden of forbidFields) {
      if (Object.prototype.hasOwnProperty.call(body, forbidden)) {
        return next(validationError(`Field '${forbidden}' cannot be set by client.`));
      }
    }

    if (rejectUnknown) {
      const allowed = new Set(Object.keys(fields));
      for (const key of Object.keys(body)) {
        if (!allowed.has(key)) {
          return next(validationError(`Unexpected field '${key}' in request.`));
        }
      }
    }

    for (const [key, rule] of Object.entries(fields)) {
      const msg = validateField(key, body[key], rule);
      if (msg) return next(validationError(msg));
    }

    return next();
  };
}

module.exports = {
  validateObjectIdParams,
  validateBody,
};
