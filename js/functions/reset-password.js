
const admin = require('firebase-admin');


// =============================================================================
// CONSTANTS
// =============================================================================

// CORS headers included in every response so the browser can read the reply
// even though it is coming from a different domain (the Netlify function URL).
const CORS_HEADERS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Minimum allowed password length — mirrors Firebase Auth's own minimum.
const MINIMUM_PASSWORD_LENGTH = 6;


// =============================================================================
// FIREBASE ADMIN SETUP
// =============================================================================

// Initialize the Firebase Admin SDK only once.
// Netlify may reuse the same Node.js process across multiple requests (warm
// starts), so we guard against calling initializeApp() a second time.
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId:   process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,

      // Netlify stores environment variables as single-line strings, so the
      // literal "\n" sequences in the private key must be converted back to
      // real newline characters before the key can be used.
      privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    }),
  });
}


// =============================================================================
// RESPONSE HELPERS
// =============================================================================

/**
 * Builds a standard HTTP response with JSON body and CORS headers.
 *
 * @param {number} httpStatusCode  – e.g. 200, 400, 403, 404, 500
 * @param {object} responseBody    – the object to serialise as JSON
 * @returns {object} Netlify response object
 */
function buildJsonResponse(httpStatusCode, responseBody) {
  return {
    statusCode: httpStatusCode,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(responseBody),
  };
}


// =============================================================================
// MAIN HANDLER
// =============================================================================

/**
 * Netlify serverless function entry point.
 * Called automatically by Netlify when a request hits this function's URL.
 *
 * Handles:
 *   OPTIONS – preflight CORS request (browser sends this before the real POST)
 *   POST    – the actual password-reset request
 *   Other   – rejected with 405 Method Not Allowed
 */
exports.handler = async (event) => {

  // ── Handle CORS preflight ──
  // Browsers send an OPTIONS request first to check whether the server allows
  // cross-origin requests. We respond immediately with the CORS headers.
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  // ── Reject non-POST requests ──
  if (event.httpMethod !== 'POST') {
    return buildJsonResponse(405, { code: 'method-not-allowed' });
  }

  try {
    // ── Parse and validate the request body ──
    const {
      key:         firestoreDocumentKey,
      code:        otpCodeEnteredByUser,
      email:       emailAddress,
      newPassword: newPasswordChosenByUser,
    } = JSON.parse(event.body || '{}');

    const requestIsMissingRequiredFields =
      !firestoreDocumentKey ||
      !otpCodeEnteredByUser ||
      !emailAddress         ||
      !newPasswordChosenByUser;

    const newPasswordIsTooShort =
      newPasswordChosenByUser?.length < MINIMUM_PASSWORD_LENGTH;

    if (requestIsMissingRequiredFields || newPasswordIsTooShort) {
      return buildJsonResponse(400, { code: 'auth/invalid-argument' });
    }

    // ── Load the OTP document from Firestore ──
    // The document was created in Step 1 (firebaseSendPasswordResetCode).
    // It contains the code, its expiry timestamp, and the email it was sent to.
    const firestoreDatabase     = admin.firestore();
    const resetDocumentRef      = firestoreDatabase.doc(`passwordResets/${firestoreDocumentKey}`);
    const resetDocumentSnapshot = await resetDocumentRef.get();

    // If the document is missing, the code has already been used or never existed.
    if (!resetDocumentSnapshot.exists) {
      return buildJsonResponse(404, { code: 'auth/code-expired' });
    }

    const {
      code:      storedOtpCode,
      expiresAt: otpExpiryTimestamp,
      email:     emailAddressTheCodeWasSentTo,
    } = resetDocumentSnapshot.data();

    // ── Re-verify the OTP on the server ──
    // Even though the browser already verified it in Step 2, we check again
    // here. The server is the authoritative gatekeeper — never trust the client.

    if (Date.now() > otpExpiryTimestamp) {
      return buildJsonResponse(403, { code: 'auth/code-expired' });
    }

    // Guard against someone supplying a valid code but a different email address
    // (which could let them reset a password they should not have access to).
    if (emailAddressTheCodeWasSentTo !== emailAddress) {
      return buildJsonResponse(403, { code: 'auth/wrong-code' });
    }

    if (otpCodeEnteredByUser !== storedOtpCode) {
      return buildJsonResponse(403, { code: 'auth/wrong-code' });
    }

    // ── Update the password via Firebase Admin SDK ──
    // getUserByEmail finds the Firebase Auth account that owns this email.
    // updateUser then sets the new password on that account.
    const firebaseAuthUser = await admin.auth().getUserByEmail(emailAddress);
    await admin.auth().updateUser(firebaseAuthUser.uid, {
      password: newPasswordChosenByUser,
    });

    // ── Delete the used OTP document ──
    // This prevents the same code from being used a second time.
    await resetDocumentRef.delete();

    return buildJsonResponse(200, { success: true });

  } catch (unexpectedError) {
    console.error('reset-password handler encountered an unexpected error:', unexpectedError);
    return buildJsonResponse(500, {
      code:   'auth/network-request-failed',
      detail: unexpectedError.message,
    });
  }
};
