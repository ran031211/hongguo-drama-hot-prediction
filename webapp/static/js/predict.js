/* =====================================================================
   predict.js · 新剧实时预测
   ===================================================================== */
(function () {
  "use strict";
  const { C, TIER_COLOR, GROUP_COLOR } = Charts;

  const state = { genres: [], picked: [], lastResult: null };
  const LEVEL_CLASS = {
    "high": "verdict--high",
    "mid-high": "verdict--mid-high",
    "baseline": "verdict--baseline",
    "low": "verdict--low"
  };

  /* ---------------- 题材选择器（带分档语义圆点） ---------------- */
  function renderGenreChips(list) {
    const box = U.el("f-genres");
    box.replaceChildren();
    list.forEach(function (g) {
      const chip = U.h("div", "chip");
      const dot = document.createElement("i");
      dot.className = "chip__dot";
      dot.style.background = TIER_COLOR[g.tier] || C.mid;
      chip.appendChild(dot);
      chip.appendChild(document.createTextNode(g.genre));
      chip.appendChild(U.h("span", "chip__rate", U.num(g.hot_rate, 0) + "%"));
      chip.title = g.genre + " · " + g.tier + " · 历史爆款率 " + U.num(g.hot_rate, 1) + "%（" + g.n + "部）";
      chip.dataset.genre = g.genre;
      chip.setAttribute("role", "checkbox");
      chip.setAttribute("aria-checked", "false");
      chip.tabIndex = 0;
      chip.addEventListener("click", function () { toggleGenre(g.genre); });
      chip.addEventListener("keydown", function (e) {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          toggleGenre(g.genre);
        }
      });
      box.appendChild(chip);
    });
    syncChips();
  }

  function toggleGenre(name) {
    const i = state.picked.indexOf(name);
    if (i >= 0) {
      state.picked.splice(i, 1);
    } else {
      if (state.picked.length >= window.MAX_GENRES) state.picked.shift();
      state.picked.push(name);
    }
    syncChips();
  }

  function syncChips() {
    U.el("f-genres").querySelectorAll(".chip").forEach(function (c) {
      const on = state.picked.indexOf(c.dataset.genre) >= 0;
      c.classList.toggle("is-on", on);
      c.setAttribute("aria-checked", on ? "true" : "false");
    });
  }

  /* ---------------- 简介即时抽取 ---------------- */
  let extractTimer = null;
  function scheduleExtract() {
    clearTimeout(extractTimer);
    extractTimer = setTimeout(runExtract, 400);
  }

  function renderAutoPlots(tags, emptyText) {
    const box = U.el("auto-plots");
    box.replaceChildren();
    if (!tags || !tags.length) {
      box.appendChild(U.h("span", "badge", emptyText || "尚未识别到爽点标签"));
      return;
    }
    tags.forEach(function (t) {
      box.appendChild(U.h("span", "badge badge--accent", t));
    });
  }

  async function runExtract() {
    const title = U.el("f-title").value.trim();
    const synopsis = U.el("f-synopsis").value.trim();
    if (!title && !synopsis) {
      renderAutoPlots([], "尚未识别到爽点标签");
      return;
    }
    try {
      const res = await API.post("/api/extract", { title, synopsis });
      renderAutoPlots(res.plot_tags || [], "尚未识别到爽点标签");
    } catch (e) {
      renderAutoPlots([], "抽取失败");
    }
  }

  /* ---------------- 结果渲染（双卡对称，含 20% 全站均值线） ---------------- */
  function barColor(level) {
    if (level === "high") return C.top;
    if (level === "mid-high") return C.high;
    if (level === "low") return C.low;
    return C.accent;
  }

  function probBlock(title, pack, primary, extraBadge) {
    const box = U.h("div", "prob" + (primary ? " prob--primary" : ""));

    const head = U.h("div", "prob__head");
    head.appendChild(U.h("span", "prob__label", title));
    if (extraBadge) {
      head.appendChild(extraBadge);
    } else {
      head.appendChild(U.h("span", "badge", "AUC " + U.num(pack.auc, 3)));
    }
    box.appendChild(head);

    const val = U.h("div", "prob__value");
    val.textContent = U.num(pack.probability_pct, 1);
    val.appendChild(Object.assign(document.createElement("span"), { textContent: "%" }));
    box.appendChild(val);

    const meta = U.h("div", "prob__meta");
    meta.style.marginTop = "var(--sp-2)";
    meta.appendChild(U.h("span", "verdict " + (LEVEL_CLASS[pack.level] || ""), pack.verdict));
    meta.appendChild(U.h("span", "mono", "均值的 " + U.num(pack.lift, 2) + "×"));
    box.appendChild(meta);

    const bar = U.h("div", "prob__bar");
    const fill = document.createElement("i");
    fill.style.width = Math.min(pack.probability_pct, 100) + "%";
    fill.style.background = barColor(pack.level);
    bar.appendChild(fill);
    const baseMark = document.createElement("span");
    baseMark.className = "prob__bar-base";
    baseMark.style.left = (pack.baseline_pct || 20) + "%";
    baseMark.title = "全站爆款均值 " + U.num(pack.baseline_pct || 20, 0) + "%";
    bar.appendChild(baseMark);
    box.appendChild(bar);

    const basePct = pack.baseline_pct || 20;
    const scale = U.h("div", "prob__scale");
    scale.appendChild(U.h("span", "prob__scale-min", "0%"));
    const baseLab = U.h("span", "prob__scale-base", "均值 " + U.num(basePct, 0) + "%");
    baseLab.style.left = basePct + "%";
    scale.appendChild(baseLab);
    scale.appendChild(U.h("span", "prob__scale-max", "100%"));
    box.appendChild(scale);

    return box;
  }

  function renderResult(res) {
    state.lastResult = res;
    const box = U.el("result-body");
    box.replaceChildren();

    const grid = U.h("div", "result-grid");
    grid.appendChild(probBlock("上线前 · 冷启动预测", res.cold, !res.full, null));

    if (res.full) {
      const pp = res.delta.probability_gain_pp;
      const deltaBadge = U.h("span",
        "badge " + (pp >= 0 ? "badge--hot" : "badge--ok"),
        "较上线前 " + (pp >= 0 ? "+" : "") + U.num(pp, 1) + "%");
      grid.appendChild(probBlock("上线后 · 全特征预测", res.full, true, deltaBadge));
    }
    box.appendChild(grid);

    const active = res.full || res.cold;
    const note = U.h("div", "notice");
    note.style.marginTop = "var(--sp-4)";
    note.textContent = active.advice
      + (res.full ? "（当前结论基于全特征模型）" : "（勾选下方「启用全特征对比」可模拟上线后反馈变化）");
    box.appendChild(note);

    U.el("result-note").textContent = res.full ? "双模型对比 · 竖线 = 均值 20%" : "冷启动模型 · 竖线 = 均值 20%";
    renderFactors(res.factors || []);
    renderPrior(res.genre_prior || []);
  }

  function renderFactors(list) {
    const card = U.el("card-factors");
    const box = U.el("factors");
    box.replaceChildren();
    if (!list.length) { card.hidden = true; return; }
    card.hidden = false;

    Charts.renderLegend("legend-factors", [
      { label: "评论互动", color: GROUP_COLOR["评论互动"] },
      { label: "内容属性", color: GROUP_COLOR["内容属性"] },
      { label: "文本态度", color: GROUP_COLOR["文本态度"] },
      { label: "观众口碑", color: GROUP_COLOR["观众口碑"] }
    ]);

    /* 方向坐标头：一眼看出左绿拉低、右红推高 */
    const axis = U.h("div", "factors__axis");
    axis.appendChild(U.h("span", null, "影响因子"));
    const mid = U.h("span", "factors__axis-mid");
    mid.appendChild(U.h("span", null, "← 拉低概率"));
    mid.appendChild(U.h("span", null, "0"));
    mid.appendChild(U.h("span", null, "推高概率 →"));
    axis.appendChild(mid);
    axis.appendChild(U.h("span", "is-num", "SHAP"));
    box.appendChild(axis);

    const max = Math.max.apply(null, list.map(function (f) { return Math.abs(f.contribution); })) || 1;
    list.forEach(function (f) {
      const row = U.h("div", "factor");
      const head = U.h("div", "factor__head");
      const dot = U.h("span", "factor__dot");
      dot.style.background = GROUP_COLOR[f.group] || C.mid;
      dot.title = f.group || "";
      head.appendChild(dot);
      const clean = Charts.cleanLabel(f.label);
      const name = U.h("span", "factor__name", clean);
      name.title = (f.group ? "[" + f.group + "] " : "") + f.label;
      head.appendChild(name);
      row.appendChild(head);

      const track = U.h("span", "factor__track");
      const bar = document.createElement("i");
      const w = Math.max(2, Math.abs(f.contribution) / max * 49);
      bar.style.width = w + "%";
      bar.style.background = f.contribution > 0 ? C.top : C.low;
      if (f.contribution > 0) bar.style.left = "50%";
      else bar.style.right = "50%";
      track.appendChild(bar);
      row.appendChild(track);

      const sign = f.contribution > 0 ? "+" : "";
      const valCls = "factor__value " + (f.contribution > 0 ? "factor__value--pos" : "factor__value--neg");
      row.appendChild(U.h("span", valCls, sign + U.num(f.contribution, 3)));
      box.appendChild(row);
    });
  }

  function renderPrior(list) {
    const card = U.el("card-prior");
    if (!list.length) { card.hidden = true; return; }
    card.hidden = false;
    U.fill(U.el("prior-body"), list, function (d) {
      const tr = document.createElement("tr");
      tr.appendChild(U.h("td", null, d.genre));
      tr.appendChild(U.h("td", "is-num", d.n + " 部"));
      tr.appendChild(U.h("td", "is-num", U.num(d.hot_rate, 1) + "%"));
      tr.appendChild(U.h("td", "is-num muted", U.num(d.ci_low, 1) + "% ~ " + U.num(d.ci_high, 1) + "%"));
      const td = document.createElement("td");
      const dot = document.createElement("i");
      dot.style.cssText = "display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;background:"
        + (TIER_COLOR[d.tier] || C.mid);
      td.appendChild(dot);
      td.appendChild(document.createTextNode(d.tier));
      tr.appendChild(td);
      return tr;
    });
  }

  /* ---------------- 提交 ---------------- */
  function collect() {
    const body = {
      title: U.el("f-title").value.trim(),
      synopsis: U.el("f-synopsis").value.trim(),
      genres: state.picked.slice(),
      episodes: Number(U.el("f-episodes").value) || 0
    };
    if (U.el("e-enable").checked) {
      body.hot_rating_mean = Number(U.el("e-rating").value);
      body.hot_digg_mean = Number(U.el("e-hotdigg").value);
      body.ep1_digg_mean = Number(U.el("e-ep1digg").value);
      body.ep1_pos_ratio = Number(U.el("e-pos").value);
      body.ep1_urge_ratio = Number(U.el("e-urge").value);
    }
    return body;
  }

  async function submit() {
    const btn = U.el("btn-predict");
    btn.disabled = true;
    btn.classList.add("is-loading");
    btn.textContent = "计算中…";
    try {
      const res = await API.post("/api/predict", collect());
      renderResult(res);
    } catch (err) {
      U.showError(U.el("result-body"), err);
      U.el("card-factors").hidden = true;
      U.el("card-prior").hidden = true;
    } finally {
      btn.disabled = false;
      btn.classList.remove("is-loading");
      btn.textContent = "开始预测";
    }
  }

  /* ---------------- 滑块与真实分布预设 ---------------- */
  const SLIDER_IDS = ["e-rating", "e-hotdigg", "e-ep1digg", "e-pos", "e-urge"];
  const PRESETS = {
    low:  { "e-hotdigg": 6,  "e-ep1digg": 5,  "e-pos": 0.10, "e-urge": 0.00, "e-rating": 6.8 },
    mid:  { "e-hotdigg": 14, "e-ep1digg": 12, "e-pos": 0.27, "e-urge": 0.00, "e-rating": 8.7 },
    high: { "e-hotdigg": 50, "e-ep1digg": 50, "e-pos": 0.50, "e-urge": 0.00, "e-rating": 9.2 }
  };

  function applyPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    U.el("e-enable").checked = true;
    SliderRows.enabled(true);
    Object.keys(p).forEach(function (id) {
      const input = U.el(id);
      input.value = p[id];
      input.dispatchEvent(new Event("input"));
    });
    if (U.el("f-title").value.trim()) submit();
  }

  const SliderRows = {
    enabled: function (on) {
      U.el("wayback-body").classList.toggle("card__body--dim", !on);
      SLIDER_IDS.forEach(function (id) {
        U.el(id).disabled = !on;
        U.el(id + "-v").classList.toggle("is-off", !on);
      });
    }
  };

  function bindSlider(id, fmt) {
    const input = U.el(id);
    const label = U.el(id + "-v");
    const sync = function () { label.textContent = fmt(Number(input.value)); };
    input.addEventListener("input", sync);
    sync();
  }

  /* ---------------- 示例 ---------------- */
  const EXAMPLE = {
    title: "重生八零：我带全家奔小康",
    synopsis: "林晓意外重生回到1980年，靠着一手金手指带着一家人从农村走进城里，"
      + "在打脸仇人的同时，也重新赢回了亲情。",
    genres: ["重生", "年代", "乡村"],
    episodes: 120
  };

  function fillExample() {
    U.el("f-title").value = EXAMPLE.title;
    U.el("f-synopsis").value = EXAMPLE.synopsis;
    U.el("f-episodes").value = EXAMPLE.episodes;
    state.picked = EXAMPLE.genres.slice();
    syncChips();
    updateSynopsisLen();
    runExtract();
  }

  function clearAll() {
    U.el("f-title").value = "";
    U.el("f-synopsis").value = "";
    U.el("f-episodes").value = 100;
    state.picked = [];
    state.lastResult = null;
    syncChips();
    updateSynopsisLen();
    renderAutoPlots([], "尚未识别到爽点标签");
    U.el("result-body").replaceChildren(
      U.h("div", "empty", "填写左侧剧集信息后点击「开始预测」，或点击「填入示例」体验"));
    U.el("card-factors").hidden = true;
    U.el("card-prior").hidden = true;
    U.el("e-enable").checked = false;
    SliderRows.enabled(false);
  }

  function updateSynopsisLen() {
    U.el("f-synopsis-len").textContent = U.el("f-synopsis").value.length;
  }

  /* ---------------- 主题切换重绘 ---------------- */
  Charts.onThemeChange(function () {
    if (state.genres.length) renderGenreChips(state.genres);
    if (state.lastResult) renderResult(state.lastResult);
  });

  /* ---------------- 启动 ---------------- */
  (async function init() {
    U.el("f-synopsis").addEventListener("input", function () {
      updateSynopsisLen();
      scheduleExtract();
    });
    U.el("f-title").addEventListener("input", scheduleExtract);
    U.el("e-enable").addEventListener("change", function () {
      SliderRows.enabled(this.checked);
    });
    U.el("btn-predict").addEventListener("click", submit);
    U.el("btn-example").addEventListener("click", fillExample);
    U.el("btn-clear").addEventListener("click", clearAll);
    bindSlider("e-rating", function (v) { return v.toFixed(1) + " 分"; });
    bindSlider("e-hotdigg", function (v) { return v.toFixed(0); });
    bindSlider("e-ep1digg", function (v) { return v.toFixed(0); });
    bindSlider("e-pos", function (v) { return (v * 100).toFixed(0) + "%"; });
    bindSlider("e-urge", function (v) { return (v * 100).toFixed(0) + "%"; });

    document.querySelectorAll("[data-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () { applyPreset(btn.dataset.preset); });
    });

    SliderRows.enabled(U.el("e-enable").checked);

    try {
      const meta = await API.get("/api/meta");
      state.genres = meta.genres;
      window.MAX_GENRES = meta.app.max_genres;
      renderGenreChips(meta.genres);
    } catch (err) {
      U.showError(U.el("f-genres"), err);
    }
  })();
})();
