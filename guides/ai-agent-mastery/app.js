(() => {
  const acts = window.GUIDE_ACTS || [];
  const brainFiles = window.BRAIN_FILES || [];
  const eightSteps = window.EIGHT_STEPS || [];
  const quizQuestions = window.QUIZ_QUESTIONS || [];

  const state = {
    actIndex: 0,
    visited: new Set([0]),
    promptIndex: 0,
    autoTour: false,
    autoTimer: null,
    // Act-specific interactive states
    introMode: "pro", // "normal" | "pro"
    act0Mode: "local", // "local" | "cloud"
    act1Mode: "brief", // "vague" | "brief"
    act2View: "cabinet", // "cabinet" | "rot"
    activeBrainIdx: 0,
    rotStep: 0, // 0..3
    act3Step: 2, // 0..2
    evalRound: 1, // 1..5
    act5View: "taste", // "taste" | "agency"
    act6View: "parallel", // "parallel" | "bottleneck"
    act7Time: "0730", // "0730" | "1400" | "2300" | "0800"
    checkedSteps: new Set(),
    quizAnswers: {},
  };

  const prefersReducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // DOM refs
  const railEl = document.getElementById("chapter-rail");
  const progressFill = document.getElementById("progress-fill");
  const badgeEl = document.getElementById("act-badge");
  const titleEl = document.getElementById("act-title");
  const subtitleEl = document.getElementById("act-subtitle");
  const analogyEl = document.getElementById("act-analogy");
  const pointsEl = document.getElementById("key-points");
  const extraEl = document.getElementById("extra-interactive");
  const promptTabsEl = document.getElementById("prompt-tabs");
  const promptCodeEl = document.getElementById("prompt-code");
  const copyBtn = document.getElementById("copy-prompt-btn");
  const copyLabel = document.getElementById("copy-prompt-label");
  const svgStage = document.getElementById("svg-stage");
  const controlsEl = document.getElementById("theater-controls");
  const modeLabelEl = document.getElementById("theater-mode-label");
  const captionEl = document.getElementById("theater-caption");
  const prevBtn = document.getElementById("prev-btn");
  const nextBtn = document.getElementById("next-btn");
  const autoTourBtn = document.getElementById("auto-tour-btn");
  const autoTourLabel = document.getElementById("auto-tour-label");
  const toastEl = document.getElementById("toast");
  const toastTextEl = document.getElementById("toast-text");

  let toastTimeout = null;
  function showToast(msg) {
    toastTextEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  function copyText(text, label = "已复制到剪贴板") {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(label),
        () => fallbackCopy(text, label)
      );
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(label);
    } catch {
      showToast("复制失败，请手动选中代码");
    }
    document.body.removeChild(ta);
  }

  function animateStageIn() {
    if (prefersReducedMotion || typeof window.gsap === "undefined") return;
    const items = svgStage.querySelectorAll(".anim-pop");
    if (items.length) {
      window.gsap.fromTo(
        items,
        { opacity: 0, y: 12, scale: 0.96 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.48,
          stagger: 0.06,
          ease: "power2.out",
          transformOrigin: "center center",
        }
      );
    }
  }

  // Build Chapter Rail
  function renderRail() {
    railEl.innerHTML = "";
    acts.forEach((act, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "chapter-pill";
      if (idx === state.actIndex) btn.classList.add("active");
      else if (state.visited.has(idx)) btn.classList.add("visited");
      btn.textContent = act.pill;
      btn.addEventListener("click", () => goToAct(idx));
      railEl.appendChild(btn);
    });
    const activeBtn = railEl.querySelector(".chapter-pill.active");
    if (activeBtn && activeBtn.scrollIntoView) {
      activeBtn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
    const pct = ((state.actIndex + 1) / acts.length) * 100;
    progressFill.style.width = `${pct}%`;
  }

  function goToAct(idx) {
    if (idx < 0 || idx >= acts.length) return;
    state.actIndex = idx;
    state.visited.add(idx);
    state.promptIndex = 0;
    renderAll();
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }

  // Render Right Story Panel
  function renderRightPanel(act) {
    badgeEl.textContent = act.badge;
    titleEl.textContent = act.title;
    subtitleEl.textContent = act.subtitle;
    analogyEl.textContent = act.analogy;

    pointsEl.innerHTML = act.points
      .map(
        (p, i) => `
        <div class="point-item">
          <div class="point-num">${i + 1}</div>
          <div class="point-body">
            <h4>${p.title}</h4>
            <p>${p.desc}</p>
          </div>
        </div>`
      )
      .join("");

    // Prompts
    const prompts = act.prompts || [];
    promptTabsEl.innerHTML = prompts
      .map(
        (p, i) =>
          `<button type="button" class="prompt-tab ${i === state.promptIndex ? "active" : ""}" data-pidx="${i}">${p.label}</button>`
      )
      .join("");
    promptTabsEl.querySelectorAll(".prompt-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.promptIndex = Number(btn.dataset.pidx);
        renderRightPanel(act);
      });
    });

    const curPrompt = prompts[state.promptIndex] || { code: "" };
    promptCodeEl.textContent = curPrompt.code;

    // Extra Interactive Sandbox per Act
    renderExtraInteractive(act.id);

    prevBtn.disabled = state.actIndex === 0;
    nextBtn.disabled = state.actIndex === acts.length - 1;
    nextBtn.innerHTML =
      state.actIndex === acts.length - 1
        ? `已到最后一幕`
        : `下一幕 <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>`;
  }

  function renderExtraInteractive(actId) {
    if (actId === "act2") {
      const f = brainFiles[state.activeBrainIdx];
      extraEl.innerHTML = `
        <div class="sandbox-box">
          <div class="sandbox-head">
            <span class="sandbox-title">点击打开 brain/ 档案抽屉</span>
            <span style="font-size:12px;color:var(--text-muted)">建议每个文件 ≤ 1 页</span>
          </div>
          <div class="file-grid">
            ${brainFiles
              .map(
                (item, i) => `
              <button type="button" class="file-btn ${i === state.activeBrainIdx ? "active" : ""}" data-bidx="${i}">
                <code>${item.name}</code>
                <span style="font-size:11.5px;color:var(--text-muted)">${item.role}</span>
              </button>`
              )
              .join("")}
          </div>
          <div class="file-detail">
            <strong>${f.name}（${f.role}）：</strong>${f.desc}
          </div>
        </div>
      `;
      extraEl.querySelectorAll(".file-btn").forEach((b) => {
        b.addEventListener("click", () => {
          state.activeBrainIdx = Number(b.dataset.bidx);
          state.act2View = "cabinet";
          renderRightPanel(acts[state.actIndex]);
          renderTheater(acts[state.actIndex]);
        });
      });
      return;
    }

    if (actId === "act8") {
      const doneCount = state.checkedSteps.size;
      extraEl.innerHTML = `
        <div class="sandbox-box">
          <div class="sandbox-head">
            <span class="sandbox-title">8 步实战落地打卡清单</span>
            <span style="font-size:12px;color:var(--sage)">已完成 ${doneCount} / ${eightSteps.length}</span>
          </div>
          <div class="checklist-wrap">
            ${eightSteps
              .map((step, i) => {
                const isDone = state.checkedSteps.has(i);
                return `
                  <div class="check-row ${isDone ? "done" : ""}" role="checkbox" aria-checked="${isDone}" tabindex="0" data-sidx="${i}">
                    <div class="check-box">${
                      isDone
                        ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>'
                        : ""
                    }</div>
                    <span style="font-size:12.5px;color:var(--text-primary)">${i + 1}. ${step}</span>
                  </div>`;
              })
              .join("")}
          </div>
        </div>

        <div class="sandbox-box" style="margin-top:12px">
          <div class="sandbox-head">
            <span class="sandbox-title">零基础 3 题通关小自测</span>
          </div>
          ${quizQuestions
            .map((item, qIdx) => {
              const picked = state.quizAnswers[qIdx];
              const answered = picked !== undefined;
              return `
                <div style="margin-bottom:12px">
                  <div style="font-size:13px;font-weight:600;color:var(--text-primary)">${item.q}</div>
                  ${item.options
                    .map((opt, oIdx) => {
                      let cls = "quiz-option";
                      if (answered) {
                        if (oIdx === item.answer) cls += " correct";
                        else if (oIdx === picked) cls += " wrong";
                      }
                      return `<button type="button" class="${cls}" data-qidx="${qIdx}" data-oidx="${oIdx}">${opt}</button>`;
                    })
                    .join("")}
                  ${
                    answered
                      ? `<div style="margin-top:6px;font-size:12px;color:${
                          picked === item.answer ? "var(--sage)" : "var(--amber-soft)"
                        }">${picked === item.answer ? "回答正确！" : "提示："}${item.explain}</div>`
                      : ""
                  }
                </div>`;
            })
            .join("")}
        </div>
      `;

      extraEl.querySelectorAll(".check-row").forEach((row) => {
        const toggle = () => {
          const i = Number(row.dataset.sidx);
          if (state.checkedSteps.has(i)) state.checkedSteps.delete(i);
          else state.checkedSteps.add(i);
          renderExtraInteractive("act8");
          renderTheater(acts[state.actIndex]);
        };
        row.addEventListener("click", toggle);
        row.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        });
      });

      extraEl.querySelectorAll(".quiz-option").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.quizAnswers[Number(btn.dataset.qidx)] = Number(btn.dataset.oidx);
          renderExtraInteractive("act8");
        });
      });
      return;
    }

    extraEl.innerHTML = "";
  }

  // Reusable Character & Card SVG Helpers
  function internSvg(x, y, mood = "happy", label = "实习生 AI") {
    const face =
      mood === "confused"
        ? `<circle cx="-8" cy="-4" r="2.2" fill="#0f111a"/><circle cx="8" cy="-4" r="2.2" fill="#0f111a"/><path d="M-7 6 Q0 2 7 6" stroke="#0f111a" stroke-width="2" fill="none" stroke-linecap="round"/>`
        : mood === "alert"
          ? `<circle cx="-8" cy="-4" r="2.2" fill="#0f111a"/><circle cx="8" cy="-4" r="2.2" fill="#0f111a"/><line x1="-6" y1="6" x2="6" y2="6" stroke="#0f111a" stroke-width="2.2" stroke-linecap="round"/>`
          : `<circle cx="-8" cy="-4" r="2.2" fill="#0f111a"/><circle cx="8" cy="-4" r="2.2" fill="#0f111a"/><path d="M-7 4 Q0 10 7 4" stroke="#0f111a" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
    const badgeColor = mood === "confused" ? "#fb7185" : mood === "alert" ? "#fbbf24" : "#34d399";
    return `
      <g transform="translate(${x}, ${y})">
        <rect x="-32" y="-32" width="64" height="58" rx="18" fill="#fef3c7" stroke="${badgeColor}" stroke-width="3"/>
        <line x1="0" y1="-32" x2="0" y2="-44" stroke="${badgeColor}" stroke-width="2.5"/>
        <circle cx="0" cy="-48" r="5" fill="${badgeColor}"/>
        ${face}
        <rect x="-38" y="34" width="76" height="22" rx="11" fill="#1f2436" stroke="${badgeColor}" stroke-width="1.2"/>
        <text x="0" y="49" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="700">${label}</text>
      </g>
    `;
  }

  // Render Left Animated SVG Theater
  function renderTheater(act) {
    controlsEl.innerHTML = "";
    let svgHtml = "";
    let caption = "";
    let modeTitle = "动态图解舞台";

    if (act.id === "intro") {
      modeTitle = "全篇结构总览 · 点击任意外围模块可跳转";
      controlsEl.innerHTML = `
        <button type="button" class="seg-btn danger ${state.introMode === "normal" ? "active" : ""}" id="btn-intro-normal">普通人：单聊孤岛</button>
        <button type="button" class="seg-btn success ${state.introMode === "pro" ? "active" : ""}" id="btn-intro-pro">高手：7 层外骨骼</button>
      `;
      if (state.introMode === "normal") {
        caption = `<strong>普通人用法：</strong>每次打开聊天窗就像找陌生人碰运气，输入 1 行字拿走答案就关窗，AI 永远停留在 10% 实力。`;
        svgHtml = `
          <svg viewBox="0 0 760 430" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <radialGradient id="g-dim" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#fb7185" stop-opacity="0.18"/>
                <stop offset="100%" stop-color="#0f111a" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <circle cx="380" cy="210" r="175" fill="url(#g-dim)"/>
            <rect x="210" y="130" width="340" height="165" rx="20" fill="#1a1f2e" stroke="#475569" stroke-width="2" class="anim-pop"/>
            <text x="380" y="168" text-anchor="middle" fill="#94a3b8" font-size="14" font-weight="700">孤立的单次聊天窗口</text>
            <rect x="240" y="186" width="280" height="36" rx="10" fill="#0b0d14" stroke="#334155"/>
            <text x="256" y="209" fill="#cbd5e1" font-size="13">“帮我写一篇总结…”（无记忆/无标准）</text>
            <text x="380" y="264" text-anchor="middle" fill="#fb7185" font-size="13" font-weight="600">关掉窗口后一切清零 · 明天重新解释一遍</text>
            ${internSvg(380, 74, "confused", "失忆的 AI")}
            <g class="anim-pop" opacity="0.55">
              <circle cx="115" cy="120" r="34" fill="#171b28" stroke="#334155" stroke-dasharray="4 4"/>
              <text x="115" y="125" text-anchor="middle" fill="#64748b" font-size="12">无记忆</text>
              <circle cx="645" cy="120" r="34" fill="#171b28" stroke="#334155" stroke-dasharray="4 4"/>
              <text x="645" y="125" text-anchor="middle" fill="#64748b" font-size="12">无技能</text>
              <circle cx="115" cy="320" r="34" fill="#171b28" stroke="#334155" stroke-dasharray="4 4"/>
              <text x="115" y="325" text-anchor="middle" fill="#64748b" font-size="12">无评测</text>
              <circle cx="645" cy="320" r="34" fill="#171b28" stroke="#334155" stroke-dasharray="4 4"/>
              <text x="645" y="325" text-anchor="middle" fill="#64748b" font-size="12">无自动</text>
            </g>
          </svg>
        `;
      } else {
        const nodes = [
          { x: 130, y: 110, label: "1. 任务简报", sub: "5要素+反问", color: "#fbbf24", act: 2 },
          { x: 110, y: 230, label: "2. 长期记忆", sub: "brain/ 文件夹", color: "#38bdf8", act: 3 },
          { x: 170, y: 345, label: "3. 技能 SOP", sub: "SKILL.md", color: "#34d399", act: 4 },
          { x: 380, y: 368, label: "4. 评测自进化", sub: "Eval PASS/FAIL", color: "#fb7185", act: 5 },
          { x: 590, y: 345, label: "5. 品味与行动", sub: "taste.md", color: "#c084fc", act: 6 },
          { x: 650, y: 230, label: "6. 多体并行", sub: "Worktree 分身", color: "#fb923c", act: 7 },
          { x: 630, y: 110, label: "7. 工具与做梦", sub: "MCP + 定时", color: "#a5b4fc", act: 8 },
        ];
        caption = `<strong>高手配置图（点击任意彩色模块可直接跳到那一幕）：</strong>中心是同一个大模型，外围 7 大模块构成你的 AI 实力护城河！`;
        svgHtml = `
          <svg viewBox="0 0 760 430" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <radialGradient id="g-core" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.34"/>
                <stop offset="65%" stop-color="#a5b4fc" stop-opacity="0.1"/>
                <stop offset="100%" stop-color="#0f111a" stop-opacity="0"/>
              </radialGradient>
            </defs>
            <circle cx="380" cy="185" r="155" fill="url(#g-core)" class="svg-glow"/>
            ${nodes
              .map(
                (n) =>
                  `<line x1="380" y1="185" x2="${n.x}" y2="${n.y}" stroke="${n.color}" stroke-width="2" stroke-opacity="0.7" class="svg-flow"/>`
              )
              .join("")}
            <g class="svg-float">
              <circle cx="380" cy="185" r="68" fill="#1e2232" stroke="#fbbf24" stroke-width="3"/>
              <text x="380" y="177" text-anchor="middle" fill="#fbbf24" font-size="14" font-weight="800">中心 AI 模型</text>
              <text x="380" y="198" text-anchor="middle" fill="#cbd5e1" font-size="11.5">Claude / Grok / Gemini</text>
              <text x="380" y="216" text-anchor="middle" fill="#94a3b8" font-size="10.5">（大家用的都一样）</text>
            </g>
            ${nodes
              .map(
                (n) => `
              <g class="anim-pop svg-clickable intro-node" data-go="${n.act}">
                <rect x="${n.x - 68}" y="${n.y - 28}" width="136" height="56" rx="14" fill="#171b28" stroke="${n.color}" stroke-width="2"/>
                <text x="${n.x}" y="${n.y - 4}" text-anchor="middle" fill="#f8fafc" font-size="12.5" font-weight="700">${n.label}</text>
                <text x="${n.x}" y="${n.y + 15}" text-anchor="middle" fill="${n.color}" font-size="11">${n.sub}</text>
              </g>`
              )
              .join("")}
          </svg>
        `;
      }
    } else if (act.id === "act0") {
      modeTitle = "选工位：本地文件夹派 vs 云端 Bot 派";
      controlsEl.innerHTML = `
        <button type="button" class="seg-btn ${state.act0Mode === "local" ? "active" : ""}" id="btn-a0-local">工位 A：本地文件夹</button>
        <button type="button" class="seg-btn ${state.act0Mode === "cloud" ? "active" : ""}" id="btn-a0-cloud">工位 B：云端 24h Bot</button>
      `;
      if (state.act0Mode === "local") {
        caption = `<strong>本地文件夹派（Claude Code / Codex / OpenClaw）：</strong>所有档案都放在你自己的电脑文件夹里，能用 Git 留历史，随时切换更强的新模型。`;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <rect x="70" y="65" width="620" height="295" rx="22" fill="#171b28" stroke="#38bdf8" stroke-width="2" class="anim-pop"/>
            <text x="105" y="105" fill="#38bdf8" font-size="15" font-weight="800">我的电脑本地项目目录（完全透明可控）</text>
            <g class="anim-pop">
              <rect x="105" y="130" width="175" height="90" rx="14" fill="#1f2436" stroke="#fbbf24" stroke-width="1.8"/>
              <text x="192" y="164" text-anchor="middle" fill="#fbbf24" font-size="14" font-weight="700">brain/ 记忆柜</text>
              <text x="192" y="188" text-anchor="middle" fill="#cbd5e1" font-size="11.5">AGENTS.md · me.md</text>
              <text x="192" y="205" text-anchor="middle" fill="#94a3b8" font-size="11">纯文本 · 随时可改</text>
            </g>
            <g class="anim-pop">
              <rect x="305" y="130" width="175" height="90" rx="14" fill="#1f2436" stroke="#34d399" stroke-width="1.8"/>
              <text x="392" y="164" text-anchor="middle" fill="#34d399" font-size="14" font-weight="700">skills/ 技能库</text>
              <text x="392" y="188" text-anchor="middle" fill="#cbd5e1" font-size="11.5">SKILL.md 说明书</text>
              <text x="392" y="205" text-anchor="middle" fill="#94a3b8" font-size="11">含好作品范例</text>
            </g>
            <g class="anim-pop">
              <rect x="505" y="130" width="150" height="90" rx="14" fill="#1f2436" stroke="#a5b4fc" stroke-width="1.8"/>
              <text x="580" y="164" text-anchor="middle" fill="#a5b4fc" font-size="14" font-weight="700">Git 时光机</text>
              <text x="580" y="188" text-anchor="middle" fill="#cbd5e1" font-size="11.5">每次改动有记录</text>
              <text x="580" y="205" text-anchor="middle" fill="#94a3b8" font-size="11">改坏随时回滚</text>
            </g>
            <line x1="192" y1="225" x2="380" y2="275" stroke="#fbbf24" stroke-width="2" class="svg-flow"/>
            <line x1="392" y1="225" x2="380" y2="275" stroke="#34d399" stroke-width="2" class="svg-flow"/>
            <line x1="580" y1="225" x2="380" y2="275" stroke="#a5b4fc" stroke-width="2" class="svg-flow"/>
            <rect x="200" y="275" width="360" height="58" rx="14" fill="#0b0d14" stroke="#f59e0b" stroke-width="2"/>
            <text x="380" y="302" text-anchor="middle" fill="#f8fafc" font-size="13.5" font-weight="700">任何模型引擎（Claude / Codex / Gemini）随时接入</text>
            <text x="380" y="321" text-anchor="middle" fill="#fbbf24" font-size="11.5">就像给电脑插上 U 盘：工具换代，你的系统资产零损失！</text>
          </svg>
        `;
      } else {
        caption = `<strong>云端 Bot 派（Grok Bot 等）：</strong>0 代码门槛！合上电脑也照常运行，每个 Bot 有自己记忆，共享技能库，还能在群聊里互相交接！`;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <rect x="75" y="55" width="610" height="305" rx="26" fill="#171b28" stroke="#a5b4fc" stroke-width="2" class="anim-pop"/>
            <text x="380" y="94" text-anchor="middle" fill="#a5b4fc" font-size="15" font-weight="800">云端 24 小时群聊工作室（合上笔记本继续干活）</text>
            <g class="svg-float">
              <rect x="115" y="130" width="160" height="110" rx="16" fill="#1f2436" stroke="#fbbf24" stroke-width="2"/>
              <text x="195" y="160" text-anchor="middle" fill="#fbbf24" font-size="13.5" font-weight="700">分派主管 Bot</text>
              <text x="195" y="182" text-anchor="middle" fill="#cbd5e1" font-size="11.5">描述 = AGENTS 规则</text>
              <text x="195" y="202" text-anchor="middle" fill="#94a3b8" font-size="11">独立记忆 · 派发任务</text>
              <text x="195" y="222" text-anchor="middle" fill="#34d399" font-size="11">定时叫醒：Routine</text>
            </g>
            <line x1="278" y1="185" x2="365" y2="185" stroke="#fbbf24" stroke-width="2.5" class="svg-flow"/>
            <g class="svg-float">
              <rect x="368" y="130" width="140" height="110" rx="16" fill="#1f2436" stroke="#34d399" stroke-width="2"/>
              <text x="438" y="160" text-anchor="middle" fill="#34d399" font-size="13.5" font-weight="700">执行 Bot</text>
              <text x="438" y="182" text-anchor="middle" fill="#cbd5e1" font-size="11.5">在云端电脑干活</text>
              <text x="438" y="204" text-anchor="middle" fill="#94a3b8" font-size="11">共享全部 Skill</text>
            </g>
            <line x1="511" y1="185" x2="552" y2="185" stroke="#fb7185" stroke-width="2.5" class="svg-flow"/>
            <g class="svg-float">
              <rect x="554" y="130" width="105" height="110" rx="16" fill="#1f2436" stroke="#fb7185" stroke-width="2"/>
              <text x="606" y="160" text-anchor="middle" fill="#fb7185" font-size="13" font-weight="700">质检 Bot</text>
              <text x="606" y="184" text-anchor="middle" fill="#cbd5e1" font-size="11">专职挑刺</text>
              <text x="606" y="204" text-anchor="middle" fill="#94a3b8" font-size="10.5">对照标准</text>
            </g>
            <rect x="135" y="275" width="490" height="58" rx="14" fill="#0b0d14" stroke="#a5b4fc" stroke-width="1.5"/>
            <text x="380" y="301" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="600">重要提示：各 Bot 记忆独立，但技能（Skill）在全部 Bot 间共享</text>
            <text x="380" y="320" text-anchor="middle" fill="#fbbf24" font-size="11.5">记住把公司基础事实放进所有 Bot 都能读到的共享文件里！</text>
          </svg>
        `;
      }
    } else if (act.id === "act1") {
      modeTitle = "互动对比沙盒：1行糊弄指令 vs 5要素简报";
      controlsEl.innerHTML = `
        <button type="button" class="seg-btn danger ${state.act1Mode === "vague" ? "active" : ""}" id="btn-a1-vague">❌ 一行糊弄指令</button>
        <button type="button" class="seg-btn success ${state.act1Mode === "brief" ? "active" : ""}" id="btn-a1-brief">✅ 5 要素简报 + 5 问</button>
      `;
      if (state.act1Mode === "vague") {
        caption = `<strong>为什么 AI 总让你失望？</strong>你只甩给新员工一句话「写11月投资人更新」，他毫无背景只能硬编空话和假数字！`;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <rect x="45" y="75" width="210" height="90" rx="16" fill="#1f2436" stroke="#fb7185" stroke-width="2" class="anim-pop"/>
            <text x="150" y="106" text-anchor="middle" fill="#fb7185" font-size="13" font-weight="700">你的 1 行输入</text>
            <text x="150" y="132" text-anchor="middle" fill="#f8fafc" font-size="13">“帮我写11月投资人更新”</text>
            <line x1="258" y1="120" x2="335" y2="120" stroke="#fb7185" stroke-width="2.5" class="svg-flow"/>
            ${internSvg(380, 120, "confused", "被迫瞎猜")}
            <text x="435" y="92" fill="#fb7185" font-size="22" font-weight="800" class="svg-float">? ? ?</text>
            <line x1="425" y1="120" x2="495" y2="120" stroke="#fb7185" stroke-width="2.5" class="svg-flow"/>
            <rect x="500" y="58" width="225" height="285" rx="18" fill="#171b28" stroke="#fb7185" stroke-width="2" class="anim-pop"/>
            <text x="612" y="90" text-anchor="middle" fill="#fb7185" font-size="13.5" font-weight="700">翻车产出（全靠自己改）</text>
            <rect x="520" y="110" width="185" height="60" rx="10" fill="#2a1520" stroke="#fb7185" stroke-opacity="0.5"/>
            <text x="532" y="132" fill="#fda4af" font-size="11.5">“这是一个令人兴奋的月份！”</text>
            <text x="532" y="152" fill="#fb7185" font-size="11">踩坑：浮夸开头被老板讨厌</text>
            <rect x="520" y="185" width="185" height="60" rx="10" fill="#2a1520" stroke="#fb7185" stroke-opacity="0.5"/>
            <text x="532" y="207" fill="#fda4af" font-size="11.5">“业务实现了惊人飞跃增长”</text>
            <text x="532" y="227" fill="#fb7185" font-size="11">踩坑：没读 CSV · 瞎编数字</text>
            <rect x="520" y="260" width="185" height="58" rx="10" fill="#2a1520" stroke="#fb7185" stroke-opacity="0.5"/>
            <text x="532" y="282" fill="#fda4af" font-size="11.5">写了 900 字没人看得完</text>
            <text x="532" y="302" fill="#fb7185" font-size="11">踩坑：没写长度与格式标准</text>
          </svg>
        `;
      } else {
        caption = `<strong>黄金公式生效：</strong>5 个模块封堵全部盲区，最后一句「开始前最多问我 5 个问题」让实习生在动笔前就把漏洞揪出来！`;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <g class="anim-pop">
              <rect x="32" y="36" width="235" height="44" rx="10" fill="#1f2436" stroke="#fbbf24"/>
              <text x="46" y="63" fill="#fbbf24" font-size="12.5" font-weight="700">1. 目标 Goal：</text>
              <text x="128" y="63" fill="#f8fafc" font-size="12">争取2位投资人过桥轮</text>
            </g>
            <g class="anim-pop">
              <rect x="32" y="88" width="235" height="44" rx="10" fill="#1f2436" stroke="#38bdf8"/>
              <text x="46" y="115" fill="#38bdf8" font-size="12.5" font-weight="700">2. 背景 Context：</text>
              <text x="148" y="115" fill="#f8fafc" font-size="12">读 fundraise.md + CSV</text>
            </g>
            <g class="anim-pop">
              <rect x="32" y="140" width="235" height="44" rx="10" fill="#1f2436" stroke="#34d399"/>
              <text x="46" y="167" fill="#34d399" font-size="12.5" font-weight="700">3. 标准 Done：</text>
              <text x="136" y="167" fill="#f8fafc" font-size="12">≤300词·数据+2进展+1请求</text>
            </g>
            <g class="anim-pop">
              <rect x="32" y="192" width="235" height="44" rx="10" fill="#1f2436" stroke="#fb7185"/>
              <text x="46" y="219" fill="#fb7185" font-size="12.5" font-weight="700">4. 避免 Avoid：</text>
              <text x="138" y="219" fill="#f8fafc" font-size="12">浮夸形容词·CSV外数字</text>
            </g>
            <g class="anim-pop">
              <rect x="32" y="244" width="235" height="44" rx="10" fill="#1f2436" stroke="#a5b4fc"/>
              <text x="46" y="271" fill="#a5b4fc" font-size="12.5" font-weight="700">5. 自检 Check：</text>
              <text x="138" y="271" fill="#f8fafc" font-size="12">核对CSV+挑剔投资人审视</text>
            </g>
            <g class="anim-pop svg-float">
              <rect x="32" y="302" width="235" height="58" rx="12" fill="rgba(245,158,11,0.18)" stroke="#f59e0b" stroke-width="2"/>
              <text x="150" y="326" text-anchor="middle" fill="#fbbf24" font-size="12.5" font-weight="800">终极杀手锏（最管用！）</text>
              <text x="150" y="346" text-anchor="middle" fill="#f8fafc" font-size="11.5">“开始前，最多问我五个问题”</text>
            </g>
            <line x1="272" y1="190" x2="345" y2="190" stroke="#fbbf24" stroke-width="2.5" class="svg-flow"/>
            ${internSvg(390, 170, "happy", "先提问再干活")}
            <rect x="315" y="242" width="150" height="66" rx="12" fill="#171b28" stroke="#fbbf24" class="anim-pop"/>
            <text x="390" y="266" text-anchor="middle" fill="#fbbf24" font-size="11.5" font-weight="700">举手反问中：</text>
            <text x="390" y="284" text-anchor="middle" fill="#cbd5e1" font-size="11">“那项20万合作写不写？”</text>
            <text x="390" y="300" text-anchor="middle" fill="#34d399" font-size="11">提前避坑零返工！</text>
            <line x1="435" y1="170" x2="508" y2="170" stroke="#34d399" stroke-width="2.5" class="svg-flow"/>
            <rect x="512" y="65" width="215" height="275" rx="18" fill="#171b28" stroke="#34d399" stroke-width="2" class="anim-pop"/>
            <text x="620" y="98" text-anchor="middle" fill="#34d399" font-size="13.5" font-weight="800">一击即中的高质量更新</text>
            <rect x="530" y="118" width="180" height="58" rx="10" fill="rgba(52,211,153,0.1)" stroke="#34d399" stroke-opacity="0.4"/>
            <text x="542" y="140" fill="#a7f3d0" font-size="11.5">100% 核对 november.csv</text>
            <text x="542" y="160" fill="#cbd5e1" font-size="11">数据严谨 · 无任何瞎编</text>
            <rect x="530" y="188" width="180" height="58" rx="10" fill="rgba(52,211,153,0.1)" stroke="#34d399" stroke-opacity="0.4"/>
            <text x="542" y="210" fill="#a7f3d0" font-size="11.5">268 词干脆利落</text>
            <text x="542" y="230" fill="#cbd5e1" font-size="11">两进展 + 一问题 + 一请求</text>
            <rect x="530" y="258" width="180" height="58" rx="10" fill="rgba(52,211,153,0.1)" stroke="#34d399" stroke-opacity="0.4"/>
            <text x="542" y="280" fill="#a7f3d0" font-size="11.5">附带异议预警提示</text>
            <text x="542" y="300" fill="#cbd5e1" font-size="11">直击投资人可能关心的问题</text>
          </svg>
        `;
      }
    } else if (act.id === "act2") {
      modeTitle = "档案柜图解 & 上下文腐烂模拟器";
      controlsEl.innerHTML = `
        <button type="button" class="seg-btn ${state.act2View === "cabinet" ? "active" : ""}" id="btn-a2-cab">📂 档案柜图解</button>
        <button type="button" class="seg-btn ${state.act2View === "rot" ? "active" : ""}" id="btn-a2-rot">🧪 上下文腐烂模拟器</button>
      `;
      if (state.act2View === "cabinet") {
        const curFile = brainFiles[state.activeBrainIdx];
        caption = `<strong>当前抽屉 [${curFile.name}]：</strong>${curFile.desc}`;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <rect x="50" y="40" width="330" height="330" rx="20" fill="#171b28" stroke="#fbbf24" stroke-width="2" class="anim-pop"/>
            <text x="215" y="74" text-anchor="middle" fill="#fbbf24" font-size="15" font-weight="800">brain/ 长期记忆档案柜</text>
            ${brainFiles
              .map((bf, idx) => {
                const y = 92 + idx * 33;
                const active = idx === state.activeBrainIdx;
                return `
                  <g class="svg-clickable brain-svg-item" data-bidx="${idx}">
                    <rect x="${active ? 82 : 70}" y="${y}" width="278" height="27" rx="7" fill="${active ? "rgba(245,158,11,0.22)" : "#1f2436"}" stroke="${active ? "#fbbf24" : "#334155"}"/>
                    <text x="${active ? 96 : 84}" y="${y + 18}" fill="${active ? "#fbbf24" : "#cbd5e1"}" font-size="11.5" font-weight="700">${bf.name}</text>
                    <text x="${active ? 344 : 334}" y="${y + 18}" text-anchor="end" fill="#94a3b8" font-size="10.5">${bf.role}</text>
                  </g>`;
              })
              .join("")}
            <line x1="382" y1="${106 + state.activeBrainIdx * 33}" x2="490" y2="180" stroke="#fbbf24" stroke-width="2.5" class="svg-flow"/>
            ${internSvg(555, 145, "happy", "过目不忘 AI")}
            <rect x="445" y="232" width="265" height="125" rx="16" fill="#1f2436" stroke="#38bdf8" stroke-width="1.8" class="anim-pop"/>
            <text x="577" y="262" text-anchor="middle" fill="#38bdf8" font-size="13.5" font-weight="700">正在读取：${curFile.name}</text>
            <text x="577" y="288" text-anchor="middle" fill="#f8fafc" font-size="12">核心守则：先读档案，不删除旧事实</text>
            <text x="577" y="312" text-anchor="middle" fill="#34d399" font-size="12">每次新增信息自动带上今天日期</text>
            <text x="577" y="336" text-anchor="middle" fill="#94a3b8" font-size="11">每个文件 ≤ 1 页 · 每周清理一次矛盾</text>
          </svg>
        `;
      } else {
        const rotLevels = [
          { pct: 96, color: "#34d399", label: "刚开新会话（脑子清醒）", msg: "只有目标和核心记忆，回答精准又干脆！", mood: "happy" },
          { pct: 68, color: "#fbbf24", label: "聊了 30 轮（开始堆积草稿）", msg: "塞进了几次工具报错和废弃方案，注意开始分散。", mood: "alert" },
          { pct: 28, color: "#fb7185", label: "上下文腐烂！（Context Rot）", msg: "旧指令与死胡同塞满桌面，开始重复自己、忘掉开头要求！", mood: "confused" },
          { pct: 98, color: "#34d399", label: "handoff.md + 新会话（满血复活）", msg: "1 页交接单带着决定和踩坑去新桌面，调研派 Subagent 出去查！", mood: "happy" },
        ];
        const r = rotLevels[state.rotStep];
        caption = `<strong>上下文腐烂实演：</strong>对话越久智商越低！点击上方按钮体验「塞入废话」与「写 handoff.md 换新会话」的瞬间提纯效果。`;
        controlsEl.innerHTML += `
          <button type="button" class="seg-btn danger" id="btn-rot-add">+ 塞入冗长历史</button>
          <button type="button" class="seg-btn success" id="btn-rot-clean">📄 handoff.md 开新窗</button>
        `;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <rect x="65" y="48" width="630" height="315" rx="22" fill="#171b28" stroke="${r.color}" stroke-width="2"/>
            <text x="380" y="88" text-anchor="middle" fill="${r.color}" font-size="16" font-weight="800">${r.label}</text>
            <rect x="115" y="114" width="530" height="22" rx="11" fill="#0b0d14" stroke="#334155"/>
            <rect x="115" y="114" width="${5.3 * r.pct}" height="22" rx="11" fill="${r.color}"/>
            <text x="380" y="158" text-anchor="middle" fill="#cbd5e1" font-size="12.5">AI 思考清晰度：${r.pct}%</text>
            ${internSvg(215, 232, r.mood, r.pct < 40 ? "快晕了" : "状态极佳")}
            <rect x="335" y="182" width="320" height="142" rx="16" fill="#1f2436" stroke="${r.color}" stroke-opacity="0.6"/>
            <text x="355" y="212" fill="#f8fafc" font-size="13" font-weight="700">桌面现状：</text>
            <text x="355" y="238" fill="#cbd5e1" font-size="12">${r.msg}</text>
            <text x="355" y="268" fill="#38bdf8" font-size="11.5">小技巧：查资料别在主窗口直接翻网页！</text>
            <text x="355" y="290" fill="#a5b4fc" font-size="11.5">派子智能体（Subagent）出去读，只带回 1 段摘要</text>
          </svg>
        `;
      }
    } else if (act.id === "act3") {
      modeTitle = "技能锻造流水线：点击切换 3 个诞生阶段";
      controlsEl.innerHTML = `
        <button type="button" class="seg-btn ${state.act3Step === 0 ? "active" : ""}" data-s3="0">1. 手把手做一遍</button>
        <button type="button" class="seg-btn ${state.act3Step === 1 ? "active" : ""}" data-s3="1">2. 把纠正写进规则</button>
        <button type="button" class="seg-btn ${state.act3Step === 2 ? "active" : ""}" data-s3="2">3. 空白窗口盲测验收</button>
      `;
      const stepCaptions = [
        `<strong>第 1 步（不要对着白纸硬写）：</strong>先和 AI 一起真正做一遍「周五发团队更新」，边做边挑错纠正。`,
        `<strong>第 2 步（把纠正炼成 SKILL.md）：</strong>不仅写「别估算数字」，还要写「因为大家会转发这封邮件」，再写清触发词 description！`,
        `<strong>第 3 步（终极验收）：</strong>开一个零历史记录的新聊天窗，只说「写本周更新」，不用补充任何背景就能做对才算通关！`
      ];
      caption = stepCaptions[state.act3Step];
      svgHtml = `
        <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
          <g opacity="${state.act3Step >= 0 ? 1 : 0.35}" class="anim-pop">
            <rect x="42" y="85" width="195" height="235" rx="18" fill="#171b28" stroke="${state.act3Step === 0 ? "#fbbf24" : "#334155"}" stroke-width="2"/>
            <text x="140" y="118" text-anchor="middle" fill="#fbbf24" font-size="13.5" font-weight="700">1. 实战纠错现场</text>
            <rect x="60" y="138" width="160" height="50" rx="10" fill="#2a1520" stroke="#fb7185"/>
            <text x="140" y="159" text-anchor="middle" fill="#fda4af" font-size="11">纠错1：口头谈妥≠已签约</text>
            <text x="140" y="177" text-anchor="middle" fill="#fb7185" font-size="10.5">只能统计已签合同</text>
            <rect x="60" y="202" width="160" height="50" rx="10" fill="#2a1520" stroke="#fb7185"/>
            <text x="140" y="223" text-anchor="middle" fill="#fda4af" font-size="11">纠错2：用成了上周 CSV</text>
            <text x="140" y="241" text-anchor="middle" fill="#fb7185" font-size="10.5">必先核对文件日期</text>
            <text x="140" y="288" text-anchor="middle" fill="#cbd5e1" font-size="11">附带 3 个你最满意的范例</text>
          </g>
          <line x1="242" y1="202" x2="286" y2="202" stroke="#fbbf24" stroke-width="2.5" class="svg-flow"/>
          <g opacity="${state.act3Step >= 1 ? 1 : 0.3}" class="anim-pop">
            <rect x="290" y="55" width="230" height="295" rx="18" fill="#171b28" stroke="${state.act3Step === 1 ? "#34d399" : "#38bdf8"}" stroke-width="2"/>
            <text x="405" y="88" text-anchor="middle" fill="#34d399" font-size="14" font-weight="800">2. skills/weekly/SKILL.md</text>
            <rect x="308" y="106" width="194" height="54" rx="10" fill="rgba(245,158,11,0.14)" stroke="#fbbf24"/>
            <text x="320" y="126" fill="#fbbf24" font-size="11.5" font-weight="700">description（触发钥匙）</text>
            <text x="320" y="145" fill="#f8fafc" font-size="11">当我要“每周更新/周五更新”时</text>
            <rect x="308" y="172" width="194" height="72" rx="10" fill="#1f2436" stroke="#38bdf8"/>
            <text x="320" y="194" fill="#38bdf8" font-size="11.5" font-weight="700">步骤 + 写清原因：</text>
            <text x="320" y="213" fill="#cbd5e1" font-size="11">“永远不要估算数字，</text>
            <text x="320" y="230" fill="#a7f3d0" font-size="11">因为大家会转发这封邮件”</text>
            <rect x="308" y="256" width="194" height="74" rx="10" fill="#1f2436" stroke="#34d399"/>
            <text x="320" y="278" fill="#34d399" font-size="11.5" font-weight="700">铁律边界：</text>
            <text x="320" y="297" fill="#cbd5e1" font-size="11">• 1 个技能只做 1 件事</text>
            <text x="320" y="314" fill="#cbd5e1" font-size="11">• 写明完成的样子何时停</text>
          </g>
          <line x1="524" y1="202" x2="564" y2="202" stroke="#34d399" stroke-width="2.5" class="svg-flow"/>
          <g opacity="${state.act3Step >= 2 ? 1 : 0.28}" class="anim-pop">
            <rect x="568" y="85" width="155" height="235" rx="18" fill="#171b28" stroke="${state.act3Step === 2 ? "#34d399" : "#334155"}" stroke-width="2"/>
            <text x="645" y="118" text-anchor="middle" fill="#34d399" font-size="13.5" font-weight="800">3. 空白窗盲测</text>
            ${internSvg(645, 195, "happy", "一次做对！")}
            <text x="645" y="276" text-anchor="middle" fill="#cbd5e1" font-size="11.5">零铺垫直接出成品</text>
            <text x="645" y="298" text-anchor="middle" fill="#fbbf24" font-size="11">跑5-6次后丝滑无比</text>
          </g>
        </svg>
      `;
    } else if (act.id === "act4") {
      modeTitle = "Karpathy 式夜间自动评测优化实验室";
      const rounds = [
        { r: 1, rate: 62, holdout: 60, status: "基线成绩", note: "查看 30 条记录找出 4 类高频翻车", color: "#94a3b8" },
        { r: 2, rate: 76, holdout: 74, status: "✅ 保留改动 (Commit)", note: "修改 1 条规则：先校验 CSV 日期", color: "#34d399" },
        { r: 3, rate: 70, holdout: 68, status: "❌ 分数下降 · 自动撤销", note: "尝试加复杂格式约束导致字数超标 → Rollback", color: "#fb7185" },
        { r: 4, rate: 89, holdout: 86, status: "✅ 保留改动 (Commit)", note: "补充「只统计已签约合同」原因说明", color: "#34d399" },
        { r: 5, rate: 96, holdout: 94, status: "🏆 达标 ≥95% 提前锁定", note: "5 道盲测隐藏题跑出 94%！确认非死记硬背", color: "#fbbf24" },
      ];
      const cur = rounds[state.evalRound - 1];
      controlsEl.innerHTML = `
        <button type="button" class="seg-btn success" id="btn-eval-next">▶ 运行下一轮迭代 (${state.evalRound}/5)</button>
        <button type="button" class="seg-btn" id="btn-eval-reset">重置实验</button>
      `;
      caption = `<strong>第 ${cur.r} 轮战报 [${cur.status}]：</strong>${cur.note}（每案跑 3 次防波动 + 记下费用耗时，绝不让 AI 偷改考卷！）`;
      svgHtml = `
        <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
          <!-- Locked Bank -->
          <rect x="35" y="42" width="185" height="150" rx="16" fill="#171b28" stroke="#fbbf24" stroke-width="2" class="anim-pop"/>
          <text x="127" y="74" text-anchor="middle" fill="#fbbf24" font-size="13" font-weight="800">锁死的考卷库</text>
          <text x="127" y="102" text-anchor="middle" fill="#f8fafc" font-size="12">20 个真实案例（≥1/3难题）</text>
          <text x="127" y="126" text-anchor="middle" fill="#38bdf8" font-size="12">+ 5 个保留隐藏考题</text>
          <text x="127" y="156" text-anchor="middle" fill="#fb7185" font-size="11">禁止修改考卷或评分器！</text>

          <line x1="224" y1="115" x2="270" y2="115" stroke="#fbbf24" stroke-width="2" class="svg-flow"/>

          <!-- Only editable file -->
          <rect x="275" y="42" width="195" height="150" rx="16" fill="#171b28" stroke="#34d399" stroke-width="2" class="anim-pop"/>
          <text x="372" y="74" text-anchor="middle" fill="#34d399" font-size="13" font-weight="800">唯一允许修改的文件</text>
          <text x="372" y="104" text-anchor="middle" fill="#f8fafc" font-size="12.5" font-weight="700">SKILL.md</text>
          <text x="372" y="130" text-anchor="middle" fill="#cbd5e1" font-size="11.5">每次只改 1 个小点</text>
          <text x="372" y="154" text-anchor="middle" fill="#a7f3d0" font-size="11.5">第 ${cur.r} 轮试验中…</text>

          <line x1="474" y1="115" x2="520" y2="115" stroke="#a5b4fc" stroke-width="2" class="svg-flow"/>

          <!-- Different Model Grader -->
          <rect x="524" y="42" width="200" height="150" rx="16" fill="#171b28" stroke="#a5b4fc" stroke-width="2" class="anim-pop"/>
          <text x="624" y="74" text-anchor="middle" fill="#a5b4fc" font-size="13" font-weight="800">另一家模型冷酷裁判</text>
          <text x="624" y="104" text-anchor="middle" fill="#f8fafc" font-size="12">只打 PASS / FAIL</text>
          <text x="624" y="128" text-anchor="middle" fill="#cbd5e1" font-size="11.5">不用模糊的 1-5 分制</text>
          <text x="624" y="154" text-anchor="middle" fill="#fb7185" font-size="11">“不确定就算失败！”</text>

          <!-- Pass Rate Chart -->
          <rect x="35" y="214" width="689" height="162" rx="18" fill="#171b28" stroke="#334155" stroke-width="1.5"/>
          <text x="58" y="244" fill="#f8fafc" font-size="13.5" font-weight="700">通过率进化曲线（升则保留 Commit，降则撤销 Rollback）</text>
          <text x="702" y="244" text-anchor="end" fill="${cur.color}" font-size="13" font-weight="800">当前：${cur.rate}%（盲测 ${cur.holdout}%）</text>

          ${rounds
            .slice(0, state.evalRound)
            .map((rd, idx) => {
              const bx = 72 + idx * 128;
              const bh = Math.round(rd.rate * 0.9);
              const by = 352 - bh;
              return `
                <g class="anim-pop">
                  <rect x="${bx}" y="${by}" width="64" height="${bh}" rx="8" fill="${rd.color}" fill-opacity="0.88"/>
                  <text x="${bx + 32}" y="${by - 6}" text-anchor="middle" fill="#f8fafc" font-size="11.5" font-weight="700">${rd.rate}%</text>
                  <text x="${bx + 32}" y="368" text-anchor="middle" fill="#94a3b8" font-size="11">第${rd.r}轮</text>
                </g>`;
            })
            .join("")}
        </svg>
      `;
    } else if (act.id === "act5") {
      modeTitle = "品味过滤宪法 & 主动行动力法则";
      controlsEl.innerHTML = `
        <button type="button" class="seg-btn ${state.act5View === "taste" ? "active" : ""}" id="btn-a5-taste">🎨 taste.md 品味编辑</button>
        <button type="button" class="seg-btn ${state.act5View === "agency" ? "active" : ""}" id="btn-a5-agency">🚦 自主权与 3 方案</button>
      `;
      if (state.act5View === "taste") {
        caption = `<strong>品味靠「否决」长大：</strong>让 AI 一次给 5 个版本，你挑 1 个并说明其余 4 个为何淘汰；再请一位只挑刺不改写的冷面编辑把关！`;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <rect x="42" y="55" width="175" height="295" rx="16" fill="#171b28" stroke="#94a3b8" class="anim-pop"/>
            <text x="130" y="86" text-anchor="middle" fill="#cbd5e1" font-size="13" font-weight="700">AI 生成 5 个版本</text>
            ${[1, 2, 3, 4, 5]
              .map((n, i) => {
                const y = 108 + i * 44;
                const win = n === 3;
                return `
                  <rect x="58" y="${y}" width="142" height="34" rx="8" fill="${win ? "rgba(52,211,153,0.16)" : "#1f2436"}" stroke="${win ? "#34d399" : "#334155"}"/>
                  <text x="129" y="${y + 21}" text-anchor="middle" fill="${win ? "#34d399" : "#94a3b8"}" font-size="11.5" font-weight="${win ? "700" : "500"}">版本 ${n}${win ? "（选中！）" : "（淘汰原因入库）"}</text>
                `;
              })
              .join("")}
            <line x1="222" y1="202" x2="275" y2="202" stroke="#c084fc" stroke-width="2.5" class="svg-flow"/>
            <rect x="280" y="55" width="215" height="295" rx="18" fill="#171b28" stroke="#c084fc" stroke-width="2" class="anim-pop"/>
            <text x="387" y="88" text-anchor="middle" fill="#c084fc" font-size="14" font-weight="800">taste.md 审美过滤</text>
            <text x="300" y="122" fill="#34d399" font-size="12" font-weight="700">✓ 5 个喜欢的作品 + 原因</text>
            <text x="300" y="152" fill="#fb7185" font-size="12" font-weight="700">✗ 5 个讨厌的作品 + 原因</text>
            <text x="300" y="184" fill="#fbbf24" font-size="12" font-weight="700">★ 永远要有 / 永远不要</text>
            <rect x="298" y="210" width="178" height="114" rx="12" fill="#0b0d14" stroke="#c084fc" stroke-opacity="0.5"/>
            <text x="387" y="240" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="700">最高准绳：</text>
            <text x="387" y="264" text-anchor="middle" fill="#cbd5e1" font-size="11.5">“我愿意在这上面署上我的名，</text>
            <text x="387" y="284" text-anchor="middle" fill="#cbd5e1" font-size="11.5">并把它发给一位我尊敬的人”</text>
            <line x1="500" y1="202" x2="545" y2="202" stroke="#fbbf24" stroke-width="2.5" class="svg-flow"/>
            <rect x="550" y="85" width="175" height="235" rx="18" fill="#171b28" stroke="#fbbf24" stroke-width="2" class="anim-pop"/>
            <text x="637" y="118" text-anchor="middle" fill="#fbbf24" font-size="13.5" font-weight="800">冷面编辑评审</text>
            <text x="637" y="150" text-anchor="middle" fill="#cbd5e1" font-size="11.5">只挑刺、绝不代写！</text>
            <rect x="572" y="172" width="130" height="32" rx="8" fill="rgba(52,211,153,0.16)" stroke="#34d399"/>
            <text x="637" y="192" text-anchor="middle" fill="#34d399" font-size="12" font-weight="700">可以发布</text>
            <rect x="572" y="214" width="130" height="32" rx="8" fill="rgba(245,158,11,0.16)" stroke="#fbbf24"/>
            <text x="637" y="234" text-anchor="middle" fill="#fbbf24" font-size="12" font-weight="700">需要修改（引原文）</text>
            <rect x="572" y="256" width="130" height="32" rx="8" fill="rgba(251,113,133,0.16)" stroke="#fb7185"/>
            <text x="637" y="276" text-anchor="middle" fill="#fb7185" font-size="12" font-weight="700">推倒重来</text>
          </svg>
        `;
      } else {
        caption = `<strong>主动行动力（Agency）：</strong>① 记录 40 件日常烦心事让 AI 逐个消灭；② 绝不接受第一个「不行」，先要 3 个替代方案；③ 写明自主权红绿灯！`;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <rect x="42" y="55" width="320" height="300" rx="18" fill="#171b28" stroke="#fbbf24" stroke-width="2" class="anim-pop"/>
            <text x="202" y="90" text-anchor="middle" fill="#fbbf24" font-size="14" font-weight="800">不接受第一个「不行」</text>
            <rect x="70" y="112" width="264" height="44" rx="10" fill="#2a1520" stroke="#fb7185"/>
            <text x="202" y="139" text-anchor="middle" fill="#fda4af" font-size="12">AI 摊手：“这个接口没开放，做不到”</text>
            <line x1="202" y1="160" x2="202" y2="192" stroke="#fbbf24" stroke-width="2" class="svg-flow"/>
            <rect x="70" y="196" width="264" height="135" rx="12" fill="#1f2436" stroke="#34d399"/>
            <text x="202" y="222" text-anchor="middle" fill="#34d399" font-size="12.5" font-weight="700">追问：“给我另外三种实现办法！”</text>
            <text x="90" y="250" fill="#cbd5e1" font-size="11.5">• 方案 A：导出 CSV 用本地脚本自动算</text>
            <text x="90" y="274" fill="#cbd5e1" font-size="11.5">• 方案 B：用浏览器自动化读页面</text>
            <text x="90" y="298" fill="#cbd5e1" font-size="11.5">• 方案 C：从烦心事清单拆成定时任务</text>

            <rect x="398" y="55" width="320" height="300" rx="18" fill="#171b28" stroke="#38bdf8" stroke-width="2" class="anim-pop"/>
            <text x="558" y="90" text-anchor="middle" fill="#38bdf8" font-size="14" font-weight="800">AGENTS.md 自主权红绿灯</text>
            <rect x="424" y="114" width="268" height="92" rx="12" fill="rgba(52,211,153,0.12)" stroke="#34d399"/>
            <text x="444" y="140" fill="#34d399" font-size="13" font-weight="800">🟢 绿灯：不用问，直接干！</text>
            <text x="444" y="164" fill="#cbd5e1" font-size="11.5">整理本地笔记、写草稿、跑测试、</text>
            <text x="444" y="184" fill="#cbd5e1" font-size="11.5">所有容易撤销的内部工作（别事事请示）</text>

            <rect x="424" y="224" width="268" height="104" rx="12" fill="rgba(251,113,133,0.12)" stroke="#fb7185"/>
            <text x="444" y="250" fill="#fb7185" font-size="13" font-weight="800">🔴 红灯：必须先问我！</text>
            <text x="444" y="274" fill="#cbd5e1" font-size="11.5">任何花钱 / 付款的操作</text>
            <text x="444" y="294" fill="#cbd5e1" font-size="11.5">发邮件给客户、删库、不可逆动作</text>
            <text x="444" y="314" fill="#fbbf24" font-size="11">宁可多加一条「不可逆先问我」</text>
          </svg>
        `;
      }
    } else if (act.id === "act6") {
      modeTitle = "多智能体并行指挥中心";
      controlsEl.innerHTML = `
        <button type="button" class="seg-btn ${state.act6View === "parallel" ? "active" : ""}" id="btn-a6-par">🏗️ Worktree 并行流</button>
        <button type="button" class="seg-btn ${state.act6View === "bottleneck" ? "active" : ""}" id="btn-a6-bot">🩺 算力瓶颈诊断</button>
      `;
      if (state.act6View === "parallel") {
        caption = `<strong>主管工作流：</strong>总管派发 3 份清晰简报 → 3 个分身在独立 Worktree 房间同时开发不撞车 → 跨模型审阅后只给你 1 份摘要！`;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <rect x="35" y="145" width="125" height="115" rx="16" fill="#171b28" stroke="#fbbf24" stroke-width="2" class="anim-pop"/>
            <text x="97" y="182" text-anchor="middle" fill="#fbbf24" font-size="13.5" font-weight="800">总管 Agent</text>
            <text x="97" y="206" text-anchor="middle" fill="#cbd5e1" font-size="11">读 briefs/today/</text>
            <text x="97" y="226" text-anchor="middle" fill="#94a3b8" font-size="11">最强模型规划</text>

            <line x1="162" y1="180" x2="232" y2="88" stroke="#fbbf24" stroke-width="2" class="svg-flow"/>
            <line x1="162" y1="202" x2="232" y2="202" stroke="#38bdf8" stroke-width="2" class="svg-flow"/>
            <line x1="162" y1="224" x2="232" y2="316" stroke="#34d399" stroke-width="2" class="svg-flow"/>

            ${[
              { y: 45, name: "分身 1：定价页", path: "worktree: pricing-page", color: "#fbbf24" },
              { y: 158, name: "分身 2：新手引导", path: "worktree: onboarding", color: "#38bdf8" },
              { y: 272, name: "分身 3：修复 #412", path: "worktree: bug-412", color: "#34d399" },
            ]
              .map(
                (w) => `
              <g class="anim-pop">
                <rect x="236" y="${w.y}" width="210" height="86" rx="14" fill="#1f2436" stroke="${w.color}" stroke-width="1.8"/>
                <text x="341" y="${w.y + 30}" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="700">${w.name}</text>
                <text x="341" y="${w.y + 52}" text-anchor="middle" fill="${w.color}" font-size="11">${w.path}</text>
                <text x="341" y="${w.y + 70}" text-anchor="middle" fill="#94a3b8" font-size="10.5">独立文件夹互不碰撞 · 更快模型执行</text>
              </g>
              <line x1="448" y1="${w.y + 43}" x2="512" y2="202" stroke="${w.color}" stroke-width="1.8" class="svg-flow"/>
            `
              )
              .join("")}

            <rect x="515" y="105" width="210" height="195" rx="18" fill="#171b28" stroke="#a5b4fc" stroke-width="2" class="anim-pop"/>
            <text x="620" y="138" text-anchor="middle" fill="#a5b4fc" font-size="13.5" font-weight="800">跨模型质检 + 摘要</text>
            <text x="620" y="168" text-anchor="middle" fill="#cbd5e1" font-size="11.5">1. 自动跑 Eval 评测</text>
            <text x="620" y="190" text-anchor="middle" fill="#cbd5e1" font-size="11.5">2. 另一家强模型审 taste.md</text>
            <rect x="535" y="212" width="170" height="68" rx="10" fill="rgba(52,211,153,0.12)" stroke="#34d399"/>
            <text x="620" y="236" text-anchor="middle" fill="#34d399" font-size="12" font-weight="700">送达你的桌面摘要</text>
            <text x="620" y="256" text-anchor="middle" fill="#f8fafc" font-size="11">已交付 2 · 待批 1 · 每天看2次</text>
          </svg>
        `;
      } else {
        caption = `<strong>千万别盲目堆钱加席位！</strong>先诊断：如果 Agent 在等你审批，你需要更好的简报与 Backlog；确定等额度时，先买另一家模型当交叉审阅官。`;
        svgHtml = `
          <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
            <rect x="45" y="68" width="315" height="275" rx="20" fill="#171b28" stroke="#fb7185" stroke-width="2" class="anim-pop"/>
            <text x="202" y="105" text-anchor="middle" fill="#fb7185" font-size="15" font-weight="800">情况 A：智能体在「等你」</text>
            <text x="202" y="136" text-anchor="middle" fill="#cbd5e1" font-size="12.5">症状：每次完成都要等你批准才能走下一步</text>
            <rect x="75" y="160" width="255" height="65" rx="12" fill="#2a1520"/>
            <text x="202" y="188" text-anchor="middle" fill="#fda4af" font-size="12" font-weight="700">再多买 10 个订阅也没用！</text>
            <text x="202" y="210" text-anchor="middle" fill="#cbd5e1" font-size="11.5">瓶颈是你自己的审阅时间</text>
            <text x="202" y="262" text-anchor="middle" fill="#34d399" font-size="12.5" font-weight="700">解药：建 backlog/ 简报待办池</text>
            <text x="202" y="286" text-anchor="middle" fill="#cbd5e1" font-size="11.5">+ 写清自主权 + 每天批量看 2 次日志</text>

            <rect x="400" y="68" width="315" height="275" rx="20" fill="#171b28" stroke="#34d399" stroke-width="2" class="anim-pop"/>
            <text x="557" y="105" text-anchor="middle" fill="#34d399" font-size="15" font-weight="800">情况 B：智能体在「等额度」</text>
            <text x="557" y="136" text-anchor="middle" fill="#cbd5e1" font-size="12.5">症状：简报明确、午饭前就跑满用量上限</text>
            <rect x="430" y="160" width="255" height="65" rx="12" fill="rgba(52,211,153,0.12)"/>
            <text x="557" y="188" text-anchor="middle" fill="#34d399" font-size="12" font-weight="700">第 1 笔钱：加购「另一家模型」</text>
            <text x="557" y="210" text-anchor="middle" fill="#cbd5e1" font-size="11.5">正好让它当跨模型审阅官！</text>
            <text x="557" y="262" text-anchor="middle" fill="#fbbf24" font-size="12.5" font-weight="700">第 2 步：模型分层省钱</text>
            <text x="557" y="286" text-anchor="middle" fill="#cbd5e1" font-size="11.5">强模型规划/审阅 · 便宜模型批量干活</text>
          </svg>
        `;
      }
    } else if (act.id === "act7") {
      modeTitle = "24 小时自动化时钟 & 夜间做梦 (Dreaming) 循环";
      const slots = {
        "0730": {
          angle: -135,
          title: "07:30 晨间简报（只读 MCP + 只起草）",
          desc: "自动读收件箱与日历，备好 3 封回复草稿与会议要点。连续 10 次认可草稿后再开全自动！",
          color: "#fbbf24"
        },
        "1400": {
          angle: 60,
          title: "14:00 白天工具连接与安全护栏",
          desc: "密码卡号死守保险库（Vault），发送/付款/删除等不可逆操作触发「先问我」拦截！",
          color: "#38bdf8"
        },
        "2300": {
          angle: -30,
          title: "23:00 夜间做梦（Dreaming）自动复盘",
          desc: "复盘当天对话里被你纠正两次的地方，把记忆与技能改进建议写入 brain/proposed/[date].md。",
          color: "#a5b4fc"
        },
        "0800": {
          angle: -120,
          title: "次日清晨：2 分钟审批进化提案",
          desc: "你睡醒喝杯咖啡审批提案，点点头系统就永久变强！正式文件绝不被暗中乱改。",
          color: "#34d399"
        }
      };
      const curSlot = slots[state.act7Time];
      controlsEl.innerHTML = `
        <button type="button" class="seg-btn ${state.act7Time === "0730" ? "active" : ""}" data-t7="0730">07:30 晨间简报</button>
        <button type="button" class="seg-btn ${state.act7Time === "1400" ? "active" : ""}" data-t7="1400">14:00 安全护栏</button>
        <button type="button" class="seg-btn ${state.act7Time === "2300" ? "active" : ""}" data-t7="2300">23:00 夜间做梦</button>
        <button type="button" class="seg-btn ${state.act7Time === "0800" ? "active" : ""}" data-t7="0800">08:00 晨起审批</button>
      `;
      caption = `<strong>${curSlot.title}：</strong>${curSlot.desc}`;
      svgHtml = `
        <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
          <!-- 24h Dial -->
          <circle cx="215" cy="205" r="135" fill="#171b28" stroke="#334155" stroke-width="3"/>
          <circle cx="215" cy="205" r="108" fill="none" stroke="${curSlot.color}" stroke-width="2" stroke-dasharray="6 8" class="svg-flow"/>
          <g transform="translate(215, 205) rotate(${curSlot.angle})">
            <line x1="0" y1="0" x2="0" y2="-88" stroke="${curSlot.color}" stroke-width="4" stroke-linecap="round"/>
            <circle cx="0" cy="-88" r="6" fill="${curSlot.color}"/>
          </g>
          <circle cx="215" cy="205" r="10" fill="#f8fafc"/>
          <text x="215" y="54" text-anchor="middle" fill="#a5b4fc" font-size="12" font-weight="700">23:00 Dreaming</text>
          <text x="335" y="135" text-anchor="start" fill="#fbbf24" font-size="12" font-weight="700">07:30 简报</text>
          <text x="330" y="295" text-anchor="start" fill="#38bdf8" font-size="12" font-weight="700">14:00 MCP</text>
          <text x="95" y="135" text-anchor="end" fill="#34d399" font-size="12" font-weight="700">08:00 审批</text>

          <line x1="358" y1="205" x2="412" y2="205" stroke="${curSlot.color}" stroke-width="2.5" class="svg-flow"/>

          <!-- Right Detail Box -->
          <rect x="418" y="65" width="305" height="280" rx="20" fill="#171b28" stroke="${curSlot.color}" stroke-width="2" class="anim-pop"/>
          <text x="570" y="102" text-anchor="middle" fill="${curSlot.color}" font-size="14" font-weight="800">${curSlot.title}</text>
          <rect x="442" y="124" width="257" height="72" rx="12" fill="#1f2436"/>
          <text x="458" y="148" fill="#f8fafc" font-size="12" font-weight="700">核心动作：</text>
          <text x="458" y="170" fill="#cbd5e1" font-size="11.5">${state.act7Time === "0730" ? "只读邮箱+日历 → 生成3封回复草稿" : state.act7Time === "1400" ? "Vault 管密码 · 不可逆操作先问我" : state.act7Time === "2300" ? "扫描今日被纠正2次的坑 → 写提案" : "审阅 brain/proposed/ → 点头生效"}</text>
          <rect x="442" y="212" width="257" height="106" rx="12" fill="#0b0d14" stroke="#334155"/>
          <text x="458" y="238" fill="#34d399" font-size="12" font-weight="700">安全信任阶梯：</text>
          <text x="458" y="262" fill="#cbd5e1" font-size="11.5">1. 前几周永远保持「只起草不发送」</text>
          <text x="458" y="284" fill="#cbd5e1" font-size="11.5">2. 连续 10 次认可草稿再放手自动</text>
          <text x="458" y="304" fill="#fbbf24" font-size="11.5">3. 提案放 proposed/ 不碰正式文件</text>
        </svg>
      `;
    } else if (act.id === "act8") {
      modeTitle = "复利飞轮 & 8 步搭建总进度";
      const done = state.checkedSteps.size;
      caption = `<strong>越用越轻松的复利飞轮：</strong>第 1 个技能最慢，第 10 个只要几分钟！你在右侧已完成 ${done}/8 步打卡（也可以把右侧超级提示词直接发给 AI 一步步陪你搭）。`;
      svgHtml = `
        <svg viewBox="0 0 760 410" xmlns="http://www.w3.org/2000/svg">
          <circle cx="245" cy="205" r="132" fill="none" stroke="#f59e0b" stroke-width="3" stroke-dasharray="14 10" class="svg-flow"/>
          <circle cx="245" cy="205" r="78" fill="#171b28" stroke="#34d399" stroke-width="2.5"/>
          <text x="245" y="198" text-anchor="middle" fill="#fbbf24" font-size="15" font-weight="800">AI 复利飞轮</text>
          <text x="245" y="220" text-anchor="middle" fill="#34d399" font-size="12">第10个技能快10倍</text>

          <rect x="170" y="42" width="150" height="38" rx="10" fill="#1f2436" stroke="#38bdf8"/>
          <text x="245" y="66" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="700">brain/ 越来越懂你</text>

          <rect x="330" y="186" width="142" height="38" rx="10" fill="#1f2436" stroke="#34d399"/>
          <text x="401" y="210" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="700">技能与评测越跑越准</text>

          <rect x="170" y="330" width="150" height="38" rx="10" fill="#1f2436" stroke="#c084fc"/>
          <text x="245" y="354" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="700">换更强模型直接搬走</text>

          <rect x="500" y="65" width="225" height="280" rx="20" fill="#171b28" stroke="#fbbf24" stroke-width="2" class="anim-pop"/>
          <text x="612" y="102" text-anchor="middle" fill="#fbbf24" font-size="14" font-weight="800">你的启动进度</text>
          <text x="612" y="156" text-anchor="middle" fill="#34d399" font-size="42" font-weight="800">${done} / 8</text>
          <text x="612" y="188" text-anchor="middle" fill="#cbd5e1" font-size="12">在右侧打勾完成每一步</text>
          <rect x="528" y="214" width="168" height="106" rx="12" fill="#0b0d14" stroke="#334155"/>
          <text x="612" y="242" text-anchor="middle" fill="#fbbf24" font-size="12" font-weight="700">临别最重要一句话：</text>
          <text x="612" y="266" text-anchor="middle" fill="#f8fafc" font-size="11.5">如果今天只做一件事，</text>
          <text x="612" y="286" text-anchor="middle" fill="#34d399" font-size="12" font-weight="700">先把 brain/ 记忆建起来！</text>
        </svg>
      `;
    }

    modeLabelEl.textContent = modeTitle;
    svgStage.innerHTML = svgHtml;
    captionEl.innerHTML = caption;
    bindStageInteractions(act.id);
    animateStageIn();
  }

  function bindStageInteractions(actId) {
    if (actId === "intro") {
      document.getElementById("btn-intro-normal")?.addEventListener("click", () => {
        state.introMode = "normal";
        renderTheater(acts[state.actIndex]);
      });
      document.getElementById("btn-intro-pro")?.addEventListener("click", () => {
        state.introMode = "pro";
        renderTheater(acts[state.actIndex]);
      });
      svgStage.querySelectorAll(".intro-node").forEach((g) => {
        g.addEventListener("click", () => goToAct(Number(g.dataset.go)));
      });
    } else if (actId === "act0") {
      document.getElementById("btn-a0-local")?.addEventListener("click", () => {
        state.act0Mode = "local";
        renderTheater(acts[state.actIndex]);
      });
      document.getElementById("btn-a0-cloud")?.addEventListener("click", () => {
        state.act0Mode = "cloud";
        renderTheater(acts[state.actIndex]);
      });
    } else if (actId === "act1") {
      document.getElementById("btn-a1-vague")?.addEventListener("click", () => {
        state.act1Mode = "vague";
        renderTheater(acts[state.actIndex]);
      });
      document.getElementById("btn-a1-brief")?.addEventListener("click", () => {
        state.act1Mode = "brief";
        renderTheater(acts[state.actIndex]);
      });
    } else if (actId === "act2") {
      document.getElementById("btn-a2-cab")?.addEventListener("click", () => {
        state.act2View = "cabinet";
        renderTheater(acts[state.actIndex]);
      });
      document.getElementById("btn-a2-rot")?.addEventListener("click", () => {
        state.act2View = "rot";
        renderTheater(acts[state.actIndex]);
      });
      document.getElementById("btn-rot-add")?.addEventListener("click", () => {
        state.rotStep = Math.min(2, state.rotStep + 1);
        renderTheater(acts[state.actIndex]);
      });
      document.getElementById("btn-rot-clean")?.addEventListener("click", () => {
        state.rotStep = 3;
        renderTheater(acts[state.actIndex]);
      });
      svgStage.querySelectorAll(".brain-svg-item").forEach((g) => {
        g.addEventListener("click", () => {
          state.activeBrainIdx = Number(g.dataset.bidx);
          renderRightPanel(acts[state.actIndex]);
          renderTheater(acts[state.actIndex]);
        });
      });
    } else if (actId === "act3") {
      controlsEl.querySelectorAll("[data-s3]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.act3Step = Number(btn.dataset.s3);
          renderTheater(acts[state.actIndex]);
        });
      });
    } else if (actId === "act4") {
      document.getElementById("btn-eval-next")?.addEventListener("click", () => {
        state.evalRound = state.evalRound >= 5 ? 1 : state.evalRound + 1;
        renderTheater(acts[state.actIndex]);
      });
      document.getElementById("btn-eval-reset")?.addEventListener("click", () => {
        state.evalRound = 1;
        renderTheater(acts[state.actIndex]);
      });
    } else if (actId === "act5") {
      document.getElementById("btn-a5-taste")?.addEventListener("click", () => {
        state.act5View = "taste";
        renderTheater(acts[state.actIndex]);
      });
      document.getElementById("btn-a5-agency")?.addEventListener("click", () => {
        state.act5View = "agency";
        renderTheater(acts[state.actIndex]);
      });
    } else if (actId === "act6") {
      document.getElementById("btn-a6-par")?.addEventListener("click", () => {
        state.act6View = "parallel";
        renderTheater(acts[state.actIndex]);
      });
      document.getElementById("btn-a6-bot")?.addEventListener("click", () => {
        state.act6View = "bottleneck";
        renderTheater(acts[state.actIndex]);
      });
    } else if (actId === "act7") {
      controlsEl.querySelectorAll("[data-t7]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.act7Time = btn.dataset.t7;
          renderTheater(acts[state.actIndex]);
        });
      });
    }
  }

  function renderAll() {
    const act = acts[state.actIndex];
    renderRail();
    renderRightPanel(act);
    renderTheater(act);
  }

  // Event bindings
  prevBtn.addEventListener("click", () => goToAct(state.actIndex - 1));
  nextBtn.addEventListener("click", () => goToAct(state.actIndex + 1));

  copyBtn.addEventListener("click", () => {
    const cur = (acts[state.actIndex].prompts || [])[state.promptIndex];
    if (!cur) return;
    copyText(cur.code, `已复制「${cur.label}」`);
    copyBtn.classList.add("copied");
    copyLabel.textContent = "已复制";
    setTimeout(() => {
      copyBtn.classList.remove("copied");
      copyLabel.textContent = "一键复制";
    }, 1600);
  });

  function stopAutoTour() {
    state.autoTour = false;
    clearInterval(state.autoTimer);
    autoTourBtn.classList.remove("playing");
    autoTourBtn.setAttribute("aria-pressed", "false");
    autoTourLabel.textContent = "自动连播";
  }

  autoTourBtn.addEventListener("click", () => {
    if (state.autoTour) {
      stopAutoTour();
      return;
    }
    state.autoTour = true;
    autoTourBtn.classList.add("playing");
    autoTourBtn.setAttribute("aria-pressed", "true");
    autoTourLabel.textContent = "连播中 (点击暂停)";
    state.autoTimer = setInterval(() => {
      if (state.actIndex >= acts.length - 1) {
        stopAutoTour();
        showToast("全剧 9 幕连播演示完成！");
      } else {
        goToAct(state.actIndex + 1);
      }
    }, 6500);
  });

  document.addEventListener("keydown", (e) => {
    if (e.target && ["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
    if (e.key === "ArrowLeft") goToAct(state.actIndex - 1);
    else if (e.key === "ArrowRight") goToAct(state.actIndex + 1);
  });

  renderAll();
})();
