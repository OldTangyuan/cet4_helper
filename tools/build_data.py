#!/usr/bin/env python3
"""从 ecdict.csv 生成前端使用的词库数据文件（data/cet4.js、data/dict.js）。

用法:
    python tools/build_data.py                 # 默认生成四级核心词库 + 常用查询词库
    python tools/build_data.py --tag cet6      # 换一个考试标签作为核心词库
    python tools/build_data.py --frq 20000     # 放宽查询词库的词频范围
    python tools/build_data.py --encoding gbk  # 源文件不是 UTF-8 时指定编码（默认自动识别）
"""

import argparse
import csv
import json
import os
import sys

csv.field_size_limit(10 ** 9)

FIELDS = ["word", "phonetic", "translation", "definition",
          "collins", "oxford", "tag", "bnc", "frq", "exchange"]
NUMERIC = ("collins", "oxford", "bnc", "frq")
REQUIRED = ("word", "translation")


def to_int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def cjk_count(text):
    return sum(1 for ch in text if "\u4e00" <= ch <= "\u9fff")


def sniff_encoding(path, forced):
    """识别源文件编码。

    GBK 的字节序列有时恰好是合法 UTF-8（例如“喂”的 GBK 字节会解成希腊字母），
    按 UTF-8 读取不会报错但会静默乱码，所以对候选编码各读一段样本，
    取解出汉字最多的那个；纯英文文件两者汉字数都是 0，保留排在前面的 UTF-8。
    """
    if forced and forced != "auto":
        return forced
    best, best_score = None, -1
    for enc in ("utf-8-sig", "gb18030"):
        try:
            with open(path, newline="", encoding=enc) as f:
                sample = f.read(400000)
        except UnicodeDecodeError:
            continue
        score = cjk_count(sample)
        if score > best_score:
            best, best_score = enc, score
    if not best:
        raise SystemExit("无法识别 %s 的编码，请用 --encoding 指定（如 gbk / gb18030 / utf-8）" % path)
    return best


def clean(row):
    """字段规整：CSV 中的换行是字面量 \\n，需要还原成真实换行。"""
    out = []
    for f in FIELDS:
        v = str(row.get(f, "") or "").strip()
        if f in ("translation", "definition"):
            v = v.replace("\\r\\n", "\n").replace("\\n", "\n").replace("\\r", "\n")
            v = "\n".join(line.strip() for line in v.split("\n") if line.strip())
        out.append(v)
    return out


def read_rows(path, encoding, report):
    """逐行读取，跳过会污染词库的畸形行。

    csv.DictReader 按 RFC4180 解析，带引号的字段里的逗号、双引号、换行都能正确还原；
    真正危险的是字段含逗号却没加引号——整行会静默右移，释义、标签、词频全部串列。
    这里用“列数是否与表头一致”和“数值列是否为数字”把这类行拦下来。
    """
    with open(path, newline="", encoding=encoding) as f:
        reader = csv.DictReader(f)
        header = reader.fieldnames or []
        missing = [c for c in REQUIRED if c not in header]
        if missing:
            raise SystemExit("CSV 缺少必需列 %s（实际表头: %s）" % (", ".join(missing), ", ".join(header)))
        present = [c for c in FIELDS if c in header]

        for row in reader:
            word = (row.get("word") or "").strip()
            if not word:
                report["empty"] += 1
                continue
            if None in row or any(row.get(c) is None for c in present):
                report["shape"].append(word)
                continue
            if any((row.get(c) or "").strip() and not (row.get(c) or "").strip().isdigit()
                   for c in NUMERIC if c in present):
                report["numeric"].append(word)
                continue
            row["word"] = word
            yield row


def sort_by_frequency(rows):
    """词频越小越常用，缺失词频的排在最后。"""
    return sorted(rows, key=lambda r: (to_int(r["frq"]) or 10 ** 9,
                                       to_int(r["bnc"]) or 10 ** 9,
                                       r["word"]))


def write_js(path, var_name, rows, note):
    payload = {"fields": FIELDS, "rows": rows}
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write("/* %s\n   由 tools/build_data.py 生成，请勿手改 */\n" % note)
        f.write("window.%s = %s;\n" % (var_name, body))
    return os.path.getsize(path)


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default=os.path.join(here, "..", "ecdict.csv"))
    parser.add_argument("--encoding", default="auto",
                        help="源文件编码，默认 auto（自动识别 UTF-8 / GB18030）")
    parser.add_argument("--tag", default="cet4,gk,zk",
                        help="核心词库使用的标签，多个用逗号分隔。默认取中考+高考+四级并集，"
                             "因为 ECDICT 的 cet4 标签不含 go/make 这类基础词")
    parser.add_argument("--frq", type=int, default=8000,
                        help="查询词库包含词频排名在此数值以内的词")
    parser.add_argument("--out", default=os.path.join(here, "..", "data"))
    args = parser.parse_args()

    encoding = sniff_encoding(args.src, args.encoding)
    report = {"empty": 0, "shape": [], "numeric": []}
    core_tags = [t for t in args.tag.split(",") if t]
    core, common = [], []
    seen_core, seen_common = set(), set()

    try:
        for row in read_rows(args.src, encoding, report):
            tags = row["tag"].split()
            key = row["word"].lower()
            if any(t in tags for t in core_tags) and key not in seen_core:
                seen_core.add(key)
                core.append(clean(row))

            frq, bnc = to_int(row["frq"]), to_int(row["bnc"])
            in_common = (row["tag"] or row["collins"] or row["oxford"]
                         or 0 < frq <= args.frq or 0 < bnc <= args.frq)
            if in_common and key not in seen_common:
                seen_common.add(key)
                common.append(clean(row))
    except UnicodeDecodeError:
        raise SystemExit("按 %s 读取 %s 时解码失败，请用 --encoding 指定正确编码" % (encoding, args.src))

    core.sort(key=lambda r: (to_int(r[8]) or 10 ** 9, to_int(r[7]) or 10 ** 9, r[0]))
    common.sort(key=lambda r: (to_int(r[8]) or 10 ** 9, to_int(r[7]) or 10 ** 9, r[0]))

    core_size = write_js(os.path.join(args.out, "cet4.js"), "CET4_CORE", core,
                         "核心词库（标签: %s）" % args.tag)
    dict_size = write_js(os.path.join(args.out, "dict.js"), "CET4_DICT", common,
                         "常用查询词库（标签词 + 柯林斯/牛津词 + 词频前 %d）" % args.frq)

    print("源文件编码: %s" % encoding)
    if report["empty"]:
        print("已跳过 %d 行（单词为空）" % report["empty"])
    for label, words in (("列数与表头不符", report["shape"]), ("数值列不是数字", report["numeric"])):
        if words:
            print("已跳过 %d 行（%s，可能整行串列），示例: %s"
                  % (len(words), label, ", ".join(words[:5])))

    print("核心词库 %s: %d 词, %.2f MB" % (args.tag, len(core), core_size / 1e6))
    print("查询词库: %d 词, %.2f MB" % (len(common), dict_size / 1e6))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
