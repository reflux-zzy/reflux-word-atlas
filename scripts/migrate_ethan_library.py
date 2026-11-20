"""Copy legacy Ethan resources into the audio library, verifying every file.

Run with --apply; after validating playback, --cleanup removes verified old copies.
"""
import argparse
import hashlib
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parents[1] / ".local"
DEST = ROOT / "audio-library" / "ethan"


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--cleanup", action="store_true")
    args = parser.parse_args()
    pairs = []
    metadata = {"ethan-catalog.json": "catalog.json", "ethan-wordmap.json": "wordmap.json", "ethan-ngsl-coverage.csv": "ngsl-coverage.csv"}
    for source, target in metadata.items():
        if (ROOT / source).is_file():
            pairs.append((ROOT / source, DEST / target))
    directories = []
    for folder in ROOT.iterdir():
        match = re.fullmatch(r"ethan-episode-(\d+)", folder.name)
        if not match or not folder.is_dir() or folder.is_symlink():
            continue
        directories.append(folder)
        for name in ("lesson.json", "audio.mp3"):
            if (folder / name).is_file():
                pairs.append((folder / name, DEST / "episodes" / match[1].zfill(3) / name))
    for source, target in pairs:
        if not source.resolve().is_relative_to(ROOT.resolve()) or not target.resolve().is_relative_to(DEST.resolve()):
            raise RuntimeError("Resource path is outside the intended library")
        if args.apply and not args.cleanup:
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists() and digest(source) != digest(target):
                raise RuntimeError(f"Destination differs: {target.name}")
            if not target.exists():
                shutil.copy2(source, target)
        if args.apply or args.cleanup:
            if not target.is_file() or digest(source) != digest(target):
                raise RuntimeError(f"Verification failed: {source.name}")
    # Verify every pair before removing any originals. Unknown files are never removed.
    if args.cleanup:
        for source, _ in pairs:
            source.unlink()
        for folder in directories:
            if not any(folder.iterdir()):
                folder.rmdir()
    print(f"{len(pairs)} resources: " + ("verified legacy copies removed" if args.cleanup else "copied and verified" if args.apply else "planned; pass --apply to migrate"))


if __name__ == "__main__":
    main()
