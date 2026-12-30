function valueEquals(actual, expected) {
  if (Array.isArray(actual)) return actual.includes(expected);
  if (actual instanceof Date && expected) return actual.toISOString() === new Date(expected).toISOString();
  return actual === expected;
}

function compare(actual, expected) {
  const a = actual instanceof Date ? actual.getTime() : actual;
  const b = expected instanceof Date ? expected.getTime() : typeof a === 'number' ? Number(expected) : expected;
  if (typeof a === 'string' && typeof b === 'string' && !Number.isNaN(Date.parse(a)) && !Number.isNaN(Date.parse(b))) {
    return Date.parse(a) - Date.parse(b);
  }
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function matchesFilter(doc, filter = {}) {
  for (const [key, expected] of Object.entries(filter)) {
    if (key === '$or') {
      if (!expected.some((part) => matchesFilter(doc, part))) return false;
      continue;
    }
    if (key === '$and') {
      if (!expected.every((part) => matchesFilter(doc, part))) return false;
      continue;
    }
    const actual = key === 'id' ? doc.id : doc[key];
    if (expected && typeof expected === 'object' && !Array.isArray(expected) && !(expected instanceof Date)) {
      for (const [operator, operand] of Object.entries(expected)) {
        if (operator === '$in' && !operand.some((item) => valueEquals(actual, item))) return false;
        if (operator === '$nin' && operand.some((item) => valueEquals(actual, item))) return false;
        if (operator === '$ne' && valueEquals(actual, operand)) return false;
        if (operator === '$gt' && !(compare(actual, operand) > 0)) return false;
        if (operator === '$gte' && !(compare(actual, operand) >= 0)) return false;
        if (operator === '$lt' && !(compare(actual, operand) < 0)) return false;
        if (operator === '$lte' && !(compare(actual, operand) <= 0)) return false;
        if (operator === '$contains') {
          if (typeof actual !== 'string' || !actual.toLowerCase().includes(String(operand).toLowerCase())) return false;
        }
        if (operator === '$exists' && (actual !== undefined && actual !== null) !== Boolean(operand)) return false;
      }
      continue;
    }
    if (!valueEquals(actual, expected)) return false;
  }
  return true;
}

export function sortDocs(docs, sort = {}) {
  const entries = Object.entries(sort);
  if (!entries.length) return docs;
  return [...docs].sort((a, b) => {
    for (const [key, direction] of entries) {
      const result = compare(a[key], b[key]);
      if (result) return direction < 0 ? -result : result;
    }
    return 0;
  });
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function toMongoFilter(filter = {}) {
  const result = {};
  for (const [key, expected] of Object.entries(filter)) {
    if (key === '$or' || key === '$and') {
      result[key] = expected.map((part) => toMongoFilter(part));
      continue;
    }
    const mongoKey = key === 'id' ? '_id' : key;
    if (expected && typeof expected === 'object' && !Array.isArray(expected) && !(expected instanceof Date)) {
      const translated = {};
      for (const [operator, operand] of Object.entries(expected)) {
        if (operator === '$contains') translated.$regex = escapeRegExp(operand);
        else if (operator === '$exists') translated.$exists = operand;
        else translated[operator] = operand;
      }
      if (translated.$regex) translated.$options = 'i';
      result[mongoKey] = translated;
    } else {
      result[mongoKey] = expected;
    }
  }
  return result;
}

export function cloneDoc(doc) {
  if (!doc) return null;
  const copy = { ...doc };
  if (Buffer.isBuffer(copy.data)) copy.data = Buffer.from(copy.data);
  if (Array.isArray(copy.participantIds)) copy.participantIds = [...copy.participantIds];
  if (Array.isArray(copy.attachmentIds)) copy.attachmentIds = [...copy.attachmentIds];
  if (Array.isArray(copy.attachments)) copy.attachments = copy.attachments.map((item) => ({ ...item }));
  return copy;
}
