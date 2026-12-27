"""在 catalog.py 產生的 PoE 2 詞庫上疊加當季交易資料。

python tools/season.py tw-stats.json en-stats.json
輸入分別為 pathofexile.tw 和 www.pathofexile.com 的 /api/trade2/data/stats。
沿用舊版名稱和等價群組，僅明確對應同一交易 ID 時才加入別名。
"""
from collections import defaultdict
import json
import re
import sys
from pathlib import Path


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def stats(path):
    for group in read(path)["result"]:
        for row in group["entries"]:
            if not row.get("option") and row.get("text"):
                yield row["id"], row["text"]


def season(data, tw, en):
    labels = {(key, text) for text, keys in data["stats"].items() for key in keys}
    labels.update((key, label) for key, label, *_ in data["tradeExtra"])
    old = {key for key, _ in labels}
    entries = list(dict.fromkeys(stats(tw)))
    english = dict(stats(en))
    if len(set(english) & {key for key, _ in entries}) < 6000:
        raise ValueError("請核對繁中及英文的 PoE 2 詞庫")
    # 地圖與區域兩種敘述可能共用一個 ID。也收錄數值在「怪物」前方的換界石詞條。
    map_label = re.compile(r"地圖|換界石|碑牌|^(?:怪物|稀有怪物|傳奇怪物|玩家|區域|深淵坑洞|深淵裂縫)"
                           r"|^(?:增加|減少)?\+?#%(?:更多|魔法|深淵)?(?:怪物|玩家|區域|本區域)"
                           r"|^每有一個已關閉的坑洞|^每10秒玩家和其召喚物|^增加#%維里西姆遺物怪物")
    maps = {key for key, text in entries if key.startswith(("explicit.", "implicit.", "desecrated."))
            and map_label.search(text)}
    out = {"added": [], "aliases": [], "maps": []}
    for key, text in entries:
        if key not in old:
            group = "added"
        elif key in maps:
            group = "maps"
        elif (key, text) not in labels or ".forgemarked|" in key:
            group = "aliases"
        else:
            continue
        out[group].append([key, text, english.get(key, text)])
    return out


def sync(data, intl, tw, en):
    # 交易站改派選項代碼時，不把舊名稱留給另一個天賦。歷史詞綴仍在固定版解析器內。
    local = dict(stats(tw))
    remote = dict(stats(en))
    if len(local.keys() & remote.keys()) < 6000 or len(remote) < len(local):
        raise ValueError("請核對兩服交易資料與順序")
    for text, keys in list(data["stats"].items()):
        active = [k for k in keys if k in local and not ("|" in k and local[k] != text and text.startswith("配置"))]
        if active:
            data["stats"][text] = active
        else:
            del data["stats"][text]
    data["tradeExtra"] = [r for r in data["tradeExtra"] if r[0] in local]
    data["season"] = season(data, tw, en)

    # 只有完整代碼的機制不同、代碼主體及英文敘述皆相同，才借用另一機制的繁中譯名。
    translations = defaultdict(set)
    for key, text in local.items():
        if key in remote:
            translations[key.split(".", 1)[1], remote[key]].add(text)
    refs = {}
    for key, text in remote.items():
        if key not in local:
            labels = translations[key.split(".", 1)[1], text]
            refs[key] = next(iter(labels)) if len(labels) == 1 else None
    intl["stats"] = remote
    intl["intlOnly"] = refs
    intl["statAliases"] = [[k, t] for k, t in dict.fromkeys(stats(en)) if remote[k] != t]


if __name__ == "__main__":
    dest = Path(__file__).resolve().parents[1] / "docs/data/poe2.json"
    data = read(dest)
    en_dest = dest.with_name("poe2-en.json")
    intl = read(en_dest)
    sync(data, intl, *sys.argv[1:])
    en_dest.write_text(json.dumps(intl, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print({k: len({r[0] for r in rows}) for k, rows in data["season"].items()})
    dest.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
