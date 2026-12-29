"""Build ordinary item pools from the pinned PoB 2 archive without executing Lua.
Run python -B tools/forge_pool.py --pob PATH --weights-dir DIR. No download or game access.
"""
import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile

DATA = Path(__file__).resolve().parents[1] / "docs" / "data"
SHA = "4dfb354faa4be433d7de7b48478b406c591117d24daab57d10a6db9d0ff96358"
MOD = re.compile(
    r'\s*\["(\w+)"\] = \{ type = "(Prefix|Suffix)", affix = "[^"]*", '
    r'(.*?)statOrder = .*?level = (\d+), group = "([^"]+)", '
    r'weightKey = \{([^}]+)\}, weightVal = \{([^}]+)\}, '
    r'(?:tags = \{(.*?)\}, )?modTags = \{(.*?)\}, tradeHashes = (.*)')
NUM = re.compile(r'\+?(?:\(([\d.]+)-([\d.]+)\)|(\d+(?:\.\d+)?))')


def quoted(s):
    return re.findall(r'"([^"]*)"', s or '')


def base_tags(z):
    bases = defaultdict(set)
    for path in sorted(z.namelist()):
        if not re.fullmatch(r'Data/Bases/[a-z]+\.lua', path):
            continue
        lua = z.read(path).decode('utf8').replace('\r', '')
        for chunk in re.split(r'^itemBases\[', lua, flags=re.M)[1:]:
            name = re.search(r'\bname = "([^"]+)"', chunk)
            kind = re.search(r'\btype = "([^"]+)"', chunk)
            tags = re.search(r'\btags = \{([^}]+)\}', chunk)
            if name and kind and tags:
                bases[name[1]].add((kind[1], frozenset(re.findall(r'(\w+) = true', tags[1]))))
    return bases


def stat_labels():
    trade = json.loads((DATA / 'poe2.json').read_bytes())
    names = defaultdict(list)
    for label, codes in trade['stats'].items():
        for code in codes:
            if code.startswith('explicit.stat_'):
                names[code[14:]].append(label)
    for code, label in trade['tradeExtra']:
        if code.startswith('explicit.stat_'):
            names[code[14:]].append(label)
    return names


def pattern(text):
    rolls = []

    def number(m):
        lo, hi, exact = m.groups()
        rolls.append([json.loads(lo or exact), json.loads(hi or exact)])
        return '#'

    return NUM.sub(number, text), rolls


from forge_weights import apply_weights, fit_profiles


def build(path, folder):
    with path.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != SHA:
            raise ValueError('PoB 2 v0.26.0 封存雜湊不符')
    with ZipFile(path) as z:
        bases = base_tags(z)
        source = z.read('Data/ModItem.lua').decode('utf8')
    equipment = json.loads((DATA / 'equipment.json').read_bytes())
    if equipment['version'] != '0.26.0':
        raise ValueError('底材與 PoB 資料版本不符')
    labels = stat_labels()
    raw = []
    used_keys = set()
    for line in source.splitlines():
        if 'statOrder =' not in line:
            continue
        code, kind, body, level, group, keys, values, adds, tags, hashes = MOD.fullmatch(line).groups()
        weights = list(zip(quoted(keys), map(int, re.findall(r'\d+', values)), strict=True))
        if not any(w for _, w in weights):
            continue
        used_keys.update(k for k, _ in weights)
        by_text = {s: key for key, section in re.findall(r'\[(\d+)\] = \{ ([^}]+)\}', hashes)
                   for s in quoted(section)}
        parts = []
        for text in quoted(body):
            key = by_text.get(text, '')
            template, rolls = pattern(text)
            aliases = [label for label in labels[key] if label.count('#') == len(rolls)]
            # Trade stores several reductions as negative increases. Present the
            # roll as a positive reduction, never as an increase in requirements.
            if ' reduced ' in template.lower():
                aliases = [s.replace('增加', '減少') for s in aliases]
            if key == '145581225':
                aliases = [s.replace('任何藥劑', '任何魔力藥劑') for s in aliases]
            aliases = [s.removesuffix(' (部分)') for s in aliases]
            # Trade fixes the second number to 2, which is not a roll.
            if key == '2910761524' and rolls[-1] == [2, 2]:
                aliases = [label.replace('額外2個', '額外#個') for label in labels[key]]
            # Do not reverse the equipment dictionary: its map and negative
            # pseudo-stat aliases can share English wording with ordinary mods.
            parts.append([key, list(dict.fromkeys(aliases)), template, rolls])
        raw.append(([code, group, kind[0], int(level), quoted(tags), parts, quoted(adds)], weights))

    # Match PoB's ordered first applicable key. A zero before a positive is a veto.
    rows, row_ids, pools, by_tags, names = [], {}, [], {}, {}
    genesis = []
    for name, variants in sorted(bases.items()):
        if len(variants) != 1:
            continue
        kind, tags = next(iter(variants))
        match = tags & used_keys
        if not match or match == {'default'}:
            continue
        if match not in by_tags:
            pool, extra = [], []
            natural = match - {'genesis_tree_caster','genesis_tree_minion'}
            for row, weights in raw:
                for i, (key, value) in enumerate(weights):
                    if key not in match:
                        continue
                    if value:
                        if row[0] not in row_ids:
                            row_ids[row[0]] = len(rows)
                            rows.append(row)
                        # A mod can grant tags which prohibit other spell families.
                        veto = [k for k, weight in weights[:i] if not weight and k.startswith('no_')]
                        # Re-evaluate the ordered rules without genesis tags.
                        ordinary = next((w for k,w in weights if k in natural), 0)
                        if ordinary:
                            pool.append([row_ids[row[0]], None, veto])
                        else:
                            extra.append([row_ids[row[0]], None, veto])
                    break
            idx = next((i for i,v in enumerate(pools) if v == pool and genesis[i] == extra),None)
            if idx is None:
                idx = len(pools)
                pools.append(pool)
                genesis.append(extra)
            by_tags[match] = idx
        index = by_tags[match]
        if pools[index]:
            names[name] = [equipment['names'].get(name, name), index, kind]
    data = dict(version='0.26.0', sha256=SHA, source='Path of Building Community PoE2 / Data/ModItem.lua',
                genesis=genesis,
                bases=names, pools=pools, rows=rows)
    apply_weights(data, folder, labels)
    fit_profiles(data)
    out = DATA / 'forge.json'
    out.write_bytes(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
    print(len(names), 'bases', len(pools), 'pools', len(rows), 'mods',
          sum(len(row[5]) > 1 for row in rows), 'hybrids', out.stat().st_size, 'bytes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--pob', type=Path, required=True)
    parser.add_argument('--weights-dir',type=Path,required=True)
    args=parser.parse_args()
    build(args.pob,args.weights_dir)
