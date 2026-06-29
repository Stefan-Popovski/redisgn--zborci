// ============================================================
//  SHARED AUTH MODALS
//  Injects loginModal + signupModal into any page that doesn't
//  already have them. Load this script before firebase-auth.js.
// ============================================================

(function () {

  // Don't inject twice — index.html may already have the modals hardcoded
  const modalsAlreadyExist = document.getElementById('loginModal');
  if (modalsAlreadyExist) return;


  // ============================================================
  //  EMAILJS — inject the SDK if it isn't on the page yet
  // ============================================================

  const emailJsAlreadyLoaded = document.querySelector('script[src*="emailjs"]');

  if (!emailJsAlreadyLoaded) {
    const emailJsScript = document.createElement('script');
    emailJsScript.src   = 'https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js';
    document.head.appendChild(emailJsScript);
  }


  // ============================================================
  //  OTP INPUT STYLES
  //  Injected here so every page gets them automatically,
  //  without needing a separate CSS file for these two components.
  // ============================================================

  const otpAndInputStyles = document.createElement('style');
  otpAndInputStyles.textContent = `

    /* ── OTP boxes ─────────────────────────────────────────── */
    .otp-inputs {
      display         : flex;
      gap             : 10px;
      justify-content : center;
      margin          : 20px 0 8px;
    }

    .otp-input {
      width       : 48px;
      height      : 56px;
      text-align  : center;
      font-size   : 22px;
      font-weight : 700;
      font-family : 'Manrope', sans-serif;
      border      : 2px solid #e5e5e5;
      border-radius : 14px;
      background  : #faeddd;
      outline     : none;
      transition  : border-color 0.2s, background 0.2s;
    }

    .otp-input:focus {
      border-color : #3e1630;
      background   : #fff;
    }

    /* ── Shared auth text inputs ────────────────────────────── */
    .auth-input {
      width         : 100%;
      padding       : 14px 18px;
      border-radius : 14px;
      border        : 2px solid #e5e5e5;
      background    : #faeddd;
      font-family   : inherit;
      font-size     : 15px;
      outline       : none;
      box-sizing    : border-box;
      transition    : border-color 0.2s, background 0.2s;
    }

    .auth-input:focus {
      border-color : #3e1630;
      background   : #fff;
    }

    /* ── Auth labels ────────────────────────────────────────── */
    .auth-label {
      display     : block;
      font-size   : 13px;
      font-weight : 500;
      margin-bottom : 6px;
    }

    /* ── Inline error messages ──────────────────────────────── */
    .auth-error {
      color      : #E43D2B;
      font-size  : 13px;
      text-align : center;
      margin     : 0;
      min-height : 18px;
    }

    /* ── Modal header illustration + text ──────────────────── */
    .auth-modal-header {
      text-align    : center;
      margin-bottom : 24px;
    }

    .auth-modal-header h3 {
      font-size     : 22px;
      margin-bottom : 8px;
    }

    .auth-modal-header p {
      color     : #6E6E6E;
      font-size : 14px;
    }

    /* ── OTP step header ────────────────────────────────────── */
    .otp-step-header {
      text-align    : center;
      margin-bottom : 4px;
    }

    .otp-step-header h3 {
      font-size     : 20px;
      margin-bottom : 8px;
    }

    .otp-email-display {
      font-weight   : 700;
      font-size     : 15px;
      color         : #3e1630;
      margin-bottom : 4px;
    }

    .otp-expiry-note {
      color         : #6E6E6E;
      font-size     : 13px;
      margin-bottom : 0;
    }

    /* ── "Back to login" and secondary links ────────────────── */
    .auth-secondary-link {
      text-align : center;
      margin-top : 16px;
      font-size  : 13px;
      color      : #6E6E6E;
    }

    .auth-secondary-link a,
    .auth-switch-link a {
      color       : #3e1630;
      font-weight : 600;
    }

    .auth-switch-link {
      text-align : center;
      margin-top : 16px;
      font-size  : 14px;
      color      : #6E6E6E;
    }

    /* ── Password row: label + "forgot?" link side by side ─── */
    .auth-password-label-row {
      display         : flex;
      justify-content : space-between;
      align-items     : center;
      margin-bottom   : 6px;
    }

    .auth-forgot-link {
      font-size   : 12px;
      color       : #3e1630;
      font-weight : 500;
    }

  `;
  document.head.appendChild(otpAndInputStyles);


  // ============================================================
  //  MASCOT SVG
  //  Reused in both login and signup headers.
  // ============================================================

  const mascotSvgHtml = `
    <svg width="80" height="88" viewBox="0 0 200 220" fill="none" style="margin:0 auto 16px; display:block;">
      <path d="M100 180C144.183 180 180 144.183 180 100C180 55.8172 144.183 20 100 20C55.8172 20 20 55.8172 20 100C20 115.5 24.5 130 32 142L25 185L55 168C68.5 176 83.5 180 100 180Z" fill="#f76100"/>
      <ellipse cx="75"  cy="85" rx="12" ry="16" fill="#111"/>
      <ellipse cx="125" cy="85" rx="12" ry="16" fill="#111"/>
      <ellipse cx="78"  cy="80" rx="4"  ry="5"  fill="white" opacity="0.6"/>
      <ellipse cx="128" cy="80" rx="4"  ry="5"  fill="white" opacity="0.6"/>
      <path d="M85 120Q100 135 115 120" stroke="#111" stroke-width="4" stroke-linecap="round" fill="none"/>
    </svg>
  `;


  // ============================================================
  //  OTP INPUT BOXES
  //  Six individual digit boxes, reused in multiple steps.
  // ============================================================

  const sixOtpInputBoxesHtml = `
    <input class="otp-input" maxlength="1" inputmode="numeric" autocomplete="one-time-code">
    <input class="otp-input" maxlength="1" inputmode="numeric">
    <input class="otp-input" maxlength="1" inputmode="numeric">
    <input class="otp-input" maxlength="1" inputmode="numeric">
    <input class="otp-input" maxlength="1" inputmode="numeric">
    <input class="otp-input" maxlength="1" inputmode="numeric">
  `;


  // ============================================================
  //  OTP STEP BODY
  //  The "check your email" panel shared by login and signup.
  //  submitFunctionCall — e.g. "submitOtpCode('loginModal')"
  // ============================================================

  const buildOtpStepHtml = submitFunctionCall => `
    <div class="result-icon-circle win" style="margin-bottom:12px;">
      <i data-lucide="mail" style="width:36px; height:36px;"></i>
    </div>

    <div class="otp-step-header">
      <h3>Провери ја е-поштата!</h3>
      <p style="color:#6E6E6E; font-size:14px; margin-bottom:4px;">Испративме 6-цифрен код до:</p>
      <p class="otp-email-display otp-email-addr"></p>
      <p class="otp-expiry-note">Кодот важи 10 минути.</p>
    </div>

    <div class="otp-inputs">
      ${sixOtpInputBoxesHtml}
    </div>

    <p class="otp-error auth-error" style="margin:0 0 12px;"></p>

    <button class="btn btn-primary otp-submit-btn" style="width:100%;"
      onclick="${submitFunctionCall}">Потврди</button>

    <p class="auth-secondary-link">
      Не го добивте кодот?
      <a href="#" onclick="resendOtpCode(this); return false;">Испрати нов код</a>
    </p>
  `;


  // ============================================================
  //  LOGIN MODAL — Step 1: email + password form
  // ============================================================

  const loginStep1Html = `
    <div class="auth-step-1" id="loginStep1">

      <div class="auth-modal-header">
        ${mascotSvgHtml}
        <h3>Добредојде назад!</h3>
        <p>Најави се за да продолжиш со твојата серија</p>
      </div>

      <form onsubmit="handleLogin(event); return false;"
        style="display:flex; flex-direction:column; gap:14px;">

        <div>
          <label class="auth-label">Email</label>
          <input class="auth-input" type="email" name="email"
            placeholder="твој@email.мк" required>
        </div>

        <div>
          <div class="auth-password-label-row">
            <label class="auth-label" style="margin-bottom:0;">Лозинка</label>
            <a class="auth-forgot-link" href="#"
              onclick="showForgotStep(); return false;">Заборавена лозинка?</a>
          </div>
          <input class="auth-input" type="password" name="password"
            placeholder="••••••••" required>
        </div>

        <button type="submit" class="btn btn-primary" style="width:100%; margin-top:4px;">
          Најави се
        </button>

      </form>

      <p id="login-error" class="auth-error" style="margin:10px 0 0;"></p>

      <p class="auth-switch-link">
        Немаш сметка?
        <a href="#"
          onclick="closeModal('loginModal'); openModal('signupModal'); return false;">
          Регистрирај се
        </a>
      </p>

    </div>
  `;


  // ============================================================
  //  LOGIN MODAL — Step 2: OTP verification
  // ============================================================

  const loginStep2Html = `
    <div class="auth-step-2" id="loginStep2" style="display:none; text-align:center;">
      ${buildOtpStepHtml("submitOtpCode('loginModal')")}
    </div>
  `;


  // ============================================================
  //  LOGIN MODAL — Step 3: forgot password (3 sub-steps inside)
  // ============================================================

  const forgotPasswordStep3Html = `
    <div class="auth-step-3" id="loginStep3" style="display:none; text-align:center;">

      <div class="result-icon-circle lose" style="margin-bottom:12px;">
        <i data-lucide="key-round" style="width:36px; height:36px;"></i>
      </div>
      <h3 style="font-size:20px; margin-bottom:8px;">Заборавена лозинка?</h3>
      <p style="color:#6E6E6E; font-size:14px; margin-bottom:20px;">
        Внеси ја е-поштата и ќе ти испратиме код за потврда.
      </p>

      <!-- Sub-step A: enter email to receive reset code -->
      <form id="forgot-form" onsubmit="handleForgotPassword(event); return false;"
        style="display:flex; flex-direction:column; gap:14px;">
        <div>
          <label class="auth-label">Email</label>
          <input class="auth-input" type="email" name="email"
            placeholder="твој@email.мк" required>
        </div>
        <p id="forgot-error" class="auth-error"></p>
        <button type="submit" class="btn btn-primary" style="width:100%;">Испрати код</button>
      </form>

      <!-- Sub-step B: enter the 6-digit reset code -->
      <div id="forgot-otp" style="display:none;">
        <p style="color:#6E6E6E; font-size:14px; margin-bottom:4px;">Испративме 6-цифрен код до:</p>
        <p id="forgot-otp-addr" class="otp-email-display"></p>
        <p class="otp-expiry-note">Кодот важи 10 минути.</p>
        <div class="otp-inputs">
          ${sixOtpInputBoxesHtml}
        </div>
        <p id="forgot-otp-error" class="auth-error" style="margin:0 0 12px;"></p>
        <button id="forgot-otp-btn" class="btn btn-primary" style="width:100%;"
          onclick="submitForgotCode()">Потврди</button>
      </div>

      <!-- Sub-step C: set a new password -->
      <div id="forgot-newpwd" style="display:none;">
        <div class="result-icon-circle lose" style="margin-bottom:12px;">
          <i data-lucide="lock" style="width:36px; height:36px;"></i>
        </div>
        <h3 style="font-size:20px; margin-bottom:8px;">Постави нова лозинка</h3>
        <p style="color:#6E6E6E; font-size:14px; margin-bottom:20px;">
          Внеси ја и потврди ја твојата нова лозинка.
        </p>
        <div style="display:flex; flex-direction:column; gap:14px; text-align:left;">
          <div>
            <label class="auth-label">Нова лозинка</label>
            <input id="forgot-pwd1" class="auth-input" type="password" placeholder="••••••••">
          </div>
          <div>
            <label class="auth-label">Потврди лозинка</label>
            <input id="forgot-pwd2" class="auth-input" type="password" placeholder="••••••••"
              onkeydown="if(event.key === 'Enter') submitNewPassword();">
          </div>
          <p id="forgot-newpwd-error" class="auth-error"></p>
          <button id="forgot-newpwd-btn" class="btn btn-primary" style="width:100%;"
            onclick="submitNewPassword()">Зачувај лозинка</button>
        </div>
      </div>

      <!-- Sub-step D: success confirmation -->
      <div id="forgot-success" style="display:none;">
        <div class="result-icon-circle win" style="margin-bottom:12px;">
          <i data-lucide="check" style="width:36px; height:36px;"></i>
        </div>
        <p style="font-weight:600; font-size:16px; margin-bottom:8px;">Лозинката е сменета!</p>
        <p style="color:#6E6E6E; font-size:14px; margin-bottom:20px;">
          Успешно ја смени лозинката и си автоматски најавен/а.
        </p>
        <button class="btn btn-primary" style="width:100%;"
          onclick="closeModal('loginModal')">Продолжи</button>
      </div>

      <!-- Back to login link -->
      <p class="auth-secondary-link">
        <a href="#" onclick="showLoginStep1(); return false;">← Назад кон најава</a>
      </p>

    </div>
  `;


  // ============================================================
  //  SIGNUP MODAL — Step 1: username + email + password form
  // ============================================================

  const signupStep1Html = `
    <div class="auth-step-1">

      <div class="auth-modal-header">
        ${mascotSvgHtml}
        <h3>Придружи ни се!</h3>
        <p>Креирај сметка и започни да учиш нови зборови</p>
      </div>

      <form onsubmit="handleSignup(event); return false;"
        style="display:flex; flex-direction:column; gap:16px;">

        <div>
          <label class="auth-label">Корисничко име</label>
          <input class="auth-input" type="text" name="username"
            placeholder="твоето_име" required>
        </div>

        <div>
          <label class="auth-label">Email</label>
          <input class="auth-input" type="email" name="email"
            placeholder="твој@email.мк" required>
        </div>

        <div>
          <label class="auth-label">Лозинка</label>
          <input class="auth-input" type="password" name="password"
            placeholder="••••••••" required>
        </div>

        <p id="signup-error" class="auth-error"></p>

        <button type="submit" class="btn btn-primary" style="width:100%; margin-top:4px;">
          Креирај сметка
        </button>

      </form>

      <p class="auth-switch-link">
        Веќе имаш сметка?
        <a href="#"
          onclick="closeModal('signupModal'); openModal('loginModal'); return false;">
          Најави се
        </a>
      </p>

    </div>
  `;


  // ============================================================
  //  SIGNUP MODAL — Step 2: OTP verification
  // ============================================================

  const signupStep2Html = `
    <div class="auth-step-2" style="display:none; text-align:center;">
      ${buildOtpStepHtml("submitOtpCode('signupModal')")}
    </div>
  `;


  // ============================================================
  //  ASSEMBLE FULL MODAL HTML
  //  Both modals built from the named pieces above.
  // ============================================================

  const allModalsHtml = `

    <!-- LOGIN MODAL -->
    <div class="modal-overlay" id="loginModal">
      <div class="modal" style="position:relative;">

        <button class="modal-close" onclick="closeModal('loginModal')">
          <i data-lucide="x" style="width:20px; height:20px;"></i>
        </button>

        ${loginStep1Html}
        ${loginStep2Html}
        ${forgotPasswordStep3Html}

      </div>
    </div>

    <!-- SIGNUP MODAL -->
    <div class="modal-overlay" id="signupModal">
      <div class="modal" style="position:relative;">

        <button class="modal-close" onclick="closeModal('signupModal')">
          <i data-lucide="x" style="width:20px; height:20px;"></i>
        </button>

        ${signupStep1Html}
        ${signupStep2Html}

      </div>
    </div>

  `;


  // ============================================================
  //  INJECT INTO PAGE
  // ============================================================

  const modalsWrapper = document.createElement('div');
  modalsWrapper.innerHTML = allModalsHtml;
  document.body.appendChild(modalsWrapper);

  // Re-run Lucide so icons inside the freshly injected HTML render
  if (window.lucide) lucide.createIcons();


  // ============================================================
  //  HELPER — go back to login step 1
  //  Used by the "← Назад кон најава" link in the forgot-password panel.
  //  Defined here (not in main.js) because it directly manipulates
  //  the step divs that live inside this injected HTML.
  // ============================================================

  window.showLoginStep1 = () => {
    const loginCredentialsStep  = document.getElementById('loginStep1');
    const loginOtpStep          = document.getElementById('loginStep2');
    const loginForgotStep       = document.getElementById('loginStep3');

    if (loginForgotStep)      loginForgotStep.style.display      = 'none';
    if (loginOtpStep)         loginOtpStep.style.display         = 'none';
    if (loginCredentialsStep) loginCredentialsStep.style.display = 'block';
  };

})();