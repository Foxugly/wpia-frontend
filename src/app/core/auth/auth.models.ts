import type { User } from '../../api';

export type { User };

/** Outcome of the password step: which second-factor page comes next. */
export type LoginStep =
  | { kind: 'verify'; mfaToken: string }
  | { kind: 'setup'; mfaToken: string }
  /** Accounts without a second factor (players): the password step signs in. */
  | { kind: 'signed_in' };

/** A password step that still needs the second factor (the /mfa hand-off). */
export type MfaStep = Exclude<LoginStep, { kind: 'signed_in' }>;

/** TOTP enrolment payload (`mfa/setup/`), camelCased. `qrSvg` is a `data:` URI. */
export interface MfaSetup {
  otpauthUri: string;
  secret: string;
  qrSvg: string;
}
