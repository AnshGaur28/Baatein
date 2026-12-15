const { z } = require('zod');
const { badRequest } = require('./errors');

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid id');

function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
    throw badRequest(details[0].message, details);
  }
  return result.data;
}

// Puts the checked values on req.input, since req.query is read-only in Express 5.
const validate = (schemas) => (req, _res, next) => {
  req.input = {};
  for (const [part, schema] of Object.entries(schemas)) {
    req.input[part] = parse(schema, req[part] ?? {});
  }
  next();
};

module.exports = { parse, validate, objectId };
