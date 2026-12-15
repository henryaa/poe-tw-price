"""從已釘選的 v0.6.9 封存檔整理二代路線與物品百科名稱。只讀資料欄位。"""
import argparse
import hashlib
import itertools
import json
import re
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REV = '2c6bd1ee600d420138133f2da322830abd97687a'
SHA = 'f3c3d58ca108d4fdfcbeb6803a61035785df6de3ba65b7dab6d02c6642a1a003'


def save(name, data):
    output=ROOT/'docs'/'data'/(name+'.json')
    output.write_bytes((json.dumps(data,ensure_ascii=False,separators=(',',':'),sort_keys=True)+'\n').encode('utf8'))


def build(src):
    with src.open('rb') as stream:
        if hashlib.file_digest(stream,'sha256').hexdigest()!=SHA:
            raise ValueError('封存檔版本不符')
    with zipfile.ZipFile(src) as z:
        prefix='exile-appraiser-'+REV+'/data/poe2/'
        guide=json.loads(z.read(prefix+'campaign/guide.json'))
        names=defaultdict(set)
        for row in z.read(prefix+'cmn-Hant/items.ndjson').splitlines():
            if not row.strip():
                continue
            item=json.loads(row)
            if item.get('name') and item.get('refName'):
                names[item['name']].add(item['refName'])
    names={k:sorted(v) for k,v in names.items()}
    save('lexicon',names)
    notes=iter((ROOT/'tools/trail.txt').read_text('utf8').strip().splitlines())
    zones={}
    for id_,name in guide['areas'].items():
        info=guide['areaInfo'].get(id_,{})
        level=guide['areaLevels'].get(id_,{})
        zones[id_]={'name':name['zh'],'act':int(id_[1]),'wp':bool(info.get('wp')),
                    'bosses':[r['zh'] for r in info.get('bosses',[]) if r.get('zh')],**level}
        if id_ in guide['towns']:
            zones[id_]['town']=True
    route=[]
    for act in guide['acts']:
        for zone,_ in itertools.groupby(row['area'] for row in act['steps']):
            key,tasks=next(notes).split(' ',1)
            if key!=zone or zone not in zones or zones[zone]['act']!=act['act']:
                raise ValueError(key+' 與路線順序不符 '+zone)
            route.append([zone,tasks.split('|')])
    if next(notes,None):
        raise ValueError('有未對應的步驟')
    gems=sorted({(g['zh'],int(g.get('lv') or 0),bool(g.get('support'))) for g in guide['gems'].values() if g.get('zh')})
    save('trail',dict(version=guide['source']['ggpk'],zones=zones,aliases=guide['areaAlias'],route=route,gems=gems,
                      classes=[v['zh'] for v in guide['classes'].values()]))
    print(len(zones),'zones',len(route),'stops',sum(len(s) for _,s in route),'tasks',len(gems),'gems',len(names),'item names')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--app',type=Path,default=ROOT/'build/engine/v069.zip')
    build(parser.parse_args().app)
