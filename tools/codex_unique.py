"""離線更新星鑑差異表。python -B tools/codex_unique.py 資料夾
依序置入下列公開快照 items-tw.json、items-en.json、unique-tw.html、forge-tw.html。
不執行網頁程式。台服名稱＋底材為交易識別，英名不可單獨當成主鍵。
"""
from collections import defaultdict
from pathlib import Path
import html
import json
import re
import sys

DATA = Path(__file__).resolve().parents[1] / 'docs/data'
DB = 'https://poe2db.tw/tw/'
SOURCES = [
    'https://pathofexile.tw/api/trade2/data/items',
    'https://www.pathofexile.com/api/trade2/data/items',
    DB+'Unique_item', DB+'Runeforging', DB+'Version_1.0.1', DB+'Grand_Spectrum',
    'https://maxlvl.gg/guides/poe2/trial-of-the-sekhemas',
    DB+'Thunderstep', DB+'Silks_of_Veneration', DB+'Echo_of_Kalandra',
    DB+'Anoint_in_Blood', DB+'Caged_Mammoth',
    'https://github.com/a1006542588/poe2lab/blob/72ae4bfc88c12362631994485cbe2c645de84b2b/server/drop_sources.json',
]
NEW = {
    '囚籠猛獸': ('Caged Mammoth', 'Titan Mitts'),
    '破門者': ('Gatecrasher', 'Sturdy Crossbow'),
    '札爾特之怒': ("Zalatl's Ire", 'Condemned Talisman'),
    '鮮血祝聖': ('Anoint in Blood', 'Irradiated Tablet'),
    '塑金者': ('Goldshaper', 'Construct Hammer'),
}
PATCH = {'破門者', '札爾特之怒', '塑金者'}
RUNES = ('符煉', '符鍛')

# 編年史各物品頁的 Limit 是明示限制。未列限制不表示可在世界掉落。
# 不用配方或舊版物品的存在，反推當季原版會掉落。
DISABLED = {
    '禁忌凝視': 'Forbidden_Gaze', '哀嚎之牆': 'The_Wailing_Wall',
    '威倫德的木樁': 'Wylunds_Stake', '深邃尖塔': 'The_Deepest_Tower',
    '時間之遺': 'Forgotten_By_Time', '服役功績': 'Merit_of_Service',
    '無畏戰士': 'The_Road_Warrior', '祝福之絆': 'Blessed_Bonds',
    '被銘記的故事': 'The_Remembered_Tales', '狂舞德爾維希': 'The_Dancing_Dervish',
}
REBASED = {  # 1.0.0 更新公告明列的新底材，只能用於普通版本。
    '甲蟲噬咬': '縫紉輕鞋', '不朽繫命': '生皮腰帶', '午夜護鏈': '麻布腰帶',
    '掃興之人': '帶扣裹手', '務實主義': '聖賢重鎧', '鐵握': '騎士護甲',
}
RELEASE = set('艾格納 骨融 德瑞索的衛衣 懼吼 匯流之刃 至福樂土 邪掠 費德里歐 長卷 夜嚎 碎浪 盟誓之跡 脊雹 希望之火 受祈聖君 裂風'.split())
NOTES = {
    '甲蟲噬咬': '1.0 起改在第二章掉落，底材改為縫紉輕鞋。迷霧之王已不再掉落此物。',
    '時空之物': '將傳奇聖物「終焉烈焰」放入等級 80 以上的絲克瑪試煉，在第四層擊敗澤洛克。',
    '沙瀑面紗': '將傳奇聖物「流轉的季節」放入絲克瑪試煉，在第四層擊敗澤洛克。',
    '符文探求者之喚': '在隱密神廟擊敗烏特雷，將「完耗魔力符文」充能為「注能魔力符文」，交給法羅兌換。',
    '儀式通道': '擊敗受阿茲莫里魂靈附身的怪物，有機會取得。',
    '誠': '帶「長卷」前往靜謐聖所，用長卷攻擊雕像，再將長卷放入雕像插槽兌換。',
    '元素之章': '在阿茲莫里山脈找到通往隱藏祭壇的入口，放入「貝雷克的冰與雷之曲」、「貝雷克的冰與火之歌」及「貝雷克的火與雷之樂」各一枚。',
    '智者織衫': '完成第四章探險的「東遊記」任務後，交給丹尼格 60 枚傳奇戒指。若要較大詞值範圍的版本，材料中至少要有一枚「賭神芬多」。',
    '幻夢者之掌': '對「引導之掌：眼」、「引導之掌：心」或「引導之掌：靈」使用瓦爾寶珠，汙染時有機會轉變。',
}
CASTLES = {'先祖鋼弩': ('莫魯克亞','勞科托'), '時間之砂': ('拉薩林','里斯瓦'), '殞落之形': ('拉斯米爾','埃爾德拉')}
for item, (castle, boss) in CASTLES.items():
    NOTES[item] = f'在{castle}城堡擊敗軍閥「{boss}」有機會掉落。1.0.1 起須在階級 15 以上地圖召喚軍閥。'
for ring in ('艾許特拉之路','扎伊達的長壽','薩弗林的決心'):
    NOTES[ring] = '將傳奇聖物「領袖的重擔」放入絲克瑪試煉，在第四層擊敗澤洛克。此戒指為原「絲克瑪的決意」的三種版本之一。'
for reward in ('從無到有','獨創','暗影重擔','務實主義'):
    NOTES[reward] = '終局祭祀頭目「迷霧之王」掉落。地圖祭祀結束後可獻祭剩餘貢品，爭取晉見帝王的機會。'
SOURCES.extend(DB+page for page in [
    *DISABLED.values(), 'Version_1.0.0','Version_0.5.0','Ancestral_Arbalest','Agnar',
    'The_Fallen_Formation','The_Sands_of_Time','Lazarin_Castle','Rathmire_Castle','Morukoa_Castle',
    'Zerphis_Serape','Beetlebite','The_Last_Flame','The_Changing_Seasons',
    'The_Burden_of_Leadership','Eshteras_Path','The_Desperate_Alliance',
    'Rite_of_Passage','The_Runeseeker','Infused_Mana_Rune','Depleted_Mana_Rune',
    'Makoto','Azmerian_Ranges','Loreweave','The_King_in_the_Mists',
    'Graveturn_Bell','Ralakeshs_Impatience','Hand_of_Wisdom_and_Action',
    'The_Surrender','Volls_Protector','Seeing_Stars',
])
SOURCES.extend('https://poe2db.tw/us/'+page for page in ['Runeseekers_Call','The_Taming','Palm_of_the_Dreamer'])


def legacy(name, base, active):
    prefix = '台服交易站僅列舊版，'
    if not base.startswith(RUNES) and name in REBASED:
        target = REBASED[name]
        if (name, target) not in active:
            raise ValueError(('新版底材未列入', name, target))
        return prefix + f'1.0 已改用「{target}」。此舊底材不適用新版掉落條件。', 'other_restricted'
    targets = sorted(b for n,b in active if n==name and b.startswith(RUNES)==base.startswith(RUNES))
    if name=='引導之掌':
        return prefix+'此無後綴版本的來源待查。現行版本另分為心、眼、靈。','unverified'
    hint = '現行底材另見「'+targets[0]+'」。' if len(targets)==1 else ''
    return prefix+'此底材的取得方式待查。'+hint, 'unverified'


def entries(path):
    for group in json.loads(path.read_bytes())['result']:
        for row in group['entries']:
            if row.get('flags', {}).get('unique') and row.get('name') not in ('未完成', 'INCOMPLETE'):
                yield row


def clean(raw):
    return ' '.join(html.unescape(re.sub('<[^>]+>', '', raw)).split())


def recipes(raw):
    crafts, ores = defaultdict(set), {}
    for chunk in raw.split('<div class="col"><div class="d-flex border-top rounded">')[1:]:
        content = chunk.partition('</div></div></div></div></div>')[0]
        start, _, cost = content.partition('Cost:')
        result = clean(start)
        names = re.findall(r'<a class="UniqueItems UniqueItem"[^>]+>([^<>]+)</a>', cost)
        if len(names) == 1 and result.startswith(RUNES):
            # 交易站沿用「轟天雷」，與編年史「雷拳」同為 Thunderfist。
            name = '轟天雷' if names[0] == '雷拳' else names[0]
            parts = clean(cost).split(', ')
            if not parts[0].startswith(names[0]+' ') or len(parts) < 2:
                raise ValueError('配方格式變更 '+result)
            ingredient = parts[0][len(names[0])+1:]
            crafts[name, result].add((ingredient, '、'.join(parts[1:])))
        elif 'Starlit' in cost and '星耀礦石' in clean(cost):
            ores[result] = clean(cost)
    return crafts, ores


def row(en, tw, base, base_en, source, group='unverified'):
    return dict(en=en, tw=tw, matched=True, category='unique', base=base, baseEn=base_en,
                group=group, min=None, max=None, source=source, mode='unknown', rate=None)


def build(folder):
    current = json.loads((DATA/'codex.json').read_bytes())
    names = json.loads((DATA/'poe2-en.json').read_bytes())['names']
    old = [r for r in current['items'] if r['category'] == 'unique']
    known = {(r['tw'], r['base']): r for r in old}
    by_name = defaultdict(set)
    for r in old:
        by_name[r['tw']].add(r['en'])
    for name, (en, _) in NEW.items():
        by_name[name].add(en)
    english = defaultdict(set)
    for r in entries(folder/'items-en.json'):
        english[r['name']].add(r['type'])
    tw = list(entries(folder/'items-tw.json'))
    pairs = {(r['name'], r['type']) for r in tw}
    active = {(r['name'], r['type']) for r in tw if not r.get('disc')}
    listed = (folder/'unique-tw.html').read_text('utf8')
    dictionary = set(re.findall(r'<span class="uniqueName">([^<]+)</span> <span class="uniqueTypeLine">([^<]+)</span>', listed))
    crafts, ores = recipes((folder/'forge-tw.html').read_text('utf8'))
    if not all((name, next(r['type'] for r in tw if r['name']==name and not r['type'].startswith(RUNES))) in dictionary
               for name in NEW) or len(ores)!=5:
        raise ValueError('請核對本期新傳奇及礦石配方')
    changed = {}
    for name, base in sorted(pairs):
        key = name, base
        ref = known.get(key)
        if ref:
            en, base_en = ref['en'], ref['baseEn']
        else:
            # 同名傳奇依實際底材分開。絕不依中英文站的回傳順序配對。
            if name == '死亡之聲' and base == '符煉枝條法器':
                en = 'Deathrattle'
            elif len(by_name[name]) == 1:
                en, = by_name[name]
            else:
                raise ValueError(('英名待查', key))
            options = english[en] & set(names.get(base, []))
            if not options and base.startswith(RUNES):
                prefix = 'Runemastered ' if base.startswith('符煉') else 'Runeforged '
                options = {x for x in english[en] if x.startswith(prefix)}
                if len(options)>1:
                    options &= {prefix + x for x in names.get(base[2:], [])}
            if name in NEW and not base.startswith(RUNES):
                options = {NEW[name][1]} & english[en]
            if len(options)!=1:
                raise ValueError(('底材待查', key, options))
            base_en, = options

        if key not in active:
            result = row(en, name, base, base_en, *legacy(name,base,active))
        elif base.startswith(RUNES):
            # 原版可升為符鍛，部分符鍛再升為符煉。排除以結果本身為材料的同名配方。
            matches = [(b, cost) for b,cost in crafts[key] if (name,b) in active and b!=base]
            if base.startswith('符鍛') and base_en.startswith('Runemastered'):
                # 艾格納物品頁分別明列符鍛與符煉，成本相同；英名仍不跨服套用。
                if name!='艾格納' or base!='符鍛吸血長劍':
                    raise ValueError(('符鍛英名衝突',key))
                base_en = ''
            if len(matches)==1:
                ingredient, cost = matches[0]
                text = f'符文鍛造「{name} {ingredient}」，消耗{cost}。'
                result = row(en, name, base, base_en, text, 'other_restricted')
            else:
                other = [b for n,b in crafts if n==name and b!=base and crafts[n,b]]
                hint = '目前配方列出「'+other[0]+'」，不能沿用至此底材。' if len(other)==1 else ''
                result = row(en, name, base, base_en, '此底材的符文鍛造來源待查。'+hint)
        elif name in DISABLED:
            result = dict(ref, group='other_restricted', mode='unknown', rate=None,
                          source='編年史列為禁止掉落，目前不建議刷取。')
            if name=='時間之遺':
                result['source'] = '0.5.0 起暫時停用，編年史目前仍列為禁止掉落。'
            elif name=='祝福之絆':
                result['source'] = '編年史列為禁止掉落。原本使用的傳奇聖物「被銘記的故事」也已停止掉落。'
        elif name in NOTES:
            result = dict(ref, source=NOTES[name])
            if name in CASTLES:
                result['group'] = 'conqueror_castles'
            elif name=='甲蟲噬咬':
                result['group'] = 'other_restricted'
        elif name in NEW:
            text = '1.0.1 已開放掉落，指定首領或區域來源待查。' if name in PATCH else '台服已收錄，掉落來源待查。'
            result = row(en, name, base, base_en, text)
        elif name == '巨光譜':
            result = row(en, name, base, base_en, '擊敗絲克瑪試煉的澤洛克後，查看獎勵室是否出現金色光譜寶箱（Gold Spectrum Cache），以金鑰匙開啟。', 'zarokh')
        elif name in ('敬重絲綢','雷霆步伐'):
            # 原索引的底材有誤。只改識別，來源沿用該英名既有的明示紀錄。
            origin, = [r for r in old if r['en']==en]
            if key not in dictionary or origin['group']!='world':
                raise ValueError(key)
            result = dict(origin, base=base, baseEn=base_en,
                          source='PoE2Lab 社群紀錄列為世界掉落，未提供個別機率。')
        elif name in ores:
            result = dict(ref, source='維里西姆符鍛使用「'+ores[name]+'」。')
            if name=='符文之父的視界':
                # 舊紀錄將古老星耀礦石誤植成崇敬星耀礦石，舊比例也不可移植。
                result.update(rate=None, mode='unknown')
        elif name=='力抗黑暗':
            result = dict(ref, source='攜帶傳奇聖物「絕望的同盟」完成絲克瑪試煉第四層，擊敗澤洛克。')
        elif ref and ref['source']=='其他機制 / 專屬地圖限定掉落':
            note = '1.0 列為新增傳奇，' if name in RELEASE else ''
            note += '目前未核實掉落首領或區域，來源待查。'
            if name=='長卷':
                note += '取得後可在靜謐聖所換成「誠」。'
            result = dict(ref, group='unverified', source=note, rate=None, mode='unknown')
        elif ref:
            continue
        else:
            raise ValueError(('未核對來源', key))
        if result != ref:
            changed[key] = result

    for r in old:
        if r['en'] in ('Graveturn Bell', "Ralakesh's Impatience", 'Solar Lance','Echo of Kalandra'):
            fixed = dict(r,group='unverified',source='台服交易站未列此項，現行取得來源待查。',mode='unknown',rate=None)
            if r['en']=='Echo of Kalandra' and ('卡蘭德的迴響','原始大劍') in dictionary:
                fixed.update(tw='卡蘭德的迴響',base='原始大劍',
                             source='官方曾因遊戲崩潰問題暫緩開放，現行取得條件與開放狀態待查。')
            elif r['en']=='Graveturn Bell':
                fixed['source']='編年史譯為「喚墓之鐘」。台服清單未列，取得來源待查。'
            elif r['en']=="Ralakesh's Impatience":
                fixed['source']='編年史譯為「芮勒蓋許的急躁」。台服清單未列，取得來源待查。'
            changed[fixed['tw'],fixed['base']] = fixed
    assert not pairs - (known.keys() | changed.keys())
    assert len(pairs)==841 and len(active)==826 and len(old)==528, '台服清單或上游已變更，須重新核對'
    print('現行', len(active), '僅舊版', len(pairs-active), '補充或修正',len(changed))
    return dict(items=list(changed.values()),sources=SOURCES)


if __name__=='__main__':
    data = build(Path(sys.argv[1]))
    (DATA/'codex-unique.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
