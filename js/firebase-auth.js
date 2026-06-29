
//   1. CONFIG & SETUP
//   2. UTILITY HELPERS
//   3. EMAIL VERIFICATION (OTP)
//   4. AUTH – SIGN UP / LOG IN / LOG OUT
//   5. PASSWORD RESET
//   6. BADGES
//   7. GAME RESULTS & WORD OF THE DAY
//   8. LEADERBOARD & PROFILE
//   9. WEEKLY WORD VOTING
//  10. CONTACT FORM
//  11. ЗБОРОТВОРБА 2026 COMPETITION
//  12. AUTH STATE LISTENER (keeps localStorage in sync)
// =============================================================================

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';

import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  getDocs,
  addDoc,
  orderBy,
  limit,
  increment,
  arrayUnion,
  arrayRemove,
  deleteField,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';


// =============================================================================
// 1. CONFIG & SETUP
// =============================================================================

// ── EmailJS credentials ──
const EMAILJS_SERVICE_ID  = 'service_z4i26m1';
const EMAILJS_TEMPLATE_ID = 'template_gdglls9';
const EMAILJS_PUBLIC_KEY  = 'BDzL-zfRn0lbxeR7m';

// ── Firebase project credentials ──
const firebaseConfig = {
  apiKey:            'AIzaSyBM0_Ik34HZKLSxeUi_VOV8mMcAF4TxhLg',
  authDomain:        'zborci-e2e81.firebaseapp.com',
  projectId:         'zborci-e2e81',
  storageBucket:     'zborci-e2e81.firebasestorage.app',
  messagingSenderId: '310672426538',
  appId:             '1:310672426538:web:ecbaac861e43c768486553',
  measurementId:     'G-C5CNH469SN',
};

const firebaseApp      = initializeApp(firebaseConfig);
const firebaseAuth     = getAuth(firebaseApp);
const firestoreDatabase = getFirestore(firebaseApp);

// ── In-memory state ──
// These two variables hold temporary data between async steps.
// They are NOT stored in localStorage because they only live for one flow
// (e.g. sign-up → enter OTP → done).

// Holds the user who just registered or tried to log in but is not yet verified.
// Shape: { uid: string, email: string, username: string } | null
let pendingEmailVerificationUser = null;

// Holds the data needed during the 3-step password-reset flow.
// Shape: { firestoreKey: string, email: string, verifiedCode: string } | null
let pendingPasswordResetData = null;


// =============================================================================
// 2. UTILITY HELPERS
// =============================================================================

/**
 * Returns a random 6-digit string, e.g. "048271".
 * Used as the one-time passcode (OTP) for email verification and password reset.
 */
function generateSixDigitCode() {
  return Math.floor(100_000 + Math.random() * 900_000).toString();
}

function generateFamilyCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

/**
 * Returns today's date as "YYYY-MM-DD" in the local timezone.
 * Used to track streaks, daily words, and leaderboard "today" entries.
 */
function getTodayDateString() {
  return new Date().toISOString().split('T')[0];
}

/**
 * Returns yesterday's date as "YYYY-MM-DD".
 */
function getYesterdayDateString() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return yesterday.toISOString().split('T')[0];
}

/**
 * Reads the current user from localStorage and returns it.
 * Returns null if nobody is logged in.
 *
 * The stored object looks like:
 *   { uid, username, email, points, streak, badges, ... }
 */
function getStoredUser() {
  return JSON.parse(localStorage.getItem('zborci_user') || 'null');
}

/**
 * Saves a user object to localStorage so it survives page reloads.
 */
function saveUserToLocalStorage(userObject) {
  localStorage.setItem('zborci_user', JSON.stringify(userObject));
}

/**
 * Creates and throws a plain Error with a Firebase-style `.code` property.
 * This lets callers use  catch (error) { if (error.code === '...') }
 * instead of checking error messages, which can change.
 */
function throwErrorWithCode(errorCode) {
  throw Object.assign(new Error(errorCode), { code: errorCode });
}


// =============================================================================
// 3. EMAIL VERIFICATION (OTP)
// =============================================================================

/**
 * Generates a fresh OTP, saves it to Firestore (so the server can verify it),
 * and sends it to the user's email address via EmailJS.
 *
 * The OTP expires after 10 minutes.
 * Throws 'auth/network-request-failed' if EmailJS is not loaded or times out.
 *
 * Firestore path: verificationCodes/{userId}
 */
async function sendVerificationCodeByEmail(userId, emailAddress, displayName) {
  const sixDigitCode    = generateSixDigitCode();
  const tenMinutesInMs  = 10 * 60 * 1000;
  const codeExpiresAt   = Date.now() + tenMinutesInMs;

  // Save the code to Firestore so we can verify it when the user types it in.
  await setDoc(doc(firestoreDatabase, 'verificationCodes', userId), {
    code:      sixDigitCode,
    expiresAt: codeExpiresAt,
  });

  // EmailJS must be loaded via a <script> tag in the HTML page.
  if (!window.emailjs) {
    throwErrorWithCode('auth/network-request-failed');
  }

  const emailSendPromise = window.emailjs.send(
    EMAILJS_SERVICE_ID,
    EMAILJS_TEMPLATE_ID,
    {
      to_email: emailAddress,
      to_name:  displayName || emailAddress.split('@')[0],
      code:     sixDigitCode,
    },
    { publicKey: EMAILJS_PUBLIC_KEY }
  );

  // If EmailJS takes longer than 12 seconds, treat it as a network failure.
  const twelveSecondTimeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(Object.assign(new Error(), { code: 'auth/network-request-failed' })), 12_000)
  );

  try {
    const result = await Promise.race([emailSendPromise, twelveSecondTimeoutPromise]);
    console.log('Verification email sent successfully:', result);
  } catch (emailError) {
    console.error('Failed to send verification email:', emailError.status, emailError.text, emailError);
    throwErrorWithCode('auth/network-request-failed');
  }
}


// =============================================================================
// 4. AUTH – SIGN UP / LOG IN / LOG OUT
// =============================================================================

/**
 * Creates a new account, writes the user's profile to Firestore,
 * and sends a verification code to their email.
 *
 * The user stays signed in to Firebase Auth during the OTP step
 * (needed so Firestore security rules allow the verification write).
 * They are NOT considered "fully logged in" until firebaseVerifyCode() succeeds.
 *
 * Special case: if the email already exists in Firebase Auth but the Firestore
 * profile is missing or unverified, we treat it as an orphaned account and
 * re-send the verification code.
 */
window.firebaseSignup = async function (username, emailAddress, password) {
  let newUserId;

  try {
    const newUserCredential = await createUserWithEmailAndPassword(
      firebaseAuth, emailAddress, password
    );
    newUserId = newUserCredential.user.uid;

  } catch (signupError) {
    // If the email is taken, check whether it is a genuine account or an orphan.
    if (signupError.code !== 'auth/email-already-in-use') throw signupError;

    try {
      const existingUserCredential = await signInWithEmailAndPassword(
        firebaseAuth, emailAddress, password
      );
      newUserId = existingUserCredential.user.uid;

      const existingProfileSnapshot = await getDoc(
        doc(firestoreDatabase, 'users', newUserId)
      );

      // Fully verified account → tell the user to log in instead.
      if (existingProfileSnapshot.exists() && existingProfileSnapshot.data().emailVerified) {
        throwErrorWithCode('auth/email-already-in-use');
      }

      // Profile missing or not verified → fall through and re-send the code.

    } catch (loginError) {
      // Wrong password or unrelated error → the email genuinely belongs to someone else.
      if (loginError.code === 'auth/email-already-in-use') throw loginError;
      throwErrorWithCode('auth/email-already-in-use');
    }
  }

  // Write (or overwrite) the user's Firestore profile.
  await setDoc(doc(firestoreDatabase, 'users', newUserId), {
    uid:           newUserId,
    username:      username,
    email:         emailAddress,
    points:        0,
    streak:        0,
    badges:        [],
    emailVerified: false,
    createdAt:     new Date().toISOString(),
  });

  await sendVerificationCodeByEmail(newUserId, emailAddress, username);

  // Remember this user for the OTP verification step.
  pendingEmailVerificationUser = {
    uid:      newUserId,
    email:    emailAddress,
    username: username,
  };
};

/**
 * Signs the user in and returns their profile data.
 *
 * If the account exists but the email was never verified,
 * a fresh OTP is sent and 'auth/email-not-verified' is thrown
 * so the UI can show the verification screen.
 */
window.firebaseLogin = async function (emailAddress, password) {
  const loginCredential = await signInWithEmailAndPassword(
    firebaseAuth, emailAddress, password
  );
  const userId = loginCredential.user.uid;

  const userProfileSnapshot = await getDoc(doc(firestoreDatabase, 'users', userId));
  if (!userProfileSnapshot.exists()) throwErrorWithCode('auth/user-not-found');

  const userProfileData = userProfileSnapshot.data();

  if (!userProfileData.emailVerified) {
    // Send a new verification code and wait for the user to enter it.
    await sendVerificationCodeByEmail(userId, emailAddress, userProfileData.username);
    pendingEmailVerificationUser = {
      uid:      userId,
      email:    emailAddress,
      username: userProfileData.username,
    };
    throwErrorWithCode('auth/email-not-verified');
  }

  const fullUserObject = { uid: userId, ...userProfileData };
  saveUserToLocalStorage(fullUserObject);
  return fullUserObject;
};

/**
 * Checks the OTP the user typed against the one stored in Firestore.
 * On success, marks the account as verified and returns the full user object.
 *
 * Possible error codes:
 *   'auth/no-pending'    – firebaseSignup / firebaseLogin was not called first
 *   'auth/code-expired'  – the code is older than 10 minutes, or was already used
 *   'auth/wrong-code'    – the user typed the wrong digits
 */
window.firebaseVerifyCode = async function (codeEnteredByUser) {
  if (!pendingEmailVerificationUser) throwErrorWithCode('auth/no-pending');

  const { uid: userId } = pendingEmailVerificationUser;

  const storedCodeSnapshot = await getDoc(
    doc(firestoreDatabase, 'verificationCodes', userId)
  );
  if (!storedCodeSnapshot.exists()) throwErrorWithCode('auth/code-expired');

  const { code: storedCode, expiresAt: codeExpiresAt } = storedCodeSnapshot.data();

  if (Date.now() > codeExpiresAt)    throwErrorWithCode('auth/code-expired');
  if (codeEnteredByUser !== storedCode) throwErrorWithCode('auth/wrong-code');

  // Mark the account as fully verified in Firestore.
  await updateDoc(doc(firestoreDatabase, 'users', userId), { emailVerified: true });

  // Clean up the used code so it cannot be reused.
  await deleteDoc(doc(firestoreDatabase, 'verificationCodes', userId));

  // Load the fresh profile and store it locally.
  const freshProfileSnapshot = await getDoc(doc(firestoreDatabase, 'users', userId));
  const fullUserObject = { uid: userId, ...freshProfileSnapshot.data() };
  saveUserToLocalStorage(fullUserObject);

  pendingEmailVerificationUser = null;
  return fullUserObject;
};

/**
 * Re-sends the verification OTP to the pending user's email.
 * Useful for a "Resend code" button on the OTP screen.
 * Does nothing if there is no pending user.
 */
window.firebaseResendVerificationCode = async function () {
  if (!pendingEmailVerificationUser) return;
  const { uid, email, username } = pendingEmailVerificationUser;
  await sendVerificationCodeByEmail(uid, email, username);
};

/**
 * Signs the current user out of Firebase Auth and removes them from localStorage.
 */
window.firebaseLogout = async function () {
  await signOut(firebaseAuth);
  localStorage.removeItem('zborci_user');
};


// =============================================================================
// 5. PASSWORD RESET  (3 steps)
// =============================================================================
//
//  Step 1 – firebaseSendPasswordResetCode(email)
//           Generates an OTP, saves it to Firestore, and emails it.
//
//  Step 2 – firebaseVerifyPasswordResetCode(code)
//           Checks that the typed code matches the stored one.
//
//  Step 3 – firebaseSetNewPassword(newPassword)
//           Calls a Netlify serverless function to update the password
//           (changing passwords requires the Firebase Admin SDK,
//            which cannot run in the browser).
// =============================================================================

/**
 * Step 1 – Sends a password-reset OTP to the given email address.
 *
 * We use a base64-encoded version of the email as the Firestore document ID
 * so we do not need to query the users collection just to get a document key.
 *
 * Firestore path: passwordResets/{base64EncodedEmail}
 */
window.firebaseSendPasswordResetCode = async function (emailAddress) {
  // Build a safe Firestore document ID from the email address.
  const firestoreDocumentKey = btoa(unescape(encodeURIComponent(emailAddress)))
    .replace(/\//g, '_')
    .replace(/=/g, '');

  const displayName  = emailAddress.split('@')[0];
  const resetCode    = generateSixDigitCode();
  const tenMinutesInMs = 10 * 60 * 1000;
  const codeExpiresAt  = Date.now() + tenMinutesInMs;

  await setDoc(doc(firestoreDatabase, 'passwordResets', firestoreDocumentKey), {
    code:      resetCode,
    expiresAt: codeExpiresAt,
    email:     emailAddress,
  });

  await window.emailjs.send(
    EMAILJS_SERVICE_ID,
    EMAILJS_TEMPLATE_ID,
    { to_email: emailAddress, to_name: displayName, code: resetCode },
    { publicKey: EMAILJS_PUBLIC_KEY }
  );

  pendingPasswordResetData = { firestoreDocumentKey, email: emailAddress };
};

/**
 * Step 2 – Verifies the OTP the user typed.
 * Throws 'auth/code-expired' or 'auth/wrong-code' on failure.
 * On success, saves the verified code so Step 3 can use it.
 */
window.firebaseVerifyPasswordResetCode = async function (codeEnteredByUser) {
  if (!pendingPasswordResetData) throwErrorWithCode('auth/code-expired');

  const { firestoreDocumentKey } = pendingPasswordResetData;

  const storedResetSnapshot = await getDoc(
    doc(firestoreDatabase, 'passwordResets', firestoreDocumentKey)
  );
  if (!storedResetSnapshot.exists()) throwErrorWithCode('auth/code-expired');

  const { code: storedCode, expiresAt: codeExpiresAt } = storedResetSnapshot.data();

  if (Date.now() > codeExpiresAt)       throwErrorWithCode('auth/code-expired');
  if (codeEnteredByUser !== storedCode) throwErrorWithCode('auth/wrong-code');

  // Keep the verified code for Step 3.
  pendingPasswordResetData.verifiedCode = codeEnteredByUser;
};

/**
 * Step 3 – Sets the user's new password via a Netlify serverless function.
 *
 * Why a serverless function? The Firebase Admin SDK (needed to change passwords)
 * cannot run securely in the browser, so we delegate to the server.
 * The server re-checks the OTP before making any changes.
 *
 * After a successful reset the user is automatically signed in.
 */
window.firebaseSetNewPassword = async function (newPassword) {
  if (!pendingPasswordResetData?.verifiedCode) throwErrorWithCode('auth/code-expired');

  const { firestoreDocumentKey, email: emailAddress, verifiedCode } = pendingPasswordResetData;

  const serverResponse = await fetch('/.netlify/functions/reset-password', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({
      key:         firestoreDocumentKey,
      code:        verifiedCode,
      email:       emailAddress,
      newPassword: newPassword,
    }),
  });

  const responseData = await serverResponse.json();
  if (!serverResponse.ok) {
    throwErrorWithCode(responseData.code || 'auth/network-request-failed');
  }

  pendingPasswordResetData = null;

  // Sign the user in automatically with their new password.
  const freshLoginCredential = await signInWithEmailAndPassword(
    firebaseAuth, emailAddress, newPassword
  );
  const freshProfileSnapshot = await getDoc(
    doc(firestoreDatabase, 'users', freshLoginCredential.user.uid)
  );
  const fullUserObject = { uid: freshLoginCredential.user.uid, ...freshProfileSnapshot.data() };
  saveUserToLocalStorage(fullUserObject);
};


// =============================================================================
// 6. BADGES
// =============================================================================

/**
 * All badge definitions in one place.
 * To add a new badge, add an entry here – nothing else needs to change.
 *
 * Each entry has:
 *   id    – the string stored in the user's `badges` array in Firestore
 *   check – a function that receives the user's profile data and returns true
 *           if the user has now earned this badge
 */
const ALL_BADGE_DEFINITIONS = [
  { id: 'first_win',  check: (userData) => (userData.wins      || 0) >= 1   },
  { id: 'streak_3',   check: (userData) => (userData.streak    || 0) >= 3   },
  { id: 'streak_7',   check: (userData) => (userData.streak    || 0) >= 7   },
  { id: 'streak_30',  check: (userData) => (userData.streak    || 0) >= 30  },
  { id: 'quick_win',  check: (userData) => (userData.quickWins || 0) >= 1   },
  { id: 'wins_10',    check: (userData) => (userData.wins      || 0) >= 10  },
  { id: 'wins_100',   check: (userData) => (userData.wins      || 0) >= 100 },
];

/**
 * Returns a list of badge IDs that the user has just earned.
 * Badges the user already has are excluded so we only return newly earned ones.
 *
 * @param {object} updatedUserData    – the user's profile with the new stats applied
 * @param {string[]} alreadyOwnedBadgeIds – badge IDs already in the user's profile
 * @returns {string[]} newly earned badge IDs
 */
function getNewlyEarnedBadgeIds(updatedUserData, alreadyOwnedBadgeIds) {
  return ALL_BADGE_DEFINITIONS
    .filter((badgeDefinition) =>
      !alreadyOwnedBadgeIds.includes(badgeDefinition.id) &&
      badgeDefinition.check(updatedUserData)
    )
    .map((badgeDefinition) => badgeDefinition.id);
}


// =============================================================================
// 7. GAME RESULTS & WORD OF THE DAY
// =============================================================================

/**
 * Saves the result of today's game to Firestore and updates the user's stats.
 *
 * Called once per day per user. If the user has already played today
 * (lastPlayedDate === today), this function exits early without writing anything.
 *
 * Stats updated: streak, gamesPlayed, points, bestScore, wins, quickWins, badges.
 *
 * @param {string} gameResultOutcome  – 'win' or 'lose'
 * @param {number} pointsScored       – how many points the player earned
 * @param {string} wordThatWasPlayed  – the word from today's game
 * @param {number} numberOfMovesMade  – how many moves the player used
 */
window.firebaseSaveGameResult = async function (
  gameResultOutcome, pointsScored, wordThatWasPlayed, numberOfMovesMade
) {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) return; // Not logged in – nothing to save.

  const userId  = storedUser.uid;
  const today   = getTodayDateString();

  const currentProfileSnapshot = await getDoc(doc(firestoreDatabase, 'users', userId));
  if (!currentProfileSnapshot.exists()) return;
  const currentProfileData = currentProfileSnapshot.data();

  // Guard: only save one result per day.
  if ((currentProfileData.lastPlayedDate || '') === today) return;

  // Streak logic: if the user also played yesterday, extend the streak by 1;
  // otherwise the streak resets to 1.
  const yesterday           = getYesterdayDateString();
  const playedYesterday     = currentProfileData.lastPlayedDate === yesterday;
  const updatedStreakCount   = playedYesterday ? (currentProfileData.streak || 0) + 1 : 1;

  // Prepend today's entry to the game history (keep the last 30 days only).
  const currentTimeFormatted = new Date().toLocaleTimeString('mk', {
    hour: '2-digit', minute: '2-digit',
  });
  const updatedGameHistory = [
    {
      date:   today,
      word:   wordThatWasPlayed,
      result: gameResultOutcome,
      score:  pointsScored,
      ts:     currentTimeFormatted,
    },
    ...(currentProfileData.gameHistory || []),
  ].slice(0, 30);

  // Build the Firestore update object.
  const fieldsToUpdate = {
    lastPlayedDate: today,
    streak:         updatedStreakCount,
    gamesPlayed:    (currentProfileData.gamesPlayed || 0) + 1,
    points:         (currentProfileData.points      || 0) + pointsScored,
    bestScore:      Math.max(currentProfileData.bestScore || 0, pointsScored),
    lastGameScore:  { date: today, score: pointsScored },
    gameHistory:    updatedGameHistory,
  };

  if (gameResultOutcome === 'win') {
    fieldsToUpdate.wins = (currentProfileData.wins || 0) + 1;

    // A "quick win" means finishing under 20 moves.
    if (numberOfMovesMade < 20) {
      fieldsToUpdate.quickWins = (currentProfileData.quickWins || 0) + 1;
    }
  }

  // Check whether the updated stats unlock any new badges.
  const projectedProfileData  = { ...currentProfileData, ...fieldsToUpdate };
  const alreadyOwnedBadgeIds  = currentProfileData.badges || [];
  const newlyEarnedBadgeIds   = getNewlyEarnedBadgeIds(projectedProfileData, alreadyOwnedBadgeIds);

  if (newlyEarnedBadgeIds.length > 0) {
    fieldsToUpdate.badges = [...alreadyOwnedBadgeIds, ...newlyEarnedBadgeIds];
  }

  await updateDoc(doc(firestoreDatabase, 'users', userId), fieldsToUpdate);
  saveUserToLocalStorage({ ...storedUser, ...fieldsToUpdate });
};

/**
 * Returns today's game word from Firestore.
 * All players see the same word on the same day.
 *
 * How it works:
 *   1. Check if a word has already been chosen for today (gameSettings/current).
 *   2. If yes, return it immediately.
 *   3. If no, pick a random unused word from the wordDatabase collection,
 *      mark it as used, and save it as today's word.
 *   4. If all words have been used, reset all of them to unused and pick again.
 *
 * Returns null on any error so the caller can fall back to a hardcoded list.
 *
 * Firestore paths used:
 *   gameSettings/current   – today's chosen word
 *   wordDatabase/{docId}   – the word bank (each doc has `word`, `definition`, `used`)
 */
window.firebaseGetTodaysGameWord = async function () {
  const today = getTodayDateString();

  try {
    const todaysWordSettingRef      = doc(firestoreDatabase, 'gameSettings', 'current');
    const todaysWordSettingSnapshot = await getDoc(todaysWordSettingRef);

    // If a word was already chosen for today, return it straight away.
    if (todaysWordSettingSnapshot.exists() && todaysWordSettingSnapshot.data().date === today) {
      const settingData = todaysWordSettingSnapshot.data();
      return { word: settingData.word, definition: settingData.definition };
    }

    // Fetch all words that have not been used yet.
    let unusedWordsSnapshot = await getDocs(query(
      collection(firestoreDatabase, 'wordDatabase'),
      where('used', '==', false)
    ));

    // If every word has been used, reset them all so the cycle can start over.
    if (unusedWordsSnapshot.empty) {
      const allWordsSnapshot = await getDocs(collection(firestoreDatabase, 'wordDatabase'));
      await Promise.all(
        allWordsSnapshot.docs.map((wordDoc) =>
          updateDoc(doc(firestoreDatabase, 'wordDatabase', wordDoc.id), { used: false })
        )
      );
      unusedWordsSnapshot = await getDocs(query(
        collection(firestoreDatabase, 'wordDatabase'),
        where('used', '==', false)
      ));
    }

    if (unusedWordsSnapshot.empty) return null; // The word bank is completely empty.

    // Pick a random unused word.
    const randomIndex       = Math.floor(Math.random() * unusedWordsSnapshot.docs.length);
    const chosenWordDoc     = unusedWordsSnapshot.docs[randomIndex];
    const { word, definition } = chosenWordDoc.data();

    // Mark the chosen word as used and save it as today's word.
    await updateDoc(doc(firestoreDatabase, 'wordDatabase', chosenWordDoc.id), { used: true });
    await setDoc(todaysWordSettingRef, {
      word:       word,
      definition: definition,
      date:       today,
      wordDatabaseDocId: chosenWordDoc.id,
    });

    return { word, definition };

  } catch (error) {
    console.warn('firebaseGetTodaysGameWord failed, caller should use fallback list:', error.message);
    return null;
  }
};

/**
 * Returns the current logged-in user's game result for today, if they have
 * already played. Returns null if they have not played yet.
 *
 * This is used to restore the end screen when the user refreshes the page
 * or opens the game on a different device.
 */
window.firebaseGetTodaysResultForCurrentUser = async function () {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) return null;

  const today = getTodayDateString();

  try {
    const profileSnapshot = await getDoc(doc(firestoreDatabase, 'users', storedUser.uid));
    if (!profileSnapshot.exists()) return null;

    const profileData = profileSnapshot.data();
    if (profileData.lastPlayedDate !== today) return null;

    const todaysHistoryEntry = (profileData.gameHistory || []).find(
      (historyEntry) => historyEntry.date === today
    );

    return {
      result:       todaysHistoryEntry?.result || 'lose',
      score:        todaysHistoryEntry?.score  || profileData.lastGameScore?.score || 0,
      moves:        0,
      highestLevel: todaysHistoryEntry?.result === 'win' ? 999 : 0,
      ts:           todaysHistoryEntry?.ts || '',
    };
  } catch (_ignoredError) {
    return null;
  }
};


// =============================================================================
// 8. LEADERBOARD & PROFILE
// =============================================================================

/**
 * Loads the leaderboard for the given mode and returns an array of user objects.
 *
 * Modes:
 *   'alltime' (default) – ranked by total points, top 20
 *   'daily'             – ranked by today's score, top 20
 *   'wins'              – ranked by total wins, top 20
 */
window.firebaseLoadLeaderboard = async function (leaderboardMode = 'alltime') {
  const today = getTodayDateString();

  if (leaderboardMode === 'daily') {
    const dailyLeaderboardQuery = query(
      collection(firestoreDatabase, 'users'),
      where('lastGameScore.date', '==', today)
    );
    const dailySnapshot = await getDocs(dailyLeaderboardQuery);
    return dailySnapshot.docs
      .map((userDoc) => userDoc.data())
      .sort((userA, userB) =>
        (userB.lastGameScore?.score || 0) - (userA.lastGameScore?.score || 0)
      )
      .slice(0, 20);
  }

  if (leaderboardMode === 'wins') {
    const winsLeaderboardQuery = query(
      collection(firestoreDatabase, 'users'),
      orderBy('wins', 'desc'),
      limit(20)
    );
    const winsSnapshot = await getDocs(winsLeaderboardQuery);
    return winsSnapshot.docs.map((userDoc) => userDoc.data());
  }

  // Default: all-time leaderboard by points.
  const allTimeLeaderboardQuery = query(
    collection(firestoreDatabase, 'users'),
    orderBy('points', 'desc'),
    limit(20)
  );
  const allTimeSnapshot = await getDocs(allTimeLeaderboardQuery);
  return allTimeSnapshot.docs.map((userDoc) => userDoc.data());
};

/**
 * Fetches the current user's full profile from Firestore (not from cache)
 * and refreshes localStorage with the latest data.
 * Returns null if nobody is logged in.
 */
window.firebaseLoadCurrentUserProfile = async function () {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) return null;

  const freshProfileSnapshot = await getDoc(
    doc(firestoreDatabase, 'users', storedUser.uid)
  );
  if (!freshProfileSnapshot.exists()) return null;

  const freshProfileData = { uid: storedUser.uid, ...freshProfileSnapshot.data() };
  saveUserToLocalStorage(freshProfileData);
  return freshProfileData;
};

/**
 * Updates specific fields on the current user's Firestore profile.
 * Useful for things like changing the display name or preferences.
 *
 * @param {object} fieldsToUpdate – plain object with the fields you want to change
 */
window.firebaseUpdateCurrentUserProfile = async function (fieldsToUpdate) {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) return;

  try {
    await updateDoc(doc(firestoreDatabase, 'users', storedUser.uid), fieldsToUpdate);
  } catch (_ignoredError) {
    // Silently ignore – the update is best-effort (e.g. preference changes).
  }
};


// =============================================================================
// 9. WEEKLY WORD VOTING
// =============================================================================
//
// Each week users can submit one word and vote on up to 3 submissions
// from other users. A new week starts every Monday at 00:10.
//
// Firestore collections used:
//   weekSubmissions/{weekId}_{userId}   – one submission per user per week
//   weekVotes/{weekId}_{userId}         – tracks which submissions a user voted for
//   weekResults/{weekId}                – cached top-3 results for past weeks
// =============================================================================

/**
 * Returns the ISO date string (YYYY-MM-DD) of the next Monday.
 * This is used as the "week ID" – all submissions in a week share this ID.
 *
 * Edge case: on Monday before 00:10 we still consider it the previous week
 * (the new week officially starts at 00:10).
 */
function getCurrentWeekId() {
  const now              = new Date();
  const currentDayOfWeek = now.getDay();   // 0 = Sunday, 1 = Monday, …
  const currentHour      = now.getHours();
  const currentMinute    = now.getMinutes();

  const isEarlyMondayBeforeNewWeekStarts =
    currentDayOfWeek === 1 && currentHour === 0 && currentMinute < 10;

  const daysUntilNextMonday = isEarlyMondayBeforeNewWeekStarts
    ? 0
    : (8 - currentDayOfWeek) % 7 || 7;

  const nextMonday = new Date(now);
  nextMonday.setDate(now.getDate() + daysUntilNextMonday);
  return nextMonday.toISOString().split('T')[0];
}

/**
 * Returns the week ID for the week that just ended (7 days before the current one).
 */
function getPreviousWeekId() {
  const currentWeekDate  = new Date(getCurrentWeekId());
  const previousWeekDate = new Date(currentWeekDate);
  previousWeekDate.setDate(currentWeekDate.getDate() - 7);
  return previousWeekDate.toISOString().split('T')[0];
}

/**
 * Submits a word to the current week's voting pool.
 * Each user may submit only one word per week.
 *
 * Note: AI validation is done on the client in check-words.js
 * before this function is called.
 *
 * @param {string} wordToSubmit          – the Macedonian word being submitted
 * @param {string} definitionOfTheWord   – the user's definition / explanation
 * @returns {string} the Firestore document ID of the submission
 */
window.firebaseSubmitWord = async function (wordToSubmit, definitionOfTheWord) {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) throwErrorWithCode('auth/not-logged-in');

  const userId         = storedUser.uid;
  const currentWeekId  = getCurrentWeekId();
  const submissionDocId = `${currentWeekId}_${userId}`;

  const existingSubmissionSnapshot = await getDoc(
    doc(firestoreDatabase, 'weekSubmissions', submissionDocId)
  );
  if (existingSubmissionSnapshot.exists()) throwErrorWithCode('already-submitted');

  await setDoc(doc(firestoreDatabase, 'weekSubmissions', submissionDocId), {
    uid:         userId,
    username:    storedUser.username || 'Корисник',
    word:        wordToSubmit.toUpperCase(),
    definition:  definitionOfTheWord,
    votes:       0,
    voters:      [],
    weekId:      currentWeekId,
    submittedAt: new Date().toISOString(),
  });

  return submissionDocId;
};

/**
 * Returns all word submissions for the current week, sorted by votes (highest first).
 */
window.firebaseGetCurrentWeekSubmissions = async function () {
  const currentWeekId = getCurrentWeekId();

  const submissionsQuery = query(
    collection(firestoreDatabase, 'weekSubmissions'),
    where('weekId', '==', currentWeekId)
  );
  const submissionsSnapshot = await getDocs(submissionsQuery);

  return submissionsSnapshot.docs
    .map((submissionDoc) => ({ id: submissionDoc.id, ...submissionDoc.data() }))
    .sort((submissionA, submissionB) => submissionB.votes - submissionA.votes);
};

/**
 * Returns the list of submission IDs the current user has already voted for
 * this week. Used to prevent double-voting and to show the current vote state.
 */
window.firebaseGetCurrentUserVotesThisWeek = async function () {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) return [];

  const currentWeekId = getCurrentWeekId();
  const voteTrackingDocRef = doc(
    firestoreDatabase, 'weekVotes', `${currentWeekId}_${storedUser.uid}`
  );
  const voteTrackingSnapshot = await getDoc(voteTrackingDocRef);

  return voteTrackingSnapshot.exists()
    ? (voteTrackingSnapshot.data().voted || [])
    : [];
};

/**
 * Returns the current user's own submission for this week, or null if they
 * have not submitted anything yet.
 */
window.firebaseGetCurrentUserSubmissionThisWeek = async function () {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) return null;

  const currentWeekId   = getCurrentWeekId();
  const submissionDocRef = doc(
    firestoreDatabase, 'weekSubmissions', `${currentWeekId}_${storedUser.uid}`
  );
  const submissionSnapshot = await getDoc(submissionDocRef);

  return submissionSnapshot.exists()
    ? { id: submissionSnapshot.id, ...submissionSnapshot.data() }
    : null;
};

/**
 * Casts one vote for a given submission.
 *
 * Rules enforced here:
 *   – Maximum 3 votes per user per week
 *   – Cannot vote twice for the same submission
 *   – Cannot vote for your own submission
 *
 * Possible error codes:
 *   'auth/not-logged-in' – user is not signed in
 *   'no-votes-left'      – user has already used all 3 votes this week
 *   'already-voted'      – user already voted for this exact submission
 *   'own-word'           – user tried to vote for their own word
 *   'not-found'          – the submission document does not exist
 */
window.firebaseCastVote = async function (submissionDocumentId) {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) throwErrorWithCode('auth/not-logged-in');

  const userId        = storedUser.uid;
  const currentWeekId = getCurrentWeekId();
  const voteTrackingDocId = `${currentWeekId}_${userId}`;

  // Load the user's current votes for this week.
  const voteTrackingSnapshot = await getDoc(
    doc(firestoreDatabase, 'weekVotes', voteTrackingDocId)
  );
  const alreadyVotedForIds = voteTrackingSnapshot.exists()
    ? (voteTrackingSnapshot.data().voted || [])
    : [];

  if (alreadyVotedForIds.length >= 3)                          throwErrorWithCode('no-votes-left');
  if (alreadyVotedForIds.includes(submissionDocumentId))       throwErrorWithCode('already-voted');

  // Load the submission to check ownership.
  const submissionSnapshot = await getDoc(
    doc(firestoreDatabase, 'weekSubmissions', submissionDocumentId)
  );
  if (!submissionSnapshot.exists())                            throwErrorWithCode('not-found');
  if (submissionSnapshot.data().uid === userId)                throwErrorWithCode('own-word');

  // Increment the vote count on the submission.
  await updateDoc(doc(firestoreDatabase, 'weekSubmissions', submissionDocumentId), {
    votes:  increment(1),
    voters: arrayUnion(userId),
  });

  // Record that this user voted for this submission.
  await setDoc(
    doc(firestoreDatabase, 'weekVotes', voteTrackingDocId),
    { voted: arrayUnion(submissionDocumentId), weekId: currentWeekId },
    { merge: true }
  );
};

/**
 * Returns the top-3 results for a given week.
 * Defaults to the previous week (the most recently finished week).
 *
 * If the results are already cached in Firestore (weekResults collection),
 * they are returned directly. Otherwise they are computed on-the-fly.
 */
window.firebaseGetWeekResults = async function (weekIdToLoad) {
  const targetWeekId = weekIdToLoad || getPreviousWeekId();

  const cachedResultsSnapshot = await getDoc(
    doc(firestoreDatabase, 'weekResults', targetWeekId)
  );
  if (cachedResultsSnapshot.exists()) return cachedResultsSnapshot.data();

  // Not cached yet – compute and store them now.
  return window.firebaseComputeAndSaveWeekResults(targetWeekId);
};

/**
 * Computes the top-3 results for a finished week by querying all submissions,
 * sorting by votes, and saving the result to the weekResults collection.
 *
 * Returns null if there are no submissions for that week.
 */
window.firebaseComputeAndSaveWeekResults = async function (weekIdToCompute) {
  const targetWeekId = weekIdToCompute || getPreviousWeekId();

  const submissionsQuery = query(
    collection(firestoreDatabase, 'weekSubmissions'),
    where('weekId', '==', targetWeekId)
  );
  const submissionsSnapshot = await getDocs(submissionsQuery);
  if (submissionsSnapshot.empty) return null;

  const sortedSubmissions = submissionsSnapshot.docs
    .map((submissionDoc) => ({ id: submissionDoc.id, ...submissionDoc.data() }))
    .sort((submissionA, submissionB) => submissionB.votes - submissionA.votes);

  const topThreeSubmissions = sortedSubmissions.slice(0, 3);

  const resultsObject = {
    weekId:     targetWeekId,
    top3:       topThreeSubmissions,
    computedAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(firestoreDatabase, 'weekResults', targetWeekId), resultsObject);
  } catch (_ignoredError) {
    // The save is best-effort; return the computed results even if saving fails.
  }

  return resultsObject;
};

/**
 * Checks whether the current user placed in the top 3 last week AND
 * has not yet seen the winner popup for that week.
 *
 * Returns an object describing the win (position, word, weekId) or null.
 *
 * The "seen" state is tracked in localStorage with a key like
 * "winner_seen_2024-01-15" so the popup only appears once per device.
 */
window.firebaseCheckIfUserWonLastWeek = async function () {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) return null;

  const previousWeekId  = getPreviousWeekId();
  const lastWeekResults = await window.firebaseGetWeekResults(previousWeekId);
  if (!lastWeekResults?.top3) return null;

  const usersWinningEntry = lastWeekResults.top3.find(
    (topEntry) => topEntry.uid === storedUser.uid
  );
  if (!usersWinningEntry) return null;

  // If the user has already dismissed this popup, don't show it again.
  const localStorageSeenKey = `winner_seen_${previousWeekId}`;
  if (localStorage.getItem(localStorageSeenKey)) return null;

  const finishPosition = lastWeekResults.top3.indexOf(usersWinningEntry) + 1;
  return {
    position: finishPosition,
    word:     usersWinningEntry.word,
    weekId:   previousWeekId,
  };
};

/**
 * Marks the winner popup as seen for the given week so it is not shown again.
 */
window.firebaseDismissWinnerPopup = function (weekId) {
  localStorage.setItem(`winner_seen_${weekId}`, '1');
};


// =============================================================================
// 10. CONTACT FORM
// =============================================================================

/**
 * Saves a contact form submission to Firestore.
 * The admin can read these from the contactMessages collection.
 *
 * @param {string} senderName     – the sender's full name
 * @param {string} senderEmail    – the sender's email address
 * @param {string} messageSubject – subject line / category
 * @param {string} messageBody    – the full message text
 */
window.firebaseSubmitContactForm = async function (
  senderName, senderEmail, messageSubject, messageBody
) {
  const storedUser = getStoredUser();

  await addDoc(collection(firestoreDatabase, 'contactMessages'), {
    name:      senderName,
    email:     senderEmail,
    subject:   messageSubject,
    message:   messageBody,
    uid:       storedUser?.uid      || null,
    username:  storedUser?.username || null,
    status:    'unread',
    reply:     null,
    createdAt: new Date().toISOString(),
  });
};


// =============================================================================
// 11. ЗБОРОТВОРБА 2026 COMPETITION
// =============================================================================

/**
 * Submits an entry to the Зборотворба 2026 word-creation competition.
 *
 * @param {object} entryData
 * @param {string} entryData.name        – participant's name
 * @param {string} entryData.word        – the invented word
 * @param {string} entryData.definition  – definition of the invented word
 * @param {string} entryData.example     – example sentence using the word
 * @param {string} [entryData.contact]   – optional contact info
 */
window.firebaseSubmitZborotvorbaEntry = async function (entryData) {
  const storedUser = getStoredUser();

  await addDoc(collection(firestoreDatabase, 'zborotvorba_submissions'), {
    name:       entryData.name,
    word:       entryData.word,
    definition: entryData.definition,
    example:    entryData.example,
    contact:    entryData.contact   || '',
    uid:        storedUser?.uid      || null,
    username:   storedUser?.username || null,
    status:     'pending',
    createdAt:  new Date().toISOString(),
  });
};

/**
 * Admin only: loads all Зборотворба submissions, newest first.
 * Returns an array of submission objects (each includes its Firestore doc ID).
 */
window.firebaseAdminLoadAllZborotvorbaEntries = async function () {
  const submissionsQuery = query(
    collection(firestoreDatabase, 'zborotvorba_submissions'),
    orderBy('createdAt', 'desc')
  );
  const submissionsSnapshot = await getDocs(submissionsQuery);
  return submissionsSnapshot.docs.map((entryDoc) => ({ id: entryDoc.id, ...entryDoc.data() }));
};

/**
 * Admin only: updates the review status of a Зборотворба submission.
 *
 * @param {string} submissionDocumentId  – Firestore document ID
 * @param {string} newStatus             – e.g. 'approved', 'rejected', 'pending'
 */
window.firebaseAdminUpdateZborotvorbaEntryStatus = async function (
  submissionDocumentId, newStatus
) {
  await updateDoc(doc(firestoreDatabase, 'zborotvorba_submissions', submissionDocumentId), {
    status:     newStatus,
    reviewedAt: new Date().toISOString(),
  });
};


// =============================================================================
// 12. NEWSLETTER SUBSCRIPTIONS
// =============================================================================

/**
 * Saves an email address to the `newsletter_subscribers` Firestore collection.
 *
 * The email is used as the document ID (dots and @ replaced with underscores)
 * so submitting the same address twice is a silent no-op — no duplicates.
 *
 * Returns:
 *   { alreadySubscribed: true }   – email was already in the list
 *   { alreadySubscribed: false }  – freshly saved
 *
 * @param {string} email
 * @returns {Promise<{ alreadySubscribed: boolean }>}
 */
window.firebaseSubscribeNewsletter = async function (email) {
  const normalisedEmail = email.toLowerCase().trim();

  // Use the email as the Firestore doc ID so duplicates are naturally prevented.
  // Dots and @ are replaced with underscores (not valid in Firestore doc IDs).
  const documentId = normalisedEmail.replace(/[@.]/g, '_');

  const subscriberDocRef = doc(firestoreDatabase, 'newsletter_subscribers', documentId);
  const existingSnapshot = await getDoc(subscriberDocRef);

  if (existingSnapshot.exists()) {
    return { alreadySubscribed: true };
  }

  await setDoc(subscriberDocRef, {
    email:        normalisedEmail,
    subscribedAt: new Date().toISOString(),
  });

  return { alreadySubscribed: false };
};


// =============================================================================
// 13. FAMILY
// =============================================================================

window.firebaseCreateFamily = async function (familyName) {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) throwErrorWithCode('auth/unauthenticated');
  if (storedUser.familyId) throwErrorWithCode('family/already-in-family');

  const trimmedName = familyName.trim();
  if (!trimmedName) throwErrorWithCode('family/invalid-name');

  let code;
  for (let attempts = 0; attempts < 5; attempts++) {
    const candidate = generateFamilyCode();
    const snap = await getDoc(doc(firestoreDatabase, 'families', candidate));
    if (!snap.exists()) { code = candidate; break; }
  }
  if (!code) throwErrorWithCode('family/code-generation-failed');

  await setDoc(doc(firestoreDatabase, 'families', code), {
    code,
    name:      trimmedName,
    createdBy: storedUser.uid,
    createdAt: new Date().toISOString(),
    members:   [storedUser.uid],
  });

  await updateDoc(doc(firestoreDatabase, 'users', storedUser.uid), { familyId: code });
  saveUserToLocalStorage({ ...storedUser, familyId: code });
  return code;
};

window.firebaseJoinFamily = async function (rawCode) {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) throwErrorWithCode('auth/unauthenticated');
  if (storedUser.familyId) throwErrorWithCode('family/already-in-family');

  const code = rawCode.trim().toUpperCase();
  if (code.length !== 6) throwErrorWithCode('family/invalid-code');

  const familyDocRef = doc(firestoreDatabase, 'families', code);
  const familySnap   = await getDoc(familyDocRef);
  if (!familySnap.exists()) throwErrorWithCode('family/not-found');

  try {
    await updateDoc(familyDocRef, { members: arrayUnion(storedUser.uid) });
    console.log('[family] families doc updated OK');
  } catch (e) {
    console.error('[family] failed updating families doc:', e.code, e.message);
    throw e;
  }
  try {
    await updateDoc(doc(firestoreDatabase, 'users', storedUser.uid), { familyId: code });
    console.log('[family] users doc updated OK');
  } catch (e) {
    console.error('[family] failed updating users doc:', e.code, e.message);
    throw e;
  }
  saveUserToLocalStorage({ ...storedUser, familyId: code });
  return familySnap.data();
};

window.firebaseRenameFamily = async function (newName) {
  const storedUser = getStoredUser();
  if (!storedUser?.uid || !storedUser.familyId) throwErrorWithCode('family/not-member');

  const trimmed = newName.trim();
  if (!trimmed) throwErrorWithCode('family/invalid-name');

  const familyDocRef = doc(firestoreDatabase, 'families', storedUser.familyId);
  const familySnap   = await getDoc(familyDocRef);
  if (!familySnap.exists()) throwErrorWithCode('family/not-found');
  if (!familySnap.data().members.includes(storedUser.uid)) throwErrorWithCode('family/not-member');

  await updateDoc(familyDocRef, { name: trimmed });
};

window.firebaseLeaveFamily = async function () {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) throwErrorWithCode('auth/unauthenticated');

  // Always clear the user's own state first so they can rejoin even if the
  // family doc cleanup below fails due to permissions or a missing document.
  await updateDoc(doc(firestoreDatabase, 'users', storedUser.uid), { familyId: null });
  saveUserToLocalStorage({ ...storedUser, familyId: null });

  const code = storedUser.familyId;
  if (!code) return;

  // Best-effort: remove user from the family doc (or delete it if last member).
  try {
    const familyDocRef = doc(firestoreDatabase, 'families', code);
    const familySnap   = await getDoc(familyDocRef);
    if (!familySnap.exists()) return;

    const remaining = (familySnap.data().members || []).filter(uid => uid !== storedUser.uid);
    if (remaining.length === 0) {
      await deleteDoc(familyDocRef);
    } else {
      await updateDoc(familyDocRef, { members: arrayRemove(storedUser.uid) });
    }
  } catch (e) {
    console.warn('[family] Could not update family doc on leave:', e.message);
  }
};

window.firebaseLoadFamilyData = async function () {
  const storedUser = getStoredUser();
  if (!storedUser?.uid || !storedUser.familyId) return null;

  const familySnap = await getDoc(doc(firestoreDatabase, 'families', storedUser.familyId));
  if (!familySnap.exists()) return null;

  const familyData = familySnap.data();
  const memberUids = familyData.members || [];

  const [nicknameResult, ...resolvedProfiles] = await Promise.all([
    getDoc(doc(firestoreDatabase, 'familyNicknames', storedUser.uid)).catch(() => null),
    ...memberUids.map(uid =>
      getDoc(doc(firestoreDatabase, 'users', uid))
        .then(snap => snap.exists() ? { uid, ...snap.data() } : null)
    ),
  ]);

  const nicknames = (nicknameResult?.exists()) ? nicknameResult.data() : {};

  const members = resolvedProfiles
    .filter(Boolean)
    .sort((a, b) => (b.points || 0) - (a.points || 0))
    .map(m => ({ ...m, nickname: nicknames[m.uid] || null }));

  return { ...familyData, members, nicknames };
};

window.firebaseSetFamilyNickname = async function (memberUid, nickname) {
  const storedUser = getStoredUser();
  if (!storedUser?.uid) throwErrorWithCode('auth/unauthenticated');

  const trimmed = nickname.trim();
  const nicknameDocRef = doc(firestoreDatabase, 'familyNicknames', storedUser.uid);

  await setDoc(
    nicknameDocRef,
    { [memberUid]: trimmed || deleteField() },
    { merge: true }
  );
};


// =============================================================================
// 14. AUTH STATE LISTENER
// =============================================================================
//
// Firebase calls this callback whenever the sign-in state changes
// (on page load, after sign-in, after sign-out, after token refresh).
//
// We use it to keep localStorage in sync with Firestore.
// If the Firebase session is still alive but localStorage was cleared
// (e.g. the user cleared their browser data), this re-populates it.
// =============================================================================

onAuthStateChanged(firebaseAuth, async (firebaseUserFromAuth) => {
  if (firebaseUserFromAuth) {
    try {
      const profileSnapshot = await getDoc(
        doc(firestoreDatabase, 'users', firebaseUserFromAuth.uid)
      );

      if (profileSnapshot.exists() && profileSnapshot.data().emailVerified) {
        saveUserToLocalStorage({
          uid: firebaseUserFromAuth.uid,
          ...profileSnapshot.data(),
        });
      } else {
        // Account exists in Firebase Auth but is not fully verified → clear local data.
        localStorage.removeItem('zborci_user');
      }
    } catch (_networkOrOfflineError) {
      // If we are offline, keep whatever is cached in localStorage as-is.
    }
  } else {
    // No Firebase session → make sure localStorage is also cleared.
    localStorage.removeItem('zborci_user');
  }

  // Let the page update its navigation (logged-in vs logged-out state).
  if (typeof updateNav === 'function') updateNav();

  // If the page registered a "ready" callback, call it once and clear it
  // so it does not fire again on subsequent auth state changes.
  if (typeof window.onFirebaseReady === 'function') {
    window.onFirebaseReady();
    window.onFirebaseReady = null;
  }
});