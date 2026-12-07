import csv
import re


MODELS = {
    "Ours": "Noise Forcing",
    "DMAD": "DMAD",
    "DMD2": "DMD2",
    "Decoupled-DMD": "Decoupled DMD",
}
IMAGE_NAME = re.compile(r"([0-9]{2})_(" + "|".join(MODELS) + r")\.jpg")


def usable_file(path):
    return path.resolve() == path and path.is_file() and path.stat().st_size > 0


def image_file(folder, name):
    if not IMAGE_NAME.fullmatch(name):
        raise FileNotFoundError
    path = folder / name
    if not usable_file(path):
        raise FileNotFoundError
    return path


def read_prompts(folder):
    limit = 64 * 1024
    path = folder / "prompts.txt"
    try:
        if not usable_file(path):
            return {}
        with path.open("rb") as stream:
            data = stream.read(limit + 1)
        if len(data) > limit:
            return {}
        rows = csv.reader(data.decode("utf-8-sig").splitlines(), delimiter="\t", quoting=csv.QUOTE_NONE)
        return {row[0]: row[1] for row in rows if len(row) == 2 and row[1].strip()}
    except (OSError, UnicodeError):
        return {}


def catalog(folder):
    if folder.resolve() != folder or not folder.is_dir():
        raise FileNotFoundError
    filenames = {}
    for path in folder.iterdir():
        match = IMAGE_NAME.fullmatch(path.name)
        if match and usable_file(path):
            number, model = match.groups()
            filenames.setdefault(number, {})[model] = path.name

    prompts = read_prompts(folder)
    groups = []
    for number, files in sorted(filenames.items()):
        texts = {prompts[name] for name in files.values() if name in prompts}
        groups.append({
            "title": f"Prompt {number}",
            "prompt": texts.pop() if len(texts) == 1 else "",
            "images": [
                {"label": label, "src": f"images/t2i/{files[model]}", "ours": model == "Ours"}
                for model, label in MODELS.items() if model in files
            ],
        })
    return groups
