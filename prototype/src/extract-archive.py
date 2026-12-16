"""Extract only the ordinary files used by the snapshot reader into a fresh directory."""
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import tarfile
import zipfile

MAX_ENTRIES = 100_000
MIB = 1024 ** 2
FILE_TYPES = re.compile(r'\.(?:jsonl?|ndjson|[cm]?[jt]sx?|css|scss|sass|less|avif|webp|png|jpe?g|gif)$', re.I)
INVALID = re.compile(r'[:?*|<>"\x00-\x1f]|[. ]$|^(?:aux|prn|con|nul|com\d|lpt\d)(?:\.|$)', re.I)


def members(filename):
    if filename.lower().endswith('.zip'):
        with zipfile.ZipFile(filename) as archive:
            for entry in archive.infolist():
                kind = stat.S_IFMT(entry.external_attr >> 16)
                if kind not in (0, stat.S_IFREG, stat.S_IFDIR):
                    raise ValueError('压缩包包含链接或特殊文件')
                yield entry.filename, entry.file_size, entry.is_dir(), lambda: archive.open(entry)
    else:
        with tarfile.open(filename, 'r|gz') as archive:
            for entry in archive:
                if not entry.isdir() and not entry.isfile():
                    raise ValueError('压缩包包含链接或特殊文件')
                yield entry.name, entry.size, entry.isdir(), lambda: archive.extractfile(entry)


def extract(filename, root):
    indexes = set()
    written = set()
    remaining = 2048 * MIB
    for count, (name, size, directory, stream) in enumerate(members(filename), 1):
        path = PurePosixPath(name.replace('\\', '/'))
        if path.is_absolute() or len(name) > 1024 or any(INVALID.search(p) or p == '..' for p in path.parts):
            raise ValueError('压缩包包含无效路径')
        remaining -= size
        limit = 512 if path.name.lower() in ('index.json', 'index.jsonl', 'index.ndjson') else 64
        if count > MAX_ENTRIES or not 0 <= size <= limit * MIB or remaining < 0:
            raise ValueError('快照文件数量或展开大小超限')
        if directory or not FILE_TYPES.search(path.name) or any(p.startswith('.') or p in ('__MACOSX', 'node_modules') for p in path.parts):
            continue
        target = root.joinpath(*path.parts)
        if target in written:
            raise ValueError('压缩包包含重名文件')
        written.add(target)
        target.parent.mkdir(parents=True, exist_ok=True)
        with stream() as source, target.open('xb') as dest:
            shutil.copyfileobj(source, dest, 256 * 1024)
            if dest.tell() != size:
                raise ValueError('压缩包文件大小错误')
        if path.name.lower() in ('index.jsonl', 'index.json', 'index.ndjson'):
            indexes.add(path.parent)
    if not written:
        raise ValueError('压缩包未包含可读取的组件文件')
    if not indexes:
        return '.'
    outer = [p for p in indexes if not any(parent in indexes for parent in p.parents)]
    if len(outer) != 1:
        raise ValueError('压缩包中有多个独立索引，请直接指定一个快照目录')
    return str(outer[0])


if __name__ == '__main__':
    try:
        print(extract(sys.argv[1], Path(sys.argv[2])))
    except ValueError as error:
        sys.exit(str(error))
    except (OSError, EOFError, tarfile.TarError, zipfile.BadZipFile, RuntimeError):
        sys.exit('快照压缩包不可读，请检查格式、加密和完整性')
