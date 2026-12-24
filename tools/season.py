"""在 catalog.py 產生的 PoE 2 詞庫上疊加當季交易資料。

python tools/season.py tw-stats.json en-stats.json
輸入分別為 pathofexile.tw 和 www.pathofexile.com 的 /api/trade2/data/stats。
沿用舊版名稱和等價群組，僅明確對應同一交易 ID 時才加入別名。
"""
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
        if key not in english:
            continue
        if key not in old:
            group = "added"
        elif key in maps:
            group = "maps"
        elif (key, text) not in labels or ".forgemarked|" in key:
            group = "aliases"
        else:
            continue
        out[group].append([key, text, english[key]])
    return out


if __name__ == "__main__":
    dest = Path(__file__).resolve().parents[1] / "docs/data/poe2.json"
    data = read(dest)
    data["season"] = season(data, *sys.argv[1:])
    print({k: len({r[0] for r in rows}) for k, rows in data["season"].items()})
    dest.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
