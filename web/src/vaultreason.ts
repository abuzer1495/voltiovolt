// SPDX-License-Identifier: AGPL-3.0-or-later
// The Vault status reason comes from the Go side as a fixed English
// text (internal/vault). The Security screen shows it in the current
// language (GUI checklist row 22); an unknown reason stays as it is.

/** VAULT_REASONS maps each reason text of internal/vault to an i18n slug. */
export const VAULT_REASONS: Record<string, string> = {
  'no DEK': 'noDek',
  'primary unit failed': 'fallback',
  'store error': 'storeError',
  'host binding failed': 'hostBinding',
  'key mode host: no TPM2 (SEC-005)': 'hostNoTpm',
  'key mode file: Secret Service is not available': 'fileNoSecretService',
  'key mode unknown': 'unknownMode',
  'DEK file from another operating system': 'foreignDek',
};

/** vaultReasonSlug returns the i18n slug of a reason, or '' for an unknown reason. */
export function vaultReasonSlug(reason: string): string {
  return VAULT_REASONS[reason] ?? '';
}
