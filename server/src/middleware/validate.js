const schemas = require("../validators/schemas");

// validate(schema, "body" | "query" | "params") — replaces the input with the parsed (typed, trimmed) value.
const validate = (schema, source = "body") => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) return next(result.error);
  if (source === "query") req.validatedQuery = result.data;
  else req[source] = result.data;
  next();
};

// Rejects malformed ObjectIds with 404 before they reach Mongoose.
const validateIdParam = (req, res, next) => {
  const ok = schemas.objectId.safeParse(req.params.id).success;
  if (!ok) return res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Task not found" } });
  next();
};

module.exports = { validate, validateIdParam };
