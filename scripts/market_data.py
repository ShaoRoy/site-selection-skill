#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""本地 A 级市场数据的 Python 镜像实现。

真相源固定为 local/<城市>.json。TS/Web 与 Python 必须按同一范围优先级
和 eligible_as_default 规则取值；差异由 tools/test-market-parity.mjs 拦截。
"""

import argparse
import glob
import json
import os
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_DIR = os.path.join(ROOT, "local")
SCHEMA_VERSION = 2

SCOPE_PRIORITY = {
    "store": 5,
    "mall": 4,
    "business_area": 3,
    "district": 2,
    "citywide": 1,
}

SCOPE_ALIASES = {
    "全市": "citywide",
    "city": "citywide",
    "citywide": "citywide",
    "区": "district",
    "district": "district",
    "商圈": "business_area",
    "business_area": "business_area",
    "商场": "mall",
    "mall": "mall",
    "门店": "store",
    "store": "store",
}

V2_REQUIRED = [
    "city", "format_code", "metric", "scope", "unit", "source", "source_kind",
    "published_at", "collected_at", "confidence", "sample_n",
    "eligible_as_default", "primary",
]
LEGACY_REQUIRED = [
    "city", "scope", "metric", "value", "unit", "source",
    "published_at", "collected_at", "confidence",
]

MARKET_DEFAULT_METRICS = [
    "avg_ticket", "payback_months", "gross_margin", "labor_ratio",
    "kitchen_ratio", "seat_area_sqm", "normal_turnover", "turnover_cap",
    "revenue_per_sqm", "usable_ratio", "lease_term_years", "rent_escalation_pct",
]

OVERRIDE_MAP = {
    "payback_months": "payback_months",
    "gross_margin": "gross_margin",
    "kitchen_ratio": "kitchen_ratio",
    "seat_area_sqm": "seat_area_sqm",
    "normal_turnover": "normal_turnover",
    "turnover_cap": "turnover_cap",
    "revenue_per_sqm": "revenue_per_sqm_benchmark",
    "lease_term_years": "term_years",
    "rent_escalation_pct": "rent_escalation_pct",
}

FORBIDDEN_SITE_INPUTS = {"monthly_rent", "area_sqm", "initial_investment"}


def normalize_scope(scope):
    raw = str(scope or "").strip()
    return SCOPE_ALIASES.get(raw, raw)


def _num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def _normalize_record(raw, file_name, index, schema_version):
    errors = []
    r = dict(raw) if isinstance(raw, dict) else {}
    prefix = f"{file_name}: records[{index}]"
    r["scope"] = normalize_scope(r.get("scope"))
    r["format_code"] = str(r.get("format_code") or "ALL")
    r["source_grade"] = r.get("source_grade") or "A"
    r["stats"] = dict(r.get("stats") or {})
    if _num(r.get("value")) is None and _num(r["stats"].get("median")) is not None:
        r["value"] = _num(r["stats"]["median"])
    if _num(r.get("sample_n")) is None and _num(r["stats"].get("sample_n")) is not None:
        r["sample_n"] = int(_num(r["stats"]["sample_n"]))
    r["confidence"] = _num(r.get("confidence"))
    r["primary"] = r.get("primary") is True
    r["eligible_as_default"] = r.get("eligible_as_default") is True

    required = V2_REQUIRED if schema_version >= 2 else LEGACY_REQUIRED
    for k in required:
        if r.get(k) is None or r.get(k) == "":
            errors.append(f"{prefix} 缺字段 {k}")
    if _num(r.get("value")) is None:
        errors.append(f"{prefix} 缺 value 或 stats.median")
    if r.get("scope") and r["scope"] not in SCOPE_PRIORITY:
        errors.append(f"{prefix}.scope 非法：{r.get('scope')}")
    if r.get("confidence") is not None and not 0 <= r["confidence"] <= 1:
        errors.append(f"{prefix}.confidence 必须在 0–1")
    n = _num(r.get("sample_n"))
    if n is not None and (n < 1 or int(n) != n):
        errors.append(f"{prefix}.sample_n 必须是 ≥1 的整数")
    if r.get("eligible_as_default") and n is None:
        errors.append(f"{prefix} 标为可默认，但缺 sample_n")
    if r.get("eligible_as_default") and not r.get("source_kind"):
        errors.append(f"{prefix} 标为可默认，但缺 source_kind")
    r["schema_version"] = schema_version
    return r, errors


def read_city(path):
    errors = []
    try:
        with open(path, encoding="utf-8-sig") as f:
            doc = json.load(f)
    except (OSError, ValueError) as e:
        return {"city": "", "records": [], "errors": [f"JSON 解析失败：{e}"],
                "schema_version": 0, "data_version": "", "updated_at": ""}
    schema_version = int(doc.get("schema_version") or 1)
    if schema_version not in (1, SCHEMA_VERSION):
        errors.append(f"不支持的 schema_version={schema_version}")
    records = []
    for i, raw in enumerate(doc.get("records") or []):
        if isinstance(raw, dict) and raw.get("example") is True:
            continue
        record, parsed_errors = _normalize_record(raw, os.path.basename(path), i, schema_version)
        errors.extend(parsed_errors)
        records.append(record)
    return {
        "city": doc.get("city") or "",
        "records": records,
        "errors": errors,
        "schema_version": schema_version,
        "data_version": doc.get("data_version") or "",
        "updated_at": doc.get("updated_at") or "",
    }


def validate_records(records):
    errors = []
    seen = {}
    for r in records:
        if r.get("primary") is not True:
            continue
        key = "|".join([
            str(r.get("city") or ""), str(r.get("format_code") or "ALL"),
            str(r.get("metric") or ""), str(r.get("scope") or ""),
            str(r.get("property_type") or ""), str(r.get("scope_name") or ""),
        ])
        if key in seen:
            errors.append(f"重复 primary：{key}（{seen[key]} / {r.get('id') or r.get('source')}）")
        else:
            seen[key] = r.get("id") or r.get("source")
    return errors


def load_local_data(local_dir=None):
    local_dir = local_dir or LOCAL_DIR
    if not os.path.isdir(local_dir):
        return {"records": [], "errors": ["local/ 目录不存在"], "files": [], "documents": []}
    files = sorted(
        os.path.basename(p) for p in glob.glob(os.path.join(local_dir, "*.json"))
        if os.path.basename(p) != "_template.json"
    )
    records, errors, documents = [], [], []
    for name in files:
        parsed = read_city(os.path.join(local_dir, name))
        errors.extend(f"{name}: {e}" for e in parsed["errors"])
        records.extend(parsed["records"])
        documents.append({
            "file": name, "city": parsed["city"],
            "schema_version": parsed["schema_version"],
            "data_version": parsed["data_version"],
            "updated_at": parsed["updated_at"],
            "record_count": len(parsed["records"]),
        })
    errors.extend(validate_records(records))
    return {"records": records, "errors": errors, "files": files, "documents": documents}


def _usable(r, require_eligible=True):
    if r.get("source_grade") != "A":
        return False
    if require_eligible and r.get("eligible_as_default") is not True:
        return False
    expires = r.get("expires_at")
    if expires and str(expires) < date.today().isoformat():
        return False
    return True


def resolve_market_value(records, city, metric, format_code="ALL", property_type=None,
                         scope=None, scope_name=None, require_eligible=True):
    pool = []
    norm_scope = normalize_scope(scope) if scope else None
    for r in records:
        if r.get("city") != city or r.get("metric") != metric:
            continue
        if r.get("format_code") not in (format_code, "ALL"):
            continue
        if property_type and r.get("property_type") and r.get("property_type") != property_type:
            continue
        if norm_scope and r.get("scope") != norm_scope:
            continue
        if scope_name and r.get("scope_name") and r.get("scope_name") != scope_name:
            continue
        if not _usable(r, require_eligible):
            continue
        pool.append(r)
    if not pool:
        return None
    keys = {
        "|".join([r.get("city") or "", r.get("format_code") or "ALL",
                  r.get("metric") or "", r.get("scope") or "",
                  r.get("property_type") or "", r.get("scope_name") or ""])
        for r in pool if r.get("primary") is True
    }
    if len(keys) > 1:
        raise ValueError(f"A 级数据存在多个 primary：{' / '.join(sorted(keys))}")
    pool.sort(key=lambda r: (
        -SCOPE_PRIORITY.get(r.get("scope"), 0),
        -int(bool(scope_name) and r.get("scope_name") == scope_name),
        -int(r.get("format_code") == format_code),
        -int(r.get("primary") is True),
        -(r.get("confidence") or 0),
        str(r.get("collected_at") or ""),
    ), reverse=False)
    return pool[0]


def build_market_context(records, city, format_code, property_type=None,
                         scope=None, scope_name=None, metrics=None):
    metrics = metrics or MARKET_DEFAULT_METRICS
    items, unresolved = [], []
    for metric in metrics:
        if metric in FORBIDDEN_SITE_INPUTS:
            raise ValueError(f"点位输入 {metric} 禁止从市场数据库自动补齐")
        r = resolve_market_value(
            records, city, metric, format_code, property_type, scope, scope_name, True,
        )
        if r:
            items.append({
                "metric": metric, "value": r.get("value"), "grade": r.get("source_grade", "A"),
                "scope": r.get("scope"), "scope_name": r.get("scope_name") or "",
                "sample_n": r.get("sample_n"), "source": r.get("source"),
                "source_kind": r.get("source_kind") or "",
                "published_at": r.get("published_at"),
                "collected_at": r.get("collected_at"),
                "confidence": r.get("confidence"),
                "eligible_as_default": r.get("eligible_as_default") is True,
                "note": r.get("note") or "",
            })
        else:
            unresolved.append({
                "metric": metric, "grade": "B/C",
                "fallback_reason": "无可用、未过期且已审核的 A 级记录，沿用行业估算或模型默认值",
            })
    return {
        "schema_version": 2, "city": city, "format_code": format_code,
        "property_type": property_type or "", "items": items, "unresolved": unresolved,
    }


def defaults_from_context(context):
    params, overrides, space = {}, {}, {}
    target_payback_months = None
    for item in (context or {}).get("items") or []:
        if item.get("grade") != "A" or item.get("eligible_as_default") is not True:
            continue
        metric = item.get("metric")
        value = item.get("value")
        if metric == "avg_ticket":
            space["avg_ticket"] = value
        if metric == "usable_ratio" and (context or {}).get("property_type") == "mall":
            space["util_rate"] = value
        if metric == "gross_margin":
            params["gross_margin"] = {
                "value": value,
                "source": f"广州 A 级市场数据 · {item.get('source')}",
                "confidence": item.get("confidence", 0.6),
            }
        if metric in OVERRIDE_MAP:
            overrides[OVERRIDE_MAP[metric]] = value
        if metric == "payback_months":
            target_payback_months = value
    return {
        "params": params, "overrides": overrides, "space": space,
        "target_payback_months": target_payback_months,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--resolve", action="store_true")
    ap.add_argument("--city", default="广州")
    ap.add_argument("--metric")
    ap.add_argument("--format-code", default="ALL")
    ap.add_argument("--property-type")
    args = ap.parse_args()
    data = load_local_data()
    if args.resolve:
        if not args.metric:
            raise SystemExit("--resolve 需要 --metric")
        r = resolve_market_value(
            data["records"], args.city, args.metric, args.format_code, args.property_type,
        )
        print(json.dumps(r, ensure_ascii=False, indent=2))
        return 0 if data["errors"] == [] else 1
    print(f"本地数据位：{len(data['files'])} 个城市文件，{len(data['records'])} 条有效 A 级记录")
    for doc in data["documents"]:
        print(f"  · {doc['file']}｜schema v{doc['schema_version']}｜{doc['record_count']} 条｜{doc['data_version']}")
    for e in data["errors"]:
        print(f"  ❌ {e}")
    if args.check:
        if data["errors"]:
            return 1
        print("  ✅ 结构与主源唯一性校验通过")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
