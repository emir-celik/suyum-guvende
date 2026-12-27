(() => {
  const { apiFetch, esc, asset, getTheme, refreshIcons, toggleTheme } = window.SuyumApi;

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
      { id: 'length', label: 'En az 8 karakter', passed: password.length >= 8 && password.length <= 128 },
      { id: 'letter', label: 'En az 1 harf', passed: /\p{L}/u.test(password) },
      { id: 'digit', label: 'En az 1 rakam', passed: /[0-9]/.test(password) },
    ];
    const count = rules.filter((r) => r.passed).length;
    const valid = count === rules.length;
    const mixed = /\p{Lu}/u.test(password) && /\p{Ll}/u.test(password);
    const special = /[^\p{L}0-9\s]/u.test(password);
    const score = !valid ? Math.min(1, Math.max(0, count - 1)) : Math.min(4, 2 + (password.length >= 12 ? 1 : 0) + (mixed || special ? 1 : 0));
    const strengthLabel = ['Çok Zayıf', 'Zayıf', 'Yeterli', 'Güçlü', 'Çok Güçlü'][score];
    return { valid, score, strengthLabel, rules };
  }

  function renderAuthScreen(root, onAuthenticated, options = {}) {
    let cooldownTimer = null;

    const state = {
      mode: 'login', // login | register | verify | forgot | reset
      loginRole: 'citizen', // citizen | municipality
      loginEmail: '',
      muniUsername: '',
      loginPassword: '',
      showLoginPw: false,

      fullName: '',
      regEmail: '',
      regPassword: '',
      regPasswordConfirm: '',
      showRegPw: false,
      privacyRead: false,

      pendingEmail: '',
      deliveryMode: 'dev_console',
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
      infoMsg: options.infoMsg || '',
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
      const theme = getTheme();
      root.innerHTML = `
        <div class="min-h-screen bg-canvas text-ink flex items-center justify-center p-4 pt-20 sm:p-6 sm:pt-20 lg:p-10 lg:pt-20 relative overflow-hidden">
          <!-- Tam Ekran Doğal Manisa Arka Plan Fotoğrafı -->
          <div aria-hidden="true" class="pointer-events-none fixed inset-0 bg-cover bg-center bg-no-repeat scale-[1.02]" style="background-image: url('${asset('public/images/manisa-bg.webp')}');"></div>
          <div aria-hidden="true" class="pointer-events-none fixed inset-0 auth-bg-scrim"></div>

          <!-- Sağ Üst Tema Değiştirici -->
          <button type="button" id="auth-theme-toggle"
            class="tap fixed top-4 right-4 z-20 inline-flex items-center gap-2 px-3.5 rounded-full bg-surface border border-line text-xs font-semibold text-ink shadow-float hover:bg-surface-2 cursor-pointer transition-all"
            title="Açık / koyu görünüm değiştir">
            <i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}" class="w-3.5 h-3.5 text-accent"></i>
            <span>${theme === 'dark' ? 'Açık Tema' : 'Koyu Tema'}</span>
          </button>

          <div class="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-white/10 auth-card-glass shadow-float overflow-hidden animate-fade-in">
            <!-- Sol Karşılama & Manisa Hikaye Paneli -->
            <aside class="auth-brand-panel lg:col-span-5 relative p-6 sm:p-10 flex flex-col justify-between text-white overflow-hidden">
              <div aria-hidden="true" class="absolute inset-0 bg-cover bg-center opacity-[0.12]" style="background-image: url('${asset('public/images/manisa-bg.webp')}');"></div>

              <div class="relative z-10 space-y-5 lg:space-y-7">
                <div class="flex items-center gap-3">
                  <span class="civic-brand-mark flex h-11 w-11 items-center justify-center rounded-xl border border-white/20">
                    <i data-lucide="droplets" class="w-5 h-5"></i>
                  </span>
                  <div>
                    <h1 class="font-display text-xl font-extrabold tracking-tight text-white">SuyumGüvende</h1>
                    <p class="text-xs text-white/75">Manisa Ortak Su Hizmetleri Platformu</p>
                  </div>
                </div>

                <div class="space-y-3">
                  <p class="civic-hero-eyebrow text-[11px] font-bold uppercase">17 İlçe · 98 Pilot Mahalle</p>
                  <h2 class="font-display text-2xl sm:text-[28px] font-extrabold leading-tight text-white">
                    Vatandaş bildirir, belediye çözer, şehir kazanır.
                  </h2>
                  <p class="hidden sm:block text-sm text-white/80 leading-relaxed">
                    Su arızası ve kaçak bildirimlerini, kesinti duyurularını ve tasarruf araçlarını
                    vatandaşlar ile belediye su ekipleri için tek bir kanalda topluyoruz.
                  </p>
                </div>

                <ul class="auth-points lg:hidden grid gap-1.5 text-xs text-white/90">
                  <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i>İhbarlarınızı tek listede izleyin</li>
                  <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i>Evdeki gizli sızıntıyı faturadan önce görün</li>
                  <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i>Ücretsiz, kart bilgisi istenmez</li>
                </ul>

                <div class="hidden lg:grid grid-cols-1 gap-3 text-sm">
                  <div class="rounded-xl border border-white/15 bg-white/[0.06] p-4">
                    <p class="flex items-center gap-2 font-bold text-white"><i data-lucide="users" class="w-4 h-4 text-[color:var(--brand-gold)]"></i>Vatandaşlar için</p>
                    <ul class="mt-2 space-y-1.5 text-xs text-white/80">
                      <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i>Arıza ve kaçağı konum + fotoğrafla bildirme</li>
                      <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i>Başvurunun hangi aşamada olduğunu takip</li>
                      <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i>Evdeki gizli sızıntıyı fatura gelmeden görme</li>
                    </ul>
                  </div>
                  <div class="rounded-xl border border-white/15 bg-white/[0.06] p-4">
                    <p class="flex items-center gap-2 font-bold text-white"><i data-lucide="landmark" class="w-4 h-4 text-[color:var(--brand-gold)]"></i>Belediye ekipleri için</p>
                    <ul class="mt-2 space-y-1.5 text-xs text-white/80">
                      <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i>İhbarları doğrulama, ekip atama, 4 aşamalı takip</li>
                      <li class="flex gap-2"><i data-lucide="check" class="w-3.5 h-3.5 mt-0.5 shrink-0"></i>İlçe su dengesi, kayıp-kaçak ve maliyet analizi</li>
                    </ul>
                  </div>
                </div>
              </div>

              <p class="hidden lg:flex relative z-10 mt-8 pt-4 border-t border-white/15 text-xs text-white/70 items-center gap-2">
                <i data-lucide="phone" class="w-3.5 h-3.5 shrink-0"></i><span>Acil su arızaları için <strong class="text-white">185</strong> numaralı hattı arayabilirsiniz.</span>
              </p>
            </aside>

            <!-- Sağ Form Paneli -->
            <section class="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center bg-surface">
              ${(state.mode === 'login' || state.mode === 'register') ? `
                <div class="mb-6">
                  <h3 class="font-display text-2xl font-semibold text-ink">
                    ${state.mode === 'login' ? 'Hoş geldiniz' : 'Yeni hesap oluşturun'}
                  </h3>
                  <p class="text-xs sm:text-sm text-ink-3 mt-1">
                    ${state.mode === 'login'
                      ? 'Kaldığınız yerden devam etmek için giriş yapın.'
                      : 'Ücretsiz hesabınızı oluşturun, mahallenizdeki su durumunu takip edin.'}
                  </p>
                </div>

                <div role="tablist" aria-label="Kimlik doğrulama seçimi" class="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-surface-2 border border-line mb-6">
                  <button type="button" role="tab" aria-selected="${state.mode === 'login'}" data-switch-mode="login"
                    class="py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${state.mode === 'login' ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink'}">
                    Giriş Yap
                  </button>
                  <button type="button" role="tab" aria-selected="${state.mode === 'register'}" data-switch-mode="register"
                    class="py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${state.mode === 'register' ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink'}">
                    Kayıt Ol
                  </button>
                </div>
              ` : ''}

              ${state.errorMsg ? `
                <div role="alert" class="mb-4 flex items-start gap-2.5 rounded-2xl border border-bad-line bg-bad-soft px-4 py-3 text-sm text-bad">
                  <i data-lucide="alert-circle" class="w-4 h-4 shrink-0 mt-0.5"></i>
                  <span>${esc(state.errorMsg)}</span>
                </div>
              ` : ''}

              ${state.infoMsg ? `
                <div role="status" class="mb-4 flex items-start gap-2.5 rounded-2xl border border-ok-line bg-ok-soft px-4 py-3 text-sm text-ok">
                  <i data-lucide="check-circle-2" class="w-4 h-4 shrink-0 mt-0.5"></i>
                  <span>${esc(state.infoMsg)}</span>
                </div>
              ` : ''}

              ${renderRightContent()}

              <p class="mt-5 pt-4 border-t border-line text-center text-xs text-ink-3">
                Acil su arızası için <a href="tel:185" class="font-bold text-accent underline">ALO 185</a>'i arayın.
                <span class="block mt-1">
                  ${[['sss', 'Sık Sorulan Sorular'], ['gizlilik', 'Gizlilik'], ['kosullar', 'Kullanım Koşulları']].map(([slug, label]) => `<a href="${esc((window.SUYUM?.base || '') + '/' + slug)}" target="_blank" class="tap inline-flex items-center px-2 hover:underline">${label}</a>`).join('')}
                </span>
              </p>
            </section>
          </div>
        </div>
      `;

      refreshIcons(root);
      bindEvents();
    }

    function renderRightContent() {
      const inputCls = 'w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-2 border border-line text-sm text-ink placeholder:text-ink-3 focus:bg-surface focus:border-accent-line';

      if (state.mode === 'login') {
        return `
          <form id="auth-login-form" class="space-y-4" novalidate>
            <div class="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-2 border border-line w-full">
              <button type="button" data-login-role="citizen"
                class="flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${state.loginRole === 'citizen' ? 'bg-surface text-ink shadow-soft' : 'text-ink-3 hover:text-ink'}">
                Vatandaş Girişi
              </button>
              <button type="button" data-login-role="municipality"
                class="flex-1 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${state.loginRole === 'municipality' ? 'bg-accent-soft text-accent border border-accent-line' : 'text-ink-3 hover:text-ink'}">
                Belediye / Görevli Girişi
              </button>
            </div>

            ${state.loginRole === 'citizen' ? `
              <div>
                <label for="login-email" class="block text-xs font-semibold text-ink-2 mb-1.5">
                  E-posta Adresi
                </label>
                <div class="relative">
                  <i data-lucide="mail" class="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                  <input id="login-email" type="text" inputmode="email" autocapitalize="none" spellcheck="false" autocomplete="username" value="${esc(state.loginEmail)}"
                    placeholder="ornek@eposta.com"
                    class="${inputCls}" required />
                </div>
              </div>
            ` : `
              <div>
                <label for="login-muni-user" class="block text-xs font-semibold text-ink-2 mb-1.5">
                  Görevli Kullanıcı Adı
                </label>
                <div class="relative">
                  <i data-lucide="user-check" class="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                  <input id="login-muni-user" type="text" autocapitalize="none" spellcheck="false" value="${esc(state.muniUsername)}" placeholder="Görevli kullanıcı adınız" autocomplete="username"
                    class="${inputCls}" />
                </div>
              </div>
            `}

            <div>
              <div class="flex items-center justify-between mb-1.5">
                <label for="login-password" class="block text-xs font-semibold text-ink-2">Şifre</label>
                ${state.loginRole === 'citizen' ? `
                  <button type="button" id="btn-goto-forgot" class="text-xs font-medium text-accent hover:underline cursor-pointer">
                    Şifremi Unuttum
                  </button>
                ` : ''}
              </div>
              <div class="relative">
                <i data-lucide="lock" class="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="login-password" type="${state.showLoginPw ? 'text' : 'password'}" autocomplete="current-password"
                  value="${esc(state.loginPassword)}" placeholder="Şifrenizi girin"
                  class="w-full pl-10 pr-11 py-2.5 rounded-xl bg-surface-2 border border-line text-sm text-ink placeholder:text-ink-3 focus:bg-surface focus:border-accent-line" required />
                <button type="button" id="btn-toggle-login-pw" aria-label="${state.showLoginPw ? 'Şifreyi gizle' : 'Şifreyi göster'}"
                  class="tap tap-icon absolute right-0 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink cursor-pointer">
                  <i data-lucide="${state.showLoginPw ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>
                </button>
              </div>
            </div>

            <button type="submit" ${state.loading ? 'disabled' : ''}
              class="w-full py-3 rounded-xl bg-accent-solid bg-accent-solid-hover disabled:opacity-50 text-sm font-semibold text-white transition-all shadow-soft cursor-pointer">
              ${state.loading ? 'Giriş yapılıyor...' : state.loginRole === 'municipality' ? 'Belediye Paneliyle Devam Et' : 'Giriş Yap'}
            </button>

            <p class="text-center text-xs text-ink-3 pt-2">
              Henüz hesabınız yok mu?
              <button type="button" data-switch-mode="register" class="text-accent hover:underline font-semibold cursor-pointer ml-1">
                Hemen Kayıt Olun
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
        const canSubmit = !state.loading && nameValid && emailValid && pwEval.valid && passwordsMatch && state.privacyRead;

        return `
          <form id="auth-register-form" class="space-y-4" novalidate>
            <div>
              <label for="reg-fullname" class="block text-xs font-semibold text-ink-2 mb-1.5">Ad Soyad</label>
              <div class="relative">
                <i data-lucide="user" class="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="reg-fullname" type="text" autocomplete="name" value="${esc(state.fullName)}" placeholder="Örn. Ayşe Yılmaz"
                  class="${inputCls}" required />
              </div>
              <p id="reg-name-hint" class="mt-1 text-xs text-warn ${state.fullName.length > 0 && !nameValid ? '' : 'hidden'}">Lütfen adınızı ve soyadınızı birlikte yazın.</p>
            </div>

            <div>
              <label for="reg-email" class="block text-xs font-semibold text-ink-2 mb-1.5">E-posta Adresi</label>
              <div class="relative">
                <i data-lucide="mail" class="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="reg-email" type="email" autocomplete="email" value="${esc(state.regEmail)}" placeholder="ornek@eposta.com"
                  class="${inputCls}" required />
              </div>
              <p id="reg-email-hint" class="mt-1 text-xs text-bad ${state.regEmail.length > 0 && !emailValid ? '' : 'hidden'}">Geçerli bir e-posta adresi girin (örn. ad@alanadi.com).</p>
            </div>

            <div>
              <label for="reg-password" class="block text-xs font-semibold text-ink-2 mb-1.5">Şifre</label>
              <div class="relative">
                <i data-lucide="lock" class="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="reg-password" type="${state.showRegPw ? 'text' : 'password'}" autocomplete="new-password"
                  value="${esc(state.regPassword)}" placeholder="En az 8 karakterli şifre belirleyin"
                  class="w-full pl-10 pr-11 py-2.5 rounded-xl bg-surface-2 border border-line text-sm text-ink placeholder:text-ink-3 focus:bg-surface focus:border-accent-line" required />
                <button type="button" id="btn-toggle-reg-pw" aria-label="${state.showRegPw ? 'Şifreyi gizle' : 'Şifreyi göster'}"
                  class="tap tap-icon absolute right-0 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink cursor-pointer">
                  <i data-lucide="${state.showRegPw ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>
                </button>
              </div>

              <div id="reg-pw-meter" class="mt-2.5 space-y-2 rounded-2xl bg-surface-2 border border-line p-3"></div>
            </div>

            <div>
              <label for="reg-password-confirm" class="block text-xs font-semibold text-ink-2 mb-1.5">Şifre Tekrar</label>
              <div class="relative">
                <i data-lucide="lock" class="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="reg-password-confirm" type="${state.showRegPw ? 'text' : 'password'}" autocomplete="new-password"
                  value="${esc(state.regPasswordConfirm)}" placeholder="Şifrenizi tekrar yazın"
                  class="${inputCls}" required />
              </div>
              <p id="reg-pw2-hint" class="mt-1 text-xs text-bad ${state.regPasswordConfirm.length > 0 && !passwordsMatch ? '' : 'hidden'}">Girdiğiniz şifreler eşleşmiyor.</p>
            </div>

            <label class="flex items-center gap-2.5 text-xs text-ink-2 cursor-pointer min-h-[44px]">
              <input id="reg-privacy" type="checkbox" ${state.privacyRead ? 'checked' : ''} required class="check" />
              <span><a href="${esc((window.SUYUM?.base || '') + '/kvkk')}" target="_blank" class="font-semibold text-accent underline">KVKK Aydınlatma Metni</a>'ni okudum.</span>
            </label>

            <button id="reg-submit-btn" type="submit" ${canSubmit ? '' : 'disabled'}
              class="w-full py-3 rounded-xl bg-accent-solid bg-accent-solid-hover disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-white transition-all shadow-soft cursor-pointer">
              ${state.loading ? 'Doğrulama kodu gönderiliyor...' : 'Ücretsiz Kayıt Ol (1 Dk)'}
            </button>
          </form>
        `;
      }

      if (state.mode === 'verify') {
        const fullCode = state.otpDigits.join('');
        return `
          <form id="auth-verify-form" class="space-y-5">
            <button type="button" data-switch-mode="register" class="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3 hover:text-ink cursor-pointer">
              <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
              Kayıt bilgilerine dön
            </button>

            <div class="space-y-2">
              <div class="inline-flex items-center gap-2 text-accent text-sm font-semibold">
                <i data-lucide="mail-check" class="w-4 h-4"></i>
                <span>E-posta Doğrulaması</span>
              </div>
              <h3 class="font-display text-2xl font-semibold text-ink">6 haneli kodu girin</h3>
              <p class="text-sm text-ink-2">
                <strong class="text-ink">${esc(state.pendingEmail)}</strong> adresine gönderdiğimiz doğrulama kodunu aşağıya yazın.
              </p>
              ${state.deliveryMode === 'dev_console' ? `
                <div class="rounded-2xl border border-warn-line bg-warn-soft p-3 text-xs text-warn space-y-1">
                  <div>Yerel deneme modunda doğrulama kodu doğrudan burada gösterilir.</div>
                  ${state.devCodeHint ? `<div>Doğrulama Kodu: <code class="font-mono font-bold text-sm text-ink tracking-widest">${esc(state.devCodeHint)}</code></div>` : ''}
                </div>
              ` : ''}
            </div>

            <div class="flex items-center justify-between gap-2 max-w-sm">
              ${state.otpDigits.map((d, idx) => `
                <input type="text" inputmode="numeric" maxlength="6" data-otp-idx="${idx}"
                  aria-label="Doğrulama kodu ${idx + 1}. hane" value="${esc(d)}"
                  class="w-12 h-14 text-center text-xl font-bold rounded-2xl bg-surface-2 border border-line-strong text-accent focus:bg-surface focus:border-accent-line" />
              `).join('')}
            </div>

            <button id="verify-submit-btn" type="submit" ${state.loading || fullCode.length !== 6 ? 'disabled' : ''}
              class="w-full py-3 rounded-xl bg-ok-solid hover:opacity-95 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold text-white transition-all shadow-soft cursor-pointer">
              ${state.loading ? 'Doğrulanıyor...' : 'Doğrula ve Giriş Yap'}
            </button>

            <div class="flex items-center justify-between text-xs text-ink-3 pt-1">
              <span>Kod 10 dakika geçerlidir.</span>
              <button type="button" id="btn-resend-otp" ${state.cooldown > 0 || state.loading ? 'disabled' : ''}
                class="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer">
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
            <button type="button" data-switch-mode="login" class="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3 hover:text-ink cursor-pointer">
              <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
              Giriş ekranına dön
            </button>
            <div class="space-y-1">
              <h3 class="font-display text-2xl font-semibold text-ink">Şifrenizi mi unuttunuz?</h3>
              <p class="text-xs sm:text-sm text-ink-3">
                Kayıtlı e-posta adresinizi yazın, yeni şifre belirlemeniz için 6 haneli kod gönderelim.
              </p>
            </div>
            <div>
              <label for="forgot-email" class="block text-xs font-semibold text-ink-2 mb-1.5">E-posta Adresi</label>
              <div class="relative">
                <i data-lucide="mail" class="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                <input id="forgot-email" type="email" value="${esc(state.resetEmail)}" placeholder="ornek@eposta.com"
                  class="${inputCls}" required />
              </div>
            </div>
            <button type="submit" ${state.loading ? 'disabled' : ''}
              class="w-full py-3 rounded-xl bg-accent-solid bg-accent-solid-hover disabled:opacity-50 text-sm font-semibold text-white shadow-soft cursor-pointer">
              ${state.loading ? 'Kod gönderiliyor...' : 'Sıfırlama Kodu Gönder'}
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
          <button type="button" data-switch-mode="forgot" class="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3 hover:text-ink cursor-pointer">
            <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
            E-postayı değiştir
          </button>
          <div class="space-y-1">
            <h3 class="font-display text-2xl font-semibold text-ink">Yeni şifre belirleyin</h3>
            <p class="text-xs sm:text-sm text-ink-3">
              <strong class="text-ink">${esc(state.resetEmail)}</strong> adresine gelen 6 haneli kodu ve yeni şifrenizi girin.
            </p>
            ${state.devCodeHint ? `<p class="text-xs text-warn">Yerel sıfırlama kodu: <code class="font-mono font-bold text-ink">${esc(state.devCodeHint)}</code></p>` : ''}
          </div>
          <div>
            <label for="reset-code" class="block text-xs font-semibold text-ink-2 mb-1.5">6 Haneli Sıfırlama Kodu</label>
            <input id="reset-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" value="${esc(state.resetCode)}" placeholder="123456"
              class="w-full px-4 py-2.5 rounded-xl bg-surface-2 border border-line text-center text-lg font-bold tracking-[0.4em] text-accent focus:bg-surface focus:border-accent-line" required />
          </div>
          <div>
            <label for="reset-password" class="block text-xs font-semibold text-ink-2 mb-1.5">Yeni Şifre</label>
            <div class="relative">
              <i data-lucide="lock" class="w-4 h-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2"></i>
              <input id="reset-password" type="${state.showResetPw ? 'text' : 'password'}" value="${esc(state.resetPassword)}"
                placeholder="En az 8 karakterli yeni şifre"
                class="w-full pl-10 pr-11 py-2.5 rounded-xl bg-surface-2 border border-line text-sm text-ink placeholder:text-ink-3 focus:bg-surface focus:border-accent-line" required />
              <button type="button" id="btn-toggle-reset-pw" aria-label="${state.showResetPw ? 'Şifreyi gizle' : 'Şifreyi göster'}"
                class="tap tap-icon absolute right-0 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink cursor-pointer">
                <i data-lucide="${state.showResetPw ? 'eye-off' : 'eye'}" class="w-4 h-4"></i>
              </button>
            </div>
            <ul id="reset-pw-rules" class="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-2 text-[11px]"></ul>
          </div>
          <div>
            <label for="reset-password-confirm" class="block text-xs font-semibold text-ink-2 mb-1.5">Yeni Şifre Tekrar</label>
            <input id="reset-password-confirm" type="${state.showResetPw ? 'text' : 'password'}" value="${esc(state.resetPasswordConfirm)}"
              placeholder="Şifrenizi tekrar yazın"
              class="w-full px-4 py-2.5 rounded-xl bg-surface-2 border border-line text-sm text-ink placeholder:text-ink-3 focus:bg-surface focus:border-accent-line" required />
          </div>
          <button id="reset-submit-btn" type="submit" ${canReset ? '' : 'disabled'}
            class="w-full py-3 rounded-xl bg-ok-solid hover:opacity-95 disabled:opacity-50 text-sm font-semibold text-white shadow-soft cursor-pointer">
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
        emailEl.className = `w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-2 border text-sm text-ink placeholder:text-ink-3 focus:bg-surface ${
          state.regEmail.length === 0 ? 'border-line' : emailValid ? 'border-ok-line' : 'border-bad-line'
        }`;
      }

      const pw2El = document.getElementById('reg-password-confirm');
      if (pw2El) {
        pw2El.className = `w-full pl-10 pr-4 py-2.5 rounded-xl bg-surface-2 border text-sm text-ink placeholder:text-ink-3 focus:bg-surface ${
          state.regPasswordConfirm.length === 0 ? 'border-line' : passwordsMatch ? 'border-ok-line' : 'border-bad-line'
        }`;
      }

      const meter = document.getElementById('reg-pw-meter');
      if (meter) {
        meter.innerHTML = `
          <div class="flex items-center justify-between text-xs">
            <span class="text-ink-3">Şifre Gücü</span>
            <span class="font-semibold text-ink">${esc(pwEval.strengthLabel)}</span>
          </div>
          <div class="grid grid-cols-5 gap-1.5">
            ${[0, 1, 2, 3, 4].map((idx) => `
              <div class="h-1.5 rounded-full transition-colors ${state.regPassword.length > 0 && idx <= pwEval.score ? STRENGTH_BAR_COLORS[pwEval.score] : 'bg-muted'}"></div>
            `).join('')}
          </div>
          <ul class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-xs">
            ${pwEval.rules.map((rule) => `
              <li class="flex items-center gap-1.5 ${rule.passed ? 'text-ok' : 'text-ink-3'}">
                <span class="font-bold ${rule.passed ? 'text-ok' : 'text-ink-3'}" aria-hidden="true">${rule.passed ? '✓' : '○'}</span>
                <span>${esc(rule.label)}<span class="sr-only">${rule.passed ? ' (tamam)' : ' (eksik)'}</span></span>
              </li>
            `).join('')}
          </ul>
        `;
      }

      const submitBtn = document.getElementById('reg-submit-btn');
      if (submitBtn) {
        submitBtn.disabled = !(!state.loading && nameValid && emailValid && pwEval.valid && passwordsMatch && state.privacyRead);
      }
    }

    function updateResetLiveUi() {
      const ev = evaluatePassword(state.resetPassword);
      const match = state.resetPassword.length > 0 && state.resetPassword === state.resetPasswordConfirm;
      const list = document.getElementById('reset-pw-rules');
      if (list) {
        list.innerHTML = ev.rules.map((r) => `
          <li class="flex items-center gap-1.5 ${r.passed ? 'text-ok' : 'text-ink-3'}">
            <span class="font-bold ${r.passed ? 'text-ok' : 'text-ink-3'}" aria-hidden="true">${r.passed ? '✓' : '○'}</span>
            <span>${esc(r.label)}<span class="sr-only">${r.passed ? ' (tamam)' : ' (eksik)'}</span></span>
          </li>
        `).join('');
      }
      const btn = document.getElementById('reset-submit-btn');
      if (btn) {
        btn.disabled = !(!state.loading && state.resetCode.length === 6 && ev.valid && match);
      }
    }

    function bindEvents() {
      document.getElementById('auth-theme-toggle')?.addEventListener('click', () => {
        toggleTheme();
        draw();
      });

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
          if (!state.muniUsername.trim() || !state.loginPassword) {
            state.errorMsg = 'Lütfen görevli kullanıcı adınızı ve şifrenizi girin.';
            draw();
            return;
          }
          state.loading = true;
          draw();
          try {
            const res = await apiFetch('/auth/municipality', {
              method: 'POST',
              body: JSON.stringify({ username: state.muniUsername.trim(), password: state.loginPassword }),
            });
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
          onAuthenticated(res);
        } catch (err) {
          state.loading = false;
          if (err.data?.error === 'email_not_verified') {
            state.pendingEmail = err.data.email || cleanEmail;
            state.deliveryMode = err.data.deliveryMode || 'smtp';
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
        document.getElementById('reg-privacy')?.addEventListener('change', (e) => { state.privacyRead = e.target.checked; updateRegisterLiveUi(); });
        document.getElementById('btn-toggle-reg-pw')?.addEventListener('click', () => { state.showRegPw = !state.showRegPw; draw(); });

        document.getElementById('auth-register-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const pwEval = evaluatePassword(state.regPassword);
          if (!isValidFullName(state.fullName) || !isValidEmail(state.regEmail) || !pwEval.valid || !state.privacyRead || state.regPassword !== state.regPasswordConfirm) {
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
                privacyNoticeRead: true,
              }),
            });
            state.pendingEmail = res.email || normalizeEmail(state.regEmail);
            state.deliveryMode = res.deliveryMode || 'smtp';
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
            state.devCodeHint = res.devCode || '';
            state.otpDigits = ['', '', '', '', '', ''];
            state.loading = false;
            state.infoMsg = res.message || 'Yeni 6 haneli doğrulama kodu gönderildi.';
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
