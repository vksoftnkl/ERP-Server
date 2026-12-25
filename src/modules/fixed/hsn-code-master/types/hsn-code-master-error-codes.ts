/**
 * Notes 119 / 127 §5 — every HSN Code Master refusal carries one of these in
 * `errors[].code`; the client words its box by the code alone. A code keeps its
 * meaning forever: a new refusal gets a new member.
 */
export enum HsnCodeMasterErrorCode {
  /** No HSN row matches the hsnId / hsnCode filter asked for (404). */
  NOT_FOUND = 'HSN_CODE_NOT_FOUND',
  /** hsnCode is not 4, 6 or 8 digits. */
  CODE_INVALID = 'HSN_CODE_INVALID',
  /** A new code that is in the list already, switched off or not (409). */
  CODE_EXISTS = 'HSN_CODE_EXISTS',
  /** An update that names another code than the row has: a code never changes. */
  CODE_LOCKED = 'HSN_CODE_LOCKED',
  /** hsnName was blank. */
  NAME_REQUIRED = 'HSN_NAME_REQUIRED',
}
