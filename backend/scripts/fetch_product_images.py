#!/usr/bin/env python3
"""抓取商品图并保存到本地 backend/static/products/。

图片全部来自 Wikimedia Commons（公有领域 / CC0 / CC BY / CC BY-SA），
脚本会记录每张图的许可与作者，便于在商品页或关于页做署名。

用法：
    backend/venv/bin/python backend/scripts/fetch_product_images.py
    backend/venv/bin/python backend/scripts/fetch_product_images.py --force   # 强制重下
"""

from __future__ import annotations

import io
import json
import os
import sys
import time
import urllib.parse
import urllib.request

from PIL import Image, ImageOps

BASE_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static", "products")
CREDITS_PATH = os.path.join(BASE_DIR, "CREDITS.json")
API = "https://commons.wikimedia.org/w/api.php"
UA = "FlowerGuardian/1.0 (local dev; contact: dev@flowerguardian.local)"
TARGET_W, TARGET_H = 900, 675  # 4:3
MIN_BYTES = 20_000

# slug, Commons 文件名, 中文名
TARGETS = [
    ("monstera", "Maceta Piñanona.JPG", "龟背竹盆栽"),
    ("sansevieria", "Sansevieria in pot.jpg", "虎皮兰盆栽"),
    ("pothos", "Epipremnum aureum (Marble Queen) houseplant.png", "绿萝盆栽"),
    ("peace-lily", "Spathiphyllum - Alipore - Kolkata 2013-02-10 4662.JPG", "白掌盆栽"),
    ("anthurium", "Starr-120522-5917-Anthurium andraeanum-in pot-Iao Tropical Gardens of Maui-Maui (25049606761).jpg", "红掌盆栽"),
    ("aloe", "Aloe vera in pot.jpg", "芦荟盆栽"),
    ("jade", "Crassula ovata + Florero.jpg", "玉树盆栽"),
    ("ponytail", "Starr-070906-8683-Beaucarnea recurvata-in pot-Kula Ace Hardware and Nursery-Maui (24264927063).jpg", "酒瓶兰盆栽"),
    ("kalanchoe", "Flaming Katy in a ceramic pot.jpg", "长寿花盆栽"),
    ("echeveria", "Echeveria on white background.jpg", "多肉拼盆"),
    ("watering-can", "Metal watering can.jpg", "金属浇水壶"),
    ("terracotta", "Terracotta pots (54588497997).jpg", "陶土花盆"),
]

RETRIES = 4


def _get(url: str) -> bytes:
    last: Exception | None = None
    for attempt in range(RETRIES):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.read()
        except Exception as exc:  # 网络抖动 / TLS 握手超时
            last = exc
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"下载失败: {last}")


def _api(params: dict) -> dict:
    query = urllib.parse.urlencode(params)
    return json.loads(_get(f"{API}?{query}").decode("utf-8"))


def fetch_info(title: str) -> dict:
    data = _api({
        "action": "query",
        "titles": f"File:{title}",
        "prop": "imageinfo",
        "iiprop": "url|size|extmetadata",
        "iiurlwidth": "1400",
        "format": "json",
    })
    for page in data.get("query", {}).get("pages", {}).values():
        info = (page.get("imageinfo") or [None])[0]
        if info:
            meta = info.get("extmetadata", {})
            return {
                "url": info.get("thumburl") or info["url"],
                "license": (meta.get("LicenseShortName", {}) or {}).get("value", ""),
                "artist": (meta.get("Artist", {}) or {}).get("value", ""),
                "page": info.get("descriptionurl", ""),
            }
    raise RuntimeError(f"未找到文件: {title}")


def normalize(raw: bytes) -> Image.Image:
    image = Image.open(io.BytesIO(raw))
    image = ImageOps.exif_transpose(image)
    if image.mode in ("RGBA", "LA", "P"):
        image = image.convert("RGBA")
        canvas = Image.new("RGB", image.size, (255, 255, 255))
        canvas.paste(image, mask=image.split()[-1])
        image = canvas
    else:
        image = image.convert("RGB")
    return ImageOps.fit(image, (TARGET_W, TARGET_H), method=Image.LANCZOS, centering=(0.5, 0.45))


def fetch_one(target: tuple[str, str, str], existing: dict[str, dict], force: bool) -> dict | None:
    slug, title, name = target
    path = os.path.join(BASE_DIR, f"{slug}.jpg")
    if not force and os.path.exists(path) and os.path.getsize(path) > MIN_BYTES:
        print(f"跳过（已存在） {name}")
        if slug in existing:
            return existing[slug]
        try:
            info = fetch_info(title)
        except Exception:
            return None
        return {"slug": slug, "name": name, "file": f"/static/products/{slug}.jpg",
                "source": info["page"], "license": info["license"], "artist": info["artist"]}

    print(f"下载 {name}: {title}")
    try:
        info = fetch_info(title)
        raw = _get(info["url"])
        image = normalize(raw)
        image.save(path, "JPEG", quality=82, optimize=True, progressive=True)
        print(f"    -> {slug}.jpg ({os.path.getsize(path) / 1024:.0f} KB, {info['license']})")
        return {"slug": slug, "name": name, "file": f"/static/products/{slug}.jpg",
                "source": info["page"], "license": info["license"], "artist": info["artist"]}
    except Exception as exc:
        print(f"    -> 失败 {name}: {exc}")
        return existing.get(slug)


def main() -> None:
    force = "--force" in sys.argv
    os.makedirs(BASE_DIR, exist_ok=True)
    existing: dict[str, dict] = {}
    if os.path.exists(CREDITS_PATH):
        try:
            with open(CREDITS_PATH, encoding="utf-8") as fh:
                existing = {item["slug"]: item for item in json.load(fh)}
        except Exception:
            existing = {}

    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda t: fetch_one(t, existing, force), TARGETS))

    merged = dict(existing)
    for item in results:
        if item:
            merged[item["slug"]] = item
    ordered = [merged[t[0]] for t in TARGETS if t[0] in merged]
    with open(CREDITS_PATH, "w", encoding="utf-8") as fh:
        json.dump(ordered, fh, ensure_ascii=False, indent=2)

    missing = [t[0] for t in TARGETS if not os.path.exists(os.path.join(BASE_DIR, f"{t[0]}.jpg"))]
    print(f"\n完成 {len(TARGETS) - len(missing)}/{len(TARGETS)} 张；缺失: {missing or '无'}")
    print(f"署名清单: {CREDITS_PATH}")


if __name__ == "__main__":
    main()
