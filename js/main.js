/* Pixel Tools Hub — shared behaviour: theme toggle, mobile nav, homepage search, copy buttons, recently used. */
(function () {
  "use strict";

  /* ----- Theme: dark default (matches design), persisted in localStorage ----- */
  var root = document.documentElement;
  var stored = null;
  try { stored = localStorage.getItem("pth-theme"); } catch (e) { /* private mode */ }
  if (stored === "dark" || stored === "light") {
    root.setAttribute("data-theme", stored);
  } else if (!root.getAttribute("data-theme")) {
    root.setAttribute("data-theme", "dark");
  }
  function syncToggleLabel() {
    var btn = document.getElementById("theme-toggle");
    if (btn) btn.textContent = root.getAttribute("data-theme") === "dark" ? "☀ Light" : "🌙 Dark";
  }
  syncToggleLabel();
  var toggle = document.getElementById("theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem("pth-theme", next); } catch (e) { /* ignore */ }
      syncToggleLabel();
    });
  }

  /* ----- Mobile nav ----- */
  var navToggle = document.getElementById("nav-toggle");
  var nav = document.getElementById("main-nav");
  if (navToggle && nav) {
    navToggle.addEventListener("click", function () {
      nav.classList.toggle("open");
    });
  }

  /* ----- Recently used: record this tool page visit ----- */
  var toolMeta = document.querySelector('meta[name="pth-tool"]');
  if (toolMeta) {
    try {
      var name = toolMeta.getAttribute("content") || "";
      var href = toolMeta.getAttribute("data-href") || location.pathname;
      var list = JSON.parse(localStorage.getItem("pth-recent") || "[]");
      list = list.filter(function (t) { return t.name !== name; });
      list.unshift({ name: name, href: href, at: Date.now() });
      list = list.slice(0, 5);
      localStorage.setItem("pth-recent", JSON.stringify(list));
    } catch (e) { /* ignore */ }
  }

  /* ----- Homepage: render Recently Used Tools as chips from localStorage ----- */
  var recentWrap = document.getElementById("recent-list");
  var recentSec = document.getElementById("recent-section");
  if (recentWrap) {
    var recent = [];
    try { recent = JSON.parse(localStorage.getItem("pth-recent") || "[]"); } catch (e) { recent = []; }
    if (recent.length === 0) {
      if (recentSec) recentSec.style.display = "none";
    } else {
      recentWrap.innerHTML = recent.map(function (t) {
        return '<a class="recent-chip" href="' + t.href.replace(/"/g, "") + '">🕐 ' +
          t.name.replace(/</g, "&lt;") + '</a>';
      }).join("");
    }
  }
  var clearBtn = document.getElementById("clear-history");
  if (clearBtn) {
    clearBtn.addEventListener("click", function () {
      try { localStorage.removeItem("pth-recent"); } catch (e) { /* ignore */ }
      if (recentWrap) recentWrap.innerHTML = "";
      if (recentSec) recentSec.style.display = "none";
    });
  }

  /* ----- Homepage live search ----- */
  var search = document.getElementById("tool-search");
  if (search) {
    var applySearch = function () {
      var q = search.value.trim().toLowerCase();
      var anyVisible = false;
      document.querySelectorAll(".tool-card").forEach(function (card) {
        var hay = (card.getAttribute("data-name") || "") + " " +
                  (card.getAttribute("data-keywords") || "") + " " +
                  card.textContent;
        var show = !q || hay.toLowerCase().indexOf(q) !== -1;
        card.style.display = show ? "" : "none";
        if (show) anyVisible = true;
      });
      document.querySelectorAll("[data-cat-section]").forEach(function (sec) {
        var visible = sec.querySelectorAll(".tool-card:not([style*='none'])").length > 0;
        sec.style.display = visible ? "" : "none";
      });
      var catGrid = document.getElementById("categories-section");
      if (catGrid) catGrid.style.display = q ? "none" : "";
      var noRes = document.getElementById("no-results");
      if (noRes) {
        var showNoRes = !!q && !anyVisible;
        noRes.hidden = !showNoRes;
        noRes.style.display = showNoRes ? "block" : "none";
      }
      ["popular-section", "latest-section", "recent-section"].forEach(function (id) {
        var s = document.getElementById(id);
        if (s) s.style.display = q ? "none" : "";
      });
    };
    search.addEventListener("input", applySearch);
    var searchBtn = document.getElementById("search-btn");
    if (searchBtn) {
      searchBtn.addEventListener("click", function () {
        applySearch();
        search.focus();
      });
    }
    applySearch();
  }

  /* ----- Popular-search chips: fill the search box and filter ----- */
  document.querySelectorAll(".chip[data-q]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      var s = document.getElementById("tool-search");
      if (!s) return;
      s.value = chip.getAttribute("data-q") || "";
      s.dispatchEvent(new Event("input", { bubbles: true }));
      s.focus();
      var tools = document.getElementById("tools");
      if (tools) tools.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  /* ----- Copy buttons: data-copy="#id" copies that element's text/value ----- */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-copy]");
    if (!btn) return;
    var target = document.querySelector(btn.getAttribute("data-copy"));
    if (!target) return;
    var text = ("value" in target) ? target.value : target.textContent;
    if (!text) return;
    function done() {
      var old = btn.textContent;
      btn.textContent = "Copied!";
      setTimeout(function () { btn.textContent = old; }, 1500);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text); done();
    }
  });
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  /* ----- Download helper: data-download="#id" downloads element text as a file ----- */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-download]");
    if (!btn) return;
    var target = document.querySelector(btn.getAttribute("data-download"));
    if (!target) return;
    var text = ("value" in target) ? target.value : target.textContent;
    if (!text) return;
    var fname = btn.getAttribute("data-filename") || "download.txt";
    var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });

  /* ----- Footer year ----- */
  var y = document.getElementById("year");
  if (y) y.textContent = new Date().getFullYear();

  /* ----- Go to top button ----- */
  var initGoTop = function () {
    var goTop = document.getElementById("go-top");
    if (!goTop) return;
    var reduceMotion = false;
    try {
      reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (e) { /* no matchMedia */ }
    var onScrollTop = function () {
      var y2 = window.scrollY || window.pageYOffset || 0;
      if (y2 > 300) { goTop.classList.add("visible"); }
      else { goTop.classList.remove("visible"); }
    };
    window.addEventListener("scroll", onScrollTop, { passive: true });
    onScrollTop();
    goTop.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGoTop);
  } else {
    initGoTop();
  }
})();
