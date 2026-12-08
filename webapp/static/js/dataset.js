/* =====================================================================
   dataset.js · 数据集浏览页
   ===================================================================== */
(function () {
  "use strict";
  const { C, TIER_COLOR } = Charts;

  const state = { offset: 0, limit: 25, total: 0, stats: null };

  function renderKpis(stats) {
    const k = stats.kpi;
    const box = U.el("ds-kpis");
    const items = [
      [U.int(k.dramas), "部", "剧集样本"],
      [U.int(k.genres), "条", "题材标签记录"],
      [U.int(k.median_episodes), "集", "集数中位数"],
      [U.int(k.hot_threshold_wan), "万", "爆款热度线"],
      [U.num(k.hot_rate, 1), "%", "爆款占比"],
      [U.int(stats.n_features), "维", "部署特征数"]
    ];
    box.replaceChildren();
    items.forEach(function (it) {
      const card = U.h("div", "kpi");
      const v = U.h("div", "kpi__value");
      v.textContent = it[0];
      if (it[1]) v.appendChild(Object.assign(document.createElement("small"), { textContent: it[1] }));
      card.appendChild(v);
      card.appendChild(U.h("div", "kpi__label", it[2]));
      box.appendChild(card);
    });
  }

  /* ---------------- 图表 1：热度分布直方图 ---------------- */
  function renderHeatHist(dist) {
    const rows = (dist && dist.heat_hist) || [];
    if (!rows.length) return;

    const summary = dist.heat_summary || {};
    if (summary.cv_pct) {
      U.el("heat-hist-note").textContent = "变异系数 " + summary.cv_pct + "%（高度集中）· 爆款线 4,815 万";
    }

    Charts.renderLegend("legend-heat", [
      { label: "普通剧（80% · 640部）", color: C.accentSoft },
      { label: "爆款 Top 20%（160部 · ≥4,815万）", color: C.top }
    ]);

    Charts.make("chart-heat-hist", {
      grid: { left: 42, right: 16, top: 24, bottom: 52 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: function (params) {
          const d = rows[params[0].dataIndex];
          return "<b>热度 " + d.range + " 万</b><br>"
            + "剧集数：<b>" + d.count + " 部</b><br>"
            + "类别：" + (d.is_hot ? "爆款区间（Top 20%）" : "普通区间（80%）");
        }
      },
      xAxis: Charts.axis({
        type: "category",
        data: rows.map(function (d) { return d.range; }),
        splitLine: { show: false },
        axisLabel: { rotate: 32, fontSize: 10.5 }
      }),
      yAxis: Charts.axis({
        type: "value",
        name: "部数",
        nameTextStyle: { color: C.text3, fontSize: 11 },
        splitLine: { show: true }
      }),
      series: [{
        type: "bar",
        barWidth: "68%",
        data: rows.map(function (d) {
          return {
            value: d.count,
            itemStyle: {
              color: d.is_hot ? C.top : C.accentSoft,
              borderRadius: [3, 3, 0, 0]
            }
          };
        }),
        label: {
          show: true,
          position: "top",
          fontSize: 10.5,
          color: C.text2
        }
      }]
    });
  }

  /* ---------------- 图表 2：集数区间与爆款率 ---------------- */
  function renderEpisodeBins(dist) {
    const bins = (dist && dist.episode_bins) || [];
    if (!bins.length) return;
    const base = dist.hot_baseline || 20;

    Charts.renderLegend("legend-ep", [
      { label: "高于全站均值 (>20%)", color: C.top },
      { label: "低于全站均值 (≤20%)", color: C.accent }
    ]);

    Charts.make("chart-episodes", {
      grid: { left: 44, right: 20, top: 24, bottom: 34 },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: function (params) {
          const d = bins[params[0].dataIndex];
          const diff = d.hot_rate_pct - base;
          return "<b>" + d.range + " 集</b><br>"
            + "爆款率：<b>" + U.num(d.hot_rate_pct, 1) + "%</b>"
            + "（相对均值 " + (diff >= 0 ? "+" : "") + U.num(diff, 1) + "%）";
        }
      },
      xAxis: Charts.axis({
        type: "category",
        data: bins.map(function (d) { return d.range + "集"; }),
        splitLine: { show: false }
      }),
      yAxis: Charts.axis({
        type: "value",
        min: 0,
        max: 40,
        interval: 10,
        axisLabel: { formatter: "{value}%" },
        splitLine: { show: true }
      }),
      series: [{
        type: "bar",
        barWidth: "52%",
        data: bins.map(function (d) {
          return {
            value: Number(d.hot_rate_pct.toFixed(1)),
            itemStyle: {
              color: d.hot_rate_pct > base ? C.top : C.accent,
              borderRadius: [4, 4, 0, 0]
            }
          };
        }),
        label: {
          show: true,
          position: "top",
          fontSize: 11,
          color: C.text2,
          formatter: function (p) { return U.num(p.value, 1) + "%"; }
        },
        markLine: {
          silent: true,
          symbol: "none",
          lineStyle: { color: C.text2, type: "dashed", width: 1.2 },
          data: [{
            yAxis: base,
            label: {
              formatter: "全站均值 " + U.num(base, 0) + "%",
              fontSize: 11,
              color: C.text2,
              position: "insideStartTop"
            }
          }]
        }
      }]
    });
  }

  /* ---------------- 剧集表格 ---------------- */
  function renderRows(page) {
    U.fill(U.el("tbl-dramas").querySelector("tbody"), page.items, function (d) {
      const tr = document.createElement("tr");
      tr.appendChild(U.h("td", null, d.drama_name));
      tr.appendChild(U.h("td", "muted", d.category));
      tr.appendChild(U.h("td", "is-num", d.episodes === null ? "—" : d.episodes));
      tr.appendChild(U.h("td", "is-num", U.num(d.heat_wan, 0)));

      const tdHot = document.createElement("td");
      tdHot.appendChild(U.h("span", "badge " + (d.is_hot ? "badge--hot" : ""),
        d.is_hot ? "爆款" : "普通"));
      tr.appendChild(tdHot);

      tr.appendChild(U.h("td", "is-num", d.rating === null ? "—" : U.num(d.rating, 2)));

      const rk = U.h("td", "is-num");
      if (d.rank_no !== null && d.rank_no !== undefined) {
        rk.appendChild(U.h("span", "badge", "#" + d.rank_no));
      } else {
        rk.textContent = "—";
      }
      tr.appendChild(rk);

      const td = document.createElement("td");
      const dot = document.createElement("i");
      dot.style.cssText = "display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;background:"
        + (TIER_COLOR[d.tier] || C.mid);
      td.appendChild(dot);
      td.appendChild(document.createTextNode(d.tier));
      tr.appendChild(td);

      const sum = U.h("td", "muted", d.summary_short || "—");
      sum.title = d.summary || "";
      tr.appendChild(sum);
      return tr;
    });

    const from = page.total ? page.offset + 1 : 0;
    const to = Math.min(page.offset + page.limit, page.total);
    U.el("page-info").textContent = "第 " + from + " – " + to + " 条，共 "
      + U.int(page.total) + " 条";
    U.el("ds-total").textContent = "共 " + U.int(page.total) + " 部";
    U.el("btn-prev").disabled = page.offset <= 0;
    U.el("btn-next").disabled = to >= page.total;
  }

  async function load() {
    const params = new URLSearchParams({
      limit: state.limit,
      offset: state.offset,
      keyword: U.el("q-keyword").value.trim(),
      sort: U.el("q-sort").value,
      order: U.el("q-order").value
    });
    try {
      const page = await API.get("/api/dramas?" + params.toString());
      state.total = page.total;
      renderRows(page);
    } catch (err) {
      U.showError(U.el("tbl-dramas").parentElement, err);
    }
  }

  Charts.onThemeChange(function () {
    if (state.stats && state.stats.distributions) {
      renderHeatHist(state.stats.distributions);
      renderEpisodeBins(state.stats.distributions);
    }
  });

  (async function init() {
    try {
      const stats = await API.get("/api/dataset/stats");
      state.stats = stats;
      renderKpis(stats);
      if (stats.distributions) {
        renderHeatHist(stats.distributions);
        renderEpisodeBins(stats.distributions);
      }
    } catch (err) {
      U.showError(U.el("ds-kpis"), err);
    }

    U.el("btn-query").addEventListener("click", function () {
      state.offset = 0;
      load();
    });
    U.el("q-keyword").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { state.offset = 0; load(); }
    });
    U.el("q-sort").addEventListener("change", function () { state.offset = 0; load(); });
    U.el("q-order").addEventListener("change", function () { state.offset = 0; load(); });
    U.el("btn-prev").addEventListener("click", function () {
      state.offset = Math.max(0, state.offset - state.limit);
      load();
    });
    U.el("btn-next").addEventListener("click", function () {
      state.offset += state.limit;
      load();
    });

    load();
  })();
})();
