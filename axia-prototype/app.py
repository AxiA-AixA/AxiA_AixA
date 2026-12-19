#!/usr/bin/env python3
"""
Axia 시제품 (내 컴퓨터에서 돌아가는 레퍼런스 보관함)

- Chrome 확장 'Axia로 보내기'나 링크 붙여넣기, 파일 끌어다 놓기로 이미지를 받아요.
- 받은 이미지는 axia_data/images 에 바로 저장하고(인스타 썸네일 만료 대비), AI가 분야·태그·그룹을 붙여요.
- 태그 기준은 axia_data/court.json (Tag Lab에서 다듬은 규칙집을 여기에 덮어쓰면 그대로 반영).

실행: python3 app.py  (Windows: python app.py) → http://localhost:8770
"""
import argparse, base64, hashlib, html, json, mimetypes, queue, re, threading, time, urllib.parse, urllib.request, webbrowser
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def _deps():
    """Pillow (the small copies grids and the map show — without it every page loads the full-size
    originals and gets heavy), certifi, and keyring (API keys live in the computer's keychain: macOS
    Keychain / Windows Credential Manager). A Homebrew Python refuses `pip install --user` (PEP 668),
    so anything missing goes in a private venv next to the data, made once; its packages are added to
    this Python's path (same version, so they import cleanly)."""
    import subprocess, sys, importlib
    need = ("PIL", "certifi", "keyring")
    env = Path(__file__).resolve().parent / "axia_data" / "pyenv"
    py = env / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
    def have():
        importlib.invalidate_caches()
        try:
            for m in need: importlib.import_module(m)
            return True
        except Exception:
            return False
    def use():
        try:
            out = subprocess.run([str(py), "-c", "import sysconfig as s;print(s.get_paths()['purelib']);print(s.get_paths()['platlib'])"],
                                 capture_output=True, text=True, timeout=30).stdout.splitlines()
            for d in out:
                if d and d not in sys.path: sys.path.append(d)
            return have()
        except Exception:
            return False
    if have() or (py.exists() and use()):
        return
    def install():
        try:
            if not py.exists():
                subprocess.run([sys.executable, "-m", "venv", str(env)], check=True, capture_output=True, timeout=180)
            subprocess.run([str(py), "-m", "pip", "install", "--quiet", "pillow", "certifi", "keyring"], check=True, capture_output=True, timeout=900)
            print("Pillow/certifi/keyring ready:", use(), flush=True)
            migrate_keys()
        except Exception as e:
            print("Couldn't install Pillow/certifi/keyring:", e, flush=True)
    threading.Thread(target=install, daemon=True).start()

_deps()

import axia_tagger as T


def _https_context():
    """Windows' certificate store is often out of date (\"certificate has expired\", \"unable to get local
    issuer\"), which made every pasted link fail. Trust certifi's up-to-date list instead, when it is installed."""
    import ssl, os, sys
    ctx = None
    try:
        import certifi
        ctx = ssl.create_default_context(cafile=certifi.where())
    except Exception:
        # No certifi: Python from python.org on a Mac has no certificates of its own ("unable to get
        # local issuer certificate"), so use the Mac's own list.
        ctx = ssl.create_default_context(cafile="/etc/ssl/cert.pem") if os.path.exists("/etc/ssl/cert.pem") else ssl.create_default_context()
    # On a Mac, also trust what the Mac's keychains trust: security software or a network that inspects
    # HTTPS adds its own root there, and only there. Exported fresh on every start.
    extra = os.path.join(os.path.dirname(os.path.abspath(__file__)), "axia_data", "mac-certs.pem")
    if sys.platform == "darwin":
        try:
            import subprocess
            pem = subprocess.run(["security", "find-certificate", "-a", "-p", "/System/Library/Keychains/SystemRootCertificates.keychain",
                                  "/Library/Keychains/System.keychain", os.path.expanduser("~/Library/Keychains/login.keychain-db")],
                                 capture_output=True, text=True, timeout=20).stdout
            if "BEGIN CERTIFICATE" in pem:
                os.makedirs(os.path.dirname(extra), exist_ok=True)
                open(extra, "w").write(pem)
        except Exception:
            pass
    if os.path.exists(extra):
        try:
            ctx.load_verify_locations(cafile=extra)
        except Exception:
            pass
    return ctx


urllib.request.install_opener(urllib.request.build_opener(urllib.request.HTTPSHandler(context=_https_context())))


def _https_check():
    """Writes axia_data/https-check.txt: can this computer reach the AI over HTTPS, and who signed what it saw (no keys)."""
    import ssl, socket, sys, platform, os
    out, host = [], "generativelanguage.googleapis.com"
    out.append(f"python {sys.version.split()[0]} {sys.executable} | macOS {platform.mac_ver()[0]} | {ssl.OPENSSL_VERSION}")
    try:
        import certifi; out.append(f"certifi {certifi.__version__}")
    except Exception as e:
        out.append(f"certifi missing: {e}")
    for name, make in [("app", _https_context), ("default", ssl.create_default_context)]:
        try:
            with socket.create_connection((host, 443), timeout=10) as s, make().wrap_socket(s, server_hostname=host):
                out.append(f"{name}: OK")
        except Exception as e:
            out.append(f"{name}: FAIL {str(e)[:160]}")
    try:
        ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
        with socket.create_connection((host, 443), timeout=10) as s, ctx.wrap_socket(s, server_hostname=host) as t:
            import subprocess
            pem = ssl.DER_cert_to_PEM_cert(t.getpeercert(True))
            out.append(subprocess.run(["openssl", "x509", "-noout", "-issuer", "-subject"], input=pem, capture_output=True, text=True, timeout=10).stdout.strip())
    except Exception as e:
        out.append(f"peek: {e}")
    try:
        p = os.path.join(os.path.dirname(os.path.abspath(__file__)), "axia_data", "https-check.txt")
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, "w").write("\n".join(out) + "\n")
    except Exception:
        pass


import threading as _t
_t.Thread(target=_https_check, daemon=True).start()

HERE = Path(__file__).resolve().parent
DATA = HERE / "axia_data"
IMG = DATA / "images"
THUMBS = DATA / "thumbs"  # small copies for grids and the map, made on first request
LIB = DATA / "library.json"
SETTINGS = DATA / "settings.json"
COURT = DATA / "court.json"
IMPORTS = DATA / "imports.json"  # what each link or JSON file brought in (see "import history")
LOCK = threading.Lock()
Q = queue.Queue()
STATUS = {"working": "", "note": ""}
IMMUTABLE = "public, max-age=31536000, immutable"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
# Some sites (Instagram, Behance) give browsers a login page but give link-preview bots the page's
# preview tags. A pasted link is fetched as a browser first, then as a preview bot.
PREVIEW_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)"
WORDS_Q = queue.Queue()  # client words to check against images: (item id, [words])

DEFAULT_SETTINGS = {
    "chain": [
        {"provider": "gemini", "model": "gemini-3.5-flash-lite"},
        {"provider": "gemini", "model": "gemini-3.1-flash-lite"},
        {"provider": "anthropic", "model": "claude-haiku-5-5"},
        {"provider": "openai", "model": "gpt-5.4-nano"},
    ],
    "keys": {"gemini": "", "anthropic": "", "openai": ""},
    "mode": "list",
    "size": 512,
    "auto_tag": True,
}
DEFAULT_FIELDS = ["3d", "graphic", "typography", "painting", "photo", "package", "video", "ui_ux", "architecture", "editorial", "ai_image"]


# ---------- storage ----------
def jload(p, default):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except Exception:
        return default


def jsave(p, obj):
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(str(p) + ".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(p)


# ---------- API keys: the computer's keychain, never a file ----------
# macOS Keychain / Windows Credential Manager through `keyring`, under the service "AxiA". Each
# computer keeps its own; settings.json keeps no keys. Until keyring is installed (first run) or where
# the system has no keychain, keys stay in settings.json as before, and move over once it can.
KEYRING = "AxiA"
_KEYS = {}  # cache, so tagging doesn't ask the keychain for every image
_KEYS_LOCK = threading.Lock()


def _keychain():
    try:
        import keyring
        from keyring.backends import fail
        kr = keyring.get_keyring()
        if isinstance(kr, fail.Keyring) or type(kr).__name__ in ("NullKeyring", "PlaintextKeyring"):
            return None
        if type(kr).__name__ == "ChainerBackend" and not getattr(kr, "backends", None):
            return None  # no real keychain on this system
        return keyring
    except Exception:
        return None


def get_key(prov):
    with _KEYS_LOCK:
        if prov in _KEYS:
            return _KEYS[prov]
    v = ""
    kc = _keychain()
    if kc:
        try:
            v = kc.get_password(KEYRING, prov) or ""
        except Exception:
            v = ""
    if not v:
        v = (jload(SETTINGS, {}).get("keys") or {}).get(prov, "")
    with _KEYS_LOCK:
        _KEYS[prov] = v
    return v


def set_key(prov, v):
    """v "" removes the key. Returns where it went: "keychain" or "file"."""
    v = (v or "").strip()
    st = jload(SETTINGS, {})
    keys = st.get("keys") or {}
    where = "file"
    kc = _keychain()
    if kc:
        try:
            if v:
                kc.set_password(KEYRING, prov, v)
            else:
                try:
                    kc.delete_password(KEYRING, prov)
                except Exception:
                    pass
            keys.pop(prov, None)
            where = "keychain"
        except Exception as e:
            print(f"Keychain refused the {prov} key ({e}); keeping it in settings.json", flush=True)
    if where == "file":
        if v:
            keys[prov] = v
        else:
            keys.pop(prov, None)
    if keys:
        st["keys"] = keys
    else:
        st.pop("keys", None)
    jsave(SETTINGS, st)
    with _KEYS_LOCK:
        _KEYS.pop(prov, None)
    return where


def migrate_keys():
    """Moves any key still written in settings.json into the keychain, and takes it out of the file."""
    keys = (jload(SETTINGS, {}).get("keys") or {})
    if not keys or not _keychain():
        return
    moved = [p for p, v in list(keys.items()) if v and set_key(p, v) == "keychain"]
    if moved:
        print("API keys moved to the keychain:", ", ".join(moved), flush=True)


def key_store():
    return "keychain" if _keychain() else "file"


def settings():
    s = jload(SETTINGS, {})
    out = json.loads(json.dumps(DEFAULT_SETTINGS))
    out.update({k: v for k, v in s.items() if k in out})
    provs = set(DEFAULT_SETTINGS["keys"]) | set((s.get("keys") or {}))
    out["keys"] = {p: get_key(p) for p in provs}
    return out


def court():
    c = jload(COURT, None)
    if c:
        return c
    c = T.court_from_tags_txt((HERE / "tags.txt").read_text(encoding="utf-8"))
    c["fields"] = {k: T.FIELD_DEFS.get(k, "") for k in DEFAULT_FIELDS}
    jsave(COURT, c)
    return c


def library():
    return jload(LIB, {"items": {}})


def save_library(lib):
    _backup(LIB)
    jsave(LIB, lib)


def _backup(p, keep=14):
    """Once a day, before the first change, keep a copy of the file as it was (axia_data/backups/,
    the last `keep` days), so a mistake can be undone by hand. Never stops a save."""
    try:
        p = Path(p); d = p.parent / "backups"; to = d / f"{p.stem}-{time.strftime('%Y-%m-%d')}{p.suffix}"
        if to.exists() or not p.exists():
            return
        d.mkdir(parents=True, exist_ok=True)
        to.write_bytes(p.read_bytes())
        for old in sorted(d.glob(f"{p.stem}-????-??-??{p.suffix}"))[:-keep]:
            old.unlink(missing_ok=True)
    except Exception:
        pass


# ---------- adding ----------
def fetch(url, referer=None, limit=25_000_000, ua=UA):
    req = urllib.request.Request(url, headers={"user-agent": ua, "accept": "*/*", **({"referer": referer} if referer else {})})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read(limit + 1)
        if len(data) > limit:
            raise ValueError("File is too large")
        return data, r.headers.get("content-type", ""), r.geturl()


def platform_of(url):
    u = (url or "").lower()
    for k in ("instagram", "pinterest", "pin.it", "behance", "dribbble", "are.na", "cosmos.so", "savee", "tumblr", "x.com", "twitter"):
        if k in u:
            return {"pin.it": "pinterest", "x.com": "x", "twitter": "x", "are.na": "arena", "cosmos.so": "cosmos"}.get(k, k)
    return urllib.parse.urlparse(url).netloc.replace("www.", "") if url else "file"


def add_image(data, *, image_url="", page_url="", title="", source=""):
    """이미지 바이트를 저장하고 보관함에 올려요. 같은 이미지는 한 번만 저장해요."""
    if len(data) < 2000:
        raise ValueError("Image is too small or empty")
    sha = hashlib.sha1(data).hexdigest()[:16]
    ext = ".png" if data[:4] == b"\x89PNG" else ".webp" if data[8:12] == b"WEBP" else ".gif" if data[:3] == b"GIF" else ".jpg"
    IMG.mkdir(parents=True, exist_ok=True)
    with LOCK:
        lib = library()
        if sha in lib["items"]:
            it = lib["items"][sha]
            if page_url and page_url not in it.get("pages", []):
                it.setdefault("pages", []).append(page_url)
                save_library(lib)
            return it, False
        (IMG / f"{sha}{ext}").write_bytes(data)
        it = {"id": sha, "file": f"{sha}{ext}", "image_url": image_url, "page_url": page_url, "pages": [page_url] if page_url else [],
              "title": title[:200], "source": source or platform_of(page_url or image_url), "added": time.strftime("%Y-%m-%d %H:%M:%S"),
              "status": "queued" if settings()["auto_tag"] else "new", "fields": [], "field": None, "tags": [], "group_name": "", "user_tags": []}
        with_colors(it)
        lib["items"][sha] = it
        save_library(lib)
    if it["status"] == "queued":
        Q.put(sha)
    return it, True


def add_from_url(image_url, page_url="", title="", source=""):
    if image_url.startswith("data:"):
        data = base64.b64decode(image_url.split(",", 1)[1])
        return add_image(data, page_url=page_url, title=title, source=source)
    data, ctype, _ = fetch(image_url, referer=page_url or None)
    if "text/html" in ctype:
        raise ValueError("That's a web page, not an image URL")
    return add_image(data, image_url=image_url, page_url=page_url, title=title, source=source)


def meta(htmltext, prop):
    m = re.search(r'<meta[^>]+(?:property|name)=["\']' + re.escape(prop) + r'["\'][^>]+content=["\']([^"\']+)', htmltext, re.I) or \
        re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']' + re.escape(prop) + r'["\']', htmltext, re.I)
    return html.unescape(m.group(1)) if m else ""


# ---------- colour tags (worked out here with Pillow, no AI) ----------
COLORS = ("Red", "Orange", "Yellow", "Green", "Teal", "Blue", "Purple", "Pink", "Brown", "Black", "White", "Grey")

def colour_name(h, s, v):
    """Pillow HSV (0-255 each) → one of COLORS."""
    h, s, v = h * 360 / 255, s / 255, v / 255
    if v < 0.2: return "Black"
    if s < 0.15 or (s < 0.3 and v < 0.45): return "White" if v > 0.85 and s < 0.15 else "Grey"
    if h < 15 or h >= 345: return "Pink" if s < 0.5 and v > 0.7 else "Red"
    if h < 45: return "Brown" if v < 0.6 else "Orange"
    if h < 70: return "Yellow"
    if h < 165: return "Green"
    if h < 195: return "Teal"
    if h < 255: return "Blue"
    if h < 290: return "Purple"
    return "Pink"

def thumb_of(name, size=400):
    """A copy of a library image at most `size` px on its longest side (JPEG), made once and kept.
    Grids and the map show hundreds of images; sending the originals made them slow.
    Without Pillow, or for an unreadable file, the original is returned."""
    src = IMG / Path(name).name
    if not src.exists():
        return None
    out = THUMBS / f"{src.stem}-{size}.jpg"
    if out.exists():
        return out
    try:
        from PIL import Image, ImageOps
        with Image.open(src) as im:
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((size, size))
            THUMBS.mkdir(parents=True, exist_ok=True)
            tmp = out.with_name(f"{out.stem}.{threading.get_ident()}.tmp")  # two requests may make it at once
            im.save(tmp, "JPEG", quality=82)
            tmp.replace(out)
        return out
    except Exception:
        return src

def colors_of(path, share=0.12, top=3):
    """Main colours of an image as tag names: those covering at least `share` of it, biggest first."""
    try:
        from PIL import Image
        with Image.open(path) as im:
            im = im.convert("RGB"); im.thumbnail((64, 64))
            b = im.convert("HSV").tobytes()
    except Exception:
        return []  # no Pillow, or not a readable image
    count = {}
    for i in range(0, len(b), 3):
        n = colour_name(b[i], b[i + 1], b[i + 2]); count[n] = count.get(n, 0) + 1
    total = len(b) // 3
    return [n for n, c in sorted(count.items(), key=lambda x: -x[1]) if c / total >= share][:top]


def with_colors(it):
    """Put the image's main colours into its tags (replacing old colour tags)."""
    it["colors"] = colors_of(IMG / it["file"])
    it["tags"] = [t for t in it.get("tags", []) if t not in COLORS] + it["colors"]


def backfill_colors():
    """Colour tags for items saved before colour tags existed. Runs once in the background."""
    todo = [(sid, it["file"]) for sid, it in library()["items"].items() if "colors" not in it]
    done = {}
    for n, (sid, f) in enumerate(todo, 1):
        done[sid] = colors_of(IMG / f)
        if len(done) >= 50 or n == len(todo):
            with LOCK:
                lib = library()
                for sid2, cols in done.items():
                    it = lib["items"].get(sid2)
                    if it and "colors" not in it:
                        it["colors"] = cols
                        it["tags"] = [t for t in it.get("tags", []) if t not in COLORS] + cols
                save_library(lib)
            done.clear()


def backfill_sizes():
    """Every image's width and height (so pages can hold its place in its own proportions before it
    loads), and its two small copies made ahead (400 px for grids and the map, 1200 px for the detail
    view), so no page waits for one to be made. Looks for new images every minute."""
    while True:
        try:
            todo = [(sid, it["file"]) for sid, it in library()["items"].items() if not it.get("w")]
            done = {}
            for n, (sid, f) in enumerate(todo, 1):
                size = None
                try:
                    from PIL import Image
                    with Image.open(IMG / f) as im:
                        size = im.size
                        if im.getexif().get(274) in (5, 6, 7, 8): size = size[::-1]  # stored sideways, shown upright
                except Exception:
                    try: size = image_size(IMG / f)
                    except Exception: size = None
                if size:
                    done[sid] = size
                if len(done) >= 50 or (n == len(todo) and done):
                    with LOCK:
                        lib = library()
                        for sid2, (w, h) in done.items():
                            it = lib["items"].get(sid2)
                            if it: it["w"], it["h"] = int(w), int(h)
                        save_library(lib)
                    done.clear()
            for it in list(library()["items"].values()):
                thumb_of(it["file"], 400); thumb_of(it["file"], 1200)
        except Exception as e:
            print("backfill_sizes:", e, flush=True)
        time.sleep(60)


def image_size(path):
    """(width, height) from a JPEG/PNG/WebP header, or None. No Pillow needed."""
    import struct
    b = Path(path).read_bytes()[:512_000]
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", b[16:24])
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP" and b[12:16] == b"VP8 ":
        w, h = struct.unpack("<HH", b[26:30]); return w & 0x3FFF, h & 0x3FFF
    i = 2
    while i + 9 < len(b) and b[:2] == b"\xff\xd8":
        if b[i] != 0xFF:
            i += 1; continue
        if b[i + 1] in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack(">HH", b[i + 5:i + 9]); return w, h
        i += 2 + struct.unpack(">H", b[i + 2:i + 4])[0]
    return None


def cropped_instagram():
    """Instagram posts whose stored image is the square centre-crop Instagram serves as a link
    preview (top/bottom of 4:5 posts cut off). The extension re-fetches these in the user's browser."""
    out = []
    for it in library()["items"].values():
        url = it.get("page_url") or ""
        if it.get("full") or not re.search(r"instagram\.com/(p|reel)/", url):
            continue
        size = image_size(IMG / it["file"])
        if size and abs(size[0] - size[1]) <= 2:
            out.append({"id": it["id"], "page_url": url})
    return out


def replace_image(item_id, image_url):
    """Swap an item's image for the original from its post. Keeps id, tags and everything else."""
    with LOCK:
        it = library()["items"].get(item_id)
    if not it:
        raise ValueError("No such item")
    if image_url.startswith("data:"):
        data = base64.b64decode(image_url.split(",", 1)[1])
    else:
        data, ctype, _ = fetch(image_url, referer=it.get("page_url") or None)
        if "text/html" in ctype:
            raise ValueError("That's a web page, not an image URL")
    if len(data) < 2000:
        raise ValueError("Image is too small or empty")
    ext = ".png" if data[:4] == b"\x89PNG" else ".webp" if data[8:12] == b"WEBP" else ".jpg"
    name = f"{item_id}-full{ext}"
    (IMG / name).write_bytes(data)
    with LOCK:
        lib = library()
        it = lib["items"].get(item_id)
        if not it:
            return
        old = it["file"]
        it.update(file=name, full=True)
        it.pop("w", None); it.pop("h", None)  # measured again (backfill_sizes)
        with_colors(it)
        save_library(lib)
    if old != name:
        (IMG / old).unlink(missing_ok=True)


def fetch_page(url):
    """(html, content type, final url, bytes) of a pasted link. Tries as a browser, then as a link-preview
    bot when the browser is refused or gets no preview image (a login wall)."""
    got = err = None
    for ua in (UA, PREVIEW_UA):
        try:
            data, ctype, final = fetch(url, ua=ua)
        except Exception as e:
            err = err or e
            continue
        if ctype.startswith("image/"):
            return "", ctype, final, data
        got = (data.decode("utf-8", errors="ignore"), ctype, final, data)
        if meta(got[0], "og:image") or meta(got[0], "twitter:image"):
            return got
    if got:
        return got
    raise err


# Sites whose pages hold many images worth keeping (a whole project), and how to find them in the HTML.
BEHANCE_IMG = re.compile(r"https://mir-s3-cdn-cf\.behance\.net/project_modules/([a-z_0-9]+)/([A-Za-z0-9_.-]+\.(?:jpe?g|png|gif|webp))")
BEHANCE_SIZES = ("source", "fs", "max_3840", "max_3840_webp", "2800_opt_1", "max_1200", "1400_opt_1", "1400", "max_1200_webp", "1400_webp", "disp")
DRIBBBLE_IMG = re.compile(r"https://cdn\.dribbble\.com/userupload/(\d+)/file/[A-Za-z0-9_.-]+\.(?:jpe?g|png|gif|webp)")
MANY_CAP = 30  # images taken from one project page


def behance_images(page):
    """Project images on a Behance project page, largest version of each, in page order."""
    best = {}
    for size, name in BEHANCE_IMG.findall(page):
        rank = BEHANCE_SIZES.index(size) if size in BEHANCE_SIZES else len(BEHANCE_SIZES)
        if name not in best or rank < best[name][0]:
            best[name] = (rank, f"https://mir-s3-cdn-cf.behance.net/project_modules/{size}/{name}")
    return [u for _, u in best.values()][:MANY_CAP]


def dribbble_images(page):
    """Shot images on a Dribbble page, one per upload (the original file when the page links it)."""
    seen = {}
    for m in DRIBBBLE_IMG.finditer(page):
        up, u = m.group(1), m.group(0)
        if up not in seen or "/original-" in u:
            seen[up] = u
    return [u + "?resize=1600x0" for u in seen.values()][:MANY_CAP]


def page_images(page, base):
    """Images in a page's HTML when it has no preview image (e.g. a portfolio site): <img> sources that
    look like content, not icons or logos."""
    out = []
    for src in re.findall(r'<img[^>]+?(?:data-src|src)=["\']([^"\']+)["\']', page, re.I):
        if src.startswith("data:") or re.search(r"\.svg|icon|logo|avatar|sprite|favicon|pixel|spacer", src, re.I):
            continue
        u = urllib.parse.urljoin(base, html.unescape(src))
        if u not in out:
            out.append(u)
    return out[:MANY_CAP]


def add_many(urls, page_url, title, source):
    """Add several images from one page at once; skips the ones that fail."""
    def one(u):
        try:
            return add_from_url(u, page_url=page_url, title=title, source=source)
        except Exception:
            return None
    with ThreadPoolExecutor(6) as pool:
        return [r for r in pool.map(one, urls) if r]


def add_arena_block(url):
    """A single Are.na block (are.na/block/123): its image through the public API."""
    m = re.search(r"are\.na/block/(\d+)", url)
    if not m:
        return []
    req = urllib.request.Request(f"https://api.are.na/v2/blocks/{m.group(1)}", headers={"user-agent": "AxiA/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        b = json.loads(r.read())
    img = (b.get("image") or {})
    src = (img.get("original") or {}).get("url") or (img.get("display") or {}).get("url")
    if not src:
        raise ValueError("This Are.na block has no image")
    return [add_from_url(src, page_url=f"https://www.are.na/block/{m.group(1)}", title=b.get("title") or b.get("generated_title") or "", source="arena")]


def add_from_link(url, info=None):
    """붙여넣은 링크 처리: 이미지 주소 / 핀 / 보드 / Are.na / Behance·Dribbble 프로젝트 / 일반 페이지(대표 이미지).
    info (a dict) is filled in for the import history: title, and for a board or channel url, follow, keys."""
    info = {} if info is None else info
    url = url.strip()
    if not re.match(r"https?://", url):
        raise ValueError("Enter a link starting with http")
    if "are.na/block/" in url:
        return add_arena_block(url)
    page, ctype, final, data = fetch_page(url)
    if ctype.startswith("image/"):
        return [add_image(data, image_url=url, page_url=url)]
    is_board = "pinterest." in final and not re.search(r"/pin/\d+", final) and re.search(r"pinterest\.[^/]+/[^/]+/[^/?#]+/?", final)
    if is_board:
        found = add_followed("pinterest", final, info)
        if found:
            return found
        raise ValueError("This board can't be read from the link alone. Open the board and use the extension's 'Send this whole board'.")
    found = add_followed("arena", final, info) if ARENA_CHANNEL.search(final) else []
    if found:
        return found
    title = info["title"] = meta(page, "og:title") or meta(page, "og:description")
    many = behance_images(page) if "behance.net" in final else dribbble_images(page) if "dribbble.com" in final else []
    if many:
        found = add_many(many, final, title, platform_of(final))
        if found:
            return found
    img = meta(page, "og:image") or meta(page, "twitter:image")
    if not img:
        found = add_many(page_images(page, final)[:12], final, title, platform_of(final))
        if found:
            return found
        raise ValueError("No preview image found on this page (it may need a login)")
    img = re.sub(r"i\.pinimg\.com/\d+x/", "i.pinimg.com/originals/", img)
    try:
        return [add_from_url(img, page_url=final, title=title)]
    except Exception:
        return [add_from_url(meta(page, "og:image"), page_url=final, title=title)]


# Boards and channels: what they hold now, as (title, [(image url, page url, title, key)]). `key` names
# the same picture every time it is listed, so a later check only downloads what is new.
ARENA_CHANNEL = re.compile(r"are\.na/(?!block/)[^/]+/([^/?#]+)")


def pinterest_board(url):
    """공개 보드는 RSS로 읽어요 (최근 핀 25개쯤)."""
    text = fetch(url.split("?")[0].rstrip("/") + ".rss")[0].decode("utf-8", errors="ignore")
    if "<rss" not in text:
        raise ValueError("Pinterest didn't give this board's feed. Is the board public?")
    head = re.search(r"<title>(.*?)</title>", text.split("<item>")[0], re.S)
    jobs = []
    for item in re.findall(r"<item>(.*?)</item>", text, re.S)[:200]:
        link = re.search(r"<link>(.*?)</link>", item)
        img = re.search(r'<img[^>]+src="([^"]+)"', html.unescape(item))
        title = re.search(r"<title>(.*?)</title>", item, re.S)
        if img:
            src = re.sub(r"i\.pinimg\.com/\d+x/", "i.pinimg.com/736x/", img.group(1))
            # the feed's pin links change on every request; the picture's address doesn't
            jobs.append((src, link.group(1) if link else url, html.unescape(title.group(1)) if title else "", src))
    return html.unescape(head.group(1)).strip() if head else "", jobs


def arena_get(path):
    req = urllib.request.Request(f"https://api.are.na/v2/{path}", headers={"user-agent": "AxiA/1.0"})  # the API refuses browser-like user agents
    for attempt in range(3):  # the API fails now and then: try again
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read())
        except Exception:
            if attempt == 2:
                raise
            time.sleep(2)


def arena_channel(url):
    """Are.na 채널(are.na/사용자/채널)은 공개 API로 읽어요. 최신 블록부터."""
    slug = ARENA_CHANNEL.search(url).group(1)
    title = arena_get(f"channels/{slug}?per=1").get("title") or ""
    jobs = []
    for page in range(1, 11):  # ponytail: 100개씩 최신 1,000블록까지만
        try:
            blocks = arena_get(f"channels/{slug}/contents?per=100&page={page}&sort=position&direction=desc").get("contents") or []
        except Exception as e:
            if not jobs:
                raise
            print("Are.na page", page, "failed:", e)  # keep what came; the next check gets the rest
            break
        if not blocks:
            break
        for b in blocks:
            src = ((b.get("image") or {}).get("display") or {}).get("url")
            if src and b.get("class") != "Channel":
                link = f"https://www.are.na/block/{b['id']}"
                jobs.append((src, link, b.get("title") or b.get("generated_title") or "", link))
    return title, jobs


FOLLOW = {"pinterest": pinterest_board, "arena": arena_channel}


def add_jobs(jobs, source):
    """Download several pictures at once. -> [(key, (item, new))] of the ones that worked."""
    def one(job):
        try:
            return job[3], add_from_url(job[0], page_url=job[1], title=job[2], source=source)
        except Exception:
            return None
    with ThreadPoolExecutor(8) as pool:
        return [r for r in pool.map(one, jobs) if r]


def add_followed(follow, url, info):
    """Everything on a board or channel; empty if it can't be read."""
    try:
        title, jobs = FOLLOW[follow](url)
    except Exception as e:
        print(follow, "failed:", e)
        return []
    got = add_jobs(jobs, follow)
    if got:
        info.update(follow=follow, url=url.split("?")[0].rstrip("/"), title=title, keys=[k for k, _ in got])
    return [r for _, r in got]


# ---------- import history ----------
# One record per link or JSON file, with the items it brought in. The same link again adds to its record.
# A Pinterest board or Are.na channel (`follow`) can be kept up to date (`sync`): it is read again when
# the analyser starts and every hour while it runs. `seen` keeps every picture already taken, so one
# deleted from the library doesn't come back.
IMPORTS_LOCK = threading.Lock()
SYNC_EVERY = 3600
SYNC_NOW = threading.Event()
CHECKED = {}  # record id -> when it was last read (time.time()), this run


def imports():
    return jload(IMPORTS, {})


def save_imports(d):
    _backup(IMPORTS)
    jsave(IMPORTS, d)


def now():
    return time.strftime("%Y-%m-%d %H:%M:%S")


def put_items(rec, ids, keys):
    """Add items to a record, newest first. -> how many it didn't have."""
    fresh = [i for i in dict.fromkeys(ids) if i not in set(rec["items"])]
    rec["items"] = fresh + rec["items"]
    rec["seen"] = list(dict.fromkeys(rec["seen"] + list(keys)))
    return len(fresh)


def record_import(kind, ref, ids, *, title="", url="", follow=None, keys=(), failed=0):
    rid = hashlib.sha1(f"{kind}:{ref}".encode()).hexdigest()[:12]
    with IMPORTS_LOCK:
        d = imports()
        rec = d.setdefault(rid, {"id": rid, "kind": kind, "added": now(), "items": [], "seen": [], "sync": False})
        rec.update(title=(title or rec.get("title") or "")[:200], url=url, follow=follow, failed=failed, updated=now())
        put_items(rec, ids, keys)
        save_imports(d)
    return rid


def set_sync(rid, on):
    with IMPORTS_LOCK:
        d = imports()
        rec = d.get(rid)
        if not rec or not rec.get("follow"):
            raise ValueError("Only a Pinterest board or an Are.na channel can be kept up to date")
        rec.update(sync=bool(on), error=None)
        save_imports(d)
    if on:
        CHECKED.pop(rid, None)
        SYNC_NOW.set()  # read it right away


def sync_import(rec):
    got, error = [], None
    try:
        _, jobs = FOLLOW[rec["follow"]](rec["url"])
        seen = set(rec["seen"])
        got = add_jobs([j for j in jobs if j[3] not in seen], rec["follow"])
    except Exception as e:
        error = str(e)[:200]
    with IMPORTS_LOCK:  # read again: it may have changed meanwhile
        d = imports()
        r = d.get(rec["id"])
        if not r:
            return
        r.update(checked=now(), error=error)
        if put_items(r, [it["id"] for _, (it, _) in got], [k for k, _ in got]):
            r["updated"] = now()
        save_imports(d)


def sync_worker():
    while True:
        SYNC_NOW.clear()
        try:
            with IMPORTS_LOCK:
                recs = [r for r in imports().values() if r.get("sync")]
            for r in recs:
                if time.time() - CHECKED.get(r["id"], 0) >= SYNC_EVERY:
                    CHECKED[r["id"]] = time.time()
                    sync_import(r)
        except Exception as e:
            print("Sync failed:", e)
        SYNC_NOW.wait(60)


# ---------- client words ----------
# Words a client used for the look ("romantic", "고급스러운") that aren't in the fixed tag list.
# The AI answers, per image, whether the image clearly looks like each word; answers are kept on
# the item as words: {word: true/false}. A failed check is kept as words_error.
def norm_word(w):
    return re.sub(r"\s+", " ", str(w)).strip().lower()[:40]


def words_prompt(words):
    return ("You are checking a visual design reference against words a client used to describe the look they want.\n"
            "For each word, answer true only if this image clearly looks like that word (its form, colour, light, "
            "material, typography or mood), otherwise false.\n"
            "Return ONLY a JSON object with each word exactly as given as a key and true or false as the value: "
            + json.dumps({w: True for w in words}, ensure_ascii=False) + "\n")


def ask_words(data, words):
    st = settings()
    small, mime = T.shrink(data, int(st["size"]))
    b64 = base64.b64encode(small).decode()
    last = "No model available. Add an API key in Settings."
    for step in st["chain"]:
        prov, model = step.get("provider"), step.get("model")
        key = st["keys"].get(prov, "")
        if prov != "mock" and not key:
            continue
        if prov == "mock":  # no key: a fixed fake answer, for trying the screens
            return {w: int(hashlib.md5((b64[:4000] + w).encode()).hexdigest(), 16) % 3 == 0 for w in words}
        try:
            text, _, _ = T.call_model(prov, model, key, words_prompt(words), b64, mime)
        except Exception as e:
            last = str(e)[:200]
            continue  # busy or gone: try the next model
        ans = T.parse_json(text)
        if isinstance(ans, dict):
            low = {norm_word(k): v for k, v in ans.items()}
            return {w: bool(low.get(w, False)) for w in words}
        last = "The model didn't answer in JSON"
    raise ValueError(last)


def words_worker():
    while True:
        sid, words = WORDS_Q.get()
        try:
            with LOCK:
                it = library()["items"].get(sid)
            if not it:
                continue
            words = [w for w in words if w not in (it.get("words") or {})]
            if not words:
                continue
            try:
                ans, err = ask_words((IMG / it["file"]).read_bytes(), words), None
            except Exception as e:
                ans, err = {}, str(e)[:200]
            with LOCK:
                lib = library()
                it = lib["items"].get(sid)
                if it:
                    it.setdefault("words", {}).update(ans)
                    if err:
                        it["words_error"] = err
                    else:
                        it.pop("words_error", None)
                    save_library(lib)
        except Exception as e:
            STATUS["note"] = f"Error: {e}"


def ask(ids, words):
    """Queue a check of `words` on each item that doesn't have an answer yet. Returns how many were queued."""
    words = [w for w in dict.fromkeys(norm_word(w) for w in words) if w][:8]
    lib = library()["items"]
    n = 0
    for sid in ids:
        it = lib.get(sid)
        missing = [w for w in words if it and w not in (it.get("words") or {})]
        if missing:
            WORDS_Q.put((sid, missing))
            n += 1
    return n


# ---------- tagging worker ----------
def tag_worker():
    while True:
        sid = Q.get()
        try:
            with LOCK:  # read only while no one writes: a half-replaced file reads as empty and the item gets dropped
                it = library()["items"].get(sid)
            if not it or it.get("status") not in ("queued", "retry"):
                continue
            st = settings()
            STATUS["working"] = it["id"]
            data = (IMG / it["file"]).read_bytes()
            res = T.tag_with_fallback(data, court(), st["chain"], st["keys"], mode=st["mode"], size=int(st["size"]),
                                      on_retry=lambda m: STATUS.update(note=m))
            with LOCK:
                lib = library()
                it = lib["items"].get(sid)
                if not it:
                    continue
                if res.get("error"):
                    it.update(status="failed", error=str(res["error"])[:300])
                else:
                    it.update(status="tagged", fields=res["fields"], field=res["field"], tags=res["tags"], group_name=res["group_name"],
                              model=res.get("model"), tagged=time.strftime("%Y-%m-%d %H:%M:%S"), error=None,
                              tokens=[res.get("in_tokens"), res.get("out_tokens")], latency_ms=res.get("latency_ms"))
                    with_colors(it)
                save_library(lib)
        except Exception as e:
            STATUS["note"] = f"Error: {e}"
        finally:
            STATUS["working"] = ""
            STATUS["note"] = ""


def requeue(ids=None, statuses=("queued",)):
    with LOCK:
        lib = library()
        n = 0
        for it in lib["items"].values():
            if (ids and it["id"] in ids) or (not ids and it.get("status") in statuses):
                it["status"] = "queued"
                Q.put(it["id"])
                n += 1
        save_library(lib)
    return n


# ---------- HTTP ----------
class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def cors(self):
        # 확장 프로그램(chrome-extension://)과 이 화면에서만 부르게 해요
        origin = self.headers.get("origin", "")
        if origin.startswith("chrome-extension://") or origin.startswith("http://localhost") or origin.startswith("http://127.0.0.1"):
            self.send_header("access-control-allow-origin", origin)
            self.send_header("access-control-allow-headers", "content-type")
            self.send_header("access-control-allow-methods", "GET, POST, OPTIONS")

    def send(self, obj, code=200, ctype="application/json; charset=utf-8", cache="no-store"):
        body = obj if isinstance(obj, (bytes, bytearray)) else json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("content-type", ctype)
        self.send_header("content-length", str(len(body)))
        self.send_header("cache-control", cache)
        self.cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def allowed(self):
        origin = self.headers.get("origin", "")
        return not origin or origin.startswith(("chrome-extension://", "http://localhost", "http://127.0.0.1"))

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
        p = u.path
        if p in ("/", "/index.html"):
            return self.send((HERE / "ui" / "index.html").read_bytes(), ctype="text/html; charset=utf-8")
        if p.startswith("/ui/"):
            f = (HERE / p.lstrip("/")).resolve()
            if (HERE / "ui") in f.parents and f.exists():
                return self.send(f.read_bytes(), ctype=mimetypes.guess_type(str(f))[0] or "application/octet-stream")
        # Images are named by a hash of their content, so a browser may keep them for good.
        if p.startswith("/img/"):
            f = (IMG / Path(p[5:]).name)
            if f.exists():
                return self.send(f.read_bytes(), ctype=mimetypes.guess_type(str(f))[0] or "image/jpeg", cache=IMMUTABLE)
            return self.send({"error": "not found"}, 404)
        if p.startswith("/thumb/"):
            f = thumb_of(urllib.parse.unquote(p[7:]), 1200 if int(q.get("w", "0") or 0) > 400 else 400)
            if f:
                return self.send(f.read_bytes(), ctype=mimetypes.guess_type(str(f))[0] or "image/jpeg", cache=IMMUTABLE)
            return self.send({"error": "not found"}, 404)
        if p == "/api/ping":
            return self.send({"ok": True, "app": "axia", "version": "0.1"})
        if p == "/api/library":
            lib = library()
            items = sorted(lib["items"].values(), key=lambda x: x["added"], reverse=True)
            return self.send({"items": items, "queue": Q.qsize(), "status": STATUS, "fields": list(court().get("fields", {}))})
        if p == "/api/imports":  # import history, the last changed first
            with IMPORTS_LOCK:
                recs = sorted(imports().values(), key=lambda r: r["updated"], reverse=True)
            return self.send({"imports": [{k: v for k, v in r.items() if k != "seen"} for r in recs]})
        if p == "/api/cropped":  # 확장 프로그램: 잘린 인스타 이미지 목록
            return self.send({"items": cropped_instagram()})
        if p == "/api/settings":
            st = settings()
            st["keys"] = {k: bool(v) for k, v in st["keys"].items()}
            st["key_store"] = key_store()
            return self.send(st)
        return self.send({"error": "not found"}, 404)

    def do_POST(self):
        if not self.allowed():
            return self.send({"error": "forbidden"}, 403)
        u = urllib.parse.urlparse(self.path)
        p = u.path
        n = int(self.headers.get("content-length") or 0)
        raw = self.rfile.read(n) if n else b""
        try:
            if p == "/api/upload":  # 파일 끌어다 놓기 (본문 = 이미지 바이트)
                q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}
                it, new = add_image(raw, title=q.get("name", ""), source="file")
                return self.send({"ok": True, "new": new, "id": it["id"]})
            data = json.loads(raw or b"{}")
            if p == "/api/add":  # 확장 프로그램에서 한 장
                it, new = add_from_url(data["image_url"], data.get("page_url", ""), data.get("title", ""), data.get("source", ""))
                return self.send({"ok": True, "new": new, "id": it["id"]})
            if p == "/api/add_batch":  # 확장 프로그램에서 여러 장 (보드 전체 등)
                ok = new = 0
                errs = []
                for x in data.get("items", [])[:1000]:
                    try:
                        it, isnew = add_from_url(x["image_url"], x.get("page_url", ""), x.get("title", ""), x.get("source", ""))
                        ok += 1
                        new += isnew
                    except Exception as e:
                        errs.append(str(e)[:80])
                return self.send({"ok": True, "added": ok, "new": new, "failed": len(errs), "errors": errs[:5]})
            if p == "/api/add_link":
                info = {}
                res = add_from_link(data["url"], info)
                link = info.get("url") or data["url"].strip()
                if res:
                    record_import("link", link, [it["id"] for it, _ in res], title=info.get("title") or res[0][0].get("title") or "",
                                  url=link, follow=info.get("follow"), keys=info.get("keys", ()))
                return self.send({"ok": True, "added": len(res), "new": sum(1 for _, n in res if n), "ids": [it["id"] for it, _ in res]})
            if p == "/api/imports":  # keep a board or channel up to date, or stop: {id, sync}
                set_sync(data["id"], data.get("sync"))
                return self.send({"ok": True})
            if p == "/api/import_json":  # 인스타 수집 확장(v0.2)에서 내보낸 JSON
                items = data.get("items", data)
                items = list(items.values()) if isinstance(items, dict) else items
                ok = new = fail = 0
                ids = []
                for x in items:
                    try:
                        url = x.get("thumbUrl") or x.get("thumb") or x.get("image_url")
                        page = x.get("url") or (f"https://www.instagram.com/p/{x['shortcode']}/" if x.get("shortcode") else "")
                        it, isnew = add_from_url(url, page, x.get("caption", "")[:120] if isinstance(x.get("caption"), str) else "", "instagram")
                        ids.append(it["id"])
                        ok += 1
                        new += isnew
                    except Exception:
                        fail += 1
                if ids:
                    name = urllib.parse.parse_qs(u.query).get("name", [""])[0]
                    record_import("json", hashlib.sha1(raw).hexdigest(), ids, title=name or "Instagram JSON", failed=fail)
                return self.send({"ok": True, "added": ok, "new": new, "failed": fail})
            if p == "/api/settings":
                st = jload(SETTINGS, {})
                for k in ("chain", "mode", "size", "auto_tag"):
                    if k in data:
                        st[k] = data[k]
                jsave(SETTINGS, st)
                for prov, v in (data.get("keys") or {}).items():  # "" removes; null/absent leaves it
                    if v == "" or v:
                        set_key(prov, v)
                requeued = requeue(statuses=("failed",)) if any(data.get("keys", {}).values()) else 0
                return self.send({"ok": True, "requeued": requeued})
            if p == "/api/replace":  # 확장 프로그램: 게시물 원본 이미지로 교체
                replace_image(data["id"], data["image_url"])
                return self.send({"ok": True})
            if p == "/api/ask":  # check client words on images: {ids, words}
                return self.send({"ok": True, "queued": ask(data.get("ids") or [], data.get("words") or [])})
            if p == "/api/retag":
                return self.send({"ok": True, "queued": requeue(ids=data.get("ids"), statuses=tuple(data.get("statuses", ["failed"])))})
            if p == "/api/item":
                with LOCK:
                    lib = library()
                    it = lib["items"].get(data["id"])
                    if not it:
                        return self.send({"error": "No such item"}, 404)
                    if data.get("delete"):
                        (IMG / it["file"]).unlink(missing_ok=True)
                        (THUMBS / f"{Path(it['file']).stem}-400.jpg").unlink(missing_ok=True)
                        del lib["items"][data["id"]]
                    else:
                        for k in ("user_tags", "group_name"):
                            if k in data:
                                it[k] = data[k]
                        if "fields" in data:  # 분야 여러 개; field는 첫 번째 (예전 화면·데이터 호환)
                            it["fields"] = [f for f in data["fields"] if f][:3]
                            it["field"] = it["fields"][0] if it["fields"] else None
                    save_library(lib)
                return self.send({"ok": True})
        except Exception as e:
            return self.send({"error": str(e)[:300]}, 400)
        return self.send({"error": "not found"}, 404)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--no-browser", action="store_true")
    a = ap.parse_args()
    IMG.mkdir(parents=True, exist_ok=True)
    court()
    for _ in range(2):
        threading.Thread(target=tag_worker, daemon=True).start()
    requeue(statuses=("queued",))
    migrate_keys()
    threading.Thread(target=backfill_colors, daemon=True).start()
    threading.Thread(target=backfill_sizes, daemon=True).start()
    threading.Thread(target=words_worker, daemon=True).start()
    threading.Thread(target=sync_worker, daemon=True).start()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), H)
    url = f"http://localhost:{a.port}"
    print(f"Axia 실행 중 → {url}\n보관 위치: {DATA}\n이 창을 닫으면 Axia가 꺼져요 (Chrome 확장 '보내기'도 이 창이 켜져 있어야 돼요)")
    if not a.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n종료했어요.")


if __name__ == "__main__":
    main()
