"""Seed the FileCart smoke profile with representative drafts."""
from PIL import Image, ImageDraw, ImageFilter
import json
import os
import time

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
USER_DATA = os.path.join(BASE, ".smoke-user-data")
CACHE_IMAGES = os.path.join(USER_DATA, "cache", "images")
CACHE_THUMBS = os.path.join(USER_DATA, "cache", "thumbs")
DATA_DIR = os.path.join(USER_DATA, "data")
SAMPLES_DIR = os.path.join(USER_DATA, "samples")
for directory in (CACHE_IMAGES, CACHE_THUMBS, DATA_DIR, SAMPLES_DIR):
    os.makedirs(directory, exist_ok=True)

sample_path = os.path.join(SAMPLES_DIR, "transfer-brief.md")
sample_text = (
    "# FileCart 中转站\n\n"
    "- 从浏览器、文档和文件管理器接住内容\n"
    "- 多选后一次复制或拖出\n"
    "- 拖到其他应用即可完成跨应用流转\n"
)
with open(sample_path, "w", encoding="utf-8") as handle:
    handle.write(sample_text)
sample_stat = os.stat(sample_path)

# A soft, generated poster for the image-preview card.
W, H = 1280, 860
poster = Image.new("RGB", (W, H), (238, 240, 251))
draw = ImageDraw.Draw(poster)
for y in range(H):
    t = y / H
    draw.line(
        [(0, y), (W, y)],
        fill=(
            int(100 + 60 * t),
            int(120 + 30 * t),
            int(250 - 15 * t),
        ),
    )
glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
gdraw = ImageDraw.Draw(glow)
gdraw.ellipse((-W * 0.16, -H * 0.34, W * 0.58, H * 0.6), fill=(255, 255, 255, 140))
gdraw.ellipse((W * 0.58, H * 0.36, W * 1.2, H * 1.2), fill=(255, 164, 204, 130))
glow = glow.filter(ImageFilter.GaussianBlur(95))
poster = Image.alpha_composite(poster.convert("RGBA"), glow)

panel = Image.new("RGBA", (W, H), (0, 0, 0, 0))
pdraw = ImageDraw.Draw(panel)
pdraw.rounded_rectangle(
    (W * 0.1, H * 0.13, W * 0.92, H * 0.88),
    radius=56,
    fill=(255, 255, 255, 76),
    outline=(255, 255, 255, 175),
    width=3,
)
pdraw.text((W * 0.16, H * 0.26), "LIQUID / GLASS", fill=(255, 255, 255, 250))
pdraw.text((W * 0.16, H * 0.36), "HMOS 7  ·  FILE CART", fill=(255, 255, 255, 170))
pdraw.rounded_rectangle(
    (W * 0.16, H * 0.52, W * 0.48, H * 0.73),
    radius=30,
    fill=(255, 255, 255, 55),
    outline=(255, 255, 255, 120),
    width=2,
)
pdraw.text((W * 0.19, H * 0.55), "Light follows\nyour cursor.", fill=(255, 255, 255, 230))
pdraw.ellipse((W * 0.62, H * 0.52, W * 0.78, H * 0.68), fill=(255, 255, 255, 105))
pdraw.ellipse((W * 0.71, H * 0.42, W * 0.79, H * 0.50), fill=(255, 159, 197, 150))
poster = Image.alpha_composite(poster, panel).convert("RGB")
poster.save(os.path.join(CACHE_IMAGES, "img_demo.png"), optimize=True)

thumb = poster.resize((460, 309), Image.LANCZOS)
thumb.save(os.path.join(CACHE_THUMBS, "thumb_demo.png"), optimize=True)

now = int(time.time() * 1000)
minute = 60 * 1000


def text_draft(idx, kind, text, title, seconds, pinned=False, source="clipboard"):
    return {
        "id": "d_demo_" + str(idx),
        "signature": "demo_" + str(idx),
        "kind": kind,
        "text": text,
        "title": title,
        "summary": text.replace("\n", " ")[:200],
        "source": source,
        "fileName": "",
        "image": None,
        "chars": len(text),
        "lines": text.count("\n") + 1,
        "pinned": pinned,
        "pinnedAt": now - seconds * 1000 if pinned else 0,
        "copyCount": idx,
        "createdAt": now - seconds * 1000,
        "updatedAt": now - seconds * 1000,
    }


drafts = [
    text_draft(
        1,
        "link",
        "https://developer.huawei.com/consumer/cn/design/harmonyos-design/",
        "developer.huawei.com",
        55,
        True,
    ),
    {
        "id": "d_demo_image",
        "signature": "demo_image",
        "kind": "image",
        "text": "",
        "title": "剪贴板图片",
        "summary": "1280 × 860 图像",
        "source": "clipboard",
        "fileName": "",
        "image": {
            "assetName": "img_demo.png",
            "thumbName": "thumb_demo.png",
            "width": 1280,
            "height": 860,
            "thumbWidth": 460,
            "thumbHeight": 309,
            "bytes": os.path.getsize(os.path.join(CACHE_IMAGES, "img_demo.png")),
        },
        "chars": 0,
        "lines": 0,
        "pinned": False,
        "pinnedAt": 0,
        "copyCount": 2,
        "createdAt": now - 4 * minute,
        "updatedAt": now - 4 * minute,
    },
    text_draft(
        3,
        "code",
        "function lightFollowsPointer(event) {\n  var panel = document.getElementById('panel');\n  panel.style.setProperty('--mx', event.clientX + 'px');\n  panel.style.setProperty('--my', event.clientY + 'px');\n}\n",
        "function lightFollowsPointer(event)",
        7 * 60,
    ),
    text_draft(
        4,
        "color",
        "#6B7CFF",
        "颜色 #6B7CFF",
        12 * 60,
    ),
    text_draft(
        5,
        "text",
        "好的工具应该像一片落在手边的光——不打断思路，只在你需要时轻轻亮起。\nFileCart 想做的，就是接住那些稍纵即逝的片段。",
        "好的工具应该像一片落在手边的光",
        20 * 60,
        True,
    ),
    text_draft(
        6,
        "email",
        "hello@filecart.design",
        "hello@filecart.design",
        40 * 60,
    ),
    text_draft(
        7,
        "command",
        'git commit -m "feat: HMOS 7 liquid glass surface"',
        'git commit -m "feat: HMOS 7 liquid glass surface"',
        52 * 60,
    ),
    text_draft(
        8,
        "path",
        "C:\\Users\\ZC\\Desktop\\FileCart\\src\\renderer\\css\\tokens.css",
        "tokens.css",
        62 * 60,
    ),
    text_draft(
        9,
        "text",
        "检查清单：\n- 拉开窗口时保持底部锚点\n- 光晕随指针移动\n- 贴纸卡片支持右键与拖拽排序",
        "检查清单",
        90 * 60,
    ),
    {
        "id": "d_demo_file",
        "signature": "demo_file",
        "kind": "file",
        "text": "",
        "title": "transfer-brief.md",
        "summary": "# FileCart 中转站 - 从浏览器、文档和文件管理器接住内容 - 多选后一次复制或拖出",
        "source": "file",
        "fileName": "transfer-brief.md",
        "sourcePath": sample_path,
        "image": None,
        "file": {
            "path": sample_path,
            "name": "transfer-brief.md",
            "ext": "md",
            "size": sample_stat.st_size,
            "modifiedAt": int(sample_stat.st_mtime * 1000),
            "previewText": sample_text,
        },
        "chars": 0,
        "lines": 0,
        "pinned": False,
        "pinnedAt": 0,
        "copyCount": 1,
        "createdAt": now - 6 * 60 * 1000,
        "updatedAt": now - 6 * 60 * 1000,
    },
]

with open(os.path.join(DATA_DIR, "drafts.json"), "w", encoding="utf-8") as handle:
    json.dump({"version": 1, "savedAt": now, "drafts": drafts}, handle, ensure_ascii=False, indent=2)

settings = {
    "captureEnabled": True,
    "captureImages": True,
    "captureOnStartup": False,
    "alwaysOnTop": True,
    "launchAtLogin": False,
    "maxDrafts": 200,
    "appearance": "light",
    "accent": "aurora",
    "reduceMotion": False,
}
with open(os.path.join(USER_DATA, "settings.json"), "w", encoding="utf-8") as handle:
    json.dump(settings, handle, ensure_ascii=False, indent=2)

print("Seeded", len(drafts), "drafts in", USER_DATA)
