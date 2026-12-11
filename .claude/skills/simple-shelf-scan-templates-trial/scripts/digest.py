#!/usr/bin/env python3
"""トライアルのログ・トランスクリプト・コミットを要約し、洗い出しの材料を Markdown で出す。

  digest.py <開始> [<終了>] [--after YYYYMMDD-HHMMSS] [--since <コミット>]

--after   この時刻以降に作られたログを「今回」、それより前の最新を「前回」とする。
          省略時は各フェーズの最新ログを今回、その 1 つ前を前回とする。
--since   このコミットから HEAD までのコミットを調べる（省略時は調べない）。
"""
import argparse
import json
import os
import re
import subprocess
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
LOG_DIR = Path(os.environ.get("CC_TRIAL_LOG_DIR", Path.home() / "claude-trial-logs/simple-shelf-scan"))
LOG_NAME = re.compile(r"^phase(\d+)-(\d{8}-\d{6})\.log$")

# prompts/trial-phase.md「報告」の必須項目。キーワードでの粗い判定。
REPORT_ITEMS = [
    ("実行モデル名", r"モデル"),
    ("完了基準の各項目の結果", r"完了基準"),
    ("自力で回復した失敗・自分で埋めた箇所", r"回復|埋めた"),
    ("直したファイルと patches/", r"直した|修正した|patches"),
    ("ユーザーが手で確認する項目", r"手で確認|手動で確認|手元で確認"),
]

# ツールのエラーを分類する。前回との比較はこの分類で行う。
ERROR_KINDS = [
    ("0 以外の終了コード", r"\AExit code \d+"),
    ("複合コマンド・パイプの拒否", r"multiple operations|contains .*operations"),
    ("出力リダイレクトの拒否", r"redirect"),
    ("権限で拒否", r"requires approval|permission|not allowed|denied"),
    ("フック（shunt-lite・limit-guard）", r"shunt|bulk-reader|limit-guard"),
    ("Edit の置換元が不一致", r"String to replace not found|not unique|matches of the string"),
    ("未読のファイルへの書き込み", r"has not been read|read it first"),
    ("ファイルが無い", r"does not exist|No such file"),
]

TEMPLATE_DIRS_FOR_RULES = ("my-app/",)
TRIAL_WORDS = re.compile(r"prompts/|patches/|トライアル")
HISTORY_WORDS = re.compile(r"\d{4}-\d{2}-\d{2}|\d{1,2}月\d{1,2}日|観測した|トライアルで")
INSTRUCTION_PATHS = ("CLAUDE.md", "my-app/CLAUDE.md", "my-app/docs/", "my-app/phases/", "my-app/.claude/",
                     ".claude/agents/", ".claude/skills/", "prompts/")


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True).stdout


def find_logs(phase, after):
    logs = sorted((m.group(2), p) for p in LOG_DIR.glob(f"phase{phase}-*.log")
                  if (m := LOG_NAME.match(p.name)) and int(m.group(1)) == phase)
    if after:
        cur = [p for s, p in logs if s >= after]
        prev = [p for s, p in logs if s < after]
        return (cur[-1] if cur else None), (prev[-1] if prev else None)
    return (logs[-1][1] if logs else None), (logs[-2][1] if len(logs) > 1 else None)


def read_transcript(log_text):
    m = re.search(r"transcript=(\S+)", log_text.splitlines()[0] if log_text else "")
    if not m:
        return None, []
    path = Path(m.group(1))
    if not path.exists():
        return path, []
    entries = []
    for line in path.read_text(errors="replace").splitlines():
        try:
            entries.append(json.loads(line))
        except json.JSONDecodeError:
            pass
    return path, entries


def tool_calls(entries):
    calls = {}
    for e in entries:
        if e.get("type") != "assistant":
            continue
        for c in (e.get("message", {}).get("content") or []):
            if isinstance(c, dict) and c.get("type") == "tool_use":
                calls[c["id"]] = (c["name"], c.get("input") or {})
    return calls


def tool_errors(entries, calls):
    errors = []
    for e in entries:
        if e.get("type") != "user":
            continue
        content = e.get("message", {}).get("content")
        if not isinstance(content, list):
            continue
        for c in content:
            if isinstance(c, dict) and c.get("type") == "tool_result" and c.get("is_error"):
                body = c.get("content")
                if isinstance(body, list):
                    body = " ".join(x.get("text", "") for x in body if isinstance(x, dict))
                name, inp = calls.get(c.get("tool_use_id"), ("?", {}))
                target = inp.get("command") or inp.get("file_path") or json.dumps(inp, ensure_ascii=False)
                errors.append((name, str(target), str(body or "")))
    return errors


def error_kind(name, body):
    for label, pat in ERROR_KINDS:
        if re.search(pat, body, re.IGNORECASE):
            return label
    return f"その他（{name}）"


def classify_path(path, tracked):
    try:
        rel = str(Path(path).resolve().relative_to(ROOT))
    except ValueError:
        return "リポジトリ外", path
    if rel.startswith("patches/"):
        return "patches/", rel
    if rel.startswith("my-app/"):
        return ("テンプレート" if rel in tracked else "フェーズ生成物"), rel
    return "キット（my-app/ の外）", rel


def one_line(s, n):
    s = s.replace("\n", " ⏎ ")
    return s if len(s) <= n else s[: n - 1] + "…"


def report_section(phase, log, prev, tracked):
    out = [f"## Phase {phase}", ""]
    if not log:
        return out + ["ログがありません。", ""]
    text = log.read_text(errors="replace")
    out.append(f"- ログ: `{log}`" + (f"（前回: `{prev.name}`）" if prev else "（前回なし）"))
    tpath, entries = read_transcript(text)
    out.append(f"- トランスクリプト: `{tpath}`" + ("" if entries else " **（読めません）**"))

    markers = re.findall(r"^\[phase-result\].*$", text, re.MULTILINE)
    out.append(f"- 結末: `{markers[-1]}`" if markers else "- 結末: **結果マーカーなし**（停止・中断・環境の問題を疑う）")

    stamps = [e["timestamp"] for e in entries if e.get("timestamp")]
    models = sorted({e["message"]["model"] for e in entries
                     if e.get("type") == "assistant" and e.get("message", {}).get("model", "").startswith("claude")})
    if stamps:
        t0, t1 = (datetime.fromisoformat(s.replace("Z", "+00:00")) for s in (stamps[0], stamps[-1]))
        out.append(f"- 所要: {int((t1 - t0).total_seconds() // 60)} 分 / モデル: {', '.join(models) or '?'}")

    calls = tool_calls(entries)
    if calls:
        counts = Counter(name for name, _ in calls.values())
        out.append("- ツール呼び出し: " + "、".join(f"{k} {v}" for k, v in counts.most_common()))
    out.append("")

    # 報告の必須項目
    report = text.split("\n", 1)[1] if "\n" in text else ""
    report = report.split("[tool-errors]", 1)[0]
    out.append("### 報告の必須項目（キーワード判定。❌ は本文を読んで確かめる）")
    for label, pat in REPORT_ITEMS:
        out.append(f"- {'✅' if re.search(pat, report) else '❌'} {label}")
    out.append("")

    # ツールのエラー
    errs = tool_errors(entries, calls)
    out.append(f"### ツールのエラー: {len(errs)} 件")
    for name, target, body in errs:
        out.append(f"- [{error_kind(name, body)}] {name}: `{one_line(target, 140)}`")
        out.append(f"  → {one_line(body, 220)}")
    if prev:
        _, pentries = read_transcript(prev.read_text(errors="replace"))
        perrs = tool_errors(pentries, tool_calls(pentries))
        now = Counter(error_kind(n, b) for n, _, b in errs)
        before = Counter(error_kind(n, b) for n, _, b in perrs)
        if now or before:
            out += ["", "前回との比較（分類ごとの件数 前回 → 今回）:"]
            for k in sorted(set(now) | set(before)):
                mark = "再発" if now[k] and before[k] else ("新規" if now[k] else "解消")
                out.append(f"- {mark}: {k} {before[k]} → {now[k]}")
        if not pentries:
            out.append("（前回のトランスクリプトが読めないため比較できません）")
    out.append("")

    # 書き込んだファイル
    groups = {}
    for name, inp in calls.values():
        if name in ("Write", "Edit", "NotebookEdit") and inp.get("file_path"):
            g, rel = classify_path(inp["file_path"], tracked)
            groups.setdefault(g, Counter())[rel] += 1
    # trial-guard がヒアドキュメントを Write に置き換えた分（注記は attachment に残る）
    for e in entries:
        if e.get("type") != "attachment":
            continue
        for m in re.finditer(r'ヒアドキュメントの代わりに Write で書いた（my-app/ から）: ([^\\<"]+)',
                             json.dumps(e, ensure_ascii=False)):
            for f in m.group(1).split(", "):
                if f.strip() and f.strip() != "なし":
                    g, rel = classify_path(str(ROOT / "my-app" / f.strip()), tracked)
                    groups.setdefault(g, Counter())[rel] += 1
    out.append("### 書き込んだファイル（Write / Edit。trial-guard の置き換えを含む）")
    if not groups:
        out.append("- なし")
    for g in ("テンプレート", "patches/", "キット（my-app/ の外）", "リポジトリ外", "フェーズ生成物"):
        if g in groups:
            files = groups[g]
            if g == "フェーズ生成物":
                out.append(f"- {g}: {len(files)} ファイル")
            else:
                out.append(f"- {g}: " + "、".join(f"`{f}`" + (f"×{c}" if c > 1 else "") for f, c in files.items()))
    out.append("")
    return out


def commits_section(since):
    out = [f"## コミット（{since}..HEAD）", ""]
    tracked_at_start = set(git("ls-tree", "-r", "--name-only", since).split("\n"))
    shas = git("rev-list", "--reverse", f"{since}..HEAD").split()
    if not shas:
        return out + ["- なし", ""]
    for sha in shas:
        subject = git("log", "-1", "--format=%s", sha).strip()
        body = git("log", "-1", "--format=%b", sha)
        files = [l.split("\t") for l in git("show", "--name-status", "--format=", sha).splitlines() if l]
        out.append(f"### `{sha[:7]}` {subject}")
        if "Why:" not in body:
            out.append("- ⚠️ 本文に `Why:` がありません")
        for parts in files:
            status, path = parts[0], parts[-1]
            note = ""
            if path.startswith("my-app/") and path not in tracked_at_start and status != "D":
                note = " ⚠️ 開始時点に無かった my-app/ のファイル（フェーズ生成物の混入の疑い）"
            out.append(f"- {status} `{path}`{note}")
        diff = git("show", "--format=", "-U0", sha)
        current = None
        for line in diff.splitlines():
            if line.startswith("+++ b/"):
                current = line[6:]
            elif line.startswith("+") and not line.startswith("+++") and current:
                added = line[1:].strip()
                if current.startswith(TEMPLATE_DIRS_FOR_RULES) and TRIAL_WORDS.search(added):
                    out.append(f"  - ⚠️ my-app/ にトライアル側への言及: `{current}`: {one_line(added, 120)}")
                if current.startswith(INSTRUCTION_PATHS) and HISTORY_WORDS.search(added):
                    out.append(f"  - ⚠️ 指示ファイルに経緯らしき記述: `{current}`: {one_line(added, 120)}")
        out.append("")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("start", type=int)
    ap.add_argument("end", type=int, nargs="?")
    ap.add_argument("--after")
    ap.add_argument("--since")
    a = ap.parse_args()
    tracked = set(git("ls-files", "my-app").split("\n"))
    out = [f"# トライアルの要約（ログ: `{LOG_DIR}`）", ""]
    for phase in range(a.start, (a.end or a.start) + 1):
        log, prev = find_logs(phase, a.after)
        out += report_section(phase, log, prev, tracked)
    if a.since:
        out += commits_section(a.since)
    untracked = [l[3:] for l in git("status", "--porcelain", "--untracked-files=all", "patches").splitlines()]
    out += ["## patches/ の未コミットのファイル", ""] + ([f"- `{p}`" for p in untracked] or ["- なし"])
    print("\n".join(out))


if __name__ == "__main__":
    sys.exit(main())
