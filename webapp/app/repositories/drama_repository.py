# -*- coding: utf-8 -*-
"""
仓储层 · 剧集原始库（SQLite）
=======================================================================
职责：从 outputs/hongguo_drama.sqlite 读取剧集清单与简介文本，支撑
      「数据集浏览」页面；提供分页、关键词检索与排序。

为什么用 SQLite 而不是重复读 CSV：
  · 建模数据集 (ml_dataset.csv) 只保留特征列，**不含剧名与简介原文**；
  · 浏览页需要剧名/简介/排名等展示字段，走原始库更直接；
  · SQLite 是单文件、无服务进程，适合随项目打包演示。
"""
from __future__ import annotations

import sqlite3
import threading
from typing import Any

import pandas as pd

from config import Config

_local = threading.local()
_fallback_lock = threading.Lock()
_fallback_rows: list[dict] | None = None

# 允许的排序字段白名单（防止 SQL 注入）
_SORT_FIELDS = {
    "heat": "heat_value",
    "episodes": "episodes",
    "rating": "hot_rating_avg",
    "rank": "rank_no",
}

_FALLBACK_SORT_KEYS = {
    "heat": "heat_value",
    "episodes": "episodes",
    "rating": "rating",
    "rank": "rank_no",
}


def _hot_threshold() -> float:
    """读取爆款热度阈值（兜底为 48,148,668）。"""
    try:
        from app.repositories.artifact_repository import ArtifactRepository
        eda = ArtifactRepository.eda_summary()
        thr = eda.get("heat_distribution", {}).get("threshold")
        if thr:
            return float(thr) * 1e4
    except Exception:
        pass
    return 48_148_668.0


def _load_fallback_rows() -> list[dict]:
    """SQLite 尚未生成时，直接从原始 Excel 或 ml_dataset.csv 只读兜底。"""
    global _fallback_rows
    if _fallback_rows is not None:
        return _fallback_rows
    with _fallback_lock:
        if _fallback_rows is not None:
            return _fallback_rows
        thr = _hot_threshold()
        excel_path = Config.PROJECT_ROOT / "data" / "source" / "表1_AI剧短剧列表.xlsx"
        rows: list[dict] = []
        if excel_path.exists():
            df = pd.read_excel(excel_path)
            for _, r in df.iterrows():
                hv = float(r["热度数值"]) if pd.notna(r.get("热度数值")) else 0.0
                ep = int(r["集数"]) if pd.notna(r.get("集数")) else None
                rt = round(float(r["评分(热评均分)"]), 2) if pd.notna(r.get("评分(热评均分)")) else None
                rk = int(r["排名"]) if pd.notna(r.get("排名")) else None
                summary = "" if pd.isna(r.get("简介")) else str(r.get("简介")).strip()
                rows.append({
                    "drama_id": str(r.get("短剧id", "")),
                    "drama_name": "" if pd.isna(r.get("短剧名称")) else str(r.get("短剧名称")).strip(),
                    "category": "" if pd.isna(r.get("分类")) else str(r.get("分类")).strip(),
                    "episodes": ep,
                    "heat_value": hv,
                    "heat_wan": round(hv / 1e4, 1),
                    "is_hot": hv >= thr,
                    "rating": rt,
                    "rank_no": rk,
                    "rank_tag": "" if pd.isna(r.get("榜单标签")) else str(r.get("榜单标签")).strip(),
                    "heat_text": "" if pd.isna(r.get("热度")) else str(r.get("热度")).strip(),
                    "summary": summary,
                    "summary_short": summary[:60] + ("…" if len(summary) > 60 else ""),
                })
        elif Config.ML_DATASET_CSV.exists():
            df = pd.read_csv(Config.ML_DATASET_CSV)
            for _, r in df.iterrows():
                hv = float(r["heat_value"]) if pd.notna(r.get("heat_value")) else 0.0
                ep = int(r["episodes"]) if pd.notna(r.get("episodes")) else None
                rt = round(float(r["hot_rating_avg"]), 2) if pd.notna(r.get("hot_rating_avg")) else None
                rk = int(r["rank"]) if pd.notna(r.get("rank")) else None
                rows.append({
                    "drama_id": str(r.get("drama_id", "")),
                    "drama_name": "" if pd.isna(r.get("drama_name")) else str(r.get("drama_name")).strip(),
                    "category": "" if pd.isna(r.get("category")) else str(r.get("category")).strip(),
                    "episodes": ep,
                    "heat_value": hv,
                    "heat_wan": round(hv / 1e4, 1),
                    "is_hot": bool(int(r.get("is_hot", 0))),
                    "rating": rt,
                    "rank_no": rk,
                    "rank_tag": "" if pd.isna(r.get("rank_tag")) else str(r.get("rank_tag")).strip(),
                    "heat_text": f"{round(hv / 1e4)}万热度",
                    "summary": "",
                    "summary_short": "",
                })
        else:
            raise FileNotFoundError(f"缺少剧集库：{Config.SQLITE_FILE}")
        _fallback_rows = rows
        return _fallback_rows


def _conn() -> sqlite3.Connection | None:
    """每线程一个只读连接；SQLite 缺失时返回 None，由调用方走兜底数据源。"""
    if not Config.SQLITE_FILE.exists():
        return None
    conn = getattr(_local, "conn", None)
    if conn is None:
        conn = sqlite3.connect(
            f"file:{Config.SQLITE_FILE.as_posix()}?mode=ro", uri=True
        )
        conn.row_factory = sqlite3.Row
        _local.conn = conn
    return conn


class DramaRepository:
    """剧集清单的只读访问。"""

    @staticmethod
    def list_dramas(
        limit: int = 20,
        offset: int = 0,
        keyword: str = "",
        sort: str = "heat",
        descending: bool = True,
    ) -> dict:
        """分页列出剧集。keyword 在剧名与简介上做模糊匹配。"""
        lim = max(1, min(limit, 100))
        off = max(0, offset)
        conn = _conn()
        if conn is None:
            rows = _load_fallback_rows()
            if keyword:
                kw = keyword.lower()
                rows = [
                    r for r in rows
                    if kw in r["drama_name"].lower()
                    or kw in r["summary"].lower()
                    or kw in r["category"].lower()
                ]
            key = _FALLBACK_SORT_KEYS.get(sort, "heat_value")
            # 缺失值始终置底（与 SQL NULLS LAST 一致）
            non_null = [r for r in rows if r.get(key) is not None]
            nulls = [r for r in rows if r.get(key) is None]
            non_null.sort(key=lambda r: r[key], reverse=descending)
            ordered = non_null + nulls
            page_items = [
                {k: v for k, v in r.items() if k not in ("heat_value", "heat_text")}
                for r in ordered[off:off + lim]
            ]
            return {
                "total": len(ordered),
                "limit": limit,
                "offset": offset,
                "items": page_items,
            }

        col = _SORT_FIELDS.get(sort, "heat_value")
        direction = "DESC" if descending else "ASC"

        where, params = "", []
        if keyword:
            where = "WHERE drama_name LIKE ? OR summary LIKE ? OR category LIKE ?"
            like = f"%{keyword}%"
            params = [like, like, like]

        total = conn.execute(
            f"SELECT COUNT(*) FROM drama_info {where}", params
        ).fetchone()[0]

        rows = conn.execute(
            f"""SELECT drama_id, drama_name, category, episodes,
                       heat_value, hot_rating_avg, rank_no, rank_tag, summary
                FROM drama_info {where}
                ORDER BY {col} {direction} NULLS LAST, drama_id
                LIMIT ? OFFSET ?""",
            [*params, lim, off],
        ).fetchall()

        thr = _hot_threshold()
        return {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [DramaRepository._row_to_dict(r, thr) for r in rows],
        }

    @staticmethod
    def get_drama(drama_id: str) -> dict | None:
        """取单部剧的展示信息 + 题材标签。"""
        conn = _conn()
        if conn is None:
            for r in _load_fallback_rows():
                if r["drama_id"] == str(drama_id):
                    item = {k: v for k, v in r.items() if k != "heat_value"}
                    item["genres"] = sorted(
                        g for g in (item["category"] or "").split("/") if g
                    )
                    return item
            return None

        row = conn.execute(
            """SELECT drama_id, drama_name, category, episodes, heat_value,
                      heat_text, hot_rating_avg, rank_no, rank_tag, summary
               FROM drama_info WHERE drama_id = ?""",
            [str(drama_id)],
        ).fetchone()
        if row is None:
            return None
        item = DramaRepository._row_to_dict(row, _hot_threshold())
        item["heat_text"] = row["heat_text"]
        item["genres"] = [
            r["genre"] for r in conn.execute(
                "SELECT genre FROM genre_split WHERE drama_id = ? ORDER BY genre",
                [str(drama_id)],
            ).fetchall()
        ]
        return item

    @staticmethod
    def count() -> int:
        conn = _conn()
        if conn is None:
            return len(_load_fallback_rows())
        return conn.execute("SELECT COUNT(*) FROM drama_info").fetchone()[0]

    # ------------------------------------------------------------------ #
    @staticmethod
    def _row_to_dict(row: sqlite3.Row, thr: float | None = None) -> dict:
        summary = row["summary"] or ""
        hv = float(row["heat_value"] or 0)
        threshold = _hot_threshold() if thr is None else thr
        return {
            "drama_id": row["drama_id"],
            "drama_name": row["drama_name"],
            "category": row["category"] or "",
            "episodes": int(row["episodes"]) if row["episodes"] else None,
            "heat_wan": round(hv / 1e4, 1),
            "is_hot": hv >= threshold,
            "rating": round(row["hot_rating_avg"], 2) if row["hot_rating_avg"] else None,
            "rank_no": row["rank_no"],
            "rank_tag": row["rank_tag"] or "",
            "summary": summary,
            "summary_short": summary[:60] + ("…" if len(summary) > 60 else ""),
        }
