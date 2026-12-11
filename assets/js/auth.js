(() => {
  const { apiFetch, esc, refreshIcons, saveSession } = window.SuyumApi;

  const STRENGTH_BAR_COLORS = [
    'bg-rose-500',
    'bg-orange-500',
    'bg-amber-400',
    'bg-cyan-400',
    'bg-emerald-400',
  ];

  const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

  function normalizeEmail(email) {
    return String(email || '').trim().toLowerCase();
  }

  function isValidEmail(email) {
    const clean = normalizeEmail(email);
    return clean.length >= 5 && clean.length <= 120 && EMAIL_RE.test(clean);
  }

  function isValidFullName(name) {
    const clean = String(name || '').trim().replace(/\s+/g, ' ');
    return clean.length >= 3 && clean.length <= 80 && clean.includes(' ');
  }

  function evaluatePassword(pw) {
    const password = String(pw || '');
    const rules = [
      { id: 'length', label: 'En az 8 karakter uzunluğunda', passed: password.length >= 8 && password.length <= 128 },
      { id: 'upper', label: 'En az 1 büyük harf (A-Z, ÇĞİÖŞÜ)', passed: /[A-ZÇĞİÖŞÜ]/.test(password) },
      { id: 'lower', label: 'En az 1 küçük harf (a-z, çğıöşü)', passed: /[a-zçğıöşü]/.test(password) },
      { id: 'digit', label: 'En az 1 rakam (0-9)', passed: /[0-9]/.test(password) },
      { id: 'special', label: 'En az 1 özel karakter (!@#$%^&* vb.)', passed: /[^A-Za-z0-9ÇĞİÖŞÜçğıöşü\s]/.test(password) },
    ];
    const count = rules.filter((r) => r.passed).length;
    const valid = count === rules.length;
    let score = 0;
    let strengthLabel = 'Çok Zayıf';
    if (count <= 1) { score = 0; strengthLabel = 'Çok Zayıf'; }
    else if (count === 2) { score = 1; strengthLabel = 'Zayıf'; }
    else if (count <= 4) { score = 2; strengthLabel = 'Orta'; }
    else if (valid && password.length >= 12) { score = 4; strengthLabel = 'Çok Güçlü'; }
    else { score = 3; strengthLabel = 'Güçlü'; }
    return { valid, score, strengthLabel, rules };
  }

  function renderAuthScreen(root, onAuthenticated) {
    let cooldownTimer = null;

    const state = {
      mode: 'login', // login | register | verify | forgot | reset
      loginRole: 'citizen', // citizen | municipality
      loginEmail: '',
      muniUsername: 'admin',
      loginPassword: '',
      showLoginPw: false,

      fullName: '',
      regEmail: '',
      regPassword: '',
      regPasswordConfirm: '',
      showRegPw: false,

      pendingEmail: '',
      deliveryMode: 'dev_console',
      senderEmail: '',
      devCodeHint: '',
      otpDigits: ['', '', '', '', '', ''],
      cooldown: 0,

      resetEmail: '',
      resetCode: '',
      resetPassword: '',
      resetPasswordConfirm: '',
      showResetPw: false,

      loading: false,
      errorMsg: '',
      infoMsg: '',
    };

    function startCooldown(seconds = 60) {
      state.cooldown = seconds;
      if (cooldownTimer) clearInterval(cooldownTimer);
      cooldownTimer = setInterval(() => {
        if (state.cooldown <= 1) {
          state.cooldown = 0;
          clearInterval(cooldownTimer);
          cooldownTimer = null;
        } else {
          state.cooldown -= 1;
        }
        const btn = document.getElementById('btn-resend-otp');
        const lbl = document.getElementById('lbl-resend-otp');
        if (btn && lbl) {
          btn.disabled = state.cooldown > 0 || state.loading;
          lbl.textContent = state.cooldown > 0 ? `Tekrar gönder (${state.cooldown}s)` : 'Tekrar kod gönder';
        }
      }, 1000);
    }

    function switchMode(next) {
      state.mode = next;
      state.errorMsg = '';
      state.infoMsg = '';
      if (next !== 'verify' && next !== 'reset') {
        state.devCodeHint = '';
      }
      draw();
    }

    function draw() {
      root.innerHTML = `
        <div class="min-h-screen bg-[#060b16] text-slate-100 flex items-center justify-center p-4 sm:p-6 lg:p-10 relative overflow-hidden">
          <div aria-hidden="true" class="pointer-events-none absolute inset-0 bg-cover bg-center bg-no-repeat scale-105 opacity-85" style="background-image: url('public/images/auth-bg.jpg');"></div>
          <div aria-hidden="true" class="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#040914]/75 via-[#060d1b]/55 to-[#04111d]/80"></div>
          <div aria-hidden="true" class="pointer-events-none absolute -top-40 -left-40 h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl"></div>
          <div aria-hidden="true" class="pointer-events-none absolute -bottom-40 -right-40 h-96 w-96 rounded-full bg-emerald-500/15 blur-3xl"></div>

          <div class="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-cyan-300/20 bg-[#0b1324]/85 backdrop-blur-xl shadow-[0_24px_80px_rgba(2,12,27,0.75)] overflow-hidden animate-fade-in">
            <!-- Sol Marka & Güvenlik Paneli -->
            <aside class="lg:col-span-5 bg-gradient-to-br from-[#0e1b33]/80 via-[#0b1426]/70 to-[#08101e]/85 p-7 sm:p-9 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-white/10">
              <div class="space-y-6">
                <div class="flex items-center gap-3">
                  <span class="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/15 text-cyan-300">
                    <i data-lucide="droplets" class="w-6 h-6"></i>
                  </span>
                  <div>
                    <h1 class="text-xl font-bold tracking-tight text-white">SuyumGüvende</h1>
                    <p class="text-xs text-cyan-300/80">Manisa Akıllı Su Yönetimi Platformu</p>
                  </div>
                </div>

                <div class="space-y-3">
                  <h2 class="text-2xl font-semibold leading-snug text-white">
                    Güvenli Hesap ve Çift Aşamalı Doğrulama
                  </h2>
                  <p class="text-sm text-slate-300 leading-relaxed">
                    Şebeke kaçak bildirimleri, hane tüketim takibi ve yağmur hasadı simülasyonlarına erişmek için
                    hesabınıza giriş yapın veya doğrulamalı yeni hesap oluşturun.
                  </p>
                </div>

                <ul class="space-y-3 pt-2 text-sm text-slate-300">
                  <li class="flex items-start gap-3">
                    <i data-lucide="shield-check" class="w-5 h-5 text-emerald-400 shrink-0 mt-0.5"></i>
                    <span>
                      <strong class="text-white block">6 Haneli E-posta Doğrulaması (2FA)</strong>
                      Kayıt sırasında e-postanıza gönderilen tek kullanımlık kod girilmeden hesap başlatılmaz.
                    </span>
                  </li>
                  <li class="flex items-start gap-3">
                    <i data-lucide="lock" class="w-5 h-5 text-cyan-400 shrink-0 mt-0.5"></i>
                    <span>
                      <strong class="text-white block">Güçlü Parola Politikası &amp; Güvenli Özetleme</strong>
                      Büyük/küçük harf, rakam ve özel karakter kuralları zorunludur; şifreler tuzlanarak özetlenir.
                    </span>
                  </li>
                </ul>
              </div>

              <p class="mt-8 pt-4 border-t border-white/10 text-xs text-slate-400">
                Manisa Su Altyapısı İzleme &bull; Güvenli Oturum (HS256 JWT)
              </p>
            </aside>

            <!-- Sağ Form Paneli -->
            <section class="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-center">
              ${(state.mode === 'login' || state.mode === 'register') ? `
                <div role="tablist" aria-label="Kimlik doğrulama seçimi" class="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#070d1a] border border-white/10 mb-6">
                  <button type="button" role="tab" aria-selected="${state.mode === 'login'}" data-switch-mode="login"
                    class="py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${state.mode === 'login' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-white'}">
                    Giriş Yap
                  </button>
                  <button type="button" role="tab" aria-selected="${state.mode === 'register'}" data-switch-mode="register"
                    class="py-2.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${state.mode === 'register' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-white'}">
                    Kayıt Ol
                  </button>
                </div>
              ` : ''}

              ${state.errorMsg ? `
                <div role="alert" class="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                  <i data-lucide="alert-circle" class="w-4 h-4 text-rose-400 shrink-0 mt-0.5"></i>
                  <span>${esc(state.errorMsg)}</span>
                </div>
              ` : ''}

              ${state.infoMsg ? `
                <div role="status" class="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
                  <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"></i>
                  <span>${esc(state.infoMsg)}</span>
                </div>
              ` : ''}

              ${renderRightContent()}
            </section>
          </div>
        </div>
      `;

      refreshIcons(root);
      bindEvents();
    }

    function renderRightContent() {
      if (state.mode === 'login') {
        return `
          <form id="auth-login-form" class="space-y-4" novalidate>
            <div class="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#070d1a] border border-white/10">
              <button type="button" data-login-role="citizen"
                class="py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${state.loginRole === 'citizen' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'}">
                Vatandaş Girişi
              </button>
              <button type="button" data-login-role="municipality"
                class="py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors ${state.loginRole === 'municipality' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-white'}">
                Yönetici / Belediye
              </button>
            </div>

            ${state.loginRole === 'citizen' ? `
              <div>
                <label for="login-email" class="block text-xs font-medium text-slate-300 mb-1.5">
                  E-posta Adresi veya Kullanıcı Adı
                </label>
                <div class="relative">
                  <i data-lucide="mail" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                  <input id="login-email" type="text" autocomplete="username" value="${esc(state.loginEmail)}"
                    placeholder="ornek@eposta.com veya admin"
                    class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" required />
                </div>
              </div>
            ` : `
              <div>
                <label for="login-muni-user" class="block text-xs font-medium text-slate-300 mb-1.5">
                  Yetkili Kullanıcı Adı (admin / belediye)
                </label>
                <div class="relative">
                  <i data-lucide="user" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                  <input id="login-muni-user" type="text" value="${esc(state.muniUsername)}" placeholder="admin"
                    class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" />
                </div>
              </div>
            `}

            <div>
              <div class="flex items-center justify-between mb-1.5">
                <label for="login-password" class="block text-xs font-medium text-slate-300">Şifre</label>
                ${state.loginRole === 'citizen' ? `
                  <button type="button" id="btn-goto-forgot" class="text-xs text-cyan-400 hover:underline cursor-pointer">
                    Şifremi Unuttum
                  </button>
                ` : ''}
              </div>
              <div class="relative">
                <i data-lucide="lock" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="login-password" type="${state.showLoginPw ? 'text' : 'password'}" autocomplete="current-password"
                  value="${esc(state.loginPassword)}" placeholder="••••••••"
                  class="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" required />
                <button type="button" id="btn-toggle-login-pw" aria-label="${state.showLoginPw ? 'Şifreyi gizle' : 'Şifreyi göster'}"
                  class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer">
                  <i data-lucide="${state.showLoginPw ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>
                </button>
              </div>
            </div>

            <button type="submit" ${state.loading ? 'disabled' : ''}
              class="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer">
              ${state.loading ? 'Giriş yapılıyor...' : state.loginRole === 'municipality' ? 'Belediye Yetkilisi Olarak Gir' : 'Giriş Yap'}
            </button>

            <p class="text-center text-xs text-slate-400 pt-2">
              Henüz hesabınız yok mu?
              <button type="button" data-switch-mode="register" class="text-cyan-400 hover:underline font-medium cursor-pointer ml-1">
                Kayıt Olun
              </button>
            </p>
          </form>
        `;
      }

      if (state.mode === 'register') {
        const pwEval = evaluatePassword(state.regPassword);
        const nameValid = isValidFullName(state.fullName);
        const emailValid = isValidEmail(state.regEmail);
        const passwordsMatch = state.regPassword.length > 0 && state.regPassword === state.regPasswordConfirm;
        const canSubmit = !state.loading && nameValid && emailValid && pwEval.valid && passwordsMatch;

        return `
          <form id="auth-register-form" class="space-y-4" novalidate>
            <div>
              <label for="reg-fullname" class="block text-xs font-medium text-slate-300 mb-1.5">Ad Soyad</label>
              <div class="relative">
                <i data-lucide="user" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="reg-fullname" type="text" autocomplete="name" value="${esc(state.fullName)}" placeholder="Emir Çelik"
                  class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" required />
              </div>
              <p id="reg-name-hint" class="mt-1 text-xs text-amber-300 ${state.fullName.length > 0 && !nameValid ? '' : 'hidden'}">Ad ve soyad en az 2 kelimeden oluşmalıdır.</p>
            </div>

            <div>
              <label for="reg-email" class="block text-xs font-medium text-slate-300 mb-1.5">E-posta Adresi</label>
              <div class="relative">
                <i data-lucide="mail" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="reg-email" type="email" autocomplete="email" value="${esc(state.regEmail)}" placeholder="ornek@eposta.com"
                  class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" required />
              </div>
              <p id="reg-email-hint" class="mt-1 text-xs text-rose-300 ${state.regEmail.length > 0 && !emailValid ? '' : 'hidden'}">Geçerli bir e-posta adresi formatı girin (örn. ad@alanadi.com).</p>
            </div>

            <div>
              <label for="reg-password" class="block text-xs font-medium text-slate-300 mb-1.5">Şifre</label>
              <div class="relative">
                <i data-lucide="lock" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="reg-password" type="${state.showRegPw ? 'text' : 'password'}" autocomplete="new-password"
                  value="${esc(state.regPassword)}" placeholder="En az 8 karakter, güçlü şifre"
                  class="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" required />
                <button type="button" id="btn-toggle-reg-pw" aria-label="${state.showRegPw ? 'Şifreyi gizle' : 'Şifreyi göster'}"
                  class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer">
                  <i data-lucide="${state.showRegPw ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>
                </button>
              </div>

              <div id="reg-pw-meter" class="mt-2.5 space-y-2 rounded-xl bg-[#070d1a]/80 border border-white/10 p-3"></div>
            </div>

            <div>
              <label for="reg-password-confirm" class="block text-xs font-medium text-slate-300 mb-1.5">Şifre Tekrar</label>
              <div class="relative">
                <i data-lucide="lock" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="reg-password-confirm" type="${state.showRegPw ? 'text' : 'password'}" autocomplete="new-password"
                  value="${esc(state.regPasswordConfirm)}" placeholder="Şifreyi tekrar girin"
                  class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" required />
              </div>
              <p id="reg-pw2-hint" class="mt-1 text-xs text-rose-300 ${state.regPasswordConfirm.length > 0 && !passwordsMatch ? '' : 'hidden'}">Şifreler eşleşmiyor.</p>
            </div>

            <button id="reg-submit-btn" type="submit" ${canSubmit ? '' : 'disabled'}
              class="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-white transition-colors cursor-pointer">
              ${state.loading ? 'Doğrulama kodu gönderiliyor...' : 'Kayıt Ol ve Doğrulama Kodu Gönder'}
            </button>
          </form>
        `;
      }

      if (state.mode === 'verify') {
        const fullCode = state.otpDigits.join('');
        return `
          <form id="auth-verify-form" class="space-y-5">
            <button type="button" data-switch-mode="register" class="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer">
              <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
              Kayıt bilgilerine dön
            </button>

            <div class="space-y-1.5">
              <div class="inline-flex items-center gap-2 text-cyan-300 text-sm font-semibold">
                <i data-lucide="key-round" class="w-4 h-4"></i>
                <span>Çift Aşamalı E-posta Doğrulaması</span>
              </div>
              <p class="text-sm text-slate-300">
                <strong class="text-white">${esc(state.pendingEmail)}</strong> adresine gönderilen 6 haneli doğrulama kodunu
                girin. Kod doğrulanmadan hesabınız aktif edilmez.
              </p>
              ${state.deliveryMode === 'smtp' && state.senderEmail ? `
                <p class="text-xs text-cyan-300/90">Gönderen e-posta: ${esc(state.senderEmail)}</p>
              ` : ''}
              ${state.deliveryMode === 'dev_console' ? `
                <div class="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200 space-y-1">
                  <div>Geliştirici modu: SMTP tanımlı olmadığı için 6 haneli doğrulama kodu yerel olarak üretildi.</div>
                  ${state.devCodeHint ? `<div>Demo Doğrulama Kodu: <code class="font-mono font-bold text-sm text-cyan-300 tracking-widest">${esc(state.devCodeHint)}</code></div>` : ''}
                </div>
              ` : ''}
            </div>

            <div class="flex items-center justify-between gap-2 max-w-sm">
              ${state.otpDigits.map((d, idx) => `
                <input type="text" inputmode="numeric" maxlength="6" data-otp-idx="${idx}"
                  aria-label="Doğrulama kodu ${idx + 1}. hane" value="${esc(d)}"
                  class="w-12 h-14 text-center text-xl font-bold rounded-xl bg-[#070d1a] border border-white/20 text-cyan-300 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30" />
              `).join('')}
            </div>

            <button id="verify-submit-btn" type="submit" ${state.loading || fullCode.length !== 6 ? 'disabled' : ''}
              class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-white transition-colors cursor-pointer">
              ${state.loading ? 'Doğrulanıyor...' : 'Kodu Doğrula ve Hesabı Başlat'}
            </button>

            <div class="flex items-center justify-between text-xs text-slate-400 pt-1">
              <span>Kod 10 dakika geçerlidir.</span>
              <button type="button" id="btn-resend-otp" ${state.cooldown > 0 || state.loading ? 'disabled' : ''}
                class="inline-flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 disabled:text-slate-500 disabled:cursor-not-allowed cursor-pointer">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span id="lbl-resend-otp">${state.cooldown > 0 ? `Tekrar gönder (${state.cooldown}s)` : 'Tekrar kod gönder'}</span>
              </button>
            </div>
          </form>
        `;
      }

      if (state.mode === 'forgot') {
        return `
          <form id="auth-forgot-form" class="space-y-4" novalidate>
            <button type="button" data-switch-mode="login" class="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer">
              <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
              Giriş ekranına dön
            </button>
            <div class="space-y-1">
              <h3 class="text-base font-semibold text-white">Şifre Sıfırlama</h3>
              <p class="text-xs text-slate-400">
                Doğrulanmış e-posta adresinize 6 haneli şifre sıfırlama kodu gönderilecektir.
              </p>
            </div>
            <div>
              <label for="forgot-email" class="block text-xs font-medium text-slate-300 mb-1.5">E-posta Adresi</label>
              <div class="relative">
                <i data-lucide="mail" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="forgot-email" type="email" value="${esc(state.resetEmail)}" placeholder="ornek@eposta.com"
                  class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" required />
              </div>
            </div>
            <button type="submit" ${state.loading ? 'disabled' : ''}
              class="w-full py-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer">
              ${state.loading ? 'Kod gönderiliyor...' : '6 Haneli Sıfırlama Kodu Gönder'}
            </button>
          </form>
        `;
      }

      // mode === 'reset'
      const resetEval = evaluatePassword(state.resetPassword);
      const resetMatch = state.resetPassword.length > 0 && state.resetPassword === state.resetPasswordConfirm;
      const canReset = !state.loading && state.resetCode.length === 6 && resetEval.valid && resetMatch;
      return `
        <form id="auth-reset-form" class="space-y-4" novalidate>
          <button type="button" data-switch-mode="forgot" class="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white cursor-pointer">
            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            E-postayı değiştir
          </button>
          <div class="space-y-1">
            <h3 class="text-base font-semibold text-white">Yeni Şifre Belirle</h3>
            <p class="text-xs text-slate-400">
              <strong class="text-white">${esc(state.resetEmail)}</strong> adresine gönderilen 6 haneli kodu ve yeni güçlü şifrenizi girin.
            </p>
            ${state.devCodeHint ? `<p class="text-xs text-amber-300">Geliştirici modu sıfırlama kodu: <code class="font-mono font-bold text-cyan-300">${esc(state.devCodeHint)}</code></p>` : ''}
          </div>
          <div>
            <label for="reset-code" class="block text-xs font-medium text-slate-300 mb-1.5">6 Haneli Sıfırlama Kodu</label>
            <input id="reset-code" type="text" inputmode="numeric" maxlength="6" value="${esc(state.resetCode)}" placeholder="123456"
              class="w-full px-4 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-center text-lg font-bold tracking-[0.4em] text-cyan-300 focus:outline-none focus:border-cyan-400" required />
          </div>
          <div>
            <label for="reset-password" class="block text-xs font-medium text-slate-300 mb-1.5">Yeni Şifre</label>
            <div class="relative">
              <i data-lucide="lock" class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
              <input id="reset-password" type="${state.showResetPw ? 'text' : 'password'}" value="${esc(state.resetPassword)}"
                placeholder="En az 8 karakter, güçlü şifre"
                class="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" required />
              <button type="button" id="btn-toggle-reset-pw" aria-label="${state.showResetPw ? 'Şifreyi gizle' : 'Şifreyi göster'}"
                class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer">
                <i data-lucide="${state.showResetPw ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>
              </button>
            </div>
            <ul id="reset-pw-rules" class="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-2 text-[11px]"></ul>
          </div>
          <div>
            <label for="reset-password-confirm" class="block text-xs font-medium text-slate-300 mb-1.5">Yeni Şifre Tekrar</label>
            <input id="reset-password-confirm" type="${state.showResetPw ? 'text' : 'password'}" value="${esc(state.resetPasswordConfirm)}"
              placeholder="Şifreyi tekrar girin"
              class="w-full px-4 py-2.5 rounded-xl bg-[#070d1a] border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400" required />
          </div>
          <button id="reset-submit-btn" type="submit" ${canReset ? '' : 'disabled'}
            class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer">
            ${state.loading ? 'Güncelleniyor...' : 'Şifreyi Güncelle'}
          </button>
        </form>
      `;
    }

    function updateRegisterLiveUi() {
      const pwEval = evaluatePassword(state.regPassword);
      const nameValid = isValidFullName(state.fullName);
      const emailValid = isValidEmail(state.regEmail);
      const passwordsMatch = state.regPassword.length > 0 && state.regPassword === state.regPasswordConfirm;

      document.getElementById('reg-name-hint')?.classList.toggle('hidden', !(state.fullName.length > 0 && !nameValid));
      document.getElementById('reg-email-hint')?.classList.toggle('hidden', !(state.regEmail.length > 0 && !emailValid));
      document.getElementById('reg-pw2-hint')?.classList.toggle('hidden', !(state.regPasswordConfirm.length > 0 && !passwordsMatch));

      const emailEl = document.getElementById('reg-email');
      if (emailEl) {
        emailEl.className = `w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070d1a] border text-sm text-white placeholder-slate-500 focus:outline-none ${
          state.regEmail.length === 0 ? 'border-white/15 focus:border-cyan-400' : emailValid ? 'border-emerald-500/60 focus:border-emerald-400' : 'border-rose-500/60 focus:border-rose-400'
        }`;
      }

      const pw2El = document.getElementById('reg-password-confirm');
      if (pw2El) {
        pw2El.className = `w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#070d1a] border text-sm text-white placeholder-slate-500 focus:outline-none ${
          state.regPasswordConfirm.length === 0 ? 'border-white/15 focus:border-cyan-400' : passwordsMatch ? 'border-emerald-500/60 focus:border-emerald-400' : 'border-rose-500/60 focus:border-rose-400'
        }`;
      }

      const meter = document.getElementById('reg-pw-meter');
      if (meter) {
        meter.innerHTML = `
          <div class="flex items-center justify-between text-xs">
            <span class="text-slate-400">Şifre Gücü</span>
            <span class="font-semibold text-slate-200">${esc(pwEval.strengthLabel)}</span>
          </div>
          <div class="grid grid-cols-5 gap-1.5">
            ${[0, 1, 2, 3, 4].map((idx) => `
              <div class="h-1.5 rounded-full transition-colors ${state.regPassword.length > 0 && idx <= pwEval.score ? STRENGTH_BAR_COLORS[pwEval.score] : 'bg-slate-800'}"></div>
            `).join('')}
          </div>
          <ul class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-xs">
            ${pwEval.rules.map((rule) => `
              <li class="flex items-center gap-1.5 ${rule.passed ? 'text-emerald-300' : 'text-slate-400'}">
                <span class="font-bold ${rule.passed ? 'text-emerald-400' : 'text-slate-600'}">✓</span>
                <span>${esc(rule.label)}</span>
              </li>
            `).join('')}
          </ul>
        `;
      }

      const submitBtn = document.getElementById('reg-submit-btn');
      if (submitBtn) {
        submitBtn.disabled = !(!state.loading && nameValid && emailValid && pwEval.valid && passwordsMatch);
      }
    }

    function updateResetLiveUi() {
      const ev = evaluatePassword(state.resetPassword);
      const match = state.resetPassword.length > 0 && state.resetPassword === state.resetPasswordConfirm;
      const list = document.getElementById('reset-pw-rules');
      if (list) {
        list.innerHTML = ev.rules.map((r) => `
          <li class="flex items-center gap-1.5 ${r.passed ? 'text-emerald-300' : 'text-slate-400'}">
            <span class="font-bold ${r.passed ? 'text-emerald-400' : 'text-slate-600'}">✓</span>
            <span>${esc(r.label)}</span>
          </li>
        `).join('');
      }
      const btn = document.getElementById('reset-submit-btn');
      if (btn) {
        btn.disabled = !(!state.loading && state.resetCode.length === 6 && ev.valid && match);
      }
    }

    function bindEvents() {
      root.querySelectorAll('[data-switch-mode]').forEach((btn) => {
        btn.addEventListener('click', () => switchMode(btn.getAttribute('data-switch-mode')));
      });

      root.querySelectorAll('[data-login-role]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.loginRole = btn.getAttribute('data-login-role');
          state.errorMsg = '';
          draw();
        });
      });

      document.getElementById('login-email')?.addEventListener('input', (e) => { state.loginEmail = e.target.value; });
      document.getElementById('login-muni-user')?.addEventListener('input', (e) => { state.muniUsername = e.target.value; });
      document.getElementById('login-password')?.addEventListener('input', (e) => { state.loginPassword = e.target.value; });

      document.getElementById('btn-toggle-login-pw')?.addEventListener('click', () => {
        state.showLoginPw = !state.showLoginPw;
        draw();
      });

      document.getElementById('btn-goto-forgot')?.addEventListener('click', () => {
        state.resetEmail = state.loginEmail;
        switchMode('forgot');
      });

      document.getElementById('auth-login-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        state.errorMsg = '';
        state.infoMsg = '';

        if (state.loginRole === 'municipality') {
          if (!state.loginPassword) {
            state.errorMsg = 'Lütfen belediye yetkili şifresini girin.';
            draw();
            return;
          }
          state.loading = true;
          draw();
          try {
            const res = await apiFetch('/auth/municipality', {
              method: 'POST',
              body: JSON.stringify({ username: state.muniUsername.trim() || 'admin', password: state.loginPassword }),
            });
            saveSession(res);
            onAuthenticated(res);
          } catch (err) {
            state.errorMsg = err.message || 'Belediye girişi başarısız.';
            state.loading = false;
            draw();
          }
          return;
        }

        const cleanId = state.loginEmail.trim();
        const isUsername = !cleanId.includes('@') && cleanId.length >= 3;
        const cleanEmail = normalizeEmail(cleanId);
        if (!isUsername && !isValidEmail(cleanEmail)) {
          state.errorMsg = 'Lütfen geçerli bir e-posta adresi veya kullanıcı adı girin.';
          draw();
          return;
        }
        if (!state.loginPassword) {
          state.errorMsg = 'Lütfen şifrenizi girin.';
          draw();
          return;
        }

        state.loading = true;
        draw();
        try {
          const res = await apiFetch('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: isUsername ? cleanId : cleanEmail, password: state.loginPassword }),
          });
          saveSession(res);
          onAuthenticated(res);
        } catch (err) {
          state.loading = false;
          if (err.data?.error === 'email_not_verified') {
            state.pendingEmail = err.data.email || cleanEmail;
            state.deliveryMode = err.data.deliveryMode || 'smtp';
            state.senderEmail = err.data.senderEmail || '';
            state.devCodeHint = err.data.devCode || '';
            state.otpDigits = ['', '', '', '', '', ''];
            state.mode = 'verify';
            state.errorMsg = err.message;
            startCooldown(60);
          } else {
            state.errorMsg = err.message || 'Giriş yapılamadı.';
          }
          draw();
        }
      });

      // Register bindings
      if (state.mode === 'register') {
        updateRegisterLiveUi();
        document.getElementById('reg-fullname')?.addEventListener('input', (e) => { state.fullName = e.target.value; updateRegisterLiveUi(); });
        document.getElementById('reg-email')?.addEventListener('input', (e) => { state.regEmail = e.target.value; updateRegisterLiveUi(); });
        document.getElementById('reg-password')?.addEventListener('input', (e) => { state.regPassword = e.target.value; updateRegisterLiveUi(); });
        document.getElementById('reg-password-confirm')?.addEventListener('input', (e) => { state.regPasswordConfirm = e.target.value; updateRegisterLiveUi(); });
        document.getElementById('btn-toggle-reg-pw')?.addEventListener('click', () => { state.showRegPw = !state.showRegPw; draw(); });

        document.getElementById('auth-register-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const pwEval = evaluatePassword(state.regPassword);
          if (!isValidFullName(state.fullName) || !isValidEmail(state.regEmail) || !pwEval.valid || state.regPassword !== state.regPasswordConfirm) {
            state.errorMsg = 'Lütfen tüm kayıt alanlarını kurallara uygun doldurun.';
            draw();
            return;
          }
          state.errorMsg = '';
          state.loading = true;
          draw();
          try {
            const res = await apiFetch('/auth/register', {
              method: 'POST',
              body: JSON.stringify({
                fullName: state.fullName.trim(),
                email: normalizeEmail(state.regEmail),
                password: state.regPassword,
              }),
            });
            state.pendingEmail = res.email || normalizeEmail(state.regEmail);
            state.deliveryMode = res.deliveryMode || 'smtp';
            state.senderEmail = res.senderEmail || '';
            state.devCodeHint = res.devCode || '';
            state.otpDigits = ['', '', '', '', '', ''];
            state.loading = false;
            state.mode = 'verify';
            state.infoMsg = '6 haneli doğrulama kodu oluşturuldu. Kodu doğrulamadan hesabınız aktif edilmez.';
            startCooldown(60);
            draw();
            root.querySelector('[data-otp-idx="0"]')?.focus();
          } catch (err) {
            state.loading = false;
            state.errorMsg = err.message || 'Kayıt işlemi başarısız oldu.';
            draw();
          }
        });
      }

      // Verify 6-box OTP bindings
      if (state.mode === 'verify') {
        const boxes = Array.from(root.querySelectorAll('[data-otp-idx]'));
        const syncVerifyBtn = () => {
          const btn = document.getElementById('verify-submit-btn');
          if (btn) btn.disabled = state.loading || state.otpDigits.join('').length !== 6;
        };

        boxes.forEach((box, idx) => {
          box.addEventListener('input', (e) => {
            const clean = e.target.value.replace(/\D/g, '');
            if (!clean) {
              state.otpDigits[idx] = '';
              e.target.value = '';
              syncVerifyBtn();
              return;
            }
            if (clean.length > 1) {
              for (let i = 0; i < 6 - idx && i < clean.length; i++) {
                state.otpDigits[idx + i] = clean[i];
                if (boxes[idx + i]) boxes[idx + i].value = clean[i];
              }
              syncVerifyBtn();
              boxes[Math.min(5, idx + clean.length)]?.focus();
              return;
            }
            state.otpDigits[idx] = clean;
            e.target.value = clean;
            syncVerifyBtn();
            if (idx < 5) boxes[idx + 1]?.focus();
          });

          box.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && !state.otpDigits[idx] && idx > 0) {
              boxes[idx - 1]?.focus();
            }
          });
        });

        document.getElementById('auth-verify-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const code = state.otpDigits.join('');
          if (!/^\d{6}$/.test(code)) {
            state.errorMsg = 'Lütfen 6 haneli doğrulama kodunun tamamını girin.';
            draw();
            return;
          }
          state.loading = true;
          state.errorMsg = '';
          draw();
          try {
            const res = await apiFetch('/auth/verify-email', {
              method: 'POST',
              body: JSON.stringify({ email: state.pendingEmail, code }),
            });
            if (cooldownTimer) clearInterval(cooldownTimer);
            saveSession(res);
            onAuthenticated(res);
          } catch (err) {
            state.loading = false;
            state.errorMsg = err.message || 'Kod doğrulanamadı.';
            draw();
          }
        });

        document.getElementById('btn-resend-otp')?.addEventListener('click', async () => {
          if (state.cooldown > 0 || state.loading) return;
          state.loading = true;
          state.errorMsg = '';
          draw();
          try {
            const res = await apiFetch('/auth/resend-code', {
              method: 'POST',
              body: JSON.stringify({ email: state.pendingEmail }),
            });
            state.deliveryMode = res.deliveryMode || state.deliveryMode;
            state.senderEmail = res.senderEmail || state.senderEmail;
            state.devCodeHint = res.devCode || '';
            state.otpDigits = ['', '', '', '', '', ''];
            state.loading = false;
            state.infoMsg = 'Yeni 6 haneli doğrulama kodu gönderildi.';
            startCooldown(60);
            draw();
            root.querySelector('[data-otp-idx="0"]')?.focus();
          } catch (err) {
            state.loading = false;
            state.errorMsg = err.message || 'Kod yeniden gönderilemedi.';
            draw();
          }
        });
      }

      // Forgot bindings
      if (state.mode === 'forgot') {
        document.getElementById('forgot-email')?.addEventListener('input', (e) => { state.resetEmail = e.target.value; });
        document.getElementById('auth-forgot-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const cleanEmail = normalizeEmail(state.resetEmail);
          if (!isValidEmail(cleanEmail)) {
            state.errorMsg = 'Lütfen geçerli bir e-posta adresi girin.';
            draw();
            return;
          }
          state.loading = true;
          state.errorMsg = '';
          draw();
          try {
            const res = await apiFetch('/auth/forgot-password', {
              method: 'POST',
              body: JSON.stringify({ email: cleanEmail }),
            });
            state.resetEmail = cleanEmail;
            state.devCodeHint = res.devCode || '';
            state.loading = false;
            state.mode = 'reset';
            state.infoMsg = 'Eğer bu e-posta sistemde kayıtlıysa 6 haneli şifre sıfırlama kodu gönderildi.';
            draw();
          } catch (err) {
            state.loading = false;
            state.errorMsg = err.message || 'Sıfırlama kodu gönderilemedi.';
            draw();
          }
        });
      }

      // Reset bindings
      if (state.mode === 'reset') {
        updateResetLiveUi();
        document.getElementById('reset-code')?.addEventListener('input', (e) => {
          state.resetCode = e.target.value.replace(/\D/g, '').slice(0, 6);
          e.target.value = state.resetCode;
          updateResetLiveUi();
        });
        document.getElementById('reset-password')?.addEventListener('input', (e) => { state.resetPassword = e.target.value; updateResetLiveUi(); });
        document.getElementById('reset-password-confirm')?.addEventListener('input', (e) => { state.resetPasswordConfirm = e.target.value; updateResetLiveUi(); });
        document.getElementById('btn-toggle-reset-pw')?.addEventListener('click', () => { state.showResetPw = !state.showResetPw; draw(); });

        document.getElementById('auth-reset-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          state.loading = true;
          state.errorMsg = '';
          draw();
          try {
            await apiFetch('/auth/reset-password', {
              method: 'POST',
              body: JSON.stringify({
                email: state.resetEmail,
                code: state.resetCode.trim(),
                newPassword: state.resetPassword,
              }),
            });
            state.loginEmail = state.resetEmail;
            state.loginPassword = '';
            state.resetCode = '';
            state.resetPassword = '';
            state.resetPasswordConfirm = '';
            state.devCodeHint = '';
            state.loading = false;
            state.mode = 'login';
            state.infoMsg = 'Şifreniz başarıyla güncellendi. Yeni şifrenizle giriş yapabilirsiniz.';
            draw();
          } catch (err) {
            state.loading = false;
            state.errorMsg = err.message || 'Şifre sıfırlama başarısız oldu.';
            draw();
          }
        });
      }
    }

    draw();
  }

  window.SuyumAuth = { renderAuthScreen };
})();
