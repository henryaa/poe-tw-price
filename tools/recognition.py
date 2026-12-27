"""更新星衡 PoE 2 的 MIT 詞綴辨識資料。僅取固定版本的靜態檔案。"""
from hashlib import sha256
import json
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
REV = '7df7e0d468a8b220b6aaeb7d6af0507bb4c1290d'
FILES = {
    'cmn-Hant/stats.ndjson': '517973ccfacd5c85bb5b6adca2b5c5dc9a237468713f4dbb4047b680bd902994',
    'cmn-Hant/stats-ref.index.bin': '717238e5945224a1eadd911b2d1fb4b1319ce23db37ad936650e2a1fe0d6b1f6',
    'cmn-Hant/stats-matcher.index.bin': '1aad6526bd2f1006d44b73aef2bdeae1e7865eedaa1e6da09408d06021801d14',
    'en/stats.ndjson': '31532393c7d240fd0f3e2dd9a5b2244b0f16494325444005a841d32fd9a52949',
    'en/stats-ref.index.bin': '3f0cfbc979ad60b3d224809f1aea0603563f4dbf1a04c6443b7211cd9df39837',
    'en/stats-matcher.index.bin': '892ad1b800e3ec20a085ea4e8edb7b2a7cbcda62b4744feab0eac7ec4c94d648',
}


def load_files(folder=None):
    files = {}
    for name, digest in FILES.items():
        if folder:
            data = (folder/name).read_bytes()
        else:
            with urlopen(f'https://raw.githubusercontent.com/Hsiung-Shao/exile-appraiser/{REV}/data/poe2/{name}', timeout=30) as response:
                data = response.read()
        if sha256(data).hexdigest() != digest:
            raise ValueError(f'詞綴資料雜湊異常 {name}')
        files[name] = data
    return files


def update(folder=None):
    files = load_files(folder)
    for lang, stem in [('cmn-Hant', 'poe2'), ('en', 'poe2-en')]:
        path = ROOT/'docs/engine'/(stem+'.pack')
        with ZipFile(path) as src:
            original = {k: src.read(k) for k in src.namelist()}
        new = {k: v for k, v in files.items() if k.startswith(lang+'/')}
        if not new.keys() <= original.keys():
            raise ValueError('核心檔案結構已變更')
        rows = [json.loads(line) for line in new[lang+'/stats.ndjson'].splitlines()]
        print(lang, len(rows), sum(len(r['matchers']) for r in rows))
        if all(original[k] == v for k, v in new.items()):
            continue
        tmp = path.with_suffix('.pack.tmp')
        with ZipFile(tmp, 'w') as out:
            for name, data in original.items():
                out.writestr(ZipInfo(name), new.get(name, data), compress_type=ZIP_DEFLATED, compresslevel=9)
        tmp.replace(path)


if __name__ == '__main__':
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument('--source', type=Path, help='離線 data/poe2 資料夾')
    update(p.parse_args().source)
