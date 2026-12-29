"""Generate deterministic essence outcomes and the PoB veiled *catalogue*.

python -B tools/forge_special.py --pob PATH
Uses data, not Lua execution. Game data (c) Grinding Gear Games, see NOTICE.md.
Only PoB rows with both generation side and group are actionable. Currency
drop levels (tierLevel) are not treated as modifier levels.
"""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile

DATA = Path(__file__).resolve().parents[1] / 'docs' / 'data'
SHA = '4dfb354faa4be433d7de7b48478b406c591117d24daab57d10a6db9d0ff96358'
ROLL = re.compile(r'\+?(?:\(([\d.]+)-([\d.]+)\)|(\d+(?:\.\d+)?))')
# These outcomes cannot be represented by a single known, removable mod.
UNSUPPORTED = {
    '深淵精髓': '深淵領主印記未指定前後綴',
    '裂痕精髓': '另有破裂工藝規則',
    '譫妄精髓': '隨機核心天賦',
    '完美無限精髓': '隨機屬性',
    **{t + '無限精髓': '隨機屬性' for t in ('低階', '', '高階')},
    **{t + '強化精髓': '依防禦類型變動' for t in ('低階', '', '高階')},
}


def stat_index(trade):
    by_code = defaultdict(list)
    for label, codes in trade['stats'].items():
        for code in codes:
            by_code[code].append(label)
    for code, label in trade['tradeExtra']:
        by_code[code].append(label)
    return by_code


def parse_mod(line, labels, veil=False):
    code, kind, body, level, group = re.search(
        r'\["([^"]+)"\] = \{ type = "(Prefix|Suffix)", affix = "[^"]*", '
        r'(.*?)statOrder = .*?level = (\d+), group = "([^"]+)"', line).groups()
    tags = re.findall(r'"([^"]+)"', re.search(r'modTags = \{(.*?)\}', line)[1])
    # Some stat lines wrap across two Lua strings but share one trade hash.
    keys = {' '.join(re.findall(r'"([^"]+)"', block)): h
            for h, block in re.findall(r'\[(\d+)\] = \{ (.*?) \}', line)}
    parts = []
    if ' '.join(keys) == ' '.join(re.findall(r'"([^"]+)"', body)):
        texts = list(keys)
    else:
        texts = re.findall(r'"([^"]+)"', body)
    for raw in texts:
        bounds = []

        def number(m):
            lo, hi, exact = m.groups()
            bounds.append([json.loads(lo or exact), json.loads(hi or exact)])
            return '#'

        # Do not present unresolved export placeholders as numeric zero.
        en = ROLL.sub(number, re.sub(r'\{\d+:[^}]*\}', '?', raw))
        key = keys.get(raw)
        trade_id = ('desecrated' if veil else 'explicit') + '.stat_' + str(key)
        candidates = labels.get(trade_id, [])
        if not candidates and veil:
            candidates = labels.get('explicit.stat_' + str(key), [])
            trade_id = ''
        # Fixed distances, combo counts, etc. are not numeric rolls in TW.
        if bounds and bounds[-1][0] == bounds[-1][1] and any(
                t.count('#') == len(bounds)-1 and str(bounds[-1][0]) in t for t in candidates):
            en = en[:en.rfind('#')] + str(bounds.pop()[0]) + en[en.rfind('#')+1:]
        aliases = [s.removesuffix(' (部分)') for s in candidates
                   if s.count('#') == len(bounds) and '?' not in en]
        if ' reduced ' in en.lower():
            aliases = [s.replace('增加', '減少') for s in aliases]
        if not aliases and not veil:
            raise ValueError(f'缺少精髓繁中對應 {code} {raw}')
        parts.append([trade_id if aliases else '', list(dict.fromkeys(aliases)), en, bounds])
    if not parts:
        raise ValueError(code)
    return dict(mod=code, group=group, side=kind[0], level=int(level), tags=tags, stats=parts)


def get_bases(z):
    bases = defaultdict(set)
    for path in sorted(z.namelist()):
        if not re.fullmatch(r'Data/Bases/[a-z]+\.lua', path):
            continue
        for block in re.split(r'^itemBases\[', z.read(path).decode(), flags=re.M)[1:]:
            name = re.search(r'\bname = "([^"]+)"', block)
            kind = re.search(r'\btype = "([^"]+)"', block)
            keys = re.search(r'\btags = \{([^}]+)\}', block)
            if not (name and kind and keys):
                continue
            tags = frozenset(re.findall(r'(\w+) = true', keys[1]))
            cls = kind[1]
            if cls == 'Staff' and 'warstaff' in tags:
                cls = 'Warstaff'
            elif cls == 'Trap':
                cls = 'TrapTool'
            elif cls == 'Shield':
                cls = next((name for tag, name in [('buckler', 'Buckler'), ('targe', 'Targe'),
                           ('crest', 'CrestShield'), ('str_shield', 'TowerShield')] if tag in tags), '')
            bases[name[1]].add((cls, tags))
    return bases


def build(path):
    with path.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != SHA:
            raise ValueError('PoB 2 v0.26.0 SHA-256 不符')
    with ZipFile(path) as z:
        bases = get_bases(z)
        essence = z.read('Data/Essence.lua').decode().splitlines()
        items = z.read('Data/ModItem.lua').decode().splitlines()
        veiled = z.read('Data/ModVeiled.lua').decode().splitlines()
    equip = json.loads((DATA / 'equipment.json').read_bytes())
    if equip['version'] != '0.26.0':
        raise ValueError('底材版本不符')
    trade = json.loads((DATA / 'poe2.json').read_bytes())
    labels = stat_index(trade)
    currencies = {v[1]: name for name, v in trade['items'].items()
                  if len(v) > 1 and v[0] == '交換' and name.endswith('精髓')}
    mods = {l.split('"')[1]: l for l in items if l.startswith('\t["')}
    rows, classes, missing = {}, defaultdict(list), {}
    for line in essence:
        if 'mods = {' not in line:
            continue
        title = re.search(r'name = "([^"]+)"', line)[1]
        currency = currencies[title.lower().replace(' ', '-')]
        if currency in UNSUPPORTED:
            missing[currency] = UNSUPPORTED[currency]
            continue
        mode = 'replace' if 'CurrencyCorruptedEssence' in line or title.startswith('Perfect ') else 'upgrade'
        for cls, code in re.findall(r'\["([^"]+)"\] = "([^"]+)"', line):
            key = currency + ':' + code
            if key not in rows:
                rows[key] = dict(**parse_mod(mods[code], labels), essence=currency, mode=mode)
            classes[cls].append(key)

    # The export includes abyss jewels with no generation, outside the scope
    # of the equipment crafting workflow. 0/1 values are not real roll odds.
    veil, rules = {}, {}
    for line in veiled:
        if not re.search(r'type = "(Prefix|Suffix)"', line):
            continue
        row = parse_mod(line, labels, True)
        keys = re.findall(r'"([^"]+)"', re.search(r'weightKey = \{([^}]+)\}', line)[1])
        vals = list(map(int, re.findall(r'\d+', re.search(r'weightVal = \{([^}]+)\}', line)[1])))
        rules[row['mod']] = list(zip(keys, vals, strict=True))
        veil[row['mod']] = row
    pools, by_tags, names = [], {}, {}
    for name, variants in sorted(bases.items()):
        if len(variants) != 1:
            continue
        cls, tags = next(iter(variants))
        if cls not in classes:
            continue
        if tags not in by_tags:
            pool = [code for code, pairs in rules.items()
                    if next((v for k, v in pairs if k in tags), 0) > 0]
            if pool not in pools:
                pools.append(pool)
            by_tags[tags] = pools.index(pool)
        names[name] = [equip['names'].get(name, name), cls, by_tags[tags]]
    available = {k for pool in pools for k in pool}
    data = dict(version='0.26.0', sha256=SHA, source='PoB 2 Data/Essence.lua, ModItem.lua, ModVeiled.lua, Bases',
                reference='https://poe2db.tw/tw/Essence', unsupported=missing,
                note='只列快照可核對的指定詞。以詞等保守篩選。褻瀆僅為特殊揭露候選，不等於完整揭露池或權重。',
                classes=classes, rows=rows, bases=names, pools=pools,
                veiled={k: row for k, row in veil.items() if k in available})
    out = DATA / 'forge-special.json'
    out.write_bytes(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
    print(len(names), 'bases', len({v['essence'] for v in rows.values()}), 'essences',
          len(rows), 'outcomes', len(available), 'veiled mods', out.stat().st_size, 'bytes')


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--pob', type=Path, required=True)
    build(p.parse_args().pob)
