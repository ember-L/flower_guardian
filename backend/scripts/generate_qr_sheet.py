"""生成 A4 三列花盆二维码贴纸页。

用法::

    cd backend
    python -m scripts.generate_qr_sheet --codes FG-ESP32-001 FG-ESP32-002 --out qr_sheet.html
    python -m scripts.generate_qr_sheet --all --out qr_sheet.html

二维码内容统一由 app.core.device_qr.build_qr_payload 生成，与后端验签保持一致；
输出是单文件 HTML，PNG 以 data URI 内嵌，浏览器直接打印即可。
"""

from __future__ import annotations

import argparse
import base64
import html
import io
import sys
from pathlib import Path

import qrcode

from app.core.device_qr import (
    build_qr_payload,
    is_valid_device_code,
    normalize_device_code,
)

DEFAULT_TITLE = "护花使者花盆二维码"
DEFAULT_OUT = "qr_sheet.html"

_SHEET_CSS = """@page { size: A4; margin: 10mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  background: #fff;
  color: #222;
  font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.sheet-title {
  margin: 0 0 6mm;
  font-size: 5mm;
  line-height: 1.2;
  font-weight: 600;
  letter-spacing: 0.5mm;
  text-align: center;
}
.sheet {
  display: grid;
  grid-template-columns: repeat(3, 60mm);
  gap: 4mm;
  justify-content: center;
  align-content: start;
}
.sticker.cut-line {
  width: 60mm;
  height: 80mm;
  padding: 3mm;
  border: 1px dashed #bbb;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  overflow: hidden;
  text-align: center;
  page-break-inside: avoid;
  break-inside: avoid;
}
.sticker .qr {
  display: block;
  width: 44mm;
  height: 44mm;
  margin: 1mm auto 2mm;
  image-rendering: pixelated;
}
.sticker .device-code {
  font-size: 3.6mm;
  font-weight: 600;
  letter-spacing: 0.2mm;
  word-break: break-all;
}
.sticker .device-name {
  margin-top: 1mm;
  font-size: 3.2mm;
  color: #555;
  word-break: break-all;
}
.sticker .hint {
  margin-top: auto;
  padding-top: 2mm;
  font-size: 3mm;
  color: #777;
}
"""


def _qr_data_uri(payload: str) -> str:
    """把二维码 payload 渲染成 PNG data URI。"""
    qr = qrcode.QRCode(box_size=10, border=2)
    qr.add_data(payload)
    qr.make(fit=True)
    image = qr.make_image(fill_color="black", back_color="white")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _render_sticker(card: dict) -> str:
    """渲染单张贴纸；插入 HTML 的文本全部先转义。"""
    code = normalize_device_code(str(card.get("code") or ""))
    name = str(card.get("name") or "")
    data_uri = _qr_data_uri(build_qr_payload(code))
    alt = f"设备 {html.escape(code)} 的二维码"
    return (
        '  <section class="sticker cut-line">\n'
        f'    <img class="qr" src="{data_uri}" alt="{alt}">\n'
        f'    <div class="device-code">{html.escape(code)}</div>\n'
        f'    <div class="device-name">{html.escape(name)}</div>\n'
        '    <div class="hint">扫码添加花盆</div>\n'
        "  </section>"
    )


def render_sheet(cards: list[dict], title: str = DEFAULT_TITLE) -> str:
    """把卡片列表渲染成完整、可直接打印的 A4 HTML 文档。"""
    stickers = "\n".join(_render_sticker(card) for card in cards)
    safe_title = html.escape(title)
    return (
        "<!doctype html>\n"
        '<html lang="zh-CN">\n'
        "<head>\n"
        '<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f"<title>{safe_title}</title>\n"
        "<style>\n"
        f"{_SHEET_CSS}"
        "</style>\n"
        "</head>\n"
        "<body>\n"
        f'<h1 class="sheet-title">{safe_title}</h1>\n'
        '<main class="sheet">\n'
        f"{stickers}\n"
        "</main>\n"
        "</body>\n"
        "</html>\n"
    )


def _cards_from_codes(values: list[str]) -> list[dict]:
    """规范化 --codes 的编号；有非法编号时抛 ValueError（由 main 转成 parser.error）。"""
    cards: list[dict] = []
    invalid: list[str] = []
    for value in values:
        code = normalize_device_code(value)
        if not is_valid_device_code(code):
            invalid.append(value)
            continue
        cards.append({"code": code, "name": f"花盆 {code}"})
    if invalid:
        raise ValueError("设备编号格式不正确：" + "、".join(invalid))
    return cards


def _cards_from_database() -> tuple[list[dict], list[str]]:
    """从数据库读取全部设备；返回 (可生成卡片, 无法签名的旧编号)。"""
    from app.core.database import SessionLocal
    from app.models.device import Device

    session = SessionLocal()
    try:
        rows = session.query(Device.code, Device.name).order_by(Device.code).all()
    finally:
        session.close()

    cards: list[dict] = []
    skipped: list[str] = []
    for raw_code, raw_name in rows:
        code = normalize_device_code(raw_code)
        try:
            build_qr_payload(code)
        except ValueError:
            skipped.append(str(raw_code))
            continue
        cards.append({"code": code, "name": raw_name or f"花盆 {code}"})
    return cards, skipped


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="生成 A4 三列花盆二维码贴纸页（单个 HTML，PNG 已内嵌）"
    )
    parser.add_argument("--codes", nargs="+", metavar="CODE", help="设备编号，可一次给多个")
    parser.add_argument("--all", action="store_true", help="从数据库读取全部已登记设备")
    parser.add_argument(
        "--out",
        default=DEFAULT_OUT,
        help=f"输出 HTML 路径（默认 {DEFAULT_OUT}）",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if not args.codes and not args.all:
        parser.error("请用 --codes 指定设备编号，或用 --all 从数据库读取")
    if args.codes and args.all:
        parser.error("--codes 与 --all 不能同时使用")

    skipped: list[str] = []
    if args.codes:
        try:
            cards = _cards_from_codes(args.codes)
        except ValueError as exc:
            parser.error(str(exc))
    else:
        try:
            cards, skipped = _cards_from_database()
        except Exception as exc:  # 数据库不可用时给出干净提示，不打印 traceback
            parser.error(f"读取设备列表失败：{exc}")

    if not cards:
        parser.error("没有可生成二维码的设备")

    for code in skipped:
        print(f"警告：设备编号 {code} 无法签名（格式不合法），已跳过", file=sys.stderr)

    out_path = Path(args.out).expanduser()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(render_sheet(cards), encoding="utf-8")

    print(f"已生成 {len(cards)} 个二维码：{out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
