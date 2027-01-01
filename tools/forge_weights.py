"""Offline calibration of the 星衡 family and tier model against community estimates.

Input: private working directory containing coe-1.0.1.1.json (the JSON value
of coedata, not executed), plus five tw-*.json tables. Never run remote JS.
Source and redistribution notes are in NOTICE.md.
"""
import hashlib
import json
import re
from collections import Counter, defaultdict

PATCH = '1.0.1.1'
DIGEST = '69a7b9f5ec8d3623cee3132bdb6ea00ee355f71371b97a32686904dbd0537f62'
TW = {33:'rings', 34:'amulets', 35:'belts', 56:'sceptres', 57:'bows'}
SOURCE = 'https://beta.craftofexile.com/json/poe2/1.0.1.1/data.json?v=1798083935'


def compare_tw(folder, cls, table, families):
    # Family names here are CoE's game families, not the display/rank group
    # from PoB. Never collapse ambiguous family + side + level matches.
    src = folder / ('tw-' + TW[cls] + '.json')
    rows = json.loads(src.read_bytes())
    other = defaultdict(list)
    for r in rows:
        other[(r['ModFamilyList'][0], int(r['ModGenerationTypeID']), int(r['Level']))].append(int(r['DropChance']))
    bykey = Counter((families[g['families'][0]]['key'], g['type'], m['minlvl']) for m,g,w in table.values())
    counts = Counter()
    diffs = []
    for k,(m,g,w) in table.items():
        key = (families[g['families'][0]]['key'], g['type'], m['minlvl'])
        tw = other[key]
        if not tw:
            counts['unmatched'] += 1
        elif len(tw) != 1 or bykey[key] != 1:
            counts['ambiguous'] += 1
        elif tw[0] <= 1:
            counts['placeholder'] += 1
        elif tw[0] == w:
            counts['equal'] += 1
        else:
            # 1.0.1 notes: jewellery regen -20%, ring damage ~+50%.
            if not ((cls in (33,34) and k.startswith('LifeRegeneration') and w*5 == tw[0]*4)
                    or (cls == 33 and re.fullmatch(r'(?:Fire|Cold|Lightning|Chaos)DamagePercent\d+', k)
                        and w*2 == tw[0]*3)):
                raise ValueError(('unreviewed difference', cls,k,tw,w))
            counts['patchAdjusted'] += 1
            diffs.append([k,tw[0],w])
    return dict(counts=counts, differences=diffs, sha256=hashlib.sha256(src.read_bytes()).hexdigest())


def resolve_bases(data, items):
    """Resolve a renamed base or a split name by the pinned PoB metadata ID only."""
    classes = defaultdict(set)
    by_key = defaultdict(list)
    for item in items:
        classes[item['wiki']].add(item['class'])
        by_key[item['key']].append(item)

    # PoB 0.26.0 Data/Bases/{sword,body}.lua. CoE calls both swords
    # "Energy Blade". Never combine the two sword classes by display name.
    # https://poe2db.tw/tw/Energy_Blade
    # https://poe2db.tw/tw/Runemastered_Reckoner_Jacket
    matches = [
        ('Energy Blade One Handed', 'Weapons/OneHandWeapons/OneHandSwords/StormBladeOneHand',
         'Energy Blade', 54, 'One Hand Sword'),
        ('Energy Blade Two Handed', 'Weapons/TwoHandWeapons/TwoHandSwords/StormBladeTwoHand',
         'Energy Blade', 67, 'Two Hand Sword'),
        ('Runemastered Torment Jacket', 'Armours/BodyArmours/FourBodyDexInt11VerisiumUnique1',
         'Runemastered Reckoner Jacket', 2, 'Body Armour'),
    ]
    for name, suffix, wiki, cls, kind in matches:
        found = by_key['Metadata/Items/' + suffix]
        if (len(found) != 1 or found[0]['wiki'] != wiki or found[0]['class'] != cls
                or found[0]['unmodifiable'] is not False or found[0]['domain'] != 1):
            raise ValueError(('base metadata changed', name))
        _, idx, actual = data['bases'][name]
        if actual != kind:
            raise ValueError(('base type changed', name))
        if kind == 'Body Armour':
            # Keep legacy trade spelling separate. Only the new display name
            # has a current CoE match. Do not change old saved item names.
            data['bases'][wiki] = ['符煉制裁者外衣', idx, kind]
        else:
            classes[name].add(cls)
    return classes


def apply_weights(data, folder, labels):
    src = (folder / ('coe-' + PATCH + '.json')).read_bytes()
    if hashlib.sha256(src).hexdigest() != DIGEST:
        raise ValueError('CoE 快照不符，先確認版本與差異')
    d = json.loads(src)
    def index(name):
        return {row['id']:row for row in d[name]['entries']}
    mods,groups,families = map(index, ('mods','modgroups','families'))
    classes = resolve_bases(data, d['items']['entries'])
    classes_by_pool = defaultdict(set)
    unknown = []
    for name,(_,idx,_) in data['bases'].items():
        if len(classes[name]) == 1:
            classes_by_pool[idx].update(classes[name])
        else:
            unknown.append(name)
    tables = {}
    for cls,values in d['classmods'].items():
        table = tables[int(cls)] = {}
        for mid,w in values.items():
            mod = mods[int(mid)]
            group = groups[mod['group']]
            # Only natural prefixes and suffixes, never implicit, abyss,
            # corrupted, expedition or genesis_tree additions.
            if group['type'] not in (1,2) or group['influence'] != 6:
                continue
            if mod['key'] in table:
                raise ValueError('duplicate mod id')
            table[mod['key']] = mod,group,w

    checks = {name:compare_tw(folder,c,tables[c],families) for c,name in TW.items()}
    rows = data['rows']
    patched = set()
    for i,pool in enumerate(data['pools']):
        cs = classes_by_pool[i]
        if len(cs)>1:
            raise ValueError(('split class required', i,cs))
        cls = next(iter(cs),None)
        table = tables.get(cls,{})
        if cls == 56:
            # Core sceptre suffixes activated in 1.0.1. Traditional label
            # and trade id are from the bundled TW trade catalogue.
            for key in ('PuppetMasterChance1','PuppetMasterChance2'):
                if any(rows[r][0] == key for r,_,_ in pool):
                    continue
                m,g,_ = table[key]
                if g['type'] != 2 or g['families'] != [6145]:
                    raise ValueError(key)
                stat = '2840930496'
                pool.append([len(rows),None,[]])
                rows.append([key,'MinionGainPuppetMasterOnCommand','S',m['minlvl'],['minion'],
                             [[stat,list(labels[stat]),'Command Skill: #% chance to gain Puppet Master',
                               [m['stats'][0]['range']]]],[]])
        ids = {rows[j][0] for j,_,_ in pool}
        if cls and ids != set(table):
            raise ValueError(('ordinary pool differs', cls, ids-set(table),set(table)-ids))
        for entry in pool:
            row = rows[entry[0]]
            key,_,side,level,_,parts,_ = row
            entry[1] = None
            if not cls:
                continue
            m,g,w = table[key]
            if m['minlvl']!=level or side != ('P' if g['type']==1 else 'S'):
                raise ValueError(('tier mismatch', key))
            if cls in (33,34) and re.fullmatch(r'(?:(?:Fire|Cold|Lightning|Chaos)DamagePercent[1-4]|SpellDamage[1-6])',key):
                if len(parts)!=1 or len(parts[0][3])!=1:
                    raise ValueError(key)
                parts[0][3] = [m['stats'][0]['range']]
                patched.add(key)
            # Fixed units may be implicit in a label. Compare variable rolls
            # as a multiset so hybrid stat-order differences are harmless.
            bounds = sorted(b for part in parts for b in part[3] if b[0] != b[1])
            expected = sorted(x['range'] for x in m['stats'] if x['range'][0]!=x['range'][1])
            if bounds!=expected:
                raise ValueError(('roll range changed', key,bounds,expected))
            if isinstance(w,int) and w>1:
                entry[1] = w

    data.update(weightMode='community', weightVersion=PATCH, weightSource='Craft of Exile 2',
                weightHash=DIGEST, unverifiedBases=sorted(unknown),
                warning='社群反推相對權重，並非官方機率。缺值不參與自動推算。')
    report = dict(patch=PATCH, source=SOURCE, sha256=DIGEST, tw=checks, unverified=sorted(unknown),
                  adjustedRanges=sorted(patched), pools=[
                      dict(pool=i, classes=sorted(classes_by_pool[i]), total=len(pool),
                           unknown=sum(x[1] is None for x in pool),special=len(data['genesis'][i]))
                      for i,pool in enumerate(data['pools'])])
    (folder/'權重核對.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
    print({k:dict(v['counts']) for k,v in checks.items()})


def fit_profiles(data):
    """Fit shared, piecewise grade curves on PoB families, not per-item tables.

    Each family uses its modal curve. Fit only observed pool differences.
    Index from the highest supported rank, independent of the player's ilvl.
    Missing coefficients stay unknown, including entire unverified pools.
    """
    from fractions import Fraction
    profiles = {}
    seen = defaultdict(Counter)
    def fit(group):
        values = [w for _, _, w in sorted(group, reverse=True)]
        if not any(values):
            return None
        if not all(values):
            raise ValueError('partial family, review before publishing')
        scale = max(values)
        # A plateau at lower grades is represented by the last multiplier.
        while len(values) > 1 and values[-1] == values[-2]:
            values.pop()
        curve = tuple(str(Fraction(w, scale)) for w in values)
        return scale, curve

    for idx, pool in enumerate(data['pools']):
        families = defaultdict(list)
        for j, w, _ in pool:
            code, _, _, level = data['rows'][j][:4]
            family = re.sub(r'\d+_*$','',code)
            families[family].append((level, code, w))
        for family, group in families.items():
            key = fit(group)
            profiles[idx, family] = key
            seen[family][key] += 1

    curves = sorted(set(key[1] for key in profiles.values() if key))
    def rule(key):
        return [key[0], curves.index(key[1])] if key else None
    common = {k:v.most_common(1)[0][0] for k,v in sorted(seen.items())}
    exceptions = defaultdict(dict)
    for (idx, family), key in profiles.items():
        if key != common[family]:
            exceptions[idx][family] = rule(key)
    data['profiles'] = dict(
        curves=[[float(Fraction(part)) for part in curve] for curve in curves],
        families={k:rule(v) for k,v in common.items()}, overrides=exceptions)
    data['pools'] = [[[j,blocks] for j,_,blocks in pool] for pool in data['pools']]
