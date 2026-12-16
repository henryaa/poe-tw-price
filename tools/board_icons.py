"""二代商店與祭祀的辨識來源。只讀固定版本點名的遊戲靜態縮圖，程式執行時不需下載。"""
import base64
import hashlib
import http.client
import json
import sys
import time
from urllib.parse import urlsplit

from catalog import CACHE, ROOT, table, trade

ASSETS = CACHE / 'board-icons'
HOST = 'web.poecdn.com'
USER_AGENT = 'XingHeng/1.6.0 (contact: https://github.com/henryaa/poe-tw-price)'


def images():
    names = json.loads((ROOT/'docs/data/poe2.json').read_text('utf-8'))['items']
    records = {}
    def include(name, path, w=1, h=1, order=4):
        if not path or name not in names or not (1 <= w <= 2 and 1 <= h <= 4):
            return
        uri = urlsplit(path)
        if uri.netloc not in ('', HOST) or not uri.path.startswith('/gen/image/') or not uri.path.endswith('.png'):
            return
        try:
            encoded = uri.path.split('/')[3]
            ref = json.loads(base64.urlsafe_b64decode(encoded+'==='))[2]['f']
        except (ValueError, KeyError, IndexError, TypeError):
            return
        key = (w, h, ref)
        record = records.setdefault(key, dict(path=uri.path, names=[], w=w, h=h, order=order))
        if name not in record['names']:
            record['names'].append(name)
        record['order'] = min(order, record['order'])

    for entry in table(2, 'items'):
        if entry['namespace'] not in ('UNIQUE','ITEM'):
            continue
        category = entry.get('craftable', {}).get('category')
        if category in ('QuestItem','Map','VaultKey','Relic','TowerAugment','UncutSkillGem'):
            continue
        name = entry.get('name')
        rank = 0 if category=='Omen' or entry.get('refName') in ('Divine Orb','Exalted Orb','Mirror of Kalandra','Chaos Orb','Headhunter',"Kaom's Heart") else 1 if category=='Currency' else 2 if entry['namespace']=='UNIQUE' else 3
        include(name, entry.get('icon'), entry.get('w',1), entry.get('h',1), rank)
    for entry in trade(2,'static'):
        if entry.get('image') and entry.get('text') and names.get(entry['text'],[''])[0]=='交換':
            include(entry['text'], entry['image'], order=1 if 'Omen' in entry['image'] else 4)
    return sorted(records.values(),key=lambda i:(i['order'],i['path']))


def asset(record):
    return ASSETS / (hashlib.sha256(record['path'].encode()).hexdigest()[:24]+'.png')


def fetch(rows,limit):
    ASSETS.mkdir(parents=True, exist_ok=True)
    jobs=[r for r in rows if not asset(r).exists()][:limit]
    print(len(rows), '種外觀，本次讀取', len(jobs),flush=True)
    conn=http.client.HTTPSConnection(HOST,timeout=15)
    errors=0
    for index, row in enumerate(jobs):
        if index and index%75==0:
            print(index,len(jobs),errors,flush=True)
        for retry in range(2):
            time.sleep(.30)
            try:
                conn.request('GET',row['path'],headers={'User-Agent':USER_AGENT,'Accept':'image/png'})
                resp=conn.getresponse()
                raw=resp.read(500001)
                if resp.status in (401,403,429,503):
                    raise SystemExit('靜態服務要求暫停，已停止。HTTP '+str(resp.status))
                if resp.status==200 and raw.startswith(b'\x89PNG\r\n\x1a\n') and len(raw)<=500000:
                    asset(row).write_bytes(raw)
                else:
                    errors+=1
                    print('略過',resp.status,row['names'][0],flush=True)
                break
            except (OSError,http.client.HTTPException) as exc:
                conn.close()
                if retry:
                    errors+=1
                    print('略過',type(exc).__name__,row['names'][0],flush=True)
                else:
                    time.sleep(2)
        if errors>=18:
            raise SystemExit('來源多次失敗，已停止。')
    conn.close()
    print('完成',len(jobs)-errors,'略過',errors)


if __name__=='__main__':
    rows=images()
    if '--fetch' in sys.argv:
        fetch(rows,int(sys.argv[sys.argv.index('--fetch')+1]))
    else:
        print(len(rows),sum(asset(r).exists() for r in rows))
