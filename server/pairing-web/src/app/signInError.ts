import {FirebaseError} from 'firebase/app';

/** Setup problems are the site owner's to fix: visitors get a next step, and the console keeps the code. */
export function signInErrorMessage(error: unknown): string {
  if (!(error instanceof FirebaseError)) return 'Google sign-in failed. Please try again.';
  switch (error.code) {
    case 'auth/unauthorized-domain':
      return 'Sign-in does not work at this address. Open the site from the QR code on your TV.';
    case 'auth/operation-not-allowed':
      return 'Google sign-in is switched off right now. Please try again later.';
    case 'auth/network-request-failed':
      return 'Could not reach Google sign-in. Check your connection and try again.';
    case 'auth/web-storage-unsupported':
      return 'This browser blocks the storage needed for sign-in. Try Chrome or Safari.';
    case 'auth/invalid-credential':
      if (/invalid_client|client secret is invalid/i.test(error.message)) {
        return 'Google sign-in is not working right now. Please try again later.';
      }
      return 'Google sign-in could not verify your account. Please try again.';
    default:
      return `Google sign-in failed (${error.code}). Please try again.`;
  }
}
