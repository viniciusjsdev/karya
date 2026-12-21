// Evaluate declarative numeric steps; do not execute formulas or external code.
const operations = {
  add: (a, b) => a + b,
  subtract: (a, b) => a - b,
  multiply: (a, b) => a * b,
  divide: (a, b) => a / b,
};
const text = (x) => typeof x === "string" && x.trim().length > 0;
const validId = (x) => typeof x === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x);
const check = (condition, message) => { if (!condition) throw new Error(message); };

export function evaluateCalculations(bundle, researchId, evidenceIds) {
  check(bundle?.schema_version === "1.0" && bundle.research_id === researchId
    && Array.isArray(bundle.items) && bundle.items.length > 0, "Invalid calculations bundle or research ID mismatch.");
  const evidence = new Set(evidenceIds);
  const names = new Set();
  const items = bundle.items.map((item) => {
    check(validId(item?.calculation_id) && !names.has(item.calculation_id) && text(item.title)
      && text(item.decision_use) && Array.isArray(item.inputs) && item.inputs.length
      && Array.isArray(item.steps) && item.steps.length, "Invalid or duplicate calculation.");
    names.add(item.calculation_id);
    const values = new Map();
    const inputs = item.inputs.map((input) => {
      check(validId(input?.id) && !values.has(input.id) && Number.isFinite(input.value) && text(input.unit),
        "Calculation input must have a unique ID, finite value and unit.");
      const { id, value, unit, evidence_id, assumption } = input;
      check(Boolean(evidence_id && evidence.has(evidence_id)) !== Boolean(text(assumption))
        && (!evidence_id || evidence.has(evidence_id)), "Each calculation input needs one existing evidence ID or an explicit assumption.");
      values.set(id, value);
      return { id, value, unit, ...(evidence_id ? { evidence_id } : { assumption }) };
    });
    const steps = item.steps.map((step) => {
      check(validId(step?.id) && !values.has(step.id) && text(step.unit) && Object.hasOwn(operations, step.op)
        && Array.isArray(step.args) && step.args.length === 2 && step.args.every((ref) => values.has(ref)),
      "Calculation step must use a supported operation and two existing input or step IDs.");
      const value = operations[step.op](...step.args.map((ref) => values.get(ref)));
      check(Number.isFinite(value), "Calculation produced a nonfinite result.");
      values.set(step.id, value);
      return { id: step.id, op: step.op, args: step.args, unit: step.unit, value };
    });
    const result = steps.find((step) => step.id === item.result_id);
    check(result && (item.decimals === undefined || (Number.isInteger(item.decimals) && item.decimals >= 0 && item.decimals <= 10)),
      "Calculation result must reference a step and use 0 through 10 decimals if rounding.");
    const value = item.decimals === undefined ? result.value : Number(result.value.toFixed(item.decimals));
    return { calculation_id: item.calculation_id, title: item.title, decision_use: item.decision_use, inputs, steps,
      result_id: result.id, ...(item.decimals === undefined ? {} : { decimals: item.decimals }), result: { value, unit: result.unit } };
  });
  return { schema_version: "1.0", research_id: researchId, items };
}
