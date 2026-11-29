#!/usr/bin/env python3
# 説明は同じディレクトリの README.md

import os
import re
import shlex
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shunt_common as sc  # noqa: E402

READERS = {"cat", "less", "more", "bat", "nl"}
HEAD_TAIL = {"head", "tail"}
PASSTHROUGH = {"tee"}
SEPARATORS = {"&&", "||", ";", "&"}
OUT_REDIRECTS = {">", ">>", ">|", "&>", "&>>"}
CONTEXT_TARGETS = {"/dev/stdout", "/dev/tty", "/dev/stderr"}

data = sc.load_input()
ctx = sc.Context(data)
if ctx.skip_all:
    sys.exit(0)

command = str((data.get("tool_input") or {}).get("command") or "")
if not command.strip():
    sys.exit(0)
cwd = data.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()


def tokenize(line):
    lexer = shlex.shlex(line, posix=True, punctuation_chars=True)
    lexer.whitespace_split = True
    return list(lexer)


def statements(cmd):
    for line in cmd.splitlines():
        try:
            tokens = tokenize(line)
        except ValueError:
            continue
        stmt, stage = [], []
        for tok in tokens:
            if tok in SEPARATORS:
                if stage:
                    stmt.append(stage)
                if stmt:
                    yield stmt
                stmt, stage = [], []
            elif tok == "|":
                if stage:
                    stmt.append(stage)
                stage = []
            else:
                stage.append(tok)
        if stage:
            stmt.append(stage)
        if stmt:
            yield stmt


def split_redirects(stage):
    words, inputs, to_file = [], [], False
    i = 0
    while i < len(stage):
        tok = stage[i]
        nxt = stage[i + 1] if i + 1 < len(stage) else None
        if tok in OUT_REDIRECTS or tok == ">&":
            stderr_only = bool(words) and words[-1] == "2"
            if stderr_only:
                words.pop()
            elif tok == ">&" and nxt is not None and nxt.isdigit():
                pass
            elif nxt is not None and nxt not in CONTEXT_TARGETS:
                to_file = True
            i += 2
            continue
        if tok == "<":
            if nxt is not None:
                inputs.append(nxt)
            i += 2
            continue
        words.append(tok)
        i += 1
    return words, inputs, to_file


def prog(words):
    words = [w for w in words if not re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", w)]
    return (os.path.basename(words[0]), words[1:]) if words else ("", [])


def parse_head_tail(name, args):
    mode, count, files = "lines", "10", []
    i = 0
    while i < len(args):
        a = args[i]
        if a in ("-n", "-c", "--lines", "--bytes") and i + 1 < len(args):
            mode = "bytes" if a in ("-c", "--bytes") else "lines"
            count = args[i + 1]
            i += 2
            continue
        m_lines = re.match(r"^(?:-n|--lines=)(.+)$", a)
        m_bytes = re.match(r"^(?:-c|--bytes=)(.+)$", a)
        if m_lines:
            mode, count = "lines", m_lines.group(1)
        elif m_bytes:
            mode, count = "bytes", m_bytes.group(1)
        elif re.match(r"^-\d+$", a):
            mode, count = "lines", a[1:]
        elif not a.startswith("-"):
            files.append(a)
        i += 1
    from_start = (name == "tail" and count.startswith("+")) or \
                 (name == "head" and count.startswith("-"))
    try:
        n = int(re.sub(r"^[+-]", "", count))
    except ValueError:
        n = 10
    return mode, n, from_start, files


def resolve(arg):
    path = os.path.expanduser(arg)
    if not os.path.isabs(path):
        path = os.path.join(cwd, path)
    if os.path.isfile(path) and not sc.is_binary(path):
        return path
    return None


def estimate(path, max_bytes, mode="lines", n=None, from_start=True):
    size, lines = sc.file_stats(path, max_bytes)
    if n is None or from_start:
        return lines, size
    if mode == "bytes":
        return None, min(n, size)
    out_lines = n if lines is None else min(n, lines)
    return out_lines, min(size, out_lines * sc.avg_line_bytes(path))


hits = []
for stmt in statements(command):
    parsed = [split_redirects(stage) for stage in stmt]
    if parsed[-1][2]:
        continue
    progs = [prog(words) for words, _, _ in parsed]
    names = [p[0] for p in progs]
    allowed = READERS | HEAD_TAIL | PASSTHROUGH
    if len(stmt) > 1 and any(n not in allowed for n in names):
        continue

    limit = None
    for name, args in progs[1:]:
        if name in HEAD_TAIL:
            mode, n, from_start, _ = parse_head_tail(name, args)
            if mode == "lines" and not from_start:
                limit = n if limit is None else min(limit, n)

    name, args = progs[0]
    inputs = parsed[0][1]
    try:
        if name in READERS:
            targets = [a for a in args if not a.startswith("-")] + inputs
            how = None
        elif name in HEAD_TAIL:
            mode, n, from_start, files = parse_head_tail(name, args)
            targets = files + inputs
            how = (mode, n, from_start)
        else:
            continue
        for arg in targets:
            path = resolve(arg)
            if not path:
                continue
            limits = sc.limits_for(path, ctx)
            if limits is None:
                continue
            max_lines, max_bytes, kind = limits
            if how is None:
                lines, size = estimate(path, max_bytes, "lines", limit, limit is None)
            else:
                lines, size = estimate(path, max_bytes, *how)
                if limit is not None and lines is not None:
                    lines = min(lines, limit)
            if sc.over(lines, size, max_lines, max_bytes):
                label = "ログ・生成ファイル" if kind == "log" else "コード"
                hits.append("{}（{}、約 {} を出力、上限 {}）".format(
                    arg, label, sc.describe(size, lines), sc.limit_label(max_lines, max_bytes)))
    except OSError:
        continue

if hits:
    msg = "[shunt-lite/{}] 大きな出力になるコマンドを止めました: {}\n".format(
        ctx.mode_label, ", ".join(hits))
    msg += "- ログの調査なら、grep / rg でエラーや時刻を絞り込むか、tail -n 200 程度から確認してください。\n"
    msg += "- 特定の範囲を読むなら Read の offset/limit を使ってください。\n"
    msg += "- ファイルに書き出すだけなら、出力をリダイレクト（> ファイル名）すれば止まりません。\n"
    if not ctx.is_other_agent:
        msg += "- コードの内容把握が目的なら、bulk-reader サブエージェントに質問を渡してください。\n"
    sc.block(msg)
sys.exit(0)
