// ============================================================
//  NAVIGATION
// ============================================================

// Add/remove 'scrolled' class on the navbar based on scroll position
window.addEventListener('scroll', () => {
  const navbar = document.querySelector('.navbar');
  navbar.classList.toggle('scrolled', window.scrollY > 50);
});

// Toggle the mobile menu open/closed
function toggleMobileMenu() {
  document.getElementById('mobileMenu').classList.toggle('open');
}

// Close mobile menu when any link inside it is clicked
document.querySelectorAll('.mobile-menu a').forEach(mobileNavLink => {
  mobileNavLink.addEventListener('click', () => {
    document.getElementById('mobileMenu').classList.remove('open');
  });
});

// Close mobile menu when clicking outside of it
document.addEventListener('click', clickEvent => {
  const mobileMenu     = document.getElementById('mobileMenu');
  const hamburgerBtn   = document.querySelector('.mobile-toggle');
  if (!mobileMenu || !mobileMenu.classList.contains('open')) return;
  if (mobileMenu.contains(clickEvent.target)) return;
  if (hamburgerBtn && hamburgerBtn.contains(clickEvent.target)) return;
  mobileMenu.classList.remove('open');
});


// ============================================================
//  MODAL
// ============================================================

// Open a modal by its ID and lock page scroll
function openModal(modalId) {
  const targetModal = document.getElementById(modalId);
  if (!targetModal) return;

  targetModal.classList.add('active');
  document.body.style.overflow = 'hidden';
}

// Close a modal by its ID and restore page scroll
function closeModal(modalId) {
  const targetModal = document.getElementById(modalId);
  if (!targetModal) return;

  targetModal.classList.remove('active');
  document.body.style.overflow = '';
}

// Close a modal when the user clicks the dark overlay (outside the modal box)
document.querySelectorAll('.modal-overlay').forEach(modalOverlay => {
  modalOverlay.addEventListener('click', clickEvent => {
    const clickedOutsideModalBox = clickEvent.target === modalOverlay;
    if (!clickedOutsideModalBox) return;

    modalOverlay.classList.remove('active');
    document.body.style.overflow = '';
  });
});

// Close any open modal when the user presses Escape
document.addEventListener('keydown', keyboardEvent => {
  if (keyboardEvent.key !== 'Escape') return;

  document.querySelectorAll('.modal-overlay.active').forEach(openModal => {
    openModal.classList.remove('active');
  });
  document.body.style.overflow = '';
});


// ============================================================
//  USER SESSION
// ============================================================

// Read the current user object from localStorage
const getUser = () => {
  const savedUserJson = localStorage.getItem('zborci_user');
  return savedUserJson ? JSON.parse(savedUserJson) : null;
};

// Save the user object to localStorage and sync to Firebase if available
const saveUser = updatedUser => {
  localStorage.setItem('zborci_user', JSON.stringify(updatedUser));

  // Sync points, streak, and badges to Firebase when the helper is available
  const firebaseIsAvailable = window.firebaseUpdateUser && updatedUser.uid;
  if (firebaseIsAvailable) {
    window.firebaseUpdateUser({
      points : updatedUser.points  || 0,
      streak : updatedUser.streak  || 0,
      badges : updatedUser.badges  || [],
    });
  }
};

// Log the user out via Firebase if available, otherwise just clear localStorage
async function logout() {
  if (window.firebaseLogout) await window.firebaseLogout();
  else localStorage.removeItem('zborci_user');

  window.location.href = '/index.html';
}

// Show/hide the correct nav items depending on whether the user is logged in
const updateNav = () => {
  const currentUser       = getUser();
  const guestNavLinks     = document.getElementById('guestNav');
  const loggedInNavLinks  = document.getElementById('userNav');

  if (currentUser) {
    if (guestNavLinks)   guestNavLinks.style.display  = 'none';
    if (loggedInNavLinks) {
      loggedInNavLinks.style.display = 'flex';
      const usernameDisplay = loggedInNavLinks.querySelector('.username');
      if (usernameDisplay) usernameDisplay.textContent = currentUser.username;
    }
  } else {
    if (guestNavLinks)   guestNavLinks.style.display    = 'flex';
    if (loggedInNavLinks) loggedInNavLinks.style.display = 'none';
  }
};

document.addEventListener('DOMContentLoaded', updateNav);


// ============================================================
//  TAB SYSTEM
// ============================================================

// Switch the active tab within a named tab group
function switchTab(tabGroup, tabName) {

  // Deactivate all tab buttons and content panels in this group
  document.querySelectorAll(`[data-tab-group="${tabGroup}"]`).forEach(tabEl => {
    tabEl.classList.remove('active');
  });
  document.querySelectorAll(`[data-tab-target][data-tab-group="${tabGroup}"]`).forEach(tabBtn => {
    tabBtn.classList.remove('active');
  });

  // Activate the selected content panel and its matching tab button
  const targetContentPanel = document.querySelector(`[data-tab-content="${tabName}"]`);
  const targetTabButton    = document.querySelector(`[data-tab-target="${tabName}"]`);
  if (targetContentPanel) targetContentPanel.classList.add('active');
  if (targetTabButton)    targetTabButton.classList.add('active');
}

// Wire up click events for all tab buttons once the page has loaded
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('[data-tab-target]').forEach(tabButton => {
    tabButton.addEventListener('click', () => {
      switchTab(tabButton.dataset.tabGroup, tabButton.dataset.tabTarget);
    });
  });
});


// ============================================================
//  SCROLL ANIMATIONS
// ============================================================

// Play CSS animations only when an element scrolls into the viewport
document.addEventListener('DOMContentLoaded', () => {
  const scrollAnimationObserver = new IntersectionObserver(
    observedEntries => {
      observedEntries.forEach(entry => {
        const elementIsVisible = entry.isIntersecting;
        if (!elementIsVisible) return;

        entry.target.style.animationPlayState = 'running';
        scrollAnimationObserver.unobserve(entry.target);
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -50px 0px' }
  );

  document.querySelectorAll('.animate-on-scroll').forEach(animatedElement => {
    animatedElement.style.animationPlayState = 'paused';
    scrollAnimationObserver.observe(animatedElement);
  });
});


// ============================================================
//  AUTH — ERROR MESSAGES
// ============================================================

// Map Firebase error codes to human-readable Macedonian messages
const getAuthErrorMessage = firebaseErrorCode => {
  const errorCodeToMessage = {
    'auth/email-already-in-use'  : 'Овој email веќе се користи.',
    'auth/wrong-password'        : 'Погрешна лозинка.',
    'auth/user-not-found'        : 'Не постои сметка со овој email.',
    'auth/invalid-email'         : 'Невалиден email формат.',
    'auth/weak-password'         : 'Лозинката мора да има барем 6 знаци.',
    'auth/too-many-requests'     : 'Премногу обиди. Обидете се подоцна.',
    'auth/invalid-credential'    : 'Погрешен email или лозинка.',
    'auth/network-request-failed': 'Не можевме да го испратиме кодот. Провери го интернетот и обиди се повторно.',
    'auth/email-not-verified'    : 'Ти испративме нов код — провери ја е-поштата.',
    'auth/wrong-code'            : 'Погрешен код. Обиди се повторно.',
    'auth/code-expired'          : 'Кодот истече. Побарај нов.',
  };
  return errorCodeToMessage[firebaseErrorCode] || 'Настана грешка. Обидете се повторно.';
};


// ============================================================
//  OTP — SHOW STEP
// ============================================================

// Switch a modal from the credentials form to the OTP entry form
function showOtpStep(modalId, recipientEmail) {
  const modalOverlay = document.getElementById(modalId);
  if (!modalOverlay) return;

  const modalScrollBox = modalOverlay.querySelector('.modal');

  // Hide the credentials step, reveal the OTP step
  modalOverlay.querySelectorAll('.auth-step-1').forEach(stepEl => stepEl.style.display = 'none');
  modalOverlay.querySelectorAll('.auth-step-2').forEach(stepEl => stepEl.style.display = 'block');

  // Show the email address the code was sent to
  const emailAddressDisplay = modalOverlay.querySelector('.otp-email-addr');
  if (emailAddressDisplay) emailAddressDisplay.textContent = recipientEmail;

  // Clear any leftover OTP digits and error messages from a previous attempt
  modalOverlay.querySelectorAll('.otp-input').forEach(otpBox => otpBox.value = '');
  const otpErrorMessage = modalOverlay.querySelector('.otp-error');
  if (otpErrorMessage) otpErrorMessage.textContent = '';

  // Focus the first OTP box and scroll the modal to the top
  const firstOtpBox = modalOverlay.querySelector('.otp-input');
  if (firstOtpBox) setTimeout(() => firstOtpBox.focus(), 100);
  if (modalScrollBox) modalScrollBox.scrollTop = 0;
}


// ============================================================
//  AUTH — LOGIN
// ============================================================

async function handleLogin(event) {
  event.preventDefault();

  const loginForm       = event.target;
  const submitButton    = loginForm.querySelector('button[type="submit"]');
  const loginErrorLabel = document.getElementById('login-error');

  if (loginErrorLabel) loginErrorLabel.textContent = '';
  submitButton.disabled    = true;
  submitButton.textContent = 'Се најавуваш...';

  try {
    await window.firebaseLogin(loginForm.email.value, loginForm.password.value);
    closeModal('loginModal');
    updateNav();
  } catch (loginError) {
    // If the email isn't verified yet, move to the OTP step instead of showing an error
    const emailNeedsVerification = loginError.code === 'auth/email-not-verified';
    if (emailNeedsVerification) {
      showOtpStep('loginModal', loginForm.email.value);
    } else {
      if (loginErrorLabel) {
        loginErrorLabel.textContent   = getAuthErrorMessage(loginError.code);
        loginErrorLabel.style.display = 'block';
      }
    }
    submitButton.disabled    = false;
    submitButton.textContent = 'Најави се';
  }
}


// ============================================================
//  AUTH — SIGNUP
// ============================================================

async function handleSignup(event) {
  event.preventDefault();

  const signupForm       = event.target;
  const submitButton     = signupForm.querySelector('button[type="submit"]');
  const signupErrorLabel = document.getElementById('signup-error');

  if (signupErrorLabel) signupErrorLabel.textContent = '';
  submitButton.disabled    = true;
  submitButton.textContent = 'Се креира...';

  try {
    await window.firebaseSignup(
      signupForm.username.value,
      signupForm.email.value,
      signupForm.password.value
    );
    // Account created — ask the user to verify their email via OTP
    showOtpStep('signupModal', signupForm.email.value);
  } catch (signupError) {
    if (signupErrorLabel) signupErrorLabel.textContent = getAuthErrorMessage(signupError.code);
    submitButton.disabled    = false;
    submitButton.textContent = 'Креирај сметка';
  }
}


// ============================================================
//  OTP — SUBMIT CODE
// ============================================================

async function submitOtpCode(modalId) {
  const targetModal    = document.getElementById(modalId);
  const otpBoxes       = targetModal.querySelectorAll('.otp-input');
  const enteredOtpCode = Array.from(otpBoxes).map(box => box.value).join('');
  const otpErrorLabel  = targetModal.querySelector('.otp-error');
  const confirmButton  = targetModal.querySelector('.otp-submit-btn');

  const codeIsIncomplete = enteredOtpCode.length < 6;
  if (codeIsIncomplete) {
    if (otpErrorLabel) otpErrorLabel.textContent = 'Внеси го целиот код.';
    return;
  }

  if (otpErrorLabel) otpErrorLabel.textContent = '';
  confirmButton.disabled    = true;
  confirmButton.textContent = 'Се проверува...';

  try {
    await window.firebaseVerifyCode(enteredOtpCode);
    closeModal(modalId);
    updateNav();
  } catch (otpError) {
    if (otpErrorLabel) otpErrorLabel.textContent = getAuthErrorMessage(otpError.code);
    confirmButton.disabled    = false;
    confirmButton.textContent = 'Потврди';
  }
}


// ============================================================
//  FORGOT PASSWORD — Step 1: send reset code to email
// ============================================================

async function handleForgotPassword(event) {
  event.preventDefault();

  const forgotForm       = event.target;
  const submitButton     = forgotForm.querySelector('button[type="submit"]');
  const forgotErrorLabel = document.getElementById('forgot-error');

  if (forgotErrorLabel) { forgotErrorLabel.textContent = ''; forgotErrorLabel.style.display = 'block'; }
  submitButton.disabled    = true;
  submitButton.textContent = 'Се испраќа...';

  try {
    await window.firebaseSendPasswordResetCode(forgotForm.email.value);

    // Swap the email entry form out for the OTP entry panel
    const forgotEmailForm       = document.getElementById('forgot-form');
    const forgotOtpPanel        = document.getElementById('forgot-otp');
    const forgotOtpEmailDisplay = document.getElementById('forgot-otp-addr');

    if (forgotEmailForm)       forgotEmailForm.style.display     = 'none';
    if (forgotOtpPanel)        forgotOtpPanel.style.display      = 'block';
    if (forgotOtpEmailDisplay) forgotOtpEmailDisplay.textContent = forgotForm.email.value;

    const firstOtpBox = document.querySelector('#forgot-otp .otp-input');
    if (firstOtpBox) setTimeout(() => firstOtpBox.focus(), 100);
  } catch (sendCodeError) {
    if (forgotErrorLabel) forgotErrorLabel.textContent = getAuthErrorMessage(sendCodeError.code);
    submitButton.disabled    = false;
    submitButton.textContent = 'Испрати код';
  }
}


// ============================================================
//  FORGOT PASSWORD — Step 2: verify the reset code
// ============================================================

async function submitForgotCode() {
  const forgotOtpBoxes   = document.querySelectorAll('#forgot-otp .otp-input');
  const enteredResetCode = Array.from(forgotOtpBoxes).map(box => box.value).join('');
  const forgotOtpError   = document.getElementById('forgot-otp-error');
  const confirmButton    = document.getElementById('forgot-otp-btn');

  const codeIsIncomplete = enteredResetCode.length < 6;
  if (codeIsIncomplete) {
    if (forgotOtpError) forgotOtpError.textContent = 'Внеси го целиот код.';
    return;
  }

  if (forgotOtpError) forgotOtpError.textContent = '';
  confirmButton.disabled    = true;
  confirmButton.textContent = 'Се проверува...';

  try {
    await window.firebaseVerifyPasswordResetCode(enteredResetCode);
    // Code verified — move the user to the new password form
    document.getElementById('forgot-otp').style.display    = 'none';
    document.getElementById('forgot-newpwd').style.display = 'block';
    document.querySelector('#loginModal .modal').scrollTop = 0;
  } catch (verifyError) {
    if (forgotOtpError) forgotOtpError.textContent = getAuthErrorMessage(verifyError.code);
    confirmButton.disabled    = false;
    confirmButton.textContent = 'Потврди';
  }
}


// ============================================================
//  FORGOT PASSWORD — Step 3: set the new password
// ============================================================

async function submitNewPassword() {
  const newPassword       = document.getElementById('forgot-pwd1').value;
  const confirmedPassword = document.getElementById('forgot-pwd2').value;
  const newPasswordError  = document.getElementById('forgot-newpwd-error');
  const saveButton        = document.getElementById('forgot-newpwd-btn');

  if (newPasswordError) newPasswordError.textContent = '';

  const passwordTooShort    = newPassword.length < 6;
  const passwordsDoNotMatch = newPassword !== confirmedPassword;

  if (passwordTooShort) {
    if (newPasswordError) newPasswordError.textContent = 'Лозинката мора да има барем 6 знаци.';
    return;
  }
  if (passwordsDoNotMatch) {
    if (newPasswordError) newPasswordError.textContent = 'Лозинките не се совпаѓаат.';
    return;
  }

  saveButton.disabled    = true;
  saveButton.textContent = 'Се зачувува...';

  try {
    await window.firebaseSetNewPassword(newPassword);
    // Success — hide the form and show the confirmation message
    document.getElementById('forgot-newpwd').style.display  = 'none';
    document.getElementById('forgot-success').style.display = 'block';
    updateNav();
  } catch (saveError) {
    if (newPasswordError) newPasswordError.textContent = getAuthErrorMessage(saveError.code);
    saveButton.disabled    = false;
    saveButton.textContent = 'Зачувај лозинка';
  }
}


// ============================================================
//  FORGOT PASSWORD — Navigate to the forgot-password panel
//  Called from the "Заборавена лозинка?" link inside the login modal
// ============================================================

function showForgotStep() {
  const loginCredentialsPanel = document.getElementById('loginStep1');
  const loginOtpPanel         = document.getElementById('loginStep2');
  const loginForgotPanel      = document.getElementById('loginStep3');
  const loginModalScrollBox   = document.querySelector('#loginModal .modal');

  // Hide all other steps and show only the forgot-password panel
  if (loginCredentialsPanel) loginCredentialsPanel.style.display = 'none';
  if (loginOtpPanel)         loginOtpPanel.style.display         = 'none';
  if (loginForgotPanel)      loginForgotPanel.style.display      = 'block';

  // Reset all sub-steps inside the forgot-password panel back to the first one
  const forgotEmailForm    = document.getElementById('forgot-form');
  const forgotOtpPanel     = document.getElementById('forgot-otp');
  const forgotSuccessPanel = document.getElementById('forgot-success');
  const forgotErrorLabel   = document.getElementById('forgot-error');

  if (forgotEmailForm)    { forgotEmailForm.style.display    = 'flex'; forgotEmailForm.reset(); }
  if (forgotOtpPanel)     forgotOtpPanel.style.display       = 'none';
  if (forgotSuccessPanel) forgotSuccessPanel.style.display   = 'none';
  if (forgotErrorLabel)   forgotErrorLabel.textContent       = '';
  if (loginModalScrollBox) loginModalScrollBox.scrollTop     = 0;
}


// ============================================================
//  OTP — RESEND CODE
//  resendLink is the <a> tag the user clicked — its text is
//  updated directly so no extra DOM lookup is needed
// ============================================================

async function resendOtpCode(resendLink) {
  resendLink.textContent = 'Се испраќа...';

  try {
    await window.firebaseResendCode();
    resendLink.textContent = '✓ Нов код испратен!';
    setTimeout(() => { resendLink.textContent = 'Испрати нов код'; }, 4000);
  } catch {
    resendLink.textContent = 'Грешка. Обиди се повторно.';
  }
}


// ============================================================
//  OTP — KEYBOARD / PASTE WIRING
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.otp-inputs').forEach(otpInputGroup => {
    const allOtpBoxes = otpInputGroup.querySelectorAll('.otp-input');

    allOtpBoxes.forEach((currentBox, currentIndex) => {

      // Accept only one digit and auto-advance to the next box
      currentBox.addEventListener('input', () => {
        currentBox.value = currentBox.value.replace(/\D/g, '').slice(-1);
        const hasDigit      = currentBox.value;
        const nextBoxExists = currentIndex < allOtpBoxes.length - 1;
        if (hasDigit && nextBoxExists) allOtpBoxes[currentIndex + 1].focus();
      });

      // Move back to the previous box on Backspace when the current box is empty
      currentBox.addEventListener('keydown', keyboardEvent => {
        const pressedBackspace  = keyboardEvent.key === 'Backspace';
        const currentBoxIsEmpty = !currentBox.value;
        const previousBoxExists = currentIndex > 0;
        if (pressedBackspace && currentBoxIsEmpty && previousBoxExists) {
          allOtpBoxes[currentIndex - 1].focus();
        }
      });

      // Handle pasting a full 6-digit code at once into any box
      currentBox.addEventListener('paste', pasteEvent => {
        pasteEvent.preventDefault();
        const pastedDigits = pasteEvent.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
        allOtpBoxes.forEach((box, i) => { box.value = pastedDigits[i] || ''; });
        allOtpBoxes[Math.min(pastedDigits.length, allOtpBoxes.length - 1)].focus();
      });

    });
  });
});


// ============================================================
//  NEWSLETTER
// ============================================================

// Saves the email to Firestore `newsletter_subscribers` and shows feedback
async function handleNewsletter(event) {
  event.preventDefault();

  const form               = event.target;
  const emailInput         = form.querySelector('input[type="email"]');
  const subscribeButton    = form.querySelector('button[type="submit"]');
  const email              = emailInput.value.trim();
  const originalButtonHTML = subscribeButton.innerHTML;

  // Show loading state
  subscribeButton.innerHTML = '<i data-lucide="loader" style="width:16px;height:16px;animation:spin 1s linear infinite;"></i> Се зачувува...';
  subscribeButton.disabled  = true;
  if (window.lucide) lucide.createIcons();

  try {
    if (typeof window.firebaseSubscribeNewsletter === 'function') {
      const result = await window.firebaseSubscribeNewsletter(email);
      if (result.alreadySubscribed) {
        subscribeButton.innerHTML = '⚠ Е-поштата веќе е пријавена!';
      } else {
        subscribeButton.innerHTML = '✓ Претплатен!';
        form.reset();
      }
    } else {
      subscribeButton.innerHTML = '✓ Претплатен!';
      form.reset();
    }
  } catch (err) {
    console.error('Newsletter subscribe error:', err);
    subscribeButton.innerHTML = '✗ Обиди се повторно';
  }

  // Reset button after 3 seconds
  setTimeout(() => {
    subscribeButton.innerHTML = originalButtonHTML;
    subscribeButton.disabled  = false;
    if (window.lucide) lucide.createIcons();
  }, 3000);
}