import type { Detector } from '../types';
import { cloudTokenDetector } from './cloud-token';
import { creditCardDetector } from './credit-card';
import { databaseUrlDetector } from './database-url';
import { emailDetector } from './email';
import { ibanDetector } from './iban';
import { internalHostnameDetector } from './internal-hostname';
import { jwtDetector } from './jwt';
import { passwordAssignmentDetector } from './password-assignment';
import { phoneDetector } from './phone';
import { privateIpDetector } from './private-ip';
import { privateKeyDetector } from './private-key';
import { urlCredentialsDetector } from './url-credentials';

/** Explicit rather than filesystem-scanned: nothing fires unless it's listed here. */
export const DETECTORS: readonly Detector[] = [
  privateKeyDetector,
  databaseUrlDetector,
  cloudTokenDetector,
  jwtDetector,
  urlCredentialsDetector,
  passwordAssignmentDetector,
  privateIpDetector,
  internalHostnameDetector,
  creditCardDetector,
  ibanDetector,
  phoneDetector,
  emailDetector,
];
