/**
 * Every refusal in the runtime is a RuntimeFault with a stable code, so a page can
 * explain it to a person and a test can assert on it. A fault always means "nothing
 * further ran", except `outcome-unknown`, which means a write may have happened.
 */
export class RuntimeFault extends Error {
  /**
   * @param {string} code  Stable, kebab-case.
   * @param {string} message  One or two plain sentences, safe to show to a visitor.
   * @param {Record<string, unknown>} [detail]
   */
  constructor(code, message, detail = {}) {
    super(message);
    this.name = "RuntimeFault";
    this.code = code;
    this.detail = detail;
  }
}

/** @param {unknown} error @returns {string} */
export function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

/** @param {unknown} error @returns {string} */
export function codeOf(error) {
  return error instanceof RuntimeFault ? error.code : "failed";
}
