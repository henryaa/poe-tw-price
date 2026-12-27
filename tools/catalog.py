"""從固定版本產生繁中索引。只收錄名稱、交易代號及可辨識的詞綴。"""
import json
import sys
from pathlib import Path
from urllib.request import urlopen

REV = "2c6bd1ee600d420138133f2da322830abd97687a"
ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/"build"/"ref"
CACHE.mkdir(parents=True, exist_ok=True)


def read(game, path):
    rel = f"data/poe{game}/{path}"
    file = CACHE/rel.replace("/", "-")
    if not file.exists():
        with urlopen(f"https://raw.githubusercontent.com/Hsiung-Shao/exile-appraiser/{REV}/{rel}", timeout=40) as r:
            file.write_bytes(r.read())
    return file.read_text("utf-8")


def table(game, kind):
    return [json.loads(line) for line in read(game, f"cmn-Hant/{kind}.ndjson").splitlines() if line.strip()]


def trade(game, kind):
    data = json.loads(read(game, f"trade/tw/{kind}.json"))
    return [item for group in data["result"] for item in group["entries"]]


def build(g):
    source = table(g, "items")
    bases = {x["refName"]:x["name"] for x in source if x.get("namespace")=="ITEM" and x.get("name")}
    exchange = {x["text"]:x["id"] for x in trade(g,"static") if x.get("id") and x.get("text")} if g==2 else {}
    items = {}
    unique_bases = {}

    def add_unique(name, base):
        # 只輸入名稱時，僅有唯一底材才可自動指定。避免最後一筆符鍛／符煉資料覆蓋原版。
        options = unique_bases.setdefault(name, set())
        if base:
            options.add(base)
        items[name] = ["傳奇", next(iter(options)) if len(options) == 1 else ""]

    for row in source:
        name, kind = row.get("name"), row["namespace"]
        if not name or kind not in ("GEM","ITEM","UNIQUE","DIVINATION_CARD"):
            continue
        if kind == "UNIQUE":
            add_unique(name, bases.get(row["unique"].get("base")))
        elif kind == "GEM":
            items[name] = ["寶石"]
        else:
            tag = exchange.get(name) if g==2 else row.get("tradeTag")
            if tag and (g==2 or row.get("exchangeable") or tag in ("chaos","divine","exalted")):
                items[name] = ["交換",tag]
            elif name not in items:
                items[name] = ["底材" if row.get("craftable") else "物品"]
    if g==2:
        # 解析器與交易站有時使用同一底材的不同譯名，單一底材以交易站稱呼為準。
        source_multi = {name for name, options in unique_bases.items() if len(options) > 1}
        unique_bases.clear()
        for entry in trade(g, "items"):
            if entry.get("name") and entry.get("flags",{}).get("unique"):
                if entry["name"] not in source_multi:
                    add_unique(entry["name"], entry["type"])
            elif entry.get("type"):
                items.setdefault(entry["type"], ["物品"])
        for name, tag in exchange.items():
            if items.get(name,[""])[0] not in ("傳奇","寶石"):
                items[name] = ["交換",tag]
    entries = trade(g, "stats")
    by_id = {r["id"]:r["text"] for r in entries
             if r.get("type") in ("explicit","implicit","fractured","crafted","rune","desecrated","enchant")
             and not r.get("option") and r.get("text") and "\n" not in r["text"]}
    formats = {}
    for key, label in by_id.items():
        formats.setdefault(label, []).append(key)
    equivalents = []
    for stat in table(g, "stats"):
        groups = ((stat.get("trade") or {}).get("ids") or {}).values()
        # 例如二代的精魂。只合併解析資料明列為同一條、同機制且台服同名的代碼。
        for group in groups:
            if not group or len(set(group))<2 or not all(key in by_id for key in group):
                continue
            names = {by_id[key] for key in group}
            sources = {key.split('.')[0] for key in group}
            if len(names)==len(sources)==1 and group not in equivalents:
                equivalents.append(group)
        ids = [lst[0] for lst in groups
               if lst and len(lst)==1 and lst[0] in by_id]
        if not ids:
            continue
        for m in stat.get("matchers",[]):
            label = m.get("string")
            if label and "\n" not in label and not m.get("negate") and "value" not in m:
                formats.setdefault(label, []).extend(ids)
    # 解析索引已經收錄大部分交易詞綴。補上合計、多行、選項和別名，
    # 不讓手選專用的詞綴參與物品文字解析。增幅等分類以交易 ID 為準。
    extra, first, preferred = [], {}, {}
    for label, ids in formats.items():
        for key in ids:
            first.setdefault(key, label)
    for entry in entries:
        key, text = entry["id"], entry["text"]
        options = entry.get("option", {}).get("options", [])
        if key in first:
            # 別名可供搜尋，顯示及上下限以台服的數值格式為準。
            if key not in preferred or '#' in text:
                preferred[key] = text
        if key in formats.get(text, []) and not options:
            continue
        row = [key, text]
        if options:
            row.append([[opt["id"], opt["text"]] for opt in options])
        extra.append(row)
    extra_keys = {row[0] for row in extra}
    overrides = [[key, label] for key,label in preferred.items() if first[key]!=label or key in extra_keys]
    data = dict(items=items, stats={s:list(dict.fromkeys(v)) for s,v in formats.items()},
                tradeExtra=overrides+extra, tradeEquivalents=equivalents)
    dest=ROOT/"docs"/"data"/f"poe{g}.json"
    # 固定版索引重建時保留當季增補；換季再以 tools/season.py 更新。
    if g==2 and dest.exists():
        current=json.loads(dest.read_text(encoding="utf-8")).get("season")
        if current:
            data["season"]=current
    dest.parent.mkdir(exist_ok=True, parents=True)
    dest.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    print(g, len(items), len(formats), dest.stat().st_size)


if __name__=="__main__":
    for game in (1,2):
        build(game)
