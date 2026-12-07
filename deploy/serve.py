import argparse
import json
import os
import re
import shutil
from contextlib import ExitStack
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit
from zipfile import BadZipFile, ZipFile

import images
from videos import EXTENSIONS, NAME, SETTINGS, catalog, discover_videos


ROOT = Path(__file__).resolve().parents[1]
MEDIA_FOLDER = ROOT / "media"
IMAGE_FOLDER = MEDIA_FOLDER / "t2i"
PAGES = {
    "/": "index.html",
    "/index.html": "index.html",
    "/styles.css": "styles.css",
    "/site.js": "site.js",
    "/catalog.js": "catalog.js",
    "/assets/mark.svg": "assets/mark.svg",
    "/assets/pdf-hero.webp": "assets/pdf-hero.webp",
    "/assets/pdf-teaser.webp": "assets/pdf-teaser.webp",
    "/assets/pdf-pipeline.webp": "assets/pdf-pipeline.webp",
}
MEDIA_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
}


def published_file(path):
    if path in PAGES:
        file = ROOT / PAGES[path]
    elif re.fullmatch(r"/assets/posters/[A-Za-z0-9_.-]+\.jpg", path):
        file = ROOT / path.lstrip("/")
    elif re.fullmatch(r"/media/hero/ours_vbench_long_\d+_seed\d+\.mp4", path):
        file = ROOT / path.lstrip("/")
    elif path.startswith(("/images/t2i/", "/media/t2i/")):
        return images.image_file(IMAGE_FOLDER, path.split("/", 3)[3])
    else:
        return None
    return file if file.resolve() == file else None


def byte_range(header, size):
    match = re.fullmatch(r"bytes=([0-9]{0,20})-([0-9]{0,20})", header or "")
    if not match or not any(match.groups()):
        return None
    first, last = match.groups()
    if first:
        start, end = int(first), min(int(last), size - 1) if last else size - 1
    else:
        start, end = max(0, size - int(last)), size - 1
    return start, end


class ProjectPage(BaseHTTPRequestHandler):
    server_version = "NoiseForcing"
    sys_version = ""

    def setup(self):
        self.request.settimeout(20)
        super().setup()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Robots-Tag", "noindex, nofollow")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def do_GET(self):
        self.serve(head=False)

    def do_HEAD(self):
        self.serve(head=True)

    def serve(self, head):
        with ExitStack() as stack:
            try:
                path = unquote(urlsplit(self.path).path)
                parts = path.split("/")
                if len(parts) == 4 and parts[1:3] == ["api", "videos"] and parts[3] in SETTINGS:
                    setting = parts[3]
                    self.send_catalog(head, setting, catalog(MEDIA_FOLDER / setting, setting))
                    return
                if path == "/api/images/t2i":
                    self.send_catalog(head, "t2i", images.catalog(IMAGE_FOLDER))
                    return
                if len(parts) == 5 and parts[1] in ("video", "media"):
                    stream, size, extension = self.open_video(stack, *parts[2:])
                else:
                    file = published_file(path)
                    if file is None or not file.is_file():
                        raise FileNotFoundError
                    stream = stack.enter_context(file.open("rb"))
                    size = os.fstat(stream.fileno()).st_size
                    extension = file.suffix
            except (OSError, ValueError, KeyError, BadZipFile, RuntimeError):
                self.send_error(HTTPStatus.NOT_FOUND)
                return

            self.send_file(head, stream, size, MEDIA_TYPES[extension])

    def open_video(self, stack, setting, model, name):
        extension = Path(name).suffix.lower()
        if (setting not in SETTINGS or not NAME.fullmatch(model)
                or not NAME.fullmatch(name) or extension not in EXTENSIONS):
            raise FileNotFoundError
        clips = discover_videos(MEDIA_FOLDER / setting).get(model, ())
        clip = next((clip for clip in clips if clip.name == name), None)
        if clip is None:
            raise FileNotFoundError
        if clip.member is None:
            stream = stack.enter_context(clip.file.open("rb"))
            return stream, os.fstat(stream.fileno()).st_size, extension
        archive = stack.enter_context(ZipFile(clip.file))
        entry = archive.getinfo(clip.member)
        return stack.enter_context(archive.open(entry)), entry.file_size, extension

    def send_catalog(self, head, setting, groups):
        data = json.dumps({"setting": setting, "groups": groups}).encode("utf-8")
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if not head:
            self.wfile.write(data)

    def send_file(self, head, stream, size, media_type):
        span = None if self.headers.get("If-Range") else byte_range(self.headers.get("Range"), size)
        if span is not None and span[0] > span[1]:
            self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return

        start, end = span if span is not None else (0, size - 1)
        length = end - start + 1
        self.send_response(HTTPStatus.PARTIAL_CONTENT if span else HTTPStatus.OK)
        self.send_header("Content-Type", media_type)
        self.send_header("Content-Length", str(length))
        self.send_header("Accept-Ranges", "bytes")
        if span is not None:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        if head:
            return

        try:
            if span is None:
                shutil.copyfileobj(stream, self.wfile)
            else:
                stream.seek(start)
                while length > 0:
                    chunk = stream.read(min(length, 64 * 1024))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    length -= len(chunk)
        except (BrokenPipeError, ConnectionResetError, TimeoutError, BadZipFile):
            pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18932)
    args = parser.parse_args()
    with ThreadingHTTPServer((args.bind, args.port), ProjectPage) as server:
        print(f"Serving Noise Forcing internally on http://{args.bind}:{args.port}/", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
