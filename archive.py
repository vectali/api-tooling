"""Deterministic release archives and extraction restricted to regular files."""
import gzip
import io
import pathlib
import tarfile
import sys

mode, source, destination = sys.argv[1:]
source, destination = pathlib.Path(source), pathlib.Path(destination)
executables = {"src/cli.ts", "src/server.ts"}
if mode == "pack":
    with destination.open("wb") as output:
        with gzip.GzipFile(fileobj=output, filename="", mode="wb", mtime=0) as zipped:
            with tarfile.open(fileobj=zipped, mode="w") as archive:
                for path in sorted(source.rglob("*")):
                    relative = path.relative_to(source)
                    if any(part in {"node_modules", "dist", "__pycache__", ".git", ".github", ".venv", "target", "bin", "obj", "vendor", ".bundle"} for part in relative.parts):
                        continue
                    if path.is_symlink():
                        raise ValueError("Release files cannot be symlinks")
                    if not path.is_file():
                        continue
                    data = path.read_bytes()
                    info = tarfile.TarInfo(relative.as_posix())
                    info.size, info.mode, info.mtime = len(data), 0o644, 0
                    if info.name in executables and path.stat().st_mode & 0o100:
                        info.mode = 0o755
                    archive.addfile(info, io.BytesIO(data))
elif mode == "unpack":
    destination.mkdir(parents=True, exist_ok=True)
    with tarfile.open(source, "r:gz") as archive:
        seen = set()
        for entry in archive.getmembers():
            path = pathlib.PurePosixPath(entry.name)
            if (not entry.isfile() or path.is_absolute() or ".." in path.parts
                    or any(part in {".git", ".github", "node_modules", "dist", ".cache", "target", "bin", "obj", "vendor", ".bundle"} for part in path.parts)
                    or str(path) in seen or "\\" in entry.name):
                raise ValueError("Unsafe release archive entry")
            seen.add(str(path))
            target = destination.joinpath(*path.parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(archive.extractfile(entry).read())
            if entry.name in executables and entry.mode & 0o100:
                target.chmod(0o755)
else:
    raise ValueError("Expected pack or unpack")
