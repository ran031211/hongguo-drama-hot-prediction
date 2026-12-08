/* =====================================================================
   dashboard.js · 总览页
   ===================================================================== */
(function () {
  "use strict";
  const { C, GROUP_COLOR, TIER_COLOR } = Charts;

  /* ---------------- KPI ---------------- */
  function renderKpis(kpi) {
    const box = U.el("kpis");
    const items = [
      [U.int(kpi.dramas), "部", "短剧样本总量"],
      [U.num(kpi.hot_rate, 1), "%", "爆款占比（前 160 部）"],
      [U.int(kpi.hot_threshold_wan), "万", "爆款热度线（Top 20%）"],
      [U.int(kpi.median_heat_wan), "万", "全站热度中位数"],
      [U.int(kpi.median_episodes), "集", "剧集集数中位数"],
      [U.num(kpi.median_rating, 2), "分", "热评评分中位数"]
    ];
    box.replaceChildren();
    items.forEach(function (it) {
      const card = U.h("div", "kpi");
      const v = U.h("div", "kpi__value");
      v.textContent = it[0];
      if (it[1]) {
        const s = document.createElement("small");
        s.textContent = it[1];
        v.appendChild(s);
      }
      card.appendChild(v);
      card.appendChild(U.h("div", "kpi__label", it[2]));
      box.appendChild(card);
    });
    U.el("head-scale").textContent = U.int(kpi.dramas);
  }

  /* ---------------- 预测模型能力（AUC 水平仪表条） ---------------- */
  function renderModels(cold, full) {
    const box = U.el("model-gauges");
    box.replaceChildren();
    const list = U.h("div", "gauge-list");

    const gain = full.metrics.auc - cold.metrics.auc;
    const rows = [
      {
        name: "上线前 · 冷启动版",
        sub: cold.n_features + " 项内容特征 · " + U.int(cold.n_trees) + " 棵树",
        auc: cold.metrics.auc,
        color: C.accent,
        badge: null
      },
      {
        name: "上线后 · 全特征版",
        sub: full.n_features + " 项（含观众反馈）· " + U.int(full.n_trees) + " 棵树",
        auc: full.metrics.auc,
        color: C.top,
        badge: (gain >= 0 ? "+" : "") + U.num(gain, 4) + " 反馈增益"
      }
    ];

    rows.forEach(function (r) {
      const g = U.h("div", "gauge");
      const head = U.h("div", "gauge__head");
      const left = document.createElement("div");
      left.appendChild(U.h("div", "gauge__name", r.name));
      left.appendChild(U.h("div", "gauge__sub", r.sub));
      head.appendChild(left);

      const right = U.h("div", "row");
      right.style.gap = "6px";
      if (r.badge) right.appendChild(U.h("span", "badge badge--hot", r.badge));
      right.appendChild(U.h("span", "gauge__val", U.num(r.auc, 4)));
      head.appendChild(right);
      g.appendChild(head);

      const track = U.h("div", "gauge__track");
      const fill = document.createElement("i");
      fill.className = "gauge__fill";
      /* 0.50 = 随机猜测（0%），1.00 = 完美预测（100%） */
      const pct = Math.max(4, Math.min(100, (r.auc - 0.5) / 0.5 * 100));
      fill.style.width = pct.toFixed(1) + "%";
      fill.style.background = r.color;
      track.appendChild(fill);
      g.appendChild(track);

      list.appendChild(g);
    });

    const scale = U.h("div", "gauge__scale");
    scale.appendChild(U.h("span", null, "0.50 随机"));
    scale.appendChild(U.h("span", null, "0.75 良好"));
    scale.appendChild(U.h("span", null, "1.00 完美"));
    list.appendChild(scale);

    box.appendChild(list);
  }

  /* ---------------- 在线回测校验 ---------------- */
  function renderBacktest(bt) {
    const box = U.el("backtest-body");
    const h = bt.holdout;
    U.el("backtest-state").textContent = h ? "测试集校验" : "降级运行";
    box.replaceChildren();

    if (!h) {
      box.appendChild(U.h("div", "notice notice--warn", "未安装 scikit-learn，无法复现测试集划分。"));
      return;
    }

    const grid = U.h("div", "stat-grid");
    const cells = [
      ["测试集样本", U.int(h.n_test) + " 部 (" + U.num(h.test_size * 100, 0) + "%)"],
      ["固定随机种子", String(h.random_seed)],
      ["冷启动复算 AUC", U.num(h.auc_cold, 4)],
      ["全特征复算 AUC", U.num(h.auc_full, 4)]
    ];
    cells.forEach(function (c) {
      const cell = U.h("div", "stat-cell");
      cell.appendChild(U.h("div", "stat-cell__k", c[0]));
      cell.appendChild(U.h("div", "stat-cell__v", c[1]));
      grid.appendChild(cell);
    });
    box.appendChild(grid);

    const ok = h.auc_cold_match && h.auc_full_match;
    const foot = U.h("div", "row");
    foot.style.marginTop = "var(--sp-3)";
    foot.appendChild(U.h("span", "badge " + (ok ? "badge--ok" : "badge--fail"),
      ok ? "✓ 与训练产物完全一致" : "× 与训练产物存在偏差"));
    box.appendChild(foot);
  }

  /* ---------------- 图表：各题材爆款率排行 ---------------- */
  function renderGenreChart(ranking) {
    const items = ranking.items;
    const base = ranking.baseline;

    Charts.renderLegend("legend-genre", [
      { label: "首选", color: TIER_COLOR["首选"] },
      { label: "优先", color: TIER_COLOR["优先"] },
      { label: "中性", color: TIER_COLOR["中性"] },
      { label: "规避", color: TIER_COLOR["规避"] }
    ]);

    Charts.make("chart-genre", {
      grid: { left: 8, right: 56, top: 24, bottom: 26, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: function (params) {
          const idx = params[0].dataIndex;
          const d = items[idx];
          const diff = d.hot_rate - base;
          const diffTxt = (diff >= 0 ? "+" : "") + U.num(diff, 1) + "%";
          const kPart = (d.k !== undefined) ? ("爆款 " + d.k + " / " + d.n + " 部<br>") : ("样本 " + d.n + " 部<br>");
          return "<b>" + d.genre + "</b>（" + d.tier + "）<br>"
            + "爆款率：<b>" + U.num(d.hot_rate, 1) + "%</b>（相对均值 " + diffTxt + "）<br>"
            + kPart
            + "95% 区间：" + U.num(d.ci_low, 1) + "% ~ " + U.num(d.ci_high, 1) + "%";
        }
      },
      xAxis: Charts.axis({
        type: "value",
        min: 0,
        max: 75,
        interval: 15,
        axisLabel: { formatter: "{value}%" },
        splitLine: { show: true }
      }),
      yAxis: Charts.axis({
        type: "category",
        data: items.map(function (d) { return d.genre; }),
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          color: C.text2,
          fontSize: 11.5,
          formatter: function (v, i) { return v + " (" + items[i].n + ")"; }
        }
      }),
      series: [
        {
          name: "爆款率",
          type: "bar",
          barWidth: "56%",
          data: items.map(function (d) {
            return {
              value: d.hot_rate,
              itemStyle: { color: TIER_COLOR[d.tier] || C.mid, borderRadius: [0, 3, 3, 0] }
            };
          }),
          markLine: {
            silent: true,
            symbol: "none",
            lineStyle: { color: C.text2, type: "dashed", width: 1.2 },
            data: [{
              xAxis: base,
              label: {
                formatter: "全站均值 " + U.num(base, 0) + "%",
                fontSize: 11,
                color: C.text2,
                position: "end",
                distance: 4
              }
            }]
          }
        },
        {
          /* 真实数据坐标绘制 95% Wilson 误差须线，并在须线右端放数值标签，彻底杜绝重叠 */
          name: "95% 区间",
          type: "custom",
          silent: true,
          z: 6,
          renderItem: function (params, api) {
            const idx = params.dataIndex;
            const d = items[idx];
            const lowPt = api.coord([d.ci_low, idx]);
            const highPt = api.coord([d.ci_high, idx]);
            const y = lowPt[1];
            const cap = 3.5;
            const stroke = C.text2;
            return {
              type: "group",
              children: [
                {
                  type: "line",
                  shape: { x1: lowPt[0], y1: y, x2: highPt[0], y2: y },
                  style: { stroke: stroke, lineWidth: 1.3, opacity: 0.7 }
                },
                {
                  type: "line",
                  shape: { x1: lowPt[0], y1: y - cap, x2: lowPt[0], y2: y + cap },
                  style: { stroke: stroke, lineWidth: 1.3, opacity: 0.7 }
                },
                {
                  type: "line",
                  shape: { x1: highPt[0], y1: y - cap, x2: highPt[0], y2: y + cap },
                  style: { stroke: stroke, lineWidth: 1.3, opacity: 0.7 }
                },
                {
                  type: "text",
                  style: {
                    text: U.num(d.hot_rate, 1) + "%",
                    x: highPt[0] + 6,
                    y: y,
                    fill: C.text2,
                    font: '600 11px "SFMono-Regular", Consolas, monospace',
                    textVerticalAlign: "middle",
                    textAlign: "left"
                  }
                }
              ]
            };
          },
          data: items.map(function (d) { return [d.ci_low, d.ci_high]; })
        }
      ]
    });
  }

  /* ---------------- 图表：核心影响因素 Top 12 ---------------- */
  function renderImportanceChart(imp) {
    const rawLabels = imp.labels.slice().reverse();
    const cleanLabels = rawLabels.map(Charts.cleanLabel);
    const values = imp.values.slice().reverse();
    const groups = imp.groups.slice().reverse();

    Charts.renderLegend("legend-importance", [
      { label: "评论互动", color: GROUP_COLOR["评论互动"] },
      { label: "内容属性", color: GROUP_COLOR["内容属性"] },
      { label: "文本态度", color: GROUP_COLOR["文本态度"] },
      { label: "观众口碑", color: GROUP_COLOR["观众口碑"] }
    ]);

    Charts.make("chart-importance", {
      grid: { left: 8, right: 48, top: 10, bottom: 26, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: function (params) {
          const i = params[0].dataIndex;
          const raw = rawLabels[i];
          const clean = cleanLabels[i];
          const title = clean === raw ? clean : (clean + " <span style='opacity:.65'>(" + raw + ")</span>");
          return "<b>" + title + "</b><br>"
            + "所属分组：" + groups[i] + "<br>"
            + "权重占比：<b>" + U.num(values[i], 2) + "%</b>";
        }
      },
      xAxis: Charts.axis({
        type: "value",
        min: 0,
        max: 15,
        interval: 5,
        axisLabel: { formatter: "{value}%" },
        splitLine: { show: true }
      }),
      yAxis: Charts.axis({
        type: "category",
        data: cleanLabels,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { color: C.text2, fontSize: 11.5 }
      }),
      series: [{
        type: "bar",
        barWidth: "58%",
        data: values.map(function (v, i) {
          const col = GROUP_COLOR[groups[i]] || C.mid;
          return { value: v, itemStyle: { color: col, borderRadius: [0, 3, 3, 0] } };
        }),
        label: {
          show: true,
          position: "right",
          fontSize: 11,
          color: C.text2,
          formatter: function (p) { return U.num(p.value, 1) + "%"; }
        }
      }]
    });
  }

  /* ---------------- 选题分档 ---------------- */
  function renderTiers(tiers) {
    const box = U.el("tiers");
    U.el("tier-baseline").textContent = "全站基准 " + U.num(tiers.baseline, 0) + "%";
    box.replaceChildren();
    tiers.groups.forEach(function (g) {
      const wrap = U.h("div", "tier");
      const head = U.h("div", "tier__head");
      const dot = document.createElement("i");
      dot.style.background = TIER_COLOR[g.tier] || C.mid;
      head.appendChild(dot);
      head.appendChild(document.createTextNode(g.tier));
      head.appendChild(U.h("span", "tier__count", g.count + " 个题材 · " + g.rule));
      wrap.appendChild(head);

      const items = U.h("div", "tier__items");
      g.members.forEach(function (m) {
        const chip = U.h("span", "tier__item");
        chip.appendChild(U.h("b", null, m.genre));
        chip.appendChild(document.createTextNode(U.num(m.hot_rate, 1) + "%"));
        chip.appendChild(U.h("em", null, m.n + "部"));
        items.appendChild(chip);
      });
      wrap.appendChild(items);
      box.appendChild(wrap);
    });
  }

  /* ---------------- 双标签组合（带表内对比条与相对均值倍数） ---------------- */
  function renderCombos(cb) {
    U.el("combo-min").textContent = cb.min_samples;
    U.el("combo-n").textContent = cb.n_pairs;
    const base = cb.base_hot_rate || 20;

    function fill(id, rows, isBest) {
      U.fill(U.el(id), rows, function (r) {
        const tr = document.createElement("tr");
        tr.appendChild(U.h("td", null, r.a + " + " + r.b));

        /* 爆款率 + 内联比例条（满格 55%，标出 20% 均值线） */
        const tdRate = U.h("td", "is-num");
        const wrap = U.h("div", "ibar-cell");
        const bar = U.h("span", "ibar");
        const f = document.createElement("i");
        f.className = "ibar__fill";
        f.style.width = Math.min(100, r.hot_rate / 55 * 100).toFixed(1) + "%";
        f.style.background = isBest
          ? (r.tier === "首选" ? TIER_COLOR["首选"] : TIER_COLOR["优先"])
          : TIER_COLOR["规避"];
        const baseMark = document.createElement("span");
        baseMark.className = "ibar__base";
        baseMark.style.left = (base / 55 * 100).toFixed(1) + "%";
        bar.appendChild(f);
        bar.appendChild(baseMark);
        wrap.appendChild(bar);
        wrap.appendChild(U.h("span", null, U.num(r.hot_rate, 1) + "%"));
        tdRate.appendChild(wrap);
        tr.appendChild(tdRate);

        const lift = r.hot_rate / base;
        const tdLift = U.h("td", "is-num");
        tdLift.appendChild(U.h("span", "badge " + (isBest ? "badge--hot" : "badge--ok"),
          U.num(lift, 1) + "×"));
        tr.appendChild(tdLift);

        tr.appendChild(U.h("td", "is-num muted", r.n + " 部"));
        return tr;
      });
    }
    fill("combo-best", cb.best || [], true);
    fill("combo-worst", cb.worst || [], false);
  }

  /* ---------------- 启动 ---------------- */
  const cache = { genres: null, model: null, cold: null, full: null, combos: null };

  Charts.onThemeChange(function () {
    if (cache.genres) renderGenreChart(cache.genres);
    if (cache.model) renderImportanceChart(cache.model);
    if (cache.cold && cache.full) renderModels(cache.cold, cache.full);
    if (cache.combos) renderCombos(cache.combos);
  });

  (async function init() {
    try {
      const meta = await API.get("/api/meta");
      renderKpis(meta.overview.kpi);
      cache.cold = meta.models;
      cache.full = meta.models_full;
      renderModels(meta.models, meta.models_full);

      const genres = await API.get("/api/insights/genres");
      cache.genres = genres.ranking;
      renderGenreChart(genres.ranking);
      renderTiers(genres.tiers);

      const model = await API.get("/api/insights/model");
      cache.model = model.importance;
      renderImportanceChart(model.importance);

      const combos = await API.get("/api/insights/combos");
      cache.combos = combos;
      renderCombos(combos);
    } catch (err) {
      U.showError(U.el("kpis"), err);
    }

    try {
      renderBacktest(await API.get("/api/backtest"));
    } catch (err) {
      U.showError(U.el("backtest-body"), err);
    }
  })();
})();
