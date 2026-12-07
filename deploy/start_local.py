"""Open this project in the default browser and serve it on loopback."""
import sys
import webbrowser
from http.server import ThreadingHTTPServer
from urllib.request import urlopen

from serve import ProjectPage

PORT = 18933
URL = f"http://127.0.0.1:{PORT}/"

def main():
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), ProjectPage)
    except OSError as error:
        try:
            with urlopen(URL, timeout=2) as response:
                existing = b'id="compare-feature"' in response.read(10000)
        except OSError:
            existing = False
        if existing:
            webbrowser.open(URL)
            return
        sys.exit(f"Could not start {URL} ({error}). You can open index.html directly.")
    with server:
        print(f"Noise Forcing is running at {URL}\nPress Ctrl+C to stop.", flush=True)
        webbrowser.open(URL)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__ == "__main__":
    main()
