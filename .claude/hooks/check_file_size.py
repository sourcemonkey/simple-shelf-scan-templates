#!/usr/bin/env python3
# 説明は同じディレクトリの README.md

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shunt_common as sc  # noqa: E402

data = sc.load_input()
ctx = sc.Context(data)
if ctx.skip_all:
    sys.exit(0)

tool_input = data.get("tool_input") or {}
if tool_input.get("offset") is not None or tool_input.get("limit") is not None:
    sys.exit(0)

path = str(tool_input.get("file_path") or "")
if not path or not os.path.isfile(path):
    sys.exit(0)

limits = sc.limits_for(path, ctx)
if limits is None or sc.is_binary(path):
    sys.exit(0)
max_lines, max_bytes, kind = limits

try:
    size, lines = sc.file_stats(path, max_bytes)
except OSError:
    sys.exit(0)
if not sc.over(lines, size, max_lines, max_bytes):
    sys.exit(0)

name = os.path.basename(path)
head = "[shunt-lite/{}] {}（{}）の全文読み込みを止めました（{}の上限: {}）。".format(
    ctx.mode_label, name, sc.describe(size, lines),
    "ログ・生成ファイル" if kind == "log" else "コード", sc.limit_label(max_lines, max_bytes))

if ctx.is_other_agent:
    sc.block(head + """
- grep / rg でエラーや時刻、キーワードを絞り込んでから、Read の offset/limit で必要な範囲だけ読んでください。""")

if kind == "log":
    sc.block(head + """
- grep / rg でエラーや時刻、キーワードを絞り込んでから、Read の offset/limit で必要な範囲だけ読んでください。
- 全体の傾向を知りたい場合は、bulk-reader サブエージェントに具体的な質問を渡してください。""")

sc.block(head + """
- 内容の把握や質問への回答が目的なら、bulk-reader サブエージェントにファイルパスと具体的な質問を渡し、答えだけを受け取ってください。
- 編集・バグ調査・設計判断が目的なら、要約に頼らず、Grep で該当箇所を探して Read の offset/limit で必要な範囲を自分で読んでください。
- ユーザーが全文を読むよう明示的に指示した場合は、offset/limit で分割して読んでください。""")
