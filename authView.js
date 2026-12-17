(() => {
  function showAlert(el, message, type = "error") {
    el.textContent = message;
    el.className = `alert-banner show ${type}`;
  }

  function clearAlert(el) {
    el.textContent = "";
    el.className = "alert-banner";
  }

  function setupPasswordToggles() {
    document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-toggle-password");
        const input = document.getElementById(targetId);
        if (!input) return;
        const isPassword = input.type === "password";
        input.type = isPassword ? "text" : "password";
        btn.setAttribute("aria-label", isPassword ? "Hide password" : "Show password");
        btn.innerHTML = isPassword
          ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`
          : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
      });
    });
  }

  function evaluatePasswordStrength(pwd) {
    let score = 0;
    if (pwd.length >= 6) score++;
    if (pwd.length >= 10) score++;
    if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd) || /[^A-Za-z0-9]/.test(pwd)) score++;
    return score;
  }

  function setupStrengthMeter() {
    const pwdInput = document.getElementById("reg-password");
    const bars = document.querySelectorAll("[data-strength-bar]");
    const label = document.getElementById("strength-label");
    if (!pwdInput || !bars.length) return;

    const palette = ["#ef4444", "#f59e0b", "#22d3ee", "#10b981"];
    const texts = ["Too weak", "Fair", "Strong", "Cinema-grade security"];

    pwdInput.addEventListener("input", () => {
      const val = pwdInput.value;
      if (!val) {
        bars.forEach((b) => (b.style.background = "rgba(255,255,255,0.1)"));
        if (label) label.textContent = "Use 6+ characters with numbers & symbols";
        return;
      }
      const score = Math.max(1, evaluatePasswordStrength(val));
      bars.forEach((bar, idx) => {
        bar.style.background = idx < score ? palette[score - 1] : "rgba(255,255,255,0.1)";
      });
      if (label) label.textContent = texts[score - 1];
    });
  }

  window.IMoviesAuthView = {
    showAlert,
    clearAlert,
    setupPasswordToggles,
    setupStrengthMeter,
  };
})();
