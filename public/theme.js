(function () {
  const STORAGE_KEY = "blog-theme";
  const root = document.documentElement;

  function systemTheme() {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    const btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.textContent = theme === "dark" ? "Light mode" : "Dark mode";
    }
  }

  const saved = localStorage.getItem(STORAGE_KEY);
  applyTheme(saved || systemTheme());

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (!localStorage.getItem(STORAGE_KEY)) {
      applyTheme(e.matches ? "dark" : "light");
    }
  });

  const toggle = document.getElementById("theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", () => {
      const current = root.getAttribute("data-theme") || "light";
      const next = current === "dark" ? "light" : "dark";
      localStorage.setItem(STORAGE_KEY, next);
      applyTheme(next);
    });
  }

  function darkenHex(hex, amount) {
    const h = hex.replace("#", "");
    const full = h.length === 3 ? h.split("").map(function (c) { return c + c; }).join("") : h;
    var r = Math.max(0, Math.floor(parseInt(full.slice(0, 2), 16) * (1 - amount)));
    var g = Math.max(0, Math.floor(parseInt(full.slice(2, 4), 16) * (1 - amount)));
    var b = Math.max(0, Math.floor(parseInt(full.slice(4, 6), 16) * (1 - amount)));
    return "#" + r.toString(16).padStart(2, "0") + g.toString(16).padStart(2, "0") + b.toString(16).padStart(2, "0");
  }

  var colorInput = document.getElementById("accent_color");
  var colorPreview = document.getElementById("color-preview");
  if (colorInput && colorPreview) {
    colorInput.addEventListener("input", function () {
      var value = colorInput.value;
      colorPreview.textContent = value;
      root.style.setProperty("--accent", value);
      root.style.setProperty("--accent-hover", darkenHex(value, 0.15));
    });
  }
})();
