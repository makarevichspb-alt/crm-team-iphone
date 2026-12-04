/**
 * iPhone PWA CRM Controller — «НАШЕ АГЕНТСТВО»
 * Full offline-first CRM: Clients, Scripts, Mortgage 2026, Card & Backup, Auto-sync ntfy.sh, PIN lock.
 */

(function () {
  "use strict";

  const BASE_CFG = Object.assign(
    {
      slug: "",
      agentName: "",
      roleTitle: "Эксперт по недвижимости • Все города России",
      agencyName: "НАШЕ АГЕНТСТВО",
      branchInfo: "",
      headOfficeInfo: "Головной офис: г. Ростов-на-Дону, ул. Мечникова, 114",
      phone: "",
      phoneDigits: "",
      telegram: "",
      whatsapp: "",
      maxLink: "",
      cardUrl: "",
      telegramBotCardUrl: "",
      shortLinks: [],
      ntfyTopic: "",
      remoteDocsUrl: ""
    },
    window.CRM_CONFIG || {}
  );

  const D = window.CRM_DATA;

  // --------------------------------------------------------------------------
  // STORAGE KEYS & STATE
  // --------------------------------------------------------------------------
  const STORE_KEYS = {
    CLIENTS: "na_crm_clients_v1",
    TEMPLATES: "na_crm_templates_v1",
    SEEN_IDS: "na_crm_seen_ntfy_v1",
    SETTINGS: "na_crm_settings_v1",
    PROFILE: "na_crm_profile_v1"
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {
      showToast("Недостаточно памяти для сохранения");
    }
  }

  const CFG = Object.assign({}, BASE_CFG, loadJson(STORE_KEYS.PROFILE, {}));

  function buildProfileShortLinks(profile) {
    const base = String(profile.cardUrl || "").trim().replace(/\/+$/, "");
    const links = [];
    if (base) links.push({ label: "Универсальная / QR-код", url: base });
    if (profile.telegramBotCardUrl) {
      links.push({ label: "Telegram (прямая без браузера)", url: profile.telegramBotCardUrl });
    }
    if (base) {
      links.push({ label: "WhatsApp", url: `${base}/?from=wa` });
      links.push({ label: "MAX", url: `${base}/?from=max` });
      links.push({ label: "СМС", url: `${base}/?from=sms` });
    }
    return links.length ? links : (profile.shortLinks || []);
  }

  function applyAgentProfile(nextProfile) {
    Object.assign(CFG, nextProfile);
    if (nextProfile.ntfyTopic !== undefined) {
      state.settings.ntfyTopic = String(nextProfile.ntfyTopic || "").trim();
      persistSettings();
    }
    saveJson(STORE_KEYS.PROFILE, {
      slug: CFG.slug,
      agentName: CFG.agentName,
      roleTitle: CFG.roleTitle,
      agencyName: CFG.agencyName,
      branchInfo: CFG.branchInfo,
      headOfficeInfo: CFG.headOfficeInfo,
      phone: CFG.phone,
      phoneDigits: CFG.phoneDigits,
      telegram: CFG.telegram,
      whatsapp: CFG.whatsapp,
      maxLink: CFG.maxLink,
      cardUrl: CFG.cardUrl,
      telegramBotCardUrl: CFG.telegramBotCardUrl,
      ntfyTopic: state.settings.ntfyTopic,
      remoteDocsUrl: CFG.remoteDocsUrl
    });
    const brandEl = document.getElementById("topBrand");
    if (brandEl) brandEl.textContent = CFG.agencyName;
  }

  function applySyncHashIfPresent() {
    const hash = String(window.location.hash || "").replace(/^#/, "");
    if (!hash) return false;
    const hashParams = new URLSearchParams(hash);
    const syncTopic = (hashParams.get("sync") || "").trim();
    if (!syncTopic) return false;
    state.settings.ntfyTopic = syncTopic;
    persistSettings();
    // Immediately strip #sync=... from URL bar so the secret key is not left visible
    try {
      const cleanUrl = window.location.pathname + window.location.search;
      window.history.replaceState(null, "", cleanUrl);
    } catch {
      // Ignore if unsupported
    }
    showToast("Канал автоимпорта подключён и скрыт ✓");
    return true;
  }

  function reRenderActiveTab() {
    if (state.activeTab === "clients") renderClientsTab();
    if (state.activeTab === "scripts") renderScriptsTab();
    if (state.activeTab === "mortgage") renderMortgageTab();
    if (state.activeTab === "card") renderCardTab();
  }

  async function openAgentPickerModal(forceRequired = false) {
    let agents = [];
    try {
      const res = await fetch(`./agents.json?t=${Date.now()}`, { cache: "no-store" });
      if (res.ok) {
        const catalog = await res.json();
        agents = Object.values(catalog || {}).filter((a) => a && a.agentName);
      }
    } catch {
      // Handled below if empty
    }

    const listHtml = agents.length
      ? agents
          .map(
            (a) => `
          <button type="button" class="card" data-pick-agent="${esc(a.slug)}" style="width:100%;text-align:left;cursor:pointer;margin-bottom:8px;border:1px solid rgba(212,175,55,0.35);">
            <div style="font-size:16px;font-weight:800;color:var(--gold-light);">${esc(a.agentName)}</div>
            <div style="font-size:12px;color:var(--text-sec);margin-top:3px;">${esc(a.branchInfo || a.roleTitle || "")}</div>
            <div style="font-size:12px;color:var(--text-sec);margin-top:2px;">📞 ${esc(a.phone || "")}${a.telegram ? " • " + esc(a.telegram) : ""}</div>
          </button>
        `
          )
          .join("")
      : `<div style="font-size:13px;color:var(--text-sec);">Не удалось загрузить список агентов. Проверьте интернет или откройте CRM по вашей персональной ссылке.</div>`;

    const html = `
      <p style="font-size:13px;color:var(--text-sec);margin-top:0;">
        Выберите свой профиль риэлтора — в CRM сразу подставятся ваши контакты, визитка и скрипты.
      </p>
      <div style="margin-top:10px;">${listHtml}</div>
    `;

    openModal("Выберите ваш профиль", html, (body) => {
      body.querySelectorAll("[data-pick-agent]").forEach((btn) => {
        btn.onclick = () => {
          const slug = btn.getAttribute("data-pick-agent");
          const picked = agents.find((a) => a.slug === slug);
          if (!picked) return;
          isModalLocked = false;
          applyAgentProfile(picked);
          closeModal();
          reRenderActiveTab();
          showToast(`Профиль загружен: ${picked.agentName} ✓`);
          syncLeadsFromCloud(false);
        };
      });
    }, forceRequired);
  }

  async function loadAgentFromQueryIfPresent() {
    applySyncHashIfPresent();
    const params = new URLSearchParams(window.location.search);
    const agentSlug = (params.get("agent") || "").trim().toLowerCase();
    if (!agentSlug) {
      if (!(CFG.agentName || "").trim()) {
        await openAgentPickerModal(true);
      }
      return;
    }
    try {
      const res = await fetch(`./agents.json?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const catalog = await res.json();
      const found = catalog && catalog[agentSlug];
      if (!found) {
        showToast(`Профиль «${agentSlug}» не найден в agents.json`);
        if (!(CFG.agentName || "").trim()) {
          await openAgentPickerModal(true);
        }
        return;
      }
      applyAgentProfile(found);
      showToast(`Профиль загружен: ${found.agentName} ✓`);
      reRenderActiveTab();
      syncLeadsFromCloud(false);
    } catch {
      // Offline fallback: keep saved profile
    }
  }

  const state = {
    activeTab: "clients",
    clients: loadJson(STORE_KEYS.CLIENTS, []),
    customTemplates: loadJson(STORE_KEYS.TEMPLATES, {}),
    seenNtfyIds: loadJson(STORE_KEYS.SEEN_IDS, []),
    settings: Object.assign(
      {
        ntfyTopic: CFG.ntfyTopic || "",
        pinCode: "",
        lastSyncLabel: "Автосинхронизация активна"
      },
      loadJson(STORE_KEYS.SETTINGS, {})
    ),
    clientFilter: "ALL",
    clientSearch: "",
    scriptCategory: "Все",
    scriptSearch: "",
    calc: {
      program: "FAMILY",
      priceMln: 9.5,
      downPct: 20,
      rate: 6.0,
      years: 20,
      regionLimit: "CAPITALS", // CAPITALS (12 млн) | REGIONS (6 млн)
      matcap: 0 // 0 | 690266 | 912162
    },
    syncing: false
  };

  function persistClients() {
    saveJson(STORE_KEYS.CLIENTS, state.clients);
    updateNewLeadsBadge();
  }

  function persistTemplates() {
    saveJson(STORE_KEYS.TEMPLATES, state.customTemplates);
  }

  function persistSettings() {
    saveJson(STORE_KEYS.SETTINGS, state.settings);
  }

  function persistSeenIds() {
    // Keep last 500 IDs
    const trimmed = state.seenNtfyIds.slice(-500);
    state.seenNtfyIds = trimmed;
    saveJson(STORE_KEYS.SEEN_IDS, trimmed);
  }

  function getAllTemplates() {
    const defaults = D.buildDefaultTemplates(CFG);
    const merged = defaults.map((t) => state.customTemplates[t.id] || t);
    const defIds = new Set(defaults.map((t) => t.id));
    Object.values(state.customTemplates).forEach((t) => {
      if (t && t.id && !defIds.has(t.id)) merged.push(t);
    });
    return merged;
  }

  // --------------------------------------------------------------------------
  // HELPERS (ESCAPE, TOAST, CLIPBOARD, MESSENGERS, MODAL)
  // --------------------------------------------------------------------------
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(successMsg || "Скопировано ✓"),
        () => fallbackCopy(text, successMsg)
      );
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(successMsg || "Скопировано ✓");
    } catch {
      showToast("Не удалось скопировать");
    }
    document.body.removeChild(ta);
  }

  function normalizePhoneDigits(phone) {
    let digits = String(phone || "").replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("8")) digits = "7" + digits.slice(1);
    if (digits.length === 10) digits = "7" + digits;
    return digits;
  }

  function openWhatsApp(phone, text) {
    const digits = normalizePhoneDigits(phone);
    const base = digits.length >= 10 ? `https://wa.me/${digits}` : "https://wa.me/";
    const url = text ? `${base}?text=${encodeURIComponent(text)}` : base;
    window.open(url, "_blank", "noopener");
  }

  function openTelegram(phoneOrHandle, text) {
    const raw = String(phoneOrHandle || "").trim();
    let url = "";
    if (raw.startsWith("@")) {
      url = `https://t.me/${encodeURIComponent(raw.slice(1))}`;
      if (text) url += `?text=${encodeURIComponent(text)}`;
    } else {
      const digits = normalizePhoneDigits(raw);
      if (digits.length >= 10 && !text) {
        url = `https://t.me/+${digits}`;
      } else {
        url = `https://t.me/share/url?url=${encodeURIComponent(" ")}&text=${encodeURIComponent(text || "")}`;
      }
    }
    window.open(url, "_blank", "noopener");
  }

  let isModalLocked = false;

  function openModal(title, html, onReady, locked = false) {
    isModalLocked = Boolean(locked);
    document.getElementById("modalTitle").textContent = title;
    const closeBtn = document.getElementById("modalCloseBtn");
    if (closeBtn) closeBtn.classList.toggle("hidden", isModalLocked);
    const body = document.getElementById("modalBody");
    body.innerHTML = html;
    document.getElementById("modalRoot").classList.remove("hidden");
    if (typeof onReady === "function") onReady(body);
  }

  function closeModal() {
    if (isModalLocked) return;
    const closeBtn = document.getElementById("modalCloseBtn");
    if (closeBtn) closeBtn.classList.remove("hidden");
    document.getElementById("modalRoot").classList.add("hidden");
    document.getElementById("modalBody").innerHTML = "";
  }

  // --------------------------------------------------------------------------
  // AUTO-SYNC FROM NTFY.SH (EVERY 30 SECONDS)
  // --------------------------------------------------------------------------
  async function syncLeadsFromCloud(manual = false) {
    const topic = (state.settings.ntfyTopic || "").trim();
    if (!topic) {
      if (manual) showToast("Укажите канал ntfy.sh во вкладке «Визитка»");
      return;
    }
    if (state.syncing) return;
    state.syncing = true;

    try {
      const url = `https://ntfy.sh/${encodeURIComponent(topic)}/json?poll=1&since=72h`;
      const res = await fetch(url, { headers: { Accept: "application/x-ndjson, application/json" } });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const raw = await res.text();

      const seenSet = new Set(state.seenNtfyIds);
      let added = 0;

      raw.split(/\r?\n/).forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith("{")) return;
        let obj;
        try {
          obj = JSON.parse(trimmed);
        } catch {
          return;
        }
        if (obj.event !== "message" || !obj.id || seenSet.has(obj.id)) return;
        const text = String(obj.message || "").trim();
        const lead = D.parseLeadFromText(text);
        if (lead) {
          // Avoid duplicate by exact phone + name within recent entries
          const exists = state.clients.some(
            (c) =>
              normalizePhoneDigits(c.phone) === normalizePhoneDigits(lead.phone) &&
              c.name.toLowerCase() === lead.name.toLowerCase() &&
              c.requestSummary === lead.requestSummary
          );
          if (!exists) {
            state.clients.unshift(lead);
            added++;
          }
          seenSet.add(obj.id);
          state.seenNtfyIds.push(obj.id);
        }
      });

      state.settings.lastSyncLabel = `Синхронизировано: ${D.formatDateTimeRu(Date.now())}`;
      persistSettings();

      if (added > 0) {
        persistSeenIds();
        persistClients();
        if (state.activeTab === "clients") renderClientsTab();
        showToast(`Импортировано новых заявок: ${added}`);
      } else if (manual) {
        showToast("Новых заявок пока нет ✓");
      }

      if (state.activeTab === "card") renderCardTab();
    } catch {
      if (manual) showToast("Не удалось подключиться к очереди заявок");
    } finally {
      state.syncing = false;
    }
  }

  // --------------------------------------------------------------------------
  // TAB NAVIGATION
  // --------------------------------------------------------------------------
  function updateNewLeadsBadge() {
    const count = state.clients.filter((c) => c.stage === "NEW").length;
    const el = document.getElementById("newLeadsBadge");
    if (!el) return;
    if (count > 0) {
      el.textContent = count > 99 ? "99+" : String(count);
      el.classList.remove("hidden");
    } else {
      el.classList.add("hidden");
    }
  }

  function switchTab(tab) {
    state.activeTab = tab;
    ["clients", "scripts", "mortgage", "card"].forEach((t) => {
      const sec = document.getElementById("tab" + t.charAt(0).toUpperCase() + t.slice(1));
      if (sec) sec.classList.toggle("hidden", t !== tab);
    });
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === tab);
    });

    const titles = {
      clients: "Клиенты",
      scripts: "Скрипты и документы",
      mortgage: "Ипотека 2026",
      card: "Визитка и бэкап"
    };
    document.getElementById("topTitle").textContent = titles[tab] || "CRM";

    renderTopActions();
    if (tab === "clients") renderClientsTab();
    if (tab === "scripts") renderScriptsTab();
    if (tab === "mortgage") renderMortgageTab();
    if (tab === "card") renderCardTab();
  }

  function renderTopActions() {
    const box = document.getElementById("topActions");
    if (state.activeTab === "clients") {
      box.innerHTML = `
        <button type="button" class="icon-btn" id="btnSyncNow" title="Загрузить заявки">↻</button>
        <button type="button" class="icon-btn" id="btnPasteLead" title="Вставить заявку">📋</button>
        <button type="button" class="icon-btn primary" id="btnAddClient" title="Новый клиент">＋</button>
      `;
      document.getElementById("btnSyncNow").onclick = () => syncLeadsFromCloud(true);
      document.getElementById("btnPasteLead").onclick = openPasteLeadModal;
      document.getElementById("btnAddClient").onclick = () => openClientEditorModal(null);
    } else if (state.activeTab === "scripts") {
      box.innerHTML = `
        <button type="button" class="icon-btn primary" id="btnAddScript" title="Новый скрипт">＋</button>
      `;
      document.getElementById("btnAddScript").onclick = () => openScriptEditorModal(null);
    } else if (state.activeTab === "mortgage") {
      box.innerHTML = `
        <button type="button" class="icon-btn" id="btnPrintPdfTop" title="PDF-расчёт">📄</button>
      `;
      document.getElementById("btnPrintPdfTop").onclick = exportMortgagePdf;
    } else {
      box.innerHTML = `
        <button type="button" class="icon-btn" id="btnSyncCardTop" title="Обновить заявки">↻</button>
      `;
      document.getElementById("btnSyncCardTop").onclick = () => syncLeadsFromCloud(true);
    }
  }

  // --------------------------------------------------------------------------
  // TAB 1: CLIENTS
  // --------------------------------------------------------------------------
  function renderClientsTab() {
    const el = document.getElementById("tabClients");
    const totalVolume = state.clients.reduce((sum, c) => sum + (Number(c.budgetMillions) || 0), 0);
    const cntTotal = state.clients.length;
    const cntNew = state.clients.filter((c) => c.stage === "NEW").length;
    const cntFixed = state.clients.filter((c) => c.isFixedWithDeveloper).length;
    const cntDeal = state.clients.filter((c) => c.stage === "BOOKING" || c.stage === "DEAL").length;

    const filters = [
      { id: "ALL", label: `Все (${cntTotal})` },
      { id: "HOT", label: "🔥 Горячие" },
      { id: "NEW", label: "Новые" },
      { id: "SELECTION", label: "В работе" },
      { id: "SHOWING", label: "Показ" },
      { id: "BOOKING", label: "Бронь" },
      { id: "DEAL", label: "Сделка" },
      { id: "REMOTE", label: "Дистанц." }
    ];

    const q = state.clientSearch.trim().toLowerCase();
    const filtered = state.clients.filter((c) => {
      if (state.clientFilter === "HOT" && c.priority !== "HOT") return false;
      if (state.clientFilter === "REMOTE" && !c.isRemoteDeal) return false;
      if (["NEW", "SELECTION", "SHOWING", "BOOKING", "DEAL"].includes(state.clientFilter) && c.stage !== state.clientFilter) {
        return false;
      }
      if (q) {
        const hay = `${c.name} ${c.phone} ${c.city} ${c.requestSummary} ${c.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const cardsHtml = filtered.length
      ? filtered.map(renderClientCard).join("")
      : `<div class="card" style="text-align:center;color:var(--text-sec);padding:26px 16px;">
           <div style="font-size:28px;margin-bottom:6px;">👥</div>
           <div style="font-weight:700;color:var(--text);margin-bottom:4px;">Пока нет клиентов по фильтру</div>
           <div style="font-size:13px;margin-bottom:14px;">Заявки с визитки подгрузятся автоматически, или добавьте клиента вручную.</div>
           <button type="button" class="btn btn-gold" id="btnEmptyAdd">＋ Добавить клиента</button>
         </div>`;

    el.innerHTML = `
      <div class="card card-gold">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <span style="font-size:12px;color:var(--text-sec);text-transform:uppercase;letter-spacing:.06em;">Объём воронки</span>
          <strong style="font-size:20px;color:var(--gold-light);">${D.formatMln(totalVolume)} млн ₽</strong>
        </div>
        <div class="funnel-grid">
          <div class="funnel-box"><div class="funnel-num">${cntTotal}</div><div class="funnel-lbl">Всего</div></div>
          <div class="funnel-box"><div class="funnel-num" style="color:var(--blue);">${cntNew}</div><div class="funnel-lbl">Новые</div></div>
          <div class="funnel-box"><div class="funnel-num" style="color:var(--gold);">${cntFixed}</div><div class="funnel-lbl">Фиксация</div></div>
          <div class="funnel-box"><div class="funnel-num" style="color:var(--green);">${cntDeal}</div><div class="funnel-lbl">Бронь/Сд.</div></div>
        </div>
      </div>

      <input type="search" id="clientSearchInput" class="input" placeholder="Поиск по имени, телефону, городу..." value="${esc(state.clientSearch)}" style="margin-bottom:8px;" />

      <div class="chips-row">
        ${filters
          .map(
            (f) =>
              `<button type="button" class="chip ${state.clientFilter === f.id ? "active" : ""}" data-cfilter="${f.id}">${f.label}</button>`
          )
          .join("")}
      </div>

      <div id="clientListWrap">${cardsHtml}</div>
    `;

    const searchEl = document.getElementById("clientSearchInput");
    searchEl.addEventListener("input", (e) => {
      state.clientSearch = e.target.value;
      renderClientsTab();
      const refreshed = document.getElementById("clientSearchInput");
      if (refreshed) {
        refreshed.focus();
        refreshed.setSelectionRange(refreshed.value.length, refreshed.value.length);
      }
    });

    el.querySelectorAll("[data-cfilter]").forEach((btn) => {
      btn.onclick = () => {
        state.clientFilter = btn.getAttribute("data-cfilter");
        renderClientsTab();
      };
    });

    const emptyAdd = document.getElementById("btnEmptyAdd");
    if (emptyAdd) emptyAdd.onclick = () => openClientEditorModal(null);

    el.querySelectorAll("[data-client-id]").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest("button, a")) return;
        const id = card.getAttribute("data-client-id");
        openClientDetailModal(id);
      });
    });

    el.querySelectorAll("[data-quick-call]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        window.location.href = "tel:+" + normalizePhoneDigits(btn.getAttribute("data-quick-call"));
      };
    });

    el.querySelectorAll("[data-quick-wa]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        openWhatsApp(btn.getAttribute("data-quick-wa"), "");
      };
    });

    el.querySelectorAll("[data-quick-tg]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        openTelegram(btn.getAttribute("data-quick-tg"), "");
      };
    });

    el.querySelectorAll("[data-quick-deal]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const c = state.clients.find((x) => x.id === btn.getAttribute("data-quick-deal"));
        if (c) openClientDetailModal(c.id);
      };
    });
  }

  function renderClientCard(c) {
    const stageObj = D.CLIENT_STAGES.find((s) => s.id === c.stage) || D.CLIENT_STAGES[0];
    const prioObj = D.CLIENT_PRIORITIES.find((p) => p.id === c.priority) || D.CLIENT_PRIORITIES[1];
    const doneSteps = (c.completedDealSteps || []).length;
    const pct = Math.round((doneSteps / D.DEAL_CHECKLIST_STEPS.length) * 100);

    let fixBadge = "";
    if (c.isFixedWithDeveloper) {
      const days = D.daysUntilFixationExpiry(c.fixationExpiresDate);
      if (days !== null && days <= 3) {
        const label = days < 0 ? "Фиксация истекла!" : `Фиксация: ${days} дн.!`;
        fixBadge = `<span class="badge badge-warn">⚠️ ${label}</span>`;
      } else {
        fixBadge = `<span class="badge badge-ok">✅ Фикс${c.fixationExpiresDate ? " до " + esc(c.fixationExpiresDate) : ""}</span>`;
      }
    }

    const remBadge =
      c.reminderEpochMs && c.reminderEpochMs > Date.now()
        ? `<span class="badge">⏰ ${D.formatDateTimeRu(c.reminderEpochMs)}</span>`
        : "";

    return `
      <div class="card client-card" data-client-id="${esc(c.id)}">
        <div class="client-head">
          <div>
            <div class="client-name">${esc(c.name)}</div>
            <div class="client-meta">${esc(c.city)} • ${D.formatMln(c.budgetMillions)} млн ₽ • ${esc(c.phone)}</div>
          </div>
          <span class="badge" style="color:${stageObj.color};border-color:${stageObj.color}55;">${stageObj.title}</span>
        </div>

        <div class="btn-row" style="margin-top:8px;">
          <span class="badge" style="color:${prioObj.color};">${prioObj.badge}</span>
          ${c.isRemoteDeal ? `<span class="badge" style="color:var(--purple);">✈️ Дистанц.</span>` : ""}
          ${fixBadge}
          ${remBadge}
        </div>

        ${c.requestSummary ? `<div class="client-req">${esc(c.requestSummary)}</div>` : ""}

        ${
          doneSteps > 0
            ? `<div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
               <div style="font-size:11px;color:var(--text-muted);margin-bottom:8px;">Чек-лист сделки: ${doneSteps} из ${D.DEAL_CHECKLIST_STEPS.length}</div>`
            : `<div style="height:6px;"></div>`
        }

        <div class="btn-grid-4">
          <button type="button" class="btn btn-sm" data-quick-call="${esc(c.phone)}">📞 Звонок</button>
          <button type="button" class="btn btn-sm" data-quick-wa="${esc(c.phone)}">💬 WA</button>
          <button type="button" class="btn btn-sm" data-quick-tg="${esc(c.phone)}">✈️ TG</button>
          <button type="button" class="btn btn-sm btn-soft-gold" data-quick-deal="${esc(c.id)}">📋 Сделка</button>
        </div>
      </div>
    `;
  }

  function openClientDetailModal(clientId) {
    const client = state.clients.find((c) => c.id === clientId);
    if (!client) return;

    const renderBody = () => {
      const doneCount = (client.completedDealSteps || []).length;
      const fixDays = D.daysUntilFixationExpiry(client.fixationExpiresDate);
      const fixWarn =
        client.isFixedWithDeveloper && fixDays !== null && fixDays <= 3
          ? `<div class="badge badge-warn" style="margin-top:6px;">⚠️ До окончания фиксации: ${fixDays < 0 ? "просрочена" : fixDays + " дн."}</div>`
          : "";

      const html = `
        <div class="card card-gold" style="margin-bottom:12px;">
          <div style="font-size:18px;font-weight:800;">${esc(client.name)}</div>
          <div style="font-size:13px;color:var(--text-sec);margin:4px 0 10px;">
            ${esc(client.city)} • ${D.formatMln(client.budgetMillions)} млн ₽ • ${esc(client.phone)}
          </div>
          ${client.requestSummary ? `<div style="font-size:13px;color:var(--gold-light);margin-bottom:10px;">${esc(client.requestSummary)}</div>` : ""}
          <div class="btn-grid-4">
            <a class="btn btn-sm btn-gold" href="tel:+${normalizePhoneDigits(client.phone)}">📞 Звонок</a>
            <button type="button" class="btn btn-sm" id="cdWa">💬 WA</button>
            <button type="button" class="btn btn-sm" id="cdTg">✈️ TG</button>
            <button type="button" class="btn btn-sm" id="cdEdit">✏️ Ред.</button>
          </div>
        </div>

        <span class="field-label">Приоритет</span>
        <div class="btn-row" style="margin-bottom:10px;">
          ${D.CLIENT_PRIORITIES.map(
            (p) =>
              `<button type="button" class="chip ${client.priority === p.id ? "active" : ""}" data-set-prio="${p.id}">${p.badge}</button>`
          ).join("")}
        </div>

        <span class="field-label">Этап воронки</span>
        <div class="btn-row" style="margin-bottom:12px;">
          ${D.CLIENT_STAGES.map(
            (s) =>
              `<button type="button" class="chip ${client.stage === s.id ? "active" : ""}" data-set-stage="${s.id}">${s.title}</button>`
          ).join("")}
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>Фиксация у застройщика</strong>
            <span style="font-size:13px;color:${client.isFixedWithDeveloper ? "var(--green)" : "var(--text-muted)"};">
              ${client.isFixedWithDeveloper ? "Активна" + (client.fixationExpiresDate ? " до " + esc(client.fixationExpiresDate) : "") : "Не зафиксирован"}
            </span>
          </div>
          ${fixWarn}
          <div class="btn-row" style="margin-top:10px;">
            <button type="button" class="btn btn-sm btn-soft-gold" data-fix-days="30">+30 дн</button>
            <button type="button" class="btn btn-sm btn-soft-gold" data-fix-days="60">+60 дн</button>
            <button type="button" class="btn btn-sm btn-soft-gold" data-fix-days="90">+90 дн</button>
            ${client.isFixedWithDeveloper ? `<button type="button" class="btn btn-sm" id="btnClearFix">Снять</button>` : ""}
          </div>
        </div>

        <div class="card">
          <strong>Напоминание</strong>
          <div style="font-size:13px;color:var(--text-sec);margin:4px 0 8px;">
            ${client.reminderEpochMs ? "⏰ Запланировано на " + D.formatDateTimeRu(client.reminderEpochMs) : "Не установлено"}
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-sm" data-rem-mode="2h">Через 2 ч</button>
            <button type="button" class="btn btn-sm" data-rem-mode="tomorrow">Завтра 11:00</button>
            <button type="button" class="btn btn-sm" data-rem-mode="3d">Через 3 дня</button>
            ${client.reminderEpochMs ? `<button type="button" class="btn btn-sm" id="btnClearRem">Сброс</button>` : ""}
          </div>
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong>Чек-лист сделки (${doneCount}/${D.DEAL_CHECKLIST_STEPS.length})</strong>
            <button type="button" class="btn btn-sm btn-soft-gold" id="btnShareDealStatus">Отправить статус</button>
          </div>
          ${D.DEAL_CHECKLIST_STEPS.map((step, i) => {
            const checked = (client.completedDealSteps || []).includes(step);
            return `
              <label class="checklist-item">
                <input type="checkbox" data-deal-step="${i}" ${checked ? "checked" : ""} />
                <span>${i + 1}. ${esc(step)}</span>
              </label>
            `;
          }).join("")}
        </div>

        <div class="card">
          <strong>Быстрая отправка скрипта / документов</strong>
          <div class="btn-row" style="margin-top:8px;">
            ${getAllTemplates()
              .slice(0, 8)
              .map(
                (t) =>
                  `<button type="button" class="btn btn-sm" data-send-tpl="${esc(t.id)}">${esc(t.title)}</button>`
              )
              .join("")}
          </div>
        </div>

        <div class="card">
          <strong>История общения</strong>
          <div style="display:flex;gap:8px;margin:8px 0 12px;">
            <input type="text" id="newHistoryInput" class="input" placeholder="Добавить заметку (созвон, итог)..." />
            <button type="button" class="btn btn-gold" id="btnAddHistory">＋</button>
          </div>
          <div>
            ${
              (client.history || []).length
                ? client.history
                    .map(
                      (h) => `
                      <div class="history-item">
                        <div class="history-time">${D.formatDateTimeRu(h.timestampMs)}</div>
                        <div>${esc(h.text)}</div>
                      </div>
                    `
                    )
                    .join("")
                : `<div style="font-size:13px;color:var(--text-muted);">Записей пока нет</div>`
            }
          </div>
        </div>

        <button type="button" class="btn btn-danger" id="btnDeleteClient" style="width:100%;">Удалить клиента</button>
      `;

      openModal(client.name, html, (body) => {
        body.querySelector("#cdWa").onclick = () => openWhatsApp(client.phone, "");
        body.querySelector("#cdTg").onclick = () => openTelegram(client.phone, "");
        body.querySelector("#cdEdit").onclick = () => openClientEditorModal(client);

        body.querySelectorAll("[data-set-prio]").forEach((btn) => {
          btn.onclick = () => {
            client.priority = btn.getAttribute("data-set-prio");
            persistClients();
            renderClientsTab();
            renderBody();
          };
        });

        body.querySelectorAll("[data-set-stage]").forEach((btn) => {
          btn.onclick = () => {
            client.stage = btn.getAttribute("data-set-stage");
            persistClients();
            renderClientsTab();
            renderBody();
          };
        });

        body.querySelectorAll("[data-fix-days]").forEach((btn) => {
          btn.onclick = () => {
            const days = Number(btn.getAttribute("data-fix-days"));
            client.isFixedWithDeveloper = true;
            client.fixationExpiresDate = D.calculateFixationExpiryDate(days);
            client.history = client.history || [];
            client.history.unshift({
              id: "h_" + Date.now(),
              timestampMs: Date.now(),
              text: `Фиксация продлена на ${days} дн. (до ${client.fixationExpiresDate})`
            });
            persistClients();
            renderClientsTab();
            renderBody();
            showToast(`Фиксация до ${client.fixationExpiresDate}`);
          };
        });

        const clearFix = body.querySelector("#btnClearFix");
        if (clearFix) {
          clearFix.onclick = () => {
            client.isFixedWithDeveloper = false;
            client.fixationExpiresDate = "";
            persistClients();
            renderClientsTab();
            renderBody();
          };
        }

        body.querySelectorAll("[data-rem-mode]").forEach((btn) => {
          btn.onclick = () => {
            const mode = btn.getAttribute("data-rem-mode");
            const d = new Date();
            if (mode === "2h") d.setHours(d.getHours() + 2);
            else if (mode === "tomorrow") {
              d.setDate(d.getDate() + 1);
              d.setHours(11, 0, 0, 0);
            } else {
              d.setDate(d.getDate() + 3);
              d.setHours(11, 0, 0, 0);
            }
            client.reminderEpochMs = d.getTime();
            persistClients();
            renderClientsTab();
            renderBody();
            showToast(`Напоминание: ${D.formatDateTimeRu(client.reminderEpochMs)}`);
          };
        });

        const clearRem = body.querySelector("#btnClearRem");
        if (clearRem) {
          clearRem.onclick = () => {
            client.reminderEpochMs = 0;
            persistClients();
            renderClientsTab();
            renderBody();
          };
        }

        body.querySelectorAll("[data-deal-step]").forEach((cb) => {
          cb.onchange = () => {
            const idx = Number(cb.getAttribute("data-deal-step"));
            const stepName = D.DEAL_CHECKLIST_STEPS[idx];
            const set = new Set(client.completedDealSteps || []);
            if (cb.checked) set.add(stepName);
            else set.delete(stepName);
            client.completedDealSteps = Array.from(set);
            persistClients();
            renderClientsTab();
          };
        });

        body.querySelector("#btnShareDealStatus").onclick = () => {
          const msg = D.buildClientDealStatusMessage(CFG, client);
          copyText(msg, "Статус сделки скопирован ✓");
          openWhatsApp(client.phone, msg);
        };

        body.querySelectorAll("[data-send-tpl]").forEach((btn) => {
          btn.onclick = () => {
            const tpl = getAllTemplates().find((t) => t.id === btn.getAttribute("data-send-tpl"));
            if (!tpl) return;
            const text = D.personalizeMessage(tpl.body, client.name);
            copyText(text, "Скрипт скопирован с именем клиента ✓");
            openWhatsApp(client.phone, text);
          };
        });

        body.querySelector("#btnAddHistory").onclick = () => {
          const inp = body.querySelector("#newHistoryInput");
          const val = inp.value.trim();
          if (!val) return;
          client.history = client.history || [];
          client.history.unshift({ id: "h_" + Date.now(), timestampMs: Date.now(), text: val });
          persistClients();
          renderBody();
        };

        body.querySelector("#btnDeleteClient").onclick = () => {
          if (!confirm(`Удалить клиента «${client.name}»?`)) return;
          state.clients = state.clients.filter((c) => c.id !== client.id);
          persistClients();
          closeModal();
          renderClientsTab();
          showToast("Клиент удалён");
        };
      });
    };

    renderBody();
  }

  function openClientEditorModal(existing) {
    const isEdit = Boolean(existing);
    const html = `
      <label class="field-label">Имя клиента</label>
      <input id="ceName" class="input" placeholder="Например: Анна Сергеева" value="${esc(existing?.name || "")}" />
      <label class="field-label">Телефон или @Telegram</label>
      <input id="cePhone" class="input" placeholder="+7 9XX XXX XX XX" value="${esc(existing?.phone || "")}" />
      <label class="field-label">Город</label>
      <input id="ceCity" class="input" placeholder="Санкт-Петербург" value="${esc(existing?.city || "Санкт-Петербург")}" />
      <label class="field-label">Бюджет (млн ₽)</label>
      <input id="ceBudget" class="input" type="number" step="0.5" value="${esc(existing?.budgetMillions ?? 8.5)}" />
      <label class="field-label">Запрос / параметры</label>
      <textarea id="ceReq" class="textarea" placeholder="2Е с отделкой, семейная 6%, ПВ 20%...">${esc(existing?.requestSummary || "")}</textarea>
      <label class="checklist-item" style="margin-top:10px;">
        <input type="checkbox" id="ceRemote" ${existing?.isRemoteDeal ? "checked" : ""} />
        <span>Дистанционная сделка</span>
      </label>
      <button type="button" class="btn btn-gold" id="ceSave" style="width:100%;margin-top:12px;">
        ${isEdit ? "Сохранить изменения" : "Добавить клиента"}
      </button>
    `;

    openModal(isEdit ? "Редактировать клиента" : "Новый клиент", html, (body) => {
      body.querySelector("#ceSave").onclick = () => {
        const name = body.querySelector("#ceName").value.trim();
        const phone = body.querySelector("#cePhone").value.trim();
        if (!name) return showToast("Укажите имя клиента");
        const city = body.querySelector("#ceCity").value.trim() || "Санкт-Петербург";
        const budget = parseFloat(body.querySelector("#ceBudget").value) || 8.5;
        const req = body.querySelector("#ceReq").value.trim();
        const remote = body.querySelector("#ceRemote").checked;

        if (isEdit) {
          existing.name = name;
          existing.phone = phone || "+7";
          existing.city = city;
          existing.budgetMillions = budget;
          existing.requestSummary = req;
          existing.isRemoteDeal = remote;
        } else {
          state.clients.unshift({
            id: "c_" + Date.now().toString(36),
            name,
            phone: phone || "+7",
            city,
            budgetMillions: budget,
            requestSummary: req,
            stage: "NEW",
            priority: "HOT",
            nextAction: "Связаться и зафиксировать уникальность",
            notes: "",
            isRemoteDeal: remote,
            isFixedWithDeveloper: false,
            fixationExpiresDate: "",
            completedDealSteps: [],
            reminderEpochMs: 0,
            history: [{ id: "h_" + Date.now(), timestampMs: Date.now(), text: "Клиент добавлен вручную" }]
          });
        }
        persistClients();
        closeModal();
        renderClientsTab();
        showToast(isEdit ? "Сохранено ✓" : "Клиент добавлен ✓");
      };
    });
  }

  function openPasteLeadModal() {
    const html = `
      <p style="font-size:13px;color:var(--text-sec);margin-top:0;">
        Вставьте текст заявки из Telegram, WhatsApp или визитки — CRM автоматически разберёт имя, город, телефон, бюджет и запрос.
      </p>
      <textarea id="pasteLeadTa" class="textarea" style="min-height:140px;" placeholder="Клиент: Анна&#10;Город: Санкт-Петербург&#10;Телефон: +7 921 000-00-00&#10;Бюджет: 9.5 млн ₽&#10;Запрос: 2Е, семейная 6%"></textarea>
      <button type="button" class="btn btn-gold" id="btnParsePaste" style="width:100%;margin-top:12px;">Распознать и добавить</button>
    `;
    openModal("Импорт заявки из текста", html, (body) => {
      body.querySelector("#btnParsePaste").onclick = () => {
        const raw = body.querySelector("#pasteLeadTa").value.trim();
        const lead = D.parseLeadFromText(raw);
        if (!lead) return showToast("Не удалось распознать формат заявки");
        state.clients.unshift(lead);
        persistClients();
        closeModal();
        renderClientsTab();
        showToast(`Добавлен клиент: ${lead.name}`);
      };
    });
  }

  // --------------------------------------------------------------------------
  // TAB 2: SCRIPTS & MORTGAGE DOCS
  // --------------------------------------------------------------------------
  function renderScriptsTab() {
    const el = document.getElementById("tabScripts");
    const all = getAllTemplates();
    const cats = ["Все", "Документы", "Скрипты", "Памятки"];
    const q = state.scriptSearch.trim().toLowerCase();

    const list = all.filter((t) => {
      if (state.scriptCategory !== "Все" && (t.category || "Скрипты") !== state.scriptCategory) return false;
      if (q && !`${t.title} ${t.subtitle} ${t.body}`.toLowerCase().includes(q)) return false;
      return true;
    });

    el.innerHTML = `
      <input type="search" id="scriptSearchInput" class="input" placeholder="Поиск скрипта или списка документов..." value="${esc(state.scriptSearch)}" style="margin-bottom:8px;" />
      <div class="chips-row">
        ${cats
          .map(
            (c) =>
              `<button type="button" class="chip ${state.scriptCategory === c ? "active" : ""}" data-scat="${c}">${c}</button>`
          )
          .join("")}
      </div>

      ${list
        .map(
          (t) => `
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
              <div>
                <div style="font-weight:700;font-size:15px;color:var(--gold-light);">${esc(t.title)}</div>
                <div style="font-size:12px;color:var(--text-sec);margin-top:2px;">${esc(t.subtitle || "")}</div>
              </div>
              <button type="button" class="icon-btn" data-edit-tpl="${esc(t.id)}" title="Редактировать">✏️</button>
            </div>
            <div style="font-size:13px;color:var(--text-sec);margin:10px 0;white-space:pre-line;max-height:110px;overflow:hidden;">${esc(t.body)}</div>
            <div class="btn-row">
              <button type="button" class="btn btn-sm btn-gold" data-copy-tpl="${esc(t.id)}">📋 Копировать</button>
              <button type="button" class="btn btn-sm" data-wa-tpl="${esc(t.id)}">💬 WhatsApp</button>
              <button type="button" class="btn btn-sm" data-tg-tpl="${esc(t.id)}">✈️ Telegram</button>
            </div>
          </div>
        `
        )
        .join("")}
    `;

    const si = document.getElementById("scriptSearchInput");
    si.addEventListener("input", (e) => {
      state.scriptSearch = e.target.value;
      renderScriptsTab();
      const ref = document.getElementById("scriptSearchInput");
      if (ref) {
        ref.focus();
        ref.setSelectionRange(ref.value.length, ref.value.length);
      }
    });

    el.querySelectorAll("[data-scat]").forEach((btn) => {
      btn.onclick = () => {
        state.scriptCategory = btn.getAttribute("data-scat");
        renderScriptsTab();
      };
    });

    el.querySelectorAll("[data-copy-tpl]").forEach((btn) => {
      btn.onclick = () => {
        const t = all.find((x) => x.id === btn.getAttribute("data-copy-tpl"));
        if (t) copyText(t.body, "Текст скопирован ✓");
      };
    });

    el.querySelectorAll("[data-wa-tpl]").forEach((btn) => {
      btn.onclick = () => {
        const t = all.find((x) => x.id === btn.getAttribute("data-wa-tpl"));
        if (t) openWhatsApp("", t.body);
      };
    });

    el.querySelectorAll("[data-tg-tpl]").forEach((btn) => {
      btn.onclick = () => {
        const t = all.find((x) => x.id === btn.getAttribute("data-tg-tpl"));
        if (t) openTelegram("", t.body);
      };
    });

    el.querySelectorAll("[data-edit-tpl]").forEach((btn) => {
      btn.onclick = () => {
        const t = all.find((x) => x.id === btn.getAttribute("data-edit-tpl"));
        if (t) openScriptEditorModal(t);
      };
    });
  }

  function openScriptEditorModal(existing) {
    const isEdit = Boolean(existing);
    const html = `
      <label class="field-label">Название</label>
      <input id="seTitle" class="input" value="${esc(existing?.title || "")}" placeholder="Например: Документы 2026" />
      <label class="field-label">Категория</label>
      <select id="seCat" class="select">
        ${["Документы", "Скрипты", "Памятки"]
          .map((c) => `<option value="${c}" ${existing?.category === c ? "selected" : ""}>${c}</option>`)
          .join("")}
      </select>
      <label class="field-label">Подзаголовок</label>
      <input id="seSub" class="input" value="${esc(existing?.subtitle || "")}" placeholder="Краткое описание" />
      <label class="field-label">Текст сообщения</label>
      <textarea id="seBody" class="textarea" style="min-height:190px;">${esc(existing?.body || "")}</textarea>
      <button type="button" class="btn btn-gold" id="seSave" style="width:100%;margin-top:12px;">Сохранить</button>
    `;
    openModal(isEdit ? "Редактировать скрипт" : "Новый скрипт", html, (body) => {
      body.querySelector("#seSave").onclick = () => {
        const title = body.querySelector("#seTitle").value.trim();
        const text = body.querySelector("#seBody").value.trim();
        if (!title || !text) return showToast("Заполните название и текст");
        const id = existing?.id || "custom_" + Date.now().toString(36);
        state.customTemplates[id] = {
          id,
          category: body.querySelector("#seCat").value,
          title,
          subtitle: body.querySelector("#seSub").value.trim(),
          body: text
        };
        persistTemplates();
        closeModal();
        renderScriptsTab();
        showToast("Скрипт сохранён ✓");
      };
    });
  }

  // --------------------------------------------------------------------------
  // TAB 3: MORTGAGE CALCULATOR 2026 + PDF EXPORT
  // --------------------------------------------------------------------------
  function getCalcResult() {
    const c = state.calc;
    const prefLimit =
      c.program === "FAMILY"
        ? c.regionLimit === "CAPITALS"
          ? D.LIMITS.FAMILY_CAPITALS
          : D.LIMITS.FAMILY_REGIONS
        : null;

    return D.calculateMortgage({
      propertyPrice: Math.round(c.priceMln * 1000000),
      downPaymentPercent: c.downPct,
      annualRate: c.rate,
      years: c.years,
      preferentialLimitRub: prefLimit,
      marketRate: 19.0,
      matcapitalRub: c.matcap
    });
  }

  function buildMortgageShareText(res) {
    const prog = D.MORTGAGE_PROGRAMS[state.calc.program];
    const lines = [
      `🏙 Расчёт покупки недвижимости — ${CFG.agencyName}`,
      `Программа: ${prog.title}${res.isCombined ? " (Комбо)" : ""}`,
      `Стоимость квартиры: ${D.formatRub(res.propertyPrice)}`,
      `Первый взнос: ${D.formatRub(res.downPayment)} (${state.calc.downPct}%${res.matcapitalRub > 0 ? ", включая маткапитал " + D.formatRub(res.matcapitalRub) : ""})`,
      `Сумма кредита: ${D.formatRub(res.loanAmount)}`,
      `Срок: ${res.years} лет`,
      res.isCombined
        ? `Ставка: ${res.annualRate}% (до ${D.formatMln(res.preferentialLoan / 1e6)} млн) + ${res.marketRate}% (сверх лимита) • эфф. ${res.effectiveRate.toFixed(2)}%`
        : `Ставка: ${res.annualRate}%`,
      ``,
      `💳 Ежемесячный платёж: ${D.formatRub(res.monthlyPayment)} / мес`,
      `💰 Налоговый вычет: до ${D.formatRub(res.totalTaxDeductionOnePerson)} на 1 чел. (до ${D.formatRub(res.totalTaxDeductionOnePerson * 2)} на семью)`,
      ``,
      `Подбор и сопровождение для вас: 0 ₽ (без комиссии).`,
      `📞 ${CFG.agentName} • ${CFG.phone}`
    ];
    return lines.join("\n");
  }

  function exportMortgagePdf() {
    const res = getCalcResult();
    const prog = D.MORTGAGE_PROGRAMS[state.calc.program];
    const area = document.getElementById("pdfPrintArea");
    area.innerHTML = `
      <div style="border:1px solid #F4C453;border-radius:16px;padding:24px;background:#111622;color:#F6F3EC;font-family:-apple-system,sans-serif;">
        <div style="color:#F4C453;font-size:12px;letter-spacing:.14em;font-weight:700;">${esc(CFG.agencyName)} • ПЕРСОНАЛЬНЫЙ РАСЧЁТ</div>
        <h1 style="margin:6px 0 4px;font-size:24px;color:#FFE8A3;">${esc(prog.title)}${res.isCombined ? " (Комбо-ипотека)" : ""}</h1>
        <div style="font-size:13px;color:#C6BFB2;margin-bottom:20px;">Дата расчёта: ${D.formatDateRu(Date.now())}</div>

        <div style="background:#07090E;border:1px solid #2B3447;border-radius:12px;padding:18px;margin-bottom:18px;">
          <div style="font-size:12px;color:#C6BFB2;">ЕЖЕМЕСЯЧНЫЙ ПЛАТЁЖ</div>
          <div style="font-size:34px;font-weight:800;color:#F4C453;margin-top:4px;">${D.formatRub(res.monthlyPayment)} / мес</div>
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tr><td style="padding:8px 0;color:#C6BFB2;border-bottom:1px solid #2B3447;">Стоимость квартиры</td><td style="padding:8px 0;text-align:right;font-weight:700;border-bottom:1px solid #2B3447;">${D.formatRub(res.propertyPrice)}</td></tr>
          <tr><td style="padding:8px 0;color:#C6BFB2;border-bottom:1px solid #2B3447;">Первый взнос (${state.calc.downPct}%)</td><td style="padding:8px 0;text-align:right;font-weight:700;border-bottom:1px solid #2B3447;">${D.formatRub(res.downPayment)}</td></tr>
          ${res.matcapitalRub > 0 ? `<tr><td style="padding:8px 0;color:#C6BFB2;border-bottom:1px solid #2B3447;">В т.ч. маткапитал</td><td style="padding:8px 0;text-align:right;font-weight:700;border-bottom:1px solid #2B3447;">${D.formatRub(res.matcapitalRub)}</td></tr>` : ""}
          <tr><td style="padding:8px 0;color:#C6BFB2;border-bottom:1px solid #2B3447;">Сумма кредита</td><td style="padding:8px 0;text-align:right;font-weight:700;border-bottom:1px solid #2B3447;">${D.formatRub(res.loanAmount)}</td></tr>
          <tr><td style="padding:8px 0;color:#C6BFB2;border-bottom:1px solid #2B3447;">Ставка</td><td style="padding:8px 0;text-align:right;font-weight:700;border-bottom:1px solid #2B3447;">${res.isCombined ? res.effectiveRate.toFixed(2) + "% (комбо)" : res.annualRate + "%"}</td></tr>
          <tr><td style="padding:8px 0;color:#C6BFB2;border-bottom:1px solid #2B3447;">Срок</td><td style="padding:8px 0;text-align:right;font-weight:700;border-bottom:1px solid #2B3447;">${res.years} лет</td></tr>
          <tr><td style="padding:8px 0;color:#C6BFB2;">Налоговый вычет (до)</td><td style="padding:8px 0;text-align:right;font-weight:700;color:#34D399;">${D.formatRub(res.totalTaxDeductionOnePerson)} / чел.</td></tr>
        </table>

        <div style="margin-top:22px;padding-top:14px;border-top:1px solid rgba(244,196,83,0.35);font-size:13px;color:#C6BFB2;">
          <strong style="color:#FFE8A3;">${esc(CFG.agentName)}</strong> — ${esc(CFG.roleTitle)}<br/>
          📞 ${esc(CFG.phone)} • Telegram: ${esc(CFG.telegram)} • Подбор без комиссии (0 ₽)
        </div>
      </div>
    `;
    window.print();
  }

  function renderMortgageTab() {
    const el = document.getElementById("tabMortgage");
    const c = state.calc;
    const prog = D.MORTGAGE_PROGRAMS[c.program];
    const res = getCalcResult();

    el.innerHTML = `
      <div class="chips-row">
        ${Object.values(D.MORTGAGE_PROGRAMS)
          .map(
            (p) =>
              `<button type="button" class="chip ${c.program === p.id ? "active" : ""}" data-mprog="${p.id}">${p.shortTitle}</button>`
          )
          .join("")}
      </div>

      <div class="card card-gold">
        <div style="font-size:12px;color:var(--text-sec);text-transform:uppercase;letter-spacing:.06em;">
          ${prog.title}${res.isCombined ? " • Комбо-ипотека" : ""}
        </div>
        <div class="calc-result-big">${D.formatRub(res.monthlyPayment)} <span style="font-size:15px;font-weight:600;color:var(--text-sec);">/ мес</span></div>
        <div style="margin-top:10px;">
          <div class="calc-row"><span style="color:var(--text-sec);">Сумма кредита</span><strong>${D.formatRub(res.loanAmount)}</strong></div>
          <div class="calc-row"><span style="color:var(--text-sec);">Первый взнос (${c.downPct}%)</span><strong>${D.formatRub(res.downPayment)}</strong></div>
          ${
            res.isCombined
              ? `<div class="calc-row"><span style="color:var(--amber);">Эффективная ставка (комбо)</span><strong style="color:var(--amber);">${res.effectiveRate.toFixed(2)}%</strong></div>`
              : ""
          }
          <div class="calc-row"><span style="color:var(--text-sec);">Налоговый вычет (1 чел. / семья)</span><strong style="color:var(--green);">${D.formatRub(res.totalTaxDeductionOnePerson)} / ${D.formatRub(res.totalTaxDeductionOnePerson * 2)}</strong></div>
        </div>
      </div>

      <div class="card">
        <span class="field-label" style="margin-top:0;">Ставка</span>
        <div class="btn-row" style="margin-bottom:10px;">
          ${prog.rates
            .map((r) => `<button type="button" class="chip ${c.rate === r ? "active" : ""}" data-mrate="${r}">${r}%</button>`)
            .join("")}
        </div>

        ${
          c.program === "FAMILY"
            ? `<span class="field-label">Лимит льготной части (комбо)</span>
               <div class="btn-row" style="margin-bottom:10px;">
                 <button type="button" class="chip ${c.regionLimit === "CAPITALS" ? "active" : ""}" data-mlimit="CAPITALS">СПб / ЛО / МСК (12 млн)</button>
                 <button type="button" class="chip ${c.regionLimit === "REGIONS" ? "active" : ""}" data-mlimit="REGIONS">Регионы РФ (6 млн)</button>
               </div>`
            : ""
        }

        <div class="range-wrap">
          <div class="range-head"><span>Стоимость квартиры</span><strong>${D.formatMln(c.priceMln)} млн ₽</strong></div>
          <input type="range" id="rPrice" min="3" max="35" step="0.5" value="${c.priceMln}" />
        </div>

        <div class="range-wrap">
          <div class="range-head">
            <span>Первый взнос</span>
            <strong>${c.downPct}% (${D.formatRub(res.downPayment)})</strong>
          </div>
          <input type="range" id="rDown" min="0" max="80" step="1" value="${c.downPct}" />
          <div class="btn-row" style="margin-top:6px;">
            ${[0, 15, 20, 30, 50]
              .map(
                (p) =>
                  `<button type="button" class="btn btn-sm ${c.downPct === p ? "btn-soft-gold" : ""}" data-mdown="${p}">${p === 0 ? "Без ПВ (0%)" : p + "%"}</button>`
              )
              .join("")}
          </div>
        </div>

        <div class="range-wrap">
          <div class="range-head"><span>Срок</span><strong>${c.years} лет</strong></div>
          <input type="range" id="rYears" min="1" max="30" step="1" value="${c.years}" />
        </div>

        <span class="field-label">Материнский капитал</span>
        <div class="btn-row">
          <button type="button" class="chip ${c.matcap === 0 ? "active" : ""}" data-mcap="0">Без маткапитала</button>
          <button type="button" class="chip ${c.matcap === D.LIMITS.MATCAP_FIRST ? "active" : ""}" data-mcap="${D.LIMITS.MATCAP_FIRST}">1-й реб. (690 тыс.)</button>
          <button type="button" class="chip ${c.matcap === D.LIMITS.MATCAP_SECOND ? "active" : ""}" data-mcap="${D.LIMITS.MATCAP_SECOND}">2-й реб. (912 тыс.)</button>
        </div>
      </div>

      <div class="btn-grid-2">
        <button type="button" class="btn btn-gold" id="btnShareCalcText">💬 Отправить текстом</button>
        <button type="button" class="btn btn-soft-gold" id="btnExportPdf">📄 Сохранить PDF</button>
      </div>
    `;

    el.querySelectorAll("[data-mprog]").forEach((b) => {
      b.onclick = () => {
        const id = b.getAttribute("data-mprog");
        const p = D.MORTGAGE_PROGRAMS[id];
        c.program = id;
        c.rate = p.defaultRate;
        c.years = p.defaultYears;
        renderMortgageTab();
      };
    });
    el.querySelectorAll("[data-mrate]").forEach((b) => {
      b.onclick = () => {
        c.rate = parseFloat(b.getAttribute("data-mrate"));
        renderMortgageTab();
      };
    });
    el.querySelectorAll("[data-mlimit]").forEach((b) => {
      b.onclick = () => {
        c.regionLimit = b.getAttribute("data-mlimit");
        renderMortgageTab();
      };
    });
    el.querySelectorAll("[data-mdown]").forEach((b) => {
      b.onclick = () => {
        c.downPct = Number(b.getAttribute("data-mdown"));
        renderMortgageTab();
      };
    });
    el.querySelectorAll("[data-mcap]").forEach((b) => {
      b.onclick = () => {
        c.matcap = Number(b.getAttribute("data-mcap"));
        renderMortgageTab();
      };
    });

    document.getElementById("rPrice").oninput = (e) => {
      c.priceMln = parseFloat(e.target.value);
      renderMortgageTab();
    };
    document.getElementById("rDown").oninput = (e) => {
      c.downPct = Number(e.target.value);
      renderMortgageTab();
    };
    document.getElementById("rYears").oninput = (e) => {
      c.years = Number(e.target.value);
      renderMortgageTab();
    };

    document.getElementById("btnShareCalcText").onclick = () => {
      const text = buildMortgageShareText(res);
      copyText(text, "Расчёт скопирован ✓");
      if (navigator.share) {
        navigator.share({ text }).catch(() => {});
      }
    };
    document.getElementById("btnExportPdf").onclick = exportMortgagePdf;
  }

  // --------------------------------------------------------------------------
  // TAB 4: CARD, SHORT LINKS, SYNC, PIN & BACKUP
  // --------------------------------------------------------------------------
  function renderCardTab() {
    const el = document.getElementById("tabCard");
    const links = buildProfileShortLinks(CFG);
    el.innerHTML = `
      <div class="card card-gold">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
          <div>
            <div style="font-size:11px;letter-spacing:.12em;color:var(--gold);font-weight:700;">${esc(CFG.agencyName)}</div>
            <div style="font-size:20px;font-weight:800;margin-top:4px;">${esc(CFG.agentName || "Профиль не выбран")}</div>
            <div style="font-size:13px;color:var(--text-sec);margin-top:2px;">${esc(CFG.branchInfo || CFG.roleTitle)}</div>
            <div style="font-size:13px;color:var(--gold-light);margin-top:8px;">${CFG.phone ? "📞 " + esc(CFG.phone) : ""}${CFG.telegram ? " • " + esc(CFG.telegram) : ""}</div>
          </div>
          <button type="button" class="icon-btn" id="btnEditProfile" title="Редактировать мой профиль">✏️</button>
        </div>
        <button type="button" class="btn btn-sm btn-soft-gold" id="btnSwitchAgent" style="width:100%;margin-top:12px;">👤 Сменить профиль агента</button>
      </div>

      <div class="card">
        <strong>Фирменные ссылки на визитку</strong>
        <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">
          ${links
            .map(
              (l) => `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;background:var(--elevated);border-radius:10px;">
                <div style="min-width:0;">
                  <div style="font-size:13px;font-weight:600;">${esc(l.label)}</div>
                  <div style="font-size:12px;color:var(--gold-light);overflow:hidden;text-overflow:ellipsis;">${esc(l.url)}</div>
                </div>
                <button type="button" class="btn btn-sm btn-soft-gold" data-copy-link="${esc(l.url)}">Копир.</button>
              </div>
            `
            )
            .join("")}
        </div>
      </div>

      <div class="card">
        <strong>Автоимпорт заявок (ntfy.sh)</strong>
        <div style="font-size:12px;color:var(--text-sec);margin:4px 0 8px;">${esc(state.settings.lastSyncLabel)}</div>
        <div style="display:flex;gap:8px;">
          <input id="ntfyTopicInput" class="input" value="${esc(state.settings.ntfyTopic)}" placeholder="Имя канала ntfy.sh" />
          <button type="button" class="btn btn-gold" id="btnSaveTopic">Ок</button>
        </div>
        <button type="button" class="btn btn-soft-gold" id="btnManualSync" style="width:100%;margin-top:8px;">↻ Проверить новые заявки сейчас</button>
      </div>

      <div class="card">
        <strong>Защита входа (PIN-код)</strong>
        <div style="font-size:12px;color:var(--text-sec);margin:4px 0 10px;">
          ${state.settings.pinCode ? "🔒 PIN-код включён (запрашивается при открытии CRM)" : "🔓 PIN-код отключён"}
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm btn-soft-gold" id="btnSetPin">${state.settings.pinCode ? "Изменить PIN" : "Установить PIN (4 цифры)"}</button>
          ${state.settings.pinCode ? `<button type="button" class="btn btn-sm btn-danger" id="btnRemovePin">Отключить PIN</button>` : ""}
        </div>
      </div>

      <div class="card">
        <strong>Резервная копия и Excel</strong>
        <div style="font-size:12px;color:var(--text-sec);margin:4px 0 10px;">
          Рекомендуем сохранять JSON-бэкап в «Избранное» Telegram раз в 1–2 недели.
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-gold" id="btnExportJson">💾 Бэкап (JSON)</button>
          <button type="button" class="btn" id="btnImportJson">📂 Восстановить</button>
          <button type="button" class="btn btn-soft-gold" id="btnExportCsv">📊 Excel (.csv)</button>
        </div>
      </div>
    `;

    document.getElementById("btnEditProfile").onclick = openProfileEditorModal;
    document.getElementById("btnSwitchAgent").onclick = () => openAgentPickerModal(false);

    el.querySelectorAll("[data-copy-link]").forEach((btn) => {
      btn.onclick = () => copyText(btn.getAttribute("data-copy-link"), "Ссылка скопирована ✓");
    });

    document.getElementById("btnSaveTopic").onclick = () => {
      state.settings.ntfyTopic = document.getElementById("ntfyTopicInput").value.trim();
      persistSettings();
      showToast("Канал синхронизации сохранён ✓");
      syncLeadsFromCloud(true);
    };

    document.getElementById("btnManualSync").onclick = () => syncLeadsFromCloud(true);

    document.getElementById("btnSetPin").onclick = () => {
      const pin = prompt("Введите новый 4-значный PIN-код (только цифры):");
      if (!pin) return;
      if (!/^\d{4}$/.test(pin.trim())) return showToast("PIN должен состоять из 4 цифр");
      state.settings.pinCode = pin.trim();
      persistSettings();
      renderCardTab();
      showToast("PIN-код установлен ✓");
    };

    const rmPin = document.getElementById("btnRemovePin");
    if (rmPin) {
      rmPin.onclick = () => {
        state.settings.pinCode = "";
        persistSettings();
        renderCardTab();
        showToast("PIN-код отключён");
      };
    }

    document.getElementById("btnExportJson").onclick = exportJsonBackup;
    document.getElementById("btnImportJson").onclick = () => document.getElementById("jsonFileInput").click();
    document.getElementById("btnExportCsv").onclick = exportClientsCsv;
  }

  function openProfileEditorModal() {
    const html = `
      <p style="font-size:13px;color:var(--text-sec);margin-top:0;">
        Эти данные автоматически подставляются во все 11 скриптов, в подвал PDF-расчёта и в блок «Ссылки на визитку».
      </p>
      <label class="field-label">Имя и фамилия</label>
      <input id="peName" class="input" value="${esc(CFG.agentName)}" />
      <label class="field-label">Должность / специализация</label>
      <input id="peRole" class="input" value="${esc(CFG.roleTitle)}" />
      <label class="field-label">Телефон</label>
      <input id="pePhone" class="input" value="${esc(CFG.phone)}" />
      <label class="field-label">Telegram (@username)</label>
      <input id="peTg" class="input" value="${esc(CFG.telegram)}" />
      <label class="field-label">Ссылка на вашу визитку</label>
      <input id="peCardUrl" class="input" value="${esc(CFG.cardUrl || "")}" placeholder="https://ivan.nasheagenstvo.ru" />
      <label class="field-label">Ссылка на Telegram Mini App (если есть)</label>
      <input id="peBotUrl" class="input" value="${esc(CFG.telegramBotCardUrl || "")}" placeholder="https://t.me/bot/card" />
      <button type="button" class="btn btn-gold" id="peSave" style="width:100%;margin-top:14px;">Сохранить профиль</button>
    `;
    openModal("Мой профиль риэлтора", html, (body) => {
      body.querySelector("#peSave").onclick = () => {
        const name = body.querySelector("#peName").value.trim();
        if (!name) return showToast("Укажите имя и фамилию");
        applyAgentProfile({
          agentName: name,
          roleTitle: body.querySelector("#peRole").value.trim() || CFG.roleTitle,
          phone: body.querySelector("#pePhone").value.trim() || CFG.phone,
          phoneDigits: normalizePhoneDigits(body.querySelector("#pePhone").value.trim()),
          telegram: body.querySelector("#peTg").value.trim(),
          cardUrl: body.querySelector("#peCardUrl").value.trim(),
          telegramBotCardUrl: body.querySelector("#peBotUrl").value.trim()
        });
        closeModal();
        renderCardTab();
        showToast("Профиль обновлён ✓");
      };
    });
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportJsonBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      clients: state.clients,
      customTemplates: state.customTemplates
    };
    const dateTag = D.formatDateRu(Date.now()).replace(/\./g, "-");
    downloadFile(`crm-backup-${dateTag}.json`, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
    showToast("JSON-бэкап сохранён ✓");
  }

  function exportClientsCsv() {
    const header = ["Имя", "Город", "Телефон", "Бюджет (млн)", "Этап", "Приоритет", "Фиксация до", "Дистанц.", "Запрос"];
    const rows = state.clients.map((c) => [
      c.name,
      c.city,
      c.phone,
      c.budgetMillions,
      (D.CLIENT_STAGES.find((s) => s.id === c.stage) || {}).title || c.stage,
      (D.CLIENT_PRIORITIES.find((p) => p.id === c.priority) || {}).title || c.priority,
      c.isFixedWithDeveloper ? c.fixationExpiresDate || "Да" : "Нет",
      c.isRemoteDeal ? "Да" : "Нет",
      c.requestSummary || ""
    ]);
    const csv =
      "\uFEFF" +
      [header, ...rows]
        .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(";"))
        .join("\r\n");
    const dateTag = D.formatDateRu(Date.now()).replace(/\./g, "-");
    downloadFile(`crm-clients-${dateTag}.csv`, csv, "text/csv;charset=utf-8");
    showToast("Таблица Excel (.csv) выгружена ✓");
  }

  // --------------------------------------------------------------------------
  // PIN LOCK SCREEN
  // --------------------------------------------------------------------------
  function initPinLock() {
    if (!state.settings.pinCode) return;
    const overlay = document.getElementById("pinOverlay");
    const pad = document.getElementById("pinPad");
    const dots = document.querySelectorAll("#pinDots .pin-dot");
    let entered = "";

    overlay.classList.remove("hidden");

    function updateDots() {
      dots.forEach((d, idx) => d.classList.toggle("filled", idx < entered.length));
    }

    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"];
    pad.innerHTML = keys
      .map((k) =>
        k
          ? `<button type="button" class="pin-key" data-pkey="${k}">${k}</button>`
          : `<div></div>`
      )
      .join("");

    pad.querySelectorAll("[data-pkey]").forEach((btn) => {
      btn.onclick = () => {
        const k = btn.getAttribute("data-pkey");
        if (k === "⌫") {
          entered = entered.slice(0, -1);
          updateDots();
          return;
        }
        if (entered.length >= 4) return;
        entered += k;
        updateDots();

        if (entered.length === 4) {
          if (entered === state.settings.pinCode) {
            overlay.classList.add("hidden");
          } else {
            document.getElementById("pinSubtitle").textContent = "Неверный PIN-код, попробуйте снова";
            entered = "";
            setTimeout(updateDots, 200);
          }
        }
      };
    });
  }

  // --------------------------------------------------------------------------
  // IOS INSTALL BANNER & SERVICE WORKER
  // --------------------------------------------------------------------------
  function initIosBanner() {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone = window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    const dismissed = localStorage.getItem("na_ios_banner_closed") === "1";

    if (isIos && !isStandalone && !dismissed) {
      document.getElementById("iosInstallBanner").classList.remove("hidden");
    }

    document.getElementById("btnCloseInstall").onclick = () => {
      document.getElementById("iosInstallBanner").classList.add("hidden");
      localStorage.setItem("na_ios_banner_closed", "1");
    };
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  // --------------------------------------------------------------------------
  // BOOTSTRAP
  // --------------------------------------------------------------------------
  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("topBrand").textContent = CFG.agencyName;
    document.getElementById("modalCloseBtn").onclick = closeModal;
    document.getElementById("modalRoot").addEventListener("click", (e) => {
      if (e.target.id === "modalRoot") closeModal();
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.onclick = () => switchTab(btn.getAttribute("data-tab"));
    });

    document.getElementById("jsonFileInput").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || "{}"));
          if (Array.isArray(parsed.clients)) {
            state.clients = parsed.clients;
            persistClients();
          }
          if (parsed.customTemplates && typeof parsed.customTemplates === "object") {
            state.customTemplates = parsed.customTemplates;
            persistTemplates();
          }
          renderClientsTab();
          showToast("Бэкап успешно восстановлен ✓");
        } catch {
          showToast("Ошибка чтения JSON-файла");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    initPinLock();
    initIosBanner();
    registerServiceWorker();
    updateNewLeadsBadge();
    switchTab("clients");

    // Load personal profile if opened via ?agent=<slug>, then sync leads every 30s
    loadAgentFromQueryIfPresent().finally(() => {
      syncLeadsFromCloud(false);
    });
    setInterval(() => syncLeadsFromCloud(false), 30000);
  });
})();
