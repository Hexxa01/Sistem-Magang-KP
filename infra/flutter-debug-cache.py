"""Prepare a local Maven repository for a precached Flutter 3.38.9 SDK.

Run with Python 3, the SDK directory and a new output directory. All input
comes from the installed SDK. The Android Gradle plugin still resolves its
usual AndroidX dependencies using the Flutter engine's generated POM.
"""
import argparse
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile

def artifact(root, tools, engine, name, embedding=False):
    version = f"1.0.0-{engine}"
    directory = root / name / version
    directory.mkdir(parents=True)
    args = [sys.executable, str(tools / "generate_pom_file.py"),
            "--engine-version", engine, "--engine-artifact-id", name,
            "--destination", str(directory)]
    if embedding:
        args.extend(["--include-embedding-dependencies", "true"])
    subprocess.run(args, check=True)
    (directory / f"{name}.pom").rename(directory / f"{name}-{version}.pom")
    (directory / f"{name}.maven-metadata.xml").rename(directory.parent / "maven-metadata.xml")
    return directory / f"{name}-{version}.jar"


def repack(cache, tools, engine, root):
    reference_classes = None
    for target, abi in [("arm", "armeabi-v7a"), ("arm64", "arm64-v8a"), ("x64", "x86_64")]:
        source = cache / f"artifacts/engine/android-{target}/flutter.jar"
        with ZipFile(source) as combined:
            classes = {}
            native = []
            for entry in combined.namelist():
                if entry.endswith(".class"):
                    classes[entry] = hashlib.sha256(combined.read(entry)).digest()
                elif entry.startswith(f"lib/{abi}/") and entry.endswith(".so"):
                    native.append(entry)
                else:
                    raise ValueError(f"Unexpected SDK jar entry: {entry}")
            if f"lib/{abi}/libflutter.so" not in native or not classes:
                raise ValueError(f"Incomplete Flutter engine for {abi}")
            if reference_classes is None:
                reference_classes = classes
                with ZipFile(artifact(root, tools, engine, "flutter_embedding_debug", True), "w", ZIP_DEFLATED) as jar:
                    for entry in classes:
                        jar.writestr(entry, combined.read(entry))
            elif classes != reference_classes:
                raise ValueError(f"Embedding differs for {abi}")
            name = abi.replace("-", "_") + "_debug"
            with ZipFile(artifact(root, tools, engine, name), "w", ZIP_DEFLATED) as jar:
                for entry in native:
                    with combined.open(entry) as data, jar.open(entry, "w") as dest:
                        shutil.copyfileobj(data, dest)
            print(f"{target}: {len(classes)} verified classes, {len(native)} native libraries")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sdk", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    cache = args.sdk / "bin/cache"
    engine = (cache / "engine.stamp").read_text().strip()
    if engine != "587c18f873b8ab57330422bce09047420d9c7f42":
        raise ValueError("This recipe is verified only for Flutter 3.38.9")
    args.output.mkdir(parents=True, exist_ok=True)
    target = args.output / "download.flutter.io"
    if target.exists():
        raise FileExistsError(target)
    with tempfile.TemporaryDirectory(dir=args.output) as temp:
        repo = Path(temp) / "repository"
        root = repo / "io/flutter"
        root.mkdir(parents=True)
        repack(cache, args.sdk / "engine/src/flutter/tools/androidx", engine, root)
        repo.rename(target)


if __name__ == "__main__":
    main()
