"""Generate FileCart brand assets (app icon + tray icon)."""
from PIL import Image, ImageDraw, ImageFilter
import os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(BASE, "assets")
os.makedirs(ASSETS, exist_ok=True)

SCALE = 4
SIZE = 512 * SCALE


def lerp(a, b, t):
    return int(a + (b - a) * t)


def diagonal_gradient(size, start, end):
    img = Image.new("RGBA", (size, size))
    px = img.load()
    for y in range(size):
        for x in range(size):
            t = (x / size * 0.62 + y / size * 0.38)
            px[x, y] = (
                lerp(start[0], end[0], t),
                lerp(start[1], end[1], t),
                lerp(start[2], end[2], t),
                255,
            )
    return img


def rounded_mask(size, radius):
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def make_icon(size):
    canvas_size = SIZE
    icon = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    margin = int(canvas_size * 0.06)
    box = (margin, margin, canvas_size - margin, canvas_size - margin)
    body_size = box[2] - box[0]
    radius = int(body_size * 0.245)

    gradient = diagonal_gradient(body_size, (85, 105, 252), (170, 80, 246))
    mask = rounded_mask(body_size, radius)
    body = Image.new("RGBA", (body_size, body_size), (0, 0, 0, 0))
    body.paste(gradient, (0, 0), mask)

    # Liquid light from the upper-left.
    sheen = Image.new("RGBA", (body_size, body_size), (0, 0, 0, 0))
    sheen_draw = ImageDraw.Draw(sheen)
    sheen_draw.ellipse(
        (-body_size * 0.35, -body_size * 0.52, body_size * 0.82, body_size * 0.58),
        fill=(255, 255, 255, 95),
    )
    sheen = sheen.filter(ImageFilter.GaussianBlur(body_size * 0.12))
    sheen.putalpha(Image.composite(sheen.getchannel("A"), Image.new("L", (body_size, body_size), 0), mask))
    body = Image.alpha_composite(body, sheen)

    # Coral reflection at the lower-right.
    glow = Image.new("RGBA", (body_size, body_size), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse(
        (body_size * 0.45, body_size * 0.55, body_size * 1.25, body_size * 1.25),
        fill=(255, 170, 211, 72),
    )
    glow = glow.filter(ImageFilter.GaussianBlur(body_size * 0.16))
    glow.putalpha(Image.composite(glow.getchannel("A"), Image.new("L", (body_size, body_size), 0), mask))
    body = Image.alpha_composite(body, glow)

    # Inner glass rim.
    rim = Image.new("RGBA", (body_size, body_size), (0, 0, 0, 0))
    rim_draw = ImageDraw.Draw(rim)
    rim_draw.rounded_rectangle(
        (body_size * 0.018, body_size * 0.018, body_size * 0.982, body_size * 0.982),
        radius=radius - body_size * 0.015,
        outline=(255, 255, 255, 122),
        width=max(2, int(body_size * 0.009)),
    )
    body = Image.alpha_composite(body, rim)

    # Soft shadow under the layers.
    shadow = Image.new("RGBA", (body_size, body_size), (0, 0, 0, 0))
    shadow_draw = ImageDraw.Draw(shadow)
    shadow_draw.ellipse(
        (body_size * 0.24, body_size * 0.64, body_size * 0.78, body_size * 0.86),
        fill=(41, 32, 110, 110),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(body_size * 0.045))
    body = Image.alpha_composite(body, shadow)

    # Stacked layer mark.
    layer = Image.new("RGBA", (body_size, body_size), (0, 0, 0, 0))
    layer_draw = ImageDraw.Draw(layer)
    cx = body_size * 0.5
    top_y = body_size * 0.35
    wing = body_size * 0.27
    dip = body_size * 0.085
    height = body_size * 0.105

    def card_polygon(offset_y, alpha):
        return [
            (cx, top_y + offset_y - dip),
            (cx + wing, top_y + offset_y),
            (cx, top_y + offset_y + dip),
            (cx - wing, top_y + offset_y),
        ]

    # Back layers.
    layer_draw.polygon(card_polygon(height * 2.02, 255), fill=(255, 255, 255, 92))
    layer_draw.polygon(card_polygon(height * 1.16, 255), fill=(255, 255, 255, 142))
    # Front glass card.
    layer_draw.polygon(card_polygon(height * 0.25, 255), fill=(255, 255, 255, 242))
    front_center = (cx, top_y + height * 0.25)
    layer_draw.ellipse(
        (
            front_center[0] - body_size * 0.028,
            front_center[1] - body_size * 0.028,
            front_center[0] + body_size * 0.028,
            front_center[1] + body_size * 0.028,
        ),
        fill=(122, 96, 242, 150),
    )
    body = Image.alpha_composite(body, layer)

    # Specular dot.
    spec = Image.new("RGBA", (body_size, body_size), (0, 0, 0, 0))
    spec_draw = ImageDraw.Draw(spec)
    spec_draw.ellipse(
        (body_size * 0.19, body_size * 0.14, body_size * 0.30, body_size * 0.25),
        fill=(255, 255, 255, 180),
    )
    spec = spec.filter(ImageFilter.GaussianBlur(body_size * 0.02))
    body = Image.alpha_composite(body, spec)

    # Outer drop shadow.
    outer = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    outer_shadow = Image.new("RGBA", (canvas_size, canvas_size), (0, 0, 0, 0))
    outer_draw = ImageDraw.Draw(outer_shadow)
    outer_draw.rounded_rectangle(
        (margin, margin + body_size * 0.045, canvas_size - margin, canvas_size - margin + body_size * 0.045),
        radius=radius,
        fill=(45, 42, 105, 104),
    )
    outer_shadow = outer_shadow.filter(ImageFilter.GaussianBlur(body_size * 0.055))
    outer = Image.alpha_composite(outer, outer_shadow)
    icon.paste(body, (box[0], box[1]), body)
    icon = Image.alpha_composite(outer, icon)

    return icon.resize((size, size), Image.LANCZOS)


app_icon = make_icon(512)
app_icon.save(os.path.join(ASSETS, "icon.png"))

tray = make_icon(64)
tray.save(os.path.join(ASSETS, "tray.png"))

BUILD = os.path.join(BASE, "build")
os.makedirs(BUILD, exist_ok=True)
app_icon.save(
    os.path.join(BUILD, "icon.ico"),
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
app_icon.resize((256, 256), Image.LANCZOS).save(os.path.join(BUILD, "icon.png"))

print("Generated assets:", os.listdir(ASSETS))
print("Generated build resources:", os.listdir(BUILD))
