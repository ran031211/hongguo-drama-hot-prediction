/* =====================================================================
   model.js · 模型评估页
   ===================================================================== */
(function () {
  "use strict";
  const { C, GROUP_COLOR } = Charts;

  /* ---------------- ROC / PR ---------------- */
  function renderCurves(curves) {
    const palette = { cold: C.accent, full: C.top };
    const shortName = { cold: "冷启动版", full: "全特征版" };
    const names = Object.keys(curves);

    function lineData(curve) {
      const out = [];
      curve.x.forEach(function (v, i) { out.push([v, curve.y[i]]); });
      return out;
    }

    const rocLabels = names.map(function (k) {
      return (shortName[k] || curves[k].label) + " (AUC " + U.num(curves[k].auc, 3) + ")";
    });

    Charts.make("chart-roc", {
      grid: { left: 52, right: 18, top: 38, bottom: 42 },
      legend: {
        data: rocLabels,
        right: 4, top: 0, itemWidth: 14, itemHeight: 8,
        textStyle: { fontSize: 11.5, color: C.text2 }
      },
      tooltip: {
        trigger: "item",
        formatter: function (p) {
          if (!Array.isArray(p.value)) return "";
          return "<b>" + p.seriesName + "</b><br>"
            + "命中率 TPR：" + U.num(p.value[1] * 100, 1) + "%<br>"
            + "误报率 FPR：" + U.num(p.value[0] * 100, 1) + "%";
        }
      },
      xAxis: Charts.axis({
        type: "value", min: 0, max: 1, interval: 0.2,
        name: "误报率 FPR", nameLocation: "middle", nameGap: 24,
        nameTextStyle: { color: C.text2, fontSize: 11 }
      }),
      yAxis: Charts.axis({
        type: "value", min: 0, max: 1, interval: 0.2,
        name: "命中率 TPR", nameLocation: "middle", nameGap: 36,
        nameTextStyle: { color: C.text2, fontSize: 11 }
      }),
      series: names.map(function (k, idx) {
        const col = palette[k] || C.mid;
        return {
          name: rocLabels[idx],
          type: "line",
          showSymbol: false,
          symbolSize: 6,
          smooth: false,
          data: lineData(curves[k].roc),
          lineStyle: { width: 2.2, color: col },
          itemStyle: { color: col },
          areaStyle: { color: col, opacity: 0.06 }
        };
      }).concat([{
        name: "随机猜测",
        type: "line",
        data: [[0, 0], [1, 1]],
        showSymbol: false,
        lineStyle: { width: 1.2, type: "dashed", color: C.text3 },
        silent: true,
        endLabel: {
          show: true,
          formatter: "随机 0.50",
          color: C.text3,
          fontSize: 10.5,
          offset: [-54, 14]
        }
      }])
    });

    const prLabels = names.map(function (k) {
      const ap = curves[k].ap;
      return (shortName[k] || curves[k].label) + (ap ? " (AP " + U.num(ap, 3) + ")" : "");
    });

    Charts.make("chart-pr", {
      grid: { left: 52, right: 18, top: 38, bottom: 42 },
      legend: {
        data: prLabels,
        right: 4, top: 0, itemWidth: 14, itemHeight: 8,
        textStyle: { fontSize: 11.5, color: C.text2 }
      },
      tooltip: {
        trigger: "item",
        formatter: function (p) {
          if (!Array.isArray(p.value)) return "";
          return "<b>" + p.seriesName + "</b><br>"
            + "精确率 Precision：" + U.num(p.value[1] * 100, 1) + "%<br>"
            + "召回率 Recall：" + U.num(p.value[0] * 100, 1) + "%";
        }
      },
      xAxis: Charts.axis({
        type: "value", min: 0, max: 1, interval: 0.2,
        name: "召回率 Recall", nameLocation: "middle", nameGap: 24,
        nameTextStyle: { color: C.text2, fontSize: 11 }
      }),
      yAxis: Charts.axis({
        type: "value", min: 0, max: 1, interval: 0.2,
        name: "精确率 Precision", nameLocation: "middle", nameGap: 36,
        nameTextStyle: { color: C.text2, fontSize: 11 }
      }),
      series: names.map(function (k, idx) {
        const col = palette[k] || C.mid;
        return {
          name: prLabels[idx],
          type: "line",
          showSymbol: false,
          symbolSize: 6,
          smooth: false,
          data: lineData(curves[k].pr),
          lineStyle: { width: 2.2, color: col },
          itemStyle: { color: col },
          areaStyle: { color: col, opacity: 0.06 }
        };
      }).concat([{
        name: "全站基准",
        type: "line",
        data: [[0, 0.2], [1, 0.2]],
        showSymbol: false,
        lineStyle: { width: 1.2, type: "dashed", color: C.text3 },
        silent: true,
        endLabel: {
          show: true,
          formatter: "基准 0.20",
          color: C.text3,
          fontSize: 10.5,
          offset: [-54, 14]
        }
      }])
    });
  }

  /* ---------------- 消融（堆叠基础 + 本步增量，让 +0.0526 跃升一目了然） ---------------- */
  function renderAblation(rows, totalGain) {
    if (!rows.length) return;
    if (totalGain !== undefined && totalGain !== null) {
      U.el("ablation-note").textContent = "累计提升 +" + U.num(totalGain, 4);
    }

    const gainColor = GROUP_COLOR["评论互动"] || C.top;
    Charts.renderLegend("legend-ablation", [
      { label: "前置特征基础 AUC", color: C.accentSoft },
      { label: "本步新增特征增益", color: gainColor }
    ]);

    /* 反转数组：ECharts yAxis 从下往上画，反转后「① 仅内容属性」在最上方，符合自上而下阅读习惯 */
    const ordered = rows.slice().reverse();
    const stepLabels = ["① ", "② ", "③ ", "④ "];
    const yLabels = ordered.map(function (d, idx) {
      const origIdx = rows.length - 1 - idx;
      return (stepLabels[origIdx] || "") + d.feature_set + " (" + d.n_features + "维)";
    });

    const baseVals = ordered.map(function (d) {
      const g = (d.auc_gain && d.auc_gain > 0) ? d.auc_gain : 0;
      return Number((d.auc_mean - g).toFixed(4));
    });
    const gainVals = ordered.map(function (d) {
      return (d.auc_gain && d.auc_gain > 0) ? Number(d.auc_gain.toFixed(4)) : 0;
    });

    /* 找到单步最大增量，高亮标注 */
    const maxGain = Math.max.apply(null, gainVals);

    Charts.make("chart-ablation", {
      grid: { left: 8, right: 108, top: 10, bottom: 26, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: function (params) {
          const i = params[0].dataIndex;
          const d = ordered[i];
          const gainLine = (d.auc_gain !== null && d.auc_gain !== undefined)
            ? "<br>本步增量：<b>+" + U.num(d.auc_gain, 4) + "</b>"
            : "<br>基线对照组";
          return "<b>" + d.feature_set + "</b>（" + d.n_features + " 维）<br>"
            + "交叉验证 AUC：<b>" + U.num(d.auc_mean, 4) + "</b>"
            + gainLine;
        }
      },
      xAxis: Charts.axis({
        type: "value",
        min: 0.55,
        max: 0.75,
        interval: 0.05,
        axisLabel: { formatter: function (v) { return v.toFixed(2); } },
        splitLine: { show: true }
      }),
      yAxis: Charts.axis({
        type: "category",
        data: yLabels,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { color: C.text2, fontSize: 11.5 }
      }),
      series: [
        {
          name: "基础 AUC",
          type: "bar",
          stack: "ablation",
          barWidth: "50%",
          data: baseVals.map(function (v, i) {
            return {
              value: v,
              itemStyle: {
                color: C.accentSoft,
                borderRadius: gainVals[i] > 0 ? [0, 0, 0, 0] : [0, 4, 4, 0]
              }
            };
          })
        },
        {
          name: "本步新增",
          type: "bar",
          stack: "ablation",
          barWidth: "50%",
          data: gainVals.map(function (g) {
            return {
              value: g,
              itemStyle: {
                color: g === maxGain && g > 0 ? C.top : gainColor,
                borderRadius: [0, 4, 4, 0]
              }
            };
          }),
          label: {
            show: true,
            position: "right",
            fontSize: 11,
            color: C.text2,
            formatter: function (p) {
              const d = ordered[p.dataIndex];
              const g = d.auc_gain;
              if (!g) return U.num(d.auc_mean, 4);
              const star = (Number(g.toFixed(4)) === maxGain) ? " ★" : "";
              return U.num(d.auc_mean, 4) + " (+" + U.num(g, 4) + ")" + star;
            }
          }
        }
      ]
    });
  }

  /* ---------------- 特征组占比 ---------------- */
  function renderGroups(groups) {
    const data = Object.keys(groups).map(function (k) {
      return { name: k, value: groups[k], itemStyle: { color: GROUP_COLOR[k] || C.mid } };
    });
    Charts.make("chart-groups", {
      tooltip: { trigger: "item", formatter: "<b>{b}</b><br>贡献占比：{c}%" },
      legend: { bottom: 0, itemWidth: 10, itemHeight: 8, textStyle: { fontSize: 11.5, color: C.text2 } },
      graphic: [{
        type: "text",
        left: "center",
        top: "39%",
        style: {
          text: "4 组特征\n100%",
          textAlign: "center",
          fill: C.text2,
          font: '600 13px "PingFang SC","Microsoft YaHei",sans-serif',
          lineHeight: 20
        }
      }],
      series: [{
        type: "pie",
        radius: ["48%", "72%"],
        center: ["50%", "44%"],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: C.surface, borderWidth: 2 },
        label: { formatter: "{b}\n{c}%", fontSize: 11.5, color: C.text2 },
        data: data
      }]
    });
  }

  /* ---------------- SHAP 核心因子可视化（替代纯文本表格） ---------------- */
  function renderShapChart(top, direction) {
    const entries = Object.keys(top).map(function (k) {
      return { raw: k, label: Charts.cleanLabel(k), val: top[k], dir: direction[k] || "综合" };
    }).reverse();

    Charts.renderLegend("legend-shap", [
      { label: "正向（推高热度 ↑）", color: C.top },
      { label: "负向（压低热度 ↓）", color: C.low },
      { label: "综合影响", color: C.mid }
    ]);

    const dirColor = function (d) {
      if (d === "正向") return C.top;
      if (d === "负向") return C.low;
      return C.mid;
    };
    const dirArrow = function (d) {
      if (d === "正向") return " ↑";
      if (d === "负向") return " ↓";
      return "";
    };
    const dirExplain = function (d) {
      if (d === "正向") return "正向（数值越高越易爆）";
      if (d === "负向") return "负向（数值越高反而偏低）";
      return "非线性/综合影响";
    };

    Charts.make("chart-shap", {
      grid: { left: 8, right: 64, top: 8, bottom: 24, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: function (params) {
          const d = entries[params[0].dataIndex];
          return "<b>" + d.raw + "</b><br>"
            + "平均 |SHAP|：<b>" + U.num(d.val, 4) + "</b><br>"
            + "方向：" + dirExplain(d.dir);
        }
      },
      xAxis: Charts.axis({
        type: "value",
        min: 0,
        max: 0.6,
        interval: 0.15,
        splitLine: { show: true }
      }),
      yAxis: Charts.axis({
        type: "category",
        data: entries.map(function (d) { return d.label; }),
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { color: C.text2, fontSize: 11.5 }
      }),
      series: [{
        type: "bar",
        barWidth: "58%",
        data: entries.map(function (d) {
          return {
            value: d.val,
            itemStyle: { color: dirColor(d.dir), borderRadius: [0, 3, 3, 0] }
          };
        }),
        label: {
          show: true,
          position: "right",
          fontSize: 11,
          color: C.text2,
          formatter: function (p) {
            const d = entries[p.dataIndex];
            return U.num(d.val, 3) + dirArrow(d.dir);
          }
        }
      }]
    });
  }

  /* ---------------- 对比表格（自动按主指标排序 + 最优高亮 + 内联条） ---------------- */
  function makeBarCell(valueText, ratio, color) {
    const td = U.h("td", "is-num");
    const wrap = U.h("div", "ibar-cell");
    const bar = U.h("span", "ibar");
    bar.style.width = "56px";
    const f = document.createElement("i");
    f.className = "ibar__fill";
    f.style.width = Math.max(4, Math.min(100, ratio * 100)).toFixed(1) + "%";
    f.style.background = color;
    bar.appendChild(f);
    wrap.appendChild(bar);
    wrap.appendChild(U.h("span", null, valueText));
    td.appendChild(wrap);
    return td;
  }

  function renderClfTable(rows) {
    const sorted = rows.slice().sort(function (a, b) { return b.auc - a.auc; });
    const bestAuc = sorted.length ? sorted[0].auc : 1;
    U.fill(U.el("tbl-clf").querySelector("tbody"), sorted, function (d, idx) {
      const tr = document.createElement("tr");
      if (idx === 0) tr.className = "is-best";

      const tdName = document.createElement("td");
      tdName.appendChild(document.createTextNode(d.model + " "));
      if (idx === 0) tdName.appendChild(U.h("span", "badge badge--accent", "最优"));
      tr.appendChild(tdName);

      /* AUC 相对 0.50 随机基线的可视化进度 */
      const ratio = Math.max(0, (d.auc - 0.5) / (bestAuc - 0.5 || 0.25));
      tr.appendChild(makeBarCell(U.num(d.auc, 4), ratio, idx === 0 ? C.accent : C.accentSoft));
      tr.appendChild(U.h("td", "is-num", U.num(d.cv_auc, 4)));
      tr.appendChild(U.h("td", "is-num", U.num(d.f1, 4)));
      tr.appendChild(U.h("td", "is-num", U.num(d.ap, 4)));
      return tr;
    });
  }

  function renderRegTable(rows) {
    const sorted = rows.slice().sort(function (a, b) { return b.R2 - a.R2; });
    const bestR2 = sorted.length ? sorted[0].R2 : 0.25;
    U.fill(U.el("tbl-reg").querySelector("tbody"), sorted, function (d, idx) {
      const tr = document.createElement("tr");
      if (idx === 0) tr.className = "is-best";

      const tdName = document.createElement("td");
      tdName.appendChild(document.createTextNode(d.model + " "));
      if (idx === 0) tdName.appendChild(U.h("span", "badge badge--accent", "最优"));
      tr.appendChild(tdName);

      const ratio = bestR2 > 0 ? Math.max(0, d.R2 / bestR2) : 0;
      tr.appendChild(makeBarCell(U.num(d.R2, 4), ratio, idx === 0 ? C.accent : C.accentSoft));
      tr.appendChild(U.h("td", "is-num", U.num(d.MAE_wan, 1) + " 万"));
      tr.appendChild(U.h("td", "is-num muted", U.num(d.RMSE, 4)));
      return tr;
    });
  }

  /* ---------------- 稳健性（带视觉区间条） ---------------- */
  function renderRobust(rob) {
    const box = U.el("robust-body");
    box.replaceChildren();

    /* 0.50 ~ 1.00 区间条 */
    const viz = U.h("div", "range-viz");
    const bar = U.h("div", "range-viz__bar");
    const loPct = Math.max(0, (rob.auc_min - 0.5) / 0.5 * 100);
    const hiPct = Math.min(100, (rob.auc_max - 0.5) / 0.5 * 100);
    const midPct = Math.max(0, Math.min(100, (rob.auc_mean - 0.5) / 0.5 * 100));

    const span = U.h("span", "range-viz__span");
    span.style.left = loPct.toFixed(1) + "%";
    span.style.width = Math.max(2, hiPct - loPct).toFixed(1) + "%";
    bar.appendChild(span);

    const dot = U.h("i", "range-viz__dot");
    dot.style.left = midPct.toFixed(1) + "%";
    dot.title = "均值 " + U.num(rob.auc_mean, 4);
    bar.appendChild(dot);
    viz.appendChild(bar);

    const labs = U.h("div", "range-viz__labels");
    labs.appendChild(U.h("span", "muted", "最低 " + U.num(rob.auc_min, 3)));
    labs.appendChild(U.h("span", null, "均值 " + U.num(rob.auc_mean, 4)));
    labs.appendChild(U.h("span", "muted", "最高 " + U.num(rob.auc_max, 3)));
    viz.appendChild(labs);
    box.appendChild(viz);

    const grid = U.h("div", "stat-grid");
    grid.style.marginTop = "var(--sp-3)";
    [
      ["重复划分", rob.n_repeats + " 次"],
      ["AUC 标准差", "±" + U.num(rob.auc_std, 4)],
      ["F1 均值", U.num(rob.f1_mean, 4)],
      ["AUC 极差", U.num(rob.auc_min, 2) + " ~ " + U.num(rob.auc_max, 2)]
    ].forEach(function (c) {
      const cell = U.h("div", "stat-cell");
      cell.appendChild(U.h("div", "stat-cell__k", c[0]));
      cell.appendChild(U.h("div", "stat-cell__v", c[1]));
      grid.appendChild(cell);
    });
    box.appendChild(grid);
  }

  /* ---------------- 在线回测 ---------------- */
  function renderBacktest(bt) {
    const box = U.el("backtest-body");
    box.replaceChildren();
    const h = bt.holdout;
    if (!h) {
      box.appendChild(U.h("div", "notice notice--warn",
        "全样本拟合度（含训练集）：冷启动 AUC " + U.num(bt.full_sample_fit.auc_cold, 4)
        + "，全特征 " + U.num(bt.full_sample_fit.auc_full, 4) + "。"));
      return;
    }

    const grid = U.h("div", "stat-grid");
    [
      ["测试集样本", U.int(h.n_test) + " 部"],
      ["反馈特征增益", "+" + U.num(h.auc_gain, 4)],
      ["冷启动 AUC", U.num(h.auc_cold, 4)],
      ["全特征 AUC", U.num(h.auc_full, 4)]
    ].forEach(function (c) {
      const cell = U.h("div", "stat-cell");
      cell.appendChild(U.h("div", "stat-cell__k", c[0]));
      cell.appendChild(U.h("div", "stat-cell__v", c[1]));
      grid.appendChild(cell);
    });
    box.appendChild(grid);

    const ok = h.auc_cold_match && h.auc_full_match;
    const line = U.h("div", "row");
    line.style.marginTop = "var(--sp-3)";
    line.appendChild(U.h("span", "badge " + (ok ? "badge--ok" : "badge--fail"),
      ok ? "✓ 与训练产物复现一致" : "× 复现存在偏差"));
    box.appendChild(line);
  }

  /* ---------------- Top 10 命中检验 ---------------- */
  function renderTop(rows) {
    const hits = rows.filter(function (d) { return d.is_hot; }).length;
    const hitRate = rows.length ? (hits / rows.length * 100) : 0;
    const lift = hitRate / 20;
    const noteEl = U.el("top-hit-note");
    if (noteEl && rows.length) {
      noteEl.replaceChildren();
      noteEl.appendChild(U.h("span", "badge badge--hot",
        "命中 " + hits + " / " + rows.length + "（" + U.num(hitRate, 0) + "% · 均值 " + U.num(lift, 1) + "×）"));
    }

    U.fill(U.el("tbl-top"), rows, function (d) {
      const tr = document.createElement("tr");
      tr.appendChild(U.h("td", null, d.drama_name));
      tr.appendChild(U.h("td", "muted", d.category));
      tr.appendChild(makeBarCell(U.num(d.prob, 1) + "%", d.prob / 100, d.is_hot ? C.top : C.accent));
      tr.appendChild(U.h("td", "is-num", U.int(d.heat_wan) + " 万"));
      const td = document.createElement("td");
      td.appendChild(U.h("span", "badge " + (d.is_hot ? "badge--hot" : ""),
        d.is_hot ? "爆款 ✓" : "普通"));
      tr.appendChild(td);
      return tr;
    });
  }

  /* ---------------- 启动 ---------------- */
  const cache = { res: null, bt: null };

  Charts.onThemeChange(function () {
    if (cache.res) {
      const res = cache.res;
      renderCurves(res.curves);
      renderAblation(res.paper_metrics.ablation || [], res.paper_metrics.ablation_total_gain);
      renderGroups(res.paper_metrics.importance_group || {});
      renderShapChart(res.paper_metrics.shap_top || {}, res.paper_metrics.shap_direction || {});
      renderClfTable(res.paper_metrics.classification || []);
      renderRegTable(res.paper_metrics.regression || []);
    }
    if (cache.bt) renderTop(cache.bt.top_predicted || []);
  });

  (async function init() {
    try {
      const res = await API.get("/api/insights/model");
      cache.res = res;
      renderCurves(res.curves);
      renderAblation(res.paper_metrics.ablation || [], res.paper_metrics.ablation_total_gain);
      renderGroups(res.paper_metrics.importance_group || {});
      renderShapChart(res.paper_metrics.shap_top || {}, res.paper_metrics.shap_direction || {});
      renderClfTable(res.paper_metrics.classification || []);
      renderRegTable(res.paper_metrics.regression || []);
      renderRobust(res.paper_metrics.robustness || {});
    } catch (err) {
      U.showError(U.el("tbl-clf").parentElement, err);
    }

    try {
      const bt = await API.get("/api/backtest");
      cache.bt = bt;
      renderBacktest(bt);
      renderTop(bt.top_predicted || []);
    } catch (err) {
      U.showError(U.el("backtest-body"), err);
    }
  })();
})();
