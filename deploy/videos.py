from __future__ import annotations
import json
import re
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from zipfile import BadZipFile, ZipFile


SETTINGS = ("t2v", "sf", "cf")
T2V_FIRST = ("prompt_0015", "prompt_0267", "prompt_0684")
EXTENSIONS = {".mp4", ".webm"}
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*")
ARCHIVE = re.compile(r"(prompt[_-]\d+)(?:[_-][A-Za-z0-9_.-]+)?\.zip", re.IGNORECASE)
OUR_MODELS = ("ours", "noise_forcing")
MODEL_LABELS = {
    "ours": "Noise Forcing",
    "noise_forcing": "Noise Forcing",
    "dmd2": "DMD2",
    "dmad": "DMAD",
    "rcm": "rCM",
    "sf": "Self-Forcing",
    "cf": "Causal-Forcing",
    "mask": "Mask Forcing",
    "dfd": "DFD",
}


@dataclass(frozen=True)
class Clip:
    file: Path
    name: str
    prompt: str = ""
    member: str | None = None


def model_label(model, setting):
    label = MODEL_LABELS.get(model.lower(), model.replace("_", " "))
    if label in ("Noise Forcing", "Mask Forcing", "DFD") and setting in ("sf", "cf"):
        label = f"{label} + {setting.upper()}"
    return label


def prompt_title(stem):
    match = re.fullmatch(r"prompt[_-](\d+)", stem, re.IGNORECASE)
    return f"Prompt {match[1]}" if match else stem.replace("_", " ")


def prompt_text(archive):
    try:
        with archive.open("manifest.json") as stream:
            data = json.loads(stream.read(65537))
        prompt = data.get("prompt") if isinstance(data, dict) else None
        if isinstance(prompt, dict):
            augmented = prompt.get("augmented_prompt")
            if isinstance(augmented, str) and augmented.strip():
                return augmented
            prompt = prompt.get("prompt")
        return prompt if isinstance(prompt, str) and prompt.strip() else ""
    except (KeyError, ValueError, UnicodeError, OSError, BadZipFile, RuntimeError):
        return ""


def ready(path):
    return path.resolve() == path and path.is_file() and path.stat().st_size > 0


def loose_prompts(folder):
    path = folder / "prompts.json"
    limit = 64 * 1024
    try:
        if not ready(path):
            return {}
        with path.open("rb") as stream:
            data = stream.read(limit + 1)
        if len(data) > limit:
            return {}
        prompts = json.loads(data)
    except (OSError, ValueError):
        return {}
    if not isinstance(prompts, dict):
        return {}
    return {
        stem: prompt for stem, prompt in prompts.items()
        if NAME.fullmatch(stem) and isinstance(prompt, str) and prompt.strip()
    }


def archive_clips(path, stem):
    try:
        with ZipFile(path) as archive:
            prompt = prompt_text(archive)
            models = set()
            for entry in sorted(archive.infolist(), key=lambda item: item.filename):
                parts = PurePosixPath(entry.filename).parts
                extension = PurePosixPath(entry.filename).suffix.lower()
                if (len(parts) < 2 or not all(NAME.fullmatch(part) for part in parts)
                        or extension not in EXTENSIONS or entry.is_dir()
                        or not entry.file_size or entry.flag_bits & 1):
                    continue
                model = parts[0]
                if model not in models:
                    models.add(model)
                    yield model, Clip(path, stem + extension, prompt, entry.filename)
    except (OSError, BadZipFile):
        return


def natural_key(name):
    return tuple(int(part) if i % 2 else part.lower()
                 for i, part in enumerate(re.split(r"(\d+)", name)))


def discover_videos(folder):
    if folder.resolve() != folder or not folder.is_dir():
        return {}
    models = {}
    for path in sorted(folder.iterdir()):
        match = ARCHIVE.fullmatch(path.name)
        if match and ready(path):
            stem = match[1].lower().replace("-", "_")
            for model, clip in archive_clips(path, stem):
                models.setdefault(model, {}).setdefault(stem, clip)
        elif NAME.fullmatch(path.name) and path.resolve() == path and path.is_dir():
            for file in sorted(path.iterdir()):
                suffix = file.suffix.lower()
                if suffix in EXTENSIONS and NAME.fullmatch(file.name) and ready(file):
                    stem = file.stem
                    clip = Clip(file, stem + suffix)
                    models.setdefault(path.name, {}).setdefault(stem, clip)

    def model_order(name):
        return name.lower() not in OUR_MODELS, natural_key(name)

    return {
        model: sorted(models[model].values(), key=lambda clip: natural_key(clip.name))
        for model in sorted(models, key=model_order)
    }


def catalog(folder, setting):
    groups = {}
    prompts = loose_prompts(folder)
    for model, clips in discover_videos(folder).items():
        for clip in clips:
            stem = PurePosixPath(clip.name).stem
            group = groups.setdefault(stem, {
                "title": prompt_title(stem),
                "prompt": "",
                "videos": [],
            })
            if not group["prompt"]:
                group["prompt"] = clip.prompt or prompts.get(stem, "")
            group["videos"].append({
                "label": model_label(model, setting),
                "src": f"video/{setting}/{model}/{clip.name}",
                "ours": model.lower() in OUR_MODELS,
            })
    stems = sorted(groups, key=natural_key)
    if setting == "t2v":
        stems = [stem for stem in T2V_FIRST if stem in groups] + [
            stem for stem in stems if stem not in T2V_FIRST
        ]
    return [groups[stem] for stem in stems]
