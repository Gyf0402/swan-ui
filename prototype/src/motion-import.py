"""Read a local MotionSites export into SQLite. Never render, execute or fetch its contents."""
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
import re
import sqlite3
import sys
from urllib.parse import urlsplit
import zipfile
import time

MIB = 1024 ** 2
FIELD = re.compile(r'^[ \t]*[-*][ \t]+\*\*([^*：:\n]+)[：:]?\*\*[ \t]*[:：]?[ \t]*(.*)$', re.M)
PROMPT = re.compile(r'^##[ \t]+(?:提示词|prompt)[ \t]*\n+([~`]{3,})[^\n]*\n(.*?)^\1[ \t]*$', re.M | re.S | re.I)


def https(value):
    value = value.strip('<> ')
    link = re.fullmatch(r'\[[^\]]*\]\(([^\n]+)\)', value)
    if link:
        value = link[1]
    try:
        parsed = urlsplit(value)
        if parsed.scheme == 'https' and parsed.hostname and not parsed.username and not parsed.password:
            return value
    except ValueError:
        pass
    return ''


def parse(md, slug):
    block = PROMPT.search(md)
    if not block or not block[2].strip():
        return None
    header = md[:block.start()]
    heading = re.search(r'^#[ \t]+(.+)$', header, re.M)
    fields = {k.strip().lower(): v.strip() for k, v in FIELD.findall(header)}
    summary = {
        'id': 'ms-' + sha256(slug.encode()).hexdigest()[:20],
        'slug': slug,
        'title': heading[1].strip() if heading else slug,
        'category': fields.get('分类') or fields.get('category') or 'Other',
        'type': fields.get('类型') or fields.get('type') or 'website',
        'image': https(fields.get('预览图') or fields.get('preview') or ''),
    }
    url = https(fields.get('上游页面') or fields.get('source') or '')
    return summary, block[2].rstrip('\n'), url


def inspect_archive(archive):
    prompts, pages = {}, defaultdict(list)
    budget = 4096 * MIB
    for item in archive.infolist():
        path = PurePosixPath(item.filename.replace('\\', '/'))
        if item.is_dir() or any(part.startswith('.') or part == '__MACOSX' for part in path.parts):
            continue
        extension = path.suffix.lower()
        if extension == '.md' and path.parent.name.lower() == 'prompts':
            if path.stem in prompts:
                raise ValueError('快照内有重复的 MotionSites 提示词标识')
            prompts[path.stem] = item
        elif extension in ('.html', '.htm'):
            pages[path.stem].append(item)
        else:
            continue
        budget -= item.file_size
        if budget < 0 or item.file_size > 64 * MIB or len(prompts) > 100_000:
            raise ValueError('MotionSites 快照超出导入限制')
    if not prompts:
        raise ValueError('未发现 motionsites/prompts/ 目录下的提示词文件')
    return prompts, pages


def import_archive(archive, db):
    records, pages = inspect_archive(archive)
    categories, types = Counter(), Counter()
    previews = attached = 0
    db.execute('BEGIN IMMEDIATE')
    prior = dict(db.execute("SELECT id,json_extract(summary,'$.importedAt') FROM motion"))
    stamp = int(time.time() * 1000)
    db.execute('UPDATE motion SET active=0')
    db.execute('DELETE FROM motion_html')
    for slug, item in records.items():
        md = archive.read(item).decode('utf-8-sig').replace('\r\n', '\n')
        parsed = parse(md, slug)
        if not parsed:
            continue
        summary, prompt, url = parsed
        recorded = prior.get(summary['id'], stamp)
        if recorded:
            summary['importedAt'] = recorded
        summary['html'] = len(pages[slug]) == 1
        if summary['html']:
            html = archive.read(pages[slug][0]).decode('utf-8-sig')
            db.execute('INSERT INTO motion_html VALUES (?,?)', (summary['id'], html))
            attached += 1
        categories[summary['category']] += 1
        types[summary['type']] += 1
        previews += bool(summary['image'])
        db.execute('''INSERT INTO motion VALUES (?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET
            summary=excluded.summary,prompt=excluded.prompt,url=excluded.url,active=1''',
                   (summary['id'], json.dumps(summary, ensure_ascii=False), prompt, url))
    imported = sum(categories.values())
    if not imported:
        raise ValueError('未找到有效的 MotionSites 提示词，现有目录已保留')
    # Keep old bookmark names without retaining removed prompts and assets.
    db.execute("UPDATE motion SET prompt='',url='' WHERE active=0")
    return dict(total=len(records), imported=imported, skipped=len(records)-imported,
                withHtml=attached, previews=previews, categories=categories, types=types)


if __name__ == '__main__':
    source, dest = map(Path, sys.argv[1:3])
    try:
        if not source.stat().st_size or Path(str(source) + '.crswap').exists():
            sys.exit('MotionSites 快照仍在下载，请等待完成后重试')
        with zipfile.ZipFile(source) as archive, sqlite3.connect(dest, timeout=10) as db:
            report = import_archive(archive, db)
        print(json.dumps(report, ensure_ascii=False))
    except (UnicodeError, OSError, RuntimeError, EOFError, sqlite3.Error, zipfile.BadZipFile):
        sys.exit('MotionSites 快照或数据库不可读，请检查下载是否完整')
    except ValueError as error:
        sys.exit(str(error))
