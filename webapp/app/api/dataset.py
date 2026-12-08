# -*- coding: utf-8 -*-
"""
接口层 · 数据集浏览与回测
=======================================================================
GET /api/dramas            分页浏览（keyword / sort / order / limit / offset）
GET /api/dramas/<id>       单部剧详情
GET /api/backtest          部署模型在 800 部样本上的回测结果
"""
from __future__ import annotations

from flask import jsonify, request

from app import get_container
from app.api import api_bp
from app.repositories.artifact_repository import ArtifactRepository
from app.utils.errors import NotFoundError


def _int_arg(name: str, default: int, lo: int, hi: int) -> int:
    try:
        value = int(request.args.get(name, default))
    except (TypeError, ValueError):
        value = default
    return max(lo, min(hi, value))


@api_bp.get("/dramas")
def list_dramas():
    container = get_container()
    page = container.dataset.browse(
        limit=_int_arg("limit", 20, 1, 100),
        offset=_int_arg("offset", 0, 0, 100000),
        keyword=(request.args.get("keyword") or "").strip(),
        sort=request.args.get("sort", "heat"),
        descending=request.args.get("order", "desc").lower() != "asc",
    )
    return jsonify(page)


@api_bp.get("/dramas/<drama_id>")
def drama_detail(drama_id: str):
    item = get_container().dataset.detail(drama_id)
    if item is None:
        raise NotFoundError(f"未找到剧集 {drama_id}")
    return jsonify(item)


@api_bp.get("/backtest")
def backtest():
    return jsonify(get_container().dataset.backtest())


@api_bp.get("/dataset/stats")
def dataset_stats():
    """数据集层面的分布统计，供浏览页顶部概览与分布图表使用。"""
    df = ArtifactRepository.ml_dataset()
    payload = ArtifactRepository.webmodel()
    eda = ArtifactRepository.eda_summary()

    # 热度分布分箱：边界对齐 4815 万爆款线，直观区分普通剧与 Top 20% 爆款
    heat_wan = (df["heat_value"].astype(float) / 1e4).tolist()
    edges = [4400, 4550, 4600, 4650, 4700, 4750, 4815, 4900, 5050, 5300, 5600, 7000]
    labels = [
        "4400–4550", "4550–4600", "4600–4650", "4650–4700", "4700–4750", "4750–4815",
        "4815–4900", "4900–5050", "5050–5300", "5300–5600", "5600+"
    ]
    counts = [0] * len(labels)
    for v in heat_wan:
        for idx in range(len(labels)):
            lo, hi = edges[idx], edges[idx + 1]
            if idx == len(labels) - 1:
                if v >= lo:
                    counts[idx] += 1
                    break
            elif lo <= v < hi:
                counts[idx] += 1
                break
    heat_hist = [
        {"range": labels[i], "count": counts[i], "is_hot": edges[i] >= 4815}
        for i in range(len(labels))
    ]

    return jsonify({
        "n_samples": int(len(df)),
        "n_features": int(len(payload["models"]["full"]["features"])),
        "kpi": payload.get("kpi", {}),
        "quality": ArtifactRepository.quality_report(),
        "distributions": {
            "heat_hist": heat_hist,
            "heat_summary": eda.get("heat_distribution", {}),
            "episode_bins": eda.get("episodes", {}).get("bins", []),
            "hot_baseline": payload.get("kpi", {}).get("hot_rate", 20.0),
        },
    })
