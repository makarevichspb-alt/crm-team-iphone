/**
 * CRM Data, Default Scripts, Lead Parser & 2026 Mortgage Calculator
 * 1-to-1 parity with Android CRM («НАШЕ АГЕНТСТВО»)
 */

window.CRM_DATA = (function () {
  "use strict";

  const DEAL_CHECKLIST_STEPS = [
    "Проверка уникальности и фиксация клиента",
    "Подбор и согласование планировки",
    "Бронь квартиры у застройщика",
    "Одобрение ипотеки в банках",
    "Открытие эскроу / аккредитива",
    "Выпуск УКЭП (для дистанционной сделки)",
    "Подписание ДДУ",
    "Электронная регистрация в Росреестре"
  ];

  const CLIENT_STAGES = [
    { id: "NEW", title: "Новый", color: "#60A5FA" },
    { id: "SELECTION", title: "В работе", color: "#F4C453" },
    { id: "SHOWING", title: "Показ / Онлайн", color: "#C084FC" },
    { id: "BOOKING", title: "Бронь", color: "#FBBF24" },
    { id: "DEAL", title: "Сделка", color: "#34D399" }
  ];

  const CLIENT_PRIORITIES = [
    { id: "HOT", title: "Горячий", badge: "🔥 Горячий", color: "#FF6B6B" },
    { id: "WARM", title: "Думает", badge: "🟡 Думает", color: "#FBBF24" },
    { id: "COLD", title: "Отложенный", badge: "❄️ Отложенный", color: "#60A5FA" }
  ];

  const MORTGAGE_PROGRAMS = {
    FAMILY: {
      id: "FAMILY",
      title: "Семейная ипотека",
      shortTitle: "Семейная",
      defaultRate: 6.0,
      defaultYears: 20,
      rates: [2.0, 5.5, 6.0, 7.5, 8.0, 10.0, 12.0]
    },
    IT: {
      id: "IT",
      title: "IT-ипотека",
      shortTitle: "IT-ипотека",
      defaultRate: 6.0,
      defaultYears: 20,
      rates: [6.0]
    },
    STANDARD: {
      id: "STANDARD",
      title: "Стандартная ипотека",
      shortTitle: "Стандартная",
      defaultRate: 19.0,
      defaultYears: 20,
      rates: [13.0, 15.0, 19.0]
    },
    INSTALLMENT: {
      id: "INSTALLMENT",
      title: "Рассрочка 0%",
      shortTitle: "Рассрочка",
      defaultRate: 0.0,
      defaultYears: 3,
      rates: [0.0]
    }
  };

  const LIMITS = {
    FAMILY_CAPITALS: 12000000,
    FAMILY_REGIONS: 6000000,
    MATCAP_FIRST: 690266,
    MATCAP_SECOND: 912162
  };

  function formatRub(amount) {
    return Math.round(Number(amount) || 0).toLocaleString("ru-RU") + " ₽";
  }

  function formatMln(val) {
    const num = Number(val) || 0;
    return Number.isInteger(num) ? String(num) : num.toFixed(1).replace(/\.0$/, "");
  }

  function formatDateRu(ms) {
    const d = new Date(ms);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}.${mm}.${yyyy}`;
  }

  function formatDateTimeRu(ms) {
    const d = new Date(ms);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const hh = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${dd}.${mm} ${hh}:${min}`;
  }

  function calculateFixationExpiryDate(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return formatDateRu(d.getTime());
  }

  function daysUntilFixationExpiry(dateStr) {
    if (!dateStr || !dateStr.trim()) return null;
    const m = dateStr.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    if (!m) return null;
    const target = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), 23, 59, 59);
    const diffMs = target.getTime() - Date.now();
    return Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  }

  function isWebCardLeadText(rawText) {
    if (!rawText) return false;
    const low = rawText.toLowerCase();
    const hasHeader = low.includes("новая заявка") || low.includes("тестовая заявка");
    const hasFields = (low.includes("клиент:") || low.includes("имя:")) && low.includes("телефон:");
    return hasHeader || hasFields;
  }

  function parseLeadFromText(rawText) {
    if (!isWebCardLeadText(rawText)) return null;

    function extractField(labels) {
      const lines = rawText.split(/\r?\n/);
      for (const line of lines) {
        const cleaned = line.trim().replace(/[*`]/g, "");
        for (const label of labels) {
          const idx = cleaned.toLowerCase().indexOf(label.toLowerCase() + ":");
          if (idx >= 0) {
            const val = cleaned.slice(idx + label.length + 1).trim();
            if (val) return val;
          }
        }
      }
      return "";
    }

    const name = extractField(["Клиент", "Имя"]) || "Новый клиент с визитки";
    const city = extractField(["Город"]) || "Санкт-Петербург";
    let phone = extractField(["Телефон"]);
    if (!phone) {
      const pm = rawText.match(/(?:\+7|8)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-()]*\d{2}[\s\-()]*\d{2}/);
      phone = pm ? pm[0].trim() : "+7";
    }

    const budgetRaw = extractField(["Бюджет"]);
    let budgetMillions = 8.5;
    if (budgetRaw) {
      const nm = budgetRaw.replace(/\s+/g, "").match(/(\d+(?:[.,]\d+)?)/);
      if (nm) {
        const parsed = parseFloat(nm[1].replace(",", "."));
        if (isFinite(parsed)) {
          budgetMillions = parsed >= 100000 ? parsed / 1000000 : parsed;
          budgetMillions = Math.min(100, Math.max(2, budgetMillions));
        }
      }
    }

    const reqMain = extractField(["Запрос", "Интерес", "Комментарий"]);
    const mortNote = extractField(["Ипотека", "Программа"]);
    const requestSummary = [reqMain, mortNote].filter(Boolean).join(" • ");

    const cityLow = city.toLowerCase();
    const isRemoteDeal = !cityLow.includes("петербург") && !cityLow.includes("спб");

    return {
      id: "c_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      name,
      city,
      phone,
      budgetMillions: Math.round(budgetMillions * 10) / 10,
      requestSummary,
      stage: "NEW",
      priority: "HOT",
      nextAction: "Связаться и зафиксировать клиента у застройщика",
      notes: "Автоимпорт с визитки",
      isRemoteDeal,
      isFixedWithDeveloper: false,
      fixationExpiresDate: "",
      completedDealSteps: [],
      reminderEpochMs: 0,
      history: [
        {
          id: "h_" + Date.now().toString(36),
          timestampMs: Date.now(),
          text: "Заявка поступила с веб-визитки"
        }
      ]
    };
  }

  function calculateMortgage({
    propertyPrice,
    downPaymentPercent,
    annualRate,
    years,
    preferentialLimitRub = null,
    marketRate = 19.0,
    matcapitalRub = 0
  }) {
    const safePrice = Math.max(0, Math.round(propertyPrice));
    const safePct = Math.min(95, Math.max(0, downPaymentPercent));
    const safeYears = Math.min(30, Math.max(1, years));
    const baseDown = Math.round(safePrice * (safePct / 100));
    const safeMatcap = Math.min(safePrice, Math.max(0, Math.round(matcapitalRub)));
    const downPayment = Math.min(safePrice, Math.max(baseDown, safeMatcap));
    const loan = Math.max(0, safePrice - downPayment);
    const months = safeYears * 12;

    const personalPriceForDeduction = Math.max(0, safePrice - safeMatcap);
    const taxDeductionPropertyRub = Math.round(Math.min(personalPriceForDeduction, 2000000) * 0.13);

    function annuity(amount, rate, m) {
      if (amount <= 0 || m <= 0) return 0;
      if (rate <= 0.0001) return Math.round(amount / m);
      const r = rate / 100 / 12;
      const f = Math.pow(1 + r, m);
      return Math.round((amount * r * f) / (f - 1));
    }

    if (loan === 0) {
      return {
        propertyPrice: safePrice,
        downPayment,
        loanAmount: 0,
        annualRate,
        years: safeYears,
        monthlyPayment: 0,
        totalPayment: 0,
        overpayment: 0,
        isCombined: false,
        preferentialLoan: 0,
        marketLoan: 0,
        marketRate,
        effectiveRate: annualRate,
        matcapitalRub: safeMatcap,
        taxDeductionPropertyRub,
        taxDeductionInterestRub: 0,
        totalTaxDeductionOnePerson: taxDeductionPropertyRub
      };
    }

    const isCombined = Boolean(preferentialLimitRub && loan > preferentialLimitRub && annualRate > 0);
    const prefLoan = isCombined ? preferentialLimitRub : loan;
    const mktLoan = isCombined ? Math.max(0, loan - prefLoan) : 0;

    const monthlyPayment = isCombined
      ? annuity(prefLoan, annualRate, months) + annuity(mktLoan, marketRate, months)
      : annuity(loan, annualRate, months);

    const effectiveRate = isCombined
      ? (prefLoan * annualRate + mktLoan * marketRate) / loan
      : annualRate;

    const totalPayment = monthlyPayment * months;
    const overpayment = Math.max(0, totalPayment - loan);
    const taxDeductionInterestRub = annualRate > 0 ? Math.round(Math.min(overpayment, 3000000) * 0.13) : 0;

    return {
      propertyPrice: safePrice,
      downPayment,
      loanAmount: loan,
      annualRate,
      years: safeYears,
      monthlyPayment,
      totalPayment,
      overpayment,
      isCombined,
      preferentialLoan: prefLoan,
      marketLoan: mktLoan,
      marketRate,
      effectiveRate,
      matcapitalRub: safeMatcap,
      taxDeductionPropertyRub,
      taxDeductionInterestRub,
      totalTaxDeductionOnePerson: taxDeductionPropertyRub + taxDeductionInterestRub
    };
  }

  function buildDefaultTemplates(cfg) {
    const sig = `${cfg.agentName}, ${cfg.agencyName}${cfg.phone ? " • " + cfg.phone : ""}`;
    return [
      {
        id: "first_contact_zero_commission",
        category: "Скрипты",
        title: "Первый контакт + 0% комиссия",
        subtitle: "Защита от ухода напрямую к застройщику",
        body: `Здравствуйте! Меня зовут ${cfg.agentName}, я эксперт по новостройкам Санкт-Петербурга и ЛО («${cfg.agencyName}»).\n\nХочу сразу уточнить важное условие: моя работа для вас полностью бесплатна (0 ₽ комиссия) — вознаграждение платит застройщик, а вы покупаете квартиру ровно по официальной цене застройщика, со всеми акциями и субсидиями.\n\nЯ работаю напрямую с 40+ надёжными застройщиками СПб и ЛО, поэтому подбираю объективно под ваш запрос, а не продаю один конкретный ЖК.\n\n⚠️ Небольшая, но важная просьба: пожалуйста, пока не оставляйте свой номер телефона на сайтах застройщиков и не звоните в отделы продаж напрямую до нашего созвона — иначе система застройщика «закрепит» номер за прямым отделом, и я не смогу применить партнёрские скидки, приоритетную бронь и бесплатное юридическое сопровождение сделки.\n\nПодскажите, пожалуйста, какие параметры для вас сейчас в приоритете (район/метро, комнатность, бюджет, ипотека или рассрочка)?\n\nС уважением, ${sig}`
      },
      {
        id: "phone_for_fixation",
        category: "Скрипты",
        title: "Запрос телефона для фиксации",
        subtitle: "Открытие закрытой подборки и партнёрских скидок",
        body: `Подготовила для вас закрытую подборку лучших планировок в СПб и ЛО по вашему бюджету! 🏙\n\nЧтобы я смогла открыть точные названия ЖК, отправить детальные планировки с актуальными ценами и закрепить за вами партнёрские скидки и рассрочки, напишите, пожалуйста, ваши:\n1) Фамилию и имя\n2) Контактный номер телефона\n\nЯ проверю уникальность в базах застройщиков и сделаю бесплатную фиксацию — это ни к чему не обязывает, звонить из отделов продаж вам не будут, но за вами сохранятся все спецпредложения и полное сопровождение без комиссии (0 ₽).\n\nС уважением, ${sig}`
      },
      {
        id: "remote_deal_guide",
        category: "Скрипты",
        title: "Дистанционная сделка (Ростов → СПб)",
        subtitle: "Пошаговый план покупки без перелёта",
        body: `Как проходит дистанционная покупка новостройки в Санкт-Петербурге (например, из Ростова-на-Дону или любого другого города) — без необходимости срочно лететь на сделку:\n\n1️⃣ Онлайн-подбор и видеоэкскурсия: согласуем район, ЖК и конкретную планировку, проведу видео-показ локации и шоурума.\n2️⃣ Фиксация и бронь: закрепляем квартиру и цену у застройщика (0 ₽ комиссия).\n3️⃣ Одобрение ипотеки онлайн: подаём единую анкету сразу в ведущие банки (Семейная 6%, IT-ипотека, стандартные программы).\n4️⃣ Безопасные расчёты: открываем эскроу-счёт или аккредитив в вашем городе — деньги защищены до сдачи дома.\n5️⃣ Выпуск УКЭП: оформляем усиленную квалифицированную электронную подпись за 15 минут.\n6️⃣ Подписание ДДУ и электронная регистрация в Росреестре — выписка ЕГРН приходит вам на почту и в Госуслуги.\n\nВесь процесс веду под ключ вместе с юристом и ипотечным брокером «${cfg.agencyName}». Готова обсудить удобный старт!\n\nС уважением, ${sig}`
      },
      {
        id: "mortgage_docs_employed",
        category: "Документы",
        title: "Документы на ипотеку (по найму)",
        subtitle: "Базовый пакет + Госуслуги (СТД-СФР, СЗИ-ИЛС)",
        body: `Здравствуйте! Направляю актуальный список документов для быстрого одобрения ипотеки (для работающих по найму):\n\n📄 Личные документы:\n• Паспорт РФ — фото/сканы ВСЕХ страниц (включая пустые)\n• СНИЛС и ИНН\n• Свидетельство о браке / разводе, брачный договор (при наличии)\n• Военный билет (для мужчин до 30 лет, если запросит банк)\n\n💼 Подтверждение занятости и дохода (удобнее всего заказать на Госуслугах за 2 минуты):\n• Выписка из электронной трудовой книжки (СТД-СФР) с Госуслуг — или заверенная копия трудовой книжки (действует 30 дней)\n• Выписка о состоянии лицевого счёта (СЗИ-ИЛС) с Госуслуг\n• Справка о доходах (2-НДФЛ с Госуслуг / ФНС) или справка по форме банка\n\nМожно прислать PDF прямо с Госуслуг и фото паспорта — я проверю комплект и помогу подать единую заявку сразу в несколько банков на лучшую ставку!\n\nС уважением, ${sig}`
      },
      {
        id: "mortgage_docs_family",
        category: "Документы",
        title: "Документы для Семейной ипотеки",
        subtitle: "Дети, СНИЛС, форма №8, супруги и маткапитал",
        body: `Здравствуйте! Направляю актуальный список документов для одобрения Семейной ипотеки:\n\n📄 Документы заёмщика (и супруга/супруги при наличии брака):\n• Паспорт РФ — ВСЕ страницы (включая пустые)\n• СНИЛС и ИНН\n• Выписка из трудовой книжки (СТД-СФР) с Госуслуг\n• Выписка о состоянии лицевого счёта (СЗИ-ИЛС) с Госуслуг\n• Справка о доходах (2-НДФЛ с Госуслуг / ФНС) или по форме банка\n• Свидетельство о браке (или брачный договор / нотариальное согласие)\n\n👨‍👩‍👧 Документы на детей (обязательно для проверки в Дом.РФ):\n• Свидетельства о рождении всех детей\n• СНИЛС детей\n• Свидетельство о регистрации ребёнка по месту жительства (форма №8)\n\n💳 Если используете материнский капитал:\n• Сертификат на маткапитал + свежая справка об остатке с Госуслуг\n\nПрисылайте документы в удобном формате (PDF с Госуслуг + фото) — всё проверю и согласую лучшие условия!\n\nС уважением, ${sig}`
      },
      {
        id: "mortgage_docs_it",
        category: "Документы",
        title: "Документы для IT-ипотеки",
        subtitle: "Аккредитация Минцифры + справки с Госуслуг",
        body: `Здравствуйте! Направляю актуальный список документов для одобрения IT-ипотеки (действует для ЛО, Ростова-на-Дону и регионов РФ, кроме Москвы и СПб):\n\n📄 Личные документы:\n• Паспорт РФ — ВСЕ страницы (включая пустые)\n• СНИЛС и ИНН\n• Свидетельство о браке / рождении детей (при наличии)\n\n💻 Подтверждение работы в аккредитованной IT-компании и дохода:\n• ИНН организации-работодателя (проверим аккредитацию в реестре Минцифры)\n• Выписка из электронной трудовой книжки (СТД-СФР) с Госуслуг\n• Выписка о состоянии лицевого счёта (СЗИ-ИЛС) с Госуслуг\n• Справка о доходах (2-НДФЛ с Госуслуг / ФНС) за последние 3–12 месяцев\n\nПрисылайте PDF с Госуслуг и ИНН компании — быстро проверю соответствие требованиям программы и подберу банк с лучшей ставкой!\n\nС уважением, ${sig}`
      },
      {
        id: "mortgage_docs_business",
        category: "Документы",
        title: "Документы на ипотеку (ИП и Самозанятые)",
        subtitle: "Декларации, выписка счёта или справки из «Мой налог»",
        body: `Здравствуйте! Направляю актуальный список документов для одобрения ипотеки для ИП и самозанятых:\n\n📄 Базовые документы:\n• Паспорт РФ — ВСЕ страницы (включая пустые)\n• СНИЛС и ИНН\n• Свидетельство о браке / рождении детей (при наличии)\n\n🧾 Если вы Самозанятый (НПД — делается за 1 минуту в приложении «Мой налог»):\n• Справка о постановке на учёт (КНД 1122035)\n• Справка о доходах самозанятого (КНД 1122036) за последние 6–12 месяцев\n\n🏢 Если вы ИП:\n• Налоговые декларации за последний год (УСН / патент) с отметкой ФНС\n• Выписка по расчётному счёту ИП за последние 6–12 месяцев\n• Выписка из ЕГРИП (скачивается бесплатно на сайте ФНС)\n\nПрисылайте документы — подберём банки, которые лояльно одобряют ИП и самозанятых с минимальным первым взносом!\n\nС уважением, ${sig}`
      },
      {
        id: "share_web_card",
        category: "Скрипты",
        title: "Отправить свою визитку клиенту",
        subtitle: "Фирменные ссылки для Telegram, WhatsApp и MAX",
        body: `Здравствуйте! Направляю мою электронную визитку — там можно сразу рассчитать ипотеку (включая Семейную от 2% до 12%, IT-ипотеку, стандартную и рассрочку) и оставить параметры для подбора без комиссии (0 ₽):\n\n🌐 Сайт-визитка: ${cfg.cardUrl || "https://marina.nasheagenstvo.ru"}${cfg.telegramBotCardUrl ? "\n✈️ В Telegram: " + cfg.telegramBotCardUrl : ""}\n\nБуду рада помочь с покупкой в СПб, ЛО и любом городе России!\n${sig}`
      },
      {
        id: "gentle_followup",
        category: "Скрипты",
        title: "Мягкое напоминание клиенту",
        subtitle: "Возврат к диалогу без навязчивости",
        body: `Здравствуйте! Хотела уточнить, актуален ли сейчас вопрос с покупкой квартиры?\n\nУ застройщиков сейчас вышли свежие субсидированные ставки (в том числе по семейной ипотеке) и удобные рассрочки — могу за 10 минут обновить для вас расчёт и зафиксировать выгодные условия без комиссии (0 ₽).\n\nПодскажите, удобно будет созвониться или списаться сегодня–завтра?\n\nС уважением, ${sig}`
      },
      {
        id: "guide_tax_deduction_2026",
        category: "Памятки",
        title: "Памятка: налоговый вычет до 650 000 ₽ и маткапитал",
        subtitle: "Правила возврата НДФЛ и выделения долей",
        body: `Здравствуйте! Сохраните полезную памятку, как вернуть налоги после покупки квартиры:\n\n💰 Налоговый вычет (возврат 13% НДФЛ):\n• За покупку квартиры: до 260 000 ₽ на одного человека (с лимита 2 млн ₽). Если квартира куплена в браке — вернуть могут оба супруга (до 520 000 ₽ на семью!).\n• По процентам ипотеки: до 390 000 ₽ на одного человека (с лимита 3 млн ₽) — итого до 650 000 ₽ на каждого супруга!\n• Важно: вычет считается только с личных и ипотечных средств (сумма маткапитала в базу вычета не входит).\n\n👨‍👩‍👧 Материнский капитал и доли:\n• Выделить доли супругу и детям в ипотечной квартире теперь можно БЕЗ согласия банка-залогодержателя.\n• Семьи с 2+ детьми также могут проверить право на ежегодную семейную налоговую выплату (кешбэк НДФЛ).\n\nЕсли понадобятся контакты проверенного специалиста по 3-НДФЛ — всегда на связи!\n${sig}`
      },
      {
        id: "guide_apartment_acceptance",
        category: "Памятки",
        title: "Чек-лист приёмки квартиры от застройщика",
        subtitle: "Памятка клиенту перед получением ключей",
        body: `Здравствуйте! Поздравляю с приближением ключей! Направляю короткий чек-лист, что обязательно проверить на приёмке квартиры:\n\n🔑 1. Документы и счётчики:\n• Сверьте фактическую площадь по обмеру БТИ с ДДУ.\n• Сфотографируйте номера и показания счётчиков воды, электричества и тепла.\n\n🪟 2. Окна, двери и вентиляция:\n• Откройте/закройте все створки — не должно быть перекосов, царапин и продувания.\n• Проверьте тягу вентиляции на кухне и в санузле.\n\n⚡ 3. Электрика, сантехника и стены:\n• Проверьте розетки (зарядкой от телефона) и автоматы в щитке.\n• Осмотрите стояки, радиаторы и трубы на предмет подтёков.\n• Проверьте ровность стен, пола и качество отделки.\n\n⚠️ Все замечания фиксируйте в дефектной ведомости до подписания акта — застройщик обязан устранить их бесплатно.\n\nЕсли нужна помощь или контакты приёмщика — напишите мне!\n${sig}`
      }
    ];
  }

  function personalizeMessage(body, clientName) {
    const first = String(clientName || "").trim().split(/\s+/)[0] || "";
    if (!first || first.toLowerCase() === "новый") return body;
    return body.startsWith("Здравствуйте!")
      ? body.replace("Здравствуйте!", `Здравствуйте, ${first}!`)
      : body;
  }

  function buildClientDealStatusMessage(cfg, client) {
    const done = (client.completedDealSteps || []).filter((s) => DEAL_CHECKLIST_STEPS.includes(s)).length;
    const lines = [
      `📋 Статус вашей сделки — ${cfg.agencyName}`,
      `Клиент: ${client.name}`
    ];
    if (client.isFixedWithDeveloper) {
      const exp = client.fixationExpiresDate ? ` (до ${client.fixationExpiresDate})` : "";
      lines.push(`✅ Фиксация у застройщика активна${exp} — цена застройщика и партнёрские скидки закреплены за вами.`);
    }
    lines.push("");
    lines.push(`Пройдено этапов: ${done} из ${DEAL_CHECKLIST_STEPS.length}`);
    DEAL_CHECKLIST_STEPS.forEach((step, idx) => {
      const mark = (client.completedDealSteps || []).includes(step) ? "✅" : "⬜";
      lines.push(`${mark} ${idx + 1}. ${step}`);
    });
    if (client.nextAction) {
      lines.push("");
      lines.push(`👉 Следующий шаг: ${client.nextAction}`);
    }
    lines.push("");
    lines.push("Если появятся вопросы — я всегда на связи!");
    lines.push(`📞 ${cfg.agentName} • ${cfg.agencyName}: ${cfg.phone}`);
    if (cfg.telegram) lines.push(`✈️ Telegram: ${cfg.telegram}`);
    return lines.join("\n");
  }

  return {
    DEAL_CHECKLIST_STEPS,
    CLIENT_STAGES,
    CLIENT_PRIORITIES,
    MORTGAGE_PROGRAMS,
    LIMITS,
    formatRub,
    formatMln,
    formatDateRu,
    formatDateTimeRu,
    calculateFixationExpiryDate,
    daysUntilFixationExpiry,
    isWebCardLeadText,
    parseLeadFromText,
    calculateMortgage,
    buildDefaultTemplates,
    personalizeMessage,
    buildClientDealStatusMessage
  };
})();
