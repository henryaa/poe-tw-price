"""產生兩代的裝備索引。保留同名傳奇的每種底材，排除通貨和任務物品。"""
from collections import defaultdict
import json

from catalog import ROOT, table, trade

# 使用固定資料版本的分類，兩代的中英文名稱及代碼分開保存。
SLOTS = {
    "Boots": ("armour.boots", "鞋子"),
    "Gloves": ("armour.gloves", "手套"),
    "Helmet": ("armour.helmet", "頭盔"),
    "Body Armour": ("armour.chest", "胸甲"),
    "Shield": ("armour.shield", "盾牌"),
    "Buckler": ("armour.buckler", "輕盾"),
    "Focus": ("armour.focus", "法器"),
    "Quiver": ("armour.quiver", "箭袋"),
    "Ring": ("accessory.ring", "戒指"),
    "Amulet": ("accessory.amulet", "項鍊"),
    "Belt": ("accessory.belt", "腰帶"),
    "Jewel": ("jewel", "珠寶"),
    "Abyss Jewel": ("jewel.abyss", "深淵珠寶"),
    "Cluster Jewel": ("jewel.cluster", "星團珠寶"),
    "Bow": ("weapon.bow", "弓"),
    "Crossbow": ("weapon.crossbow", "十字弓"),
    "Spear": ("weapon.spear", "長矛"),
    "Wand": ("weapon.wand", "法杖"),
    "Sceptre": ("weapon.sceptre", "權杖"),
    "Staff": ("weapon.staff", "長杖"),
    "Warstaff": ("weapon.warstaff", "細杖"),
    "Dagger": ("weapon.dagger", "匕首"),
    "Rune Dagger": ("weapon.runedagger", "符文匕首"),
    "Claw": ("weapon.claw", "爪"),
    "Flail": ("weapon.flail", "鏈錘"),
    "Trap": ("weapon.trap", "陷阱"),
    "Talisman": ("weapon.talisman", "魔符"),
    "Flask": ("flask", "藥劑"),
    "Charm": ("flask.charm", "護符"),
    "Tincture": ("tincture", "酊劑"),
    "Fishing Rod": ("weapon.rod", "釣竿"),
}
for hand, key, prefix in (("One", "one", "單手"), ("Two", "two", "雙手")):
    for kind, suffix in (("Sword", "劍"), ("Axe", "斧"), ("Mace", "錘")):
        for sep in (" Hand ", "-Handed "):
            SLOTS[hand + sep + kind] = ("weapon." + key + kind.lower(), prefix + suffix)


def index(game):
    source = table(game, "items")
    refs = {r["refName"]: r for r in source if r.get("name") and r["namespace"] == "ITEM"}
    grouped = defaultdict(dict)
    bases = {}
    for ref, row in refs.items():
        kind = row.get("craftable", {}).get("category")
        if kind in SLOTS:
            bases[row["name"]] = kind
            grouped[kind][(row["name"], "")] = ref
    for row in source:
        if not row.get("name") or row["namespace"] != "UNIQUE":
            continue
        base = refs.get(row["unique"].get("base"), {}).get("name")
        if base in bases:
            grouped[bases[base]][(base, row["name"])] = row["refName"]
    # 台服有些傳奇只出現在交易清單，不能單靠解析器字典推測其底材。
    if game == 2:
        for entry in trade(game, "items"):
            base, name = entry.get("type"), entry.get("name")
            if base in bases and name and entry.get("flags", {}).get("unique") and not entry.get("disc"):
                grouped[bases[base]].setdefault((base, name), "")
    result = []
    for kind, (code, label) in SLOTS.items():
        if kind not in grouped:
            continue
        if kind == "Warstaff" and game == 1:
            label = "征戰長杖"
        values = [[base, name, ref] for (base, name), ref in grouped[kind].items()]
        result.append([code, label, kind, values])
    assert len({x[0] for x in result}) == len(result)
    print(game, len(result), sum(len(group[3]) for group in result))
    return result


if __name__ == "__main__":
    dest = ROOT / "docs" / "data" / "finder.json"
    data = {g: index(g) for g in (1, 2)}
    dest.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
