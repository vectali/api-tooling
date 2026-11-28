// Project the contract's supported JSON Schema 2020-12 constraints to OAS 3.0
// for generators whose OAS 3.1 support is experimental. Never alter the public asset.
export function projectSchema(source) {
  function visit(value) {
    if (Array.isArray(value)) return value.map(visit);
    if (!value || typeof value !== "object") return value;
    let result = Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, visit(v)]),
    );
    if (Object.hasOwn(result, "const")) {
      const constant = result.const;
      result.enum = [constant];
      result.type ??=
        typeof constant === "number"
          ? Number.isInteger(constant)
            ? "integer"
            : "number"
          : typeof constant;
      delete result.const;
    }
    if (result.anyOf) {
      const alternatives = result.anyOf;
      if (
        alternatives.every(
          (s) => s.enum?.length === 1 && s.type === alternatives[0].type,
        )
      ) {
        result = {
          ...result,
          type: alternatives[0].type,
          enum: alternatives.flatMap((s) => s.enum),
        };
        delete result.anyOf;
      } else if (
        alternatives.length === 2 &&
        alternatives.some((s) => s.type === "null")
      ) {
        result = {
          ...result,
          ...alternatives.find((s) => s.type !== "null"),
          nullable: true,
        };
        delete result.anyOf;
      } else throw new Error("Review unsupported anyOf before generating SDKs");
    }
    for (const keyword of ["exclusiveMinimum", "exclusiveMaximum"]) {
      if (typeof result[keyword] === "number") {
        result[keyword === "exclusiveMinimum" ? "minimum" : "maximum"] =
          result[keyword];
        result[keyword] = true;
      }
    }
    return result;
  }
  const projected = visit(source);
  projected.openapi = "3.0.3";
  return projected;
}
