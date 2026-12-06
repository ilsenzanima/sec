# Genera l'icona dell'app: piantina bianca + puntino giallo su sfondo blu del sito.
import sys
from PIL import Image, ImageDraw
RES = sys.argv[1]
BLU = (37, 99, 235, 255)
BIANCO = (255, 255, 255, 255)
GIALLO = (255, 235, 59, 255)
SS = 4

def disegno(n, solo_foreground):
    """n = lato in pixel. Il contenuto sta nel 60% centrale (zona sicura delle icone adattive)."""
    S = n * SS
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0) if solo_foreground else BLU)
    d = ImageDraw.Draw(img)
    u = S / 108.0  # 1 unità = 1dp dell'icona adattiva
    # stanza a "L" (coordinate in dp su griglia 108)
    pts = [(34, 32), (74, 32), (74, 56), (60, 56), (60, 76), (34, 76)]
    pts = [(x * u, y * u) for x, y in pts]
    d.polygon(pts, fill=(255, 255, 255, 45) if solo_foreground else (88, 135, 240, 255))
    d.line(pts + [pts[0]], fill=BIANCO, width=int(4.2 * u), joint="curve")
    for p in pts:  # angoli arrotondati
        r = 2.1 * u
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=BIANCO)
    # tacche del metro lungo il lato in basso
    for i in range(0, 5):
        x = (38 + i * 5.5) * u
        h = 3.2 if i % 2 == 0 else 2.0
        d.line([(x, 73.5 * u), (x, (73.5 - h) * u)], fill=BIANCO, width=int(1.1 * u))
    # puntino di misura giallo con anello
    cx, cy = 74 * u, 56 * u
    d.ellipse([cx - 7 * u, cy - 7 * u, cx + 7 * u, cy + 7 * u], outline=GIALLO, width=int(1.8 * u))
    d.ellipse([cx - 3 * u, cy - 3 * u, cx + 3 * u, cy + 3 * u], fill=GIALLO)
    return img.resize((n, n), Image.LANCZOS)

def maschera(img, tipo):
    n = img.size[0]
    m = Image.new("L", (n * SS, n * SS), 0)
    md = ImageDraw.Draw(m)
    if tipo == "round":
        md.ellipse([0, 0, n * SS - 1, n * SS - 1], fill=255)
    else:  # quadrato arrotondato
        md.rounded_rectangle([0, 0, n * SS - 1, n * SS - 1], radius=int(n * SS * 0.22), fill=255)
    m = m.resize((n, n), Image.LANCZOS)
    out = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    out.paste(img, (0, 0), m)
    return out

DENS = {"mdpi": (48, 108), "hdpi": (72, 162), "xhdpi": (96, 216), "xxhdpi": (144, 324), "xxxhdpi": (192, 432)}
for dens, (legacy, adattivo) in DENS.items():
    base = f"{RES}/mipmap-{dens}"
    disegno(adattivo, True).save(f"{base}/ic_launcher_foreground.png")
    # icona "vecchia" (Android < 8): disegno intero, ingrandito perché non c'è la zona sicura
    pieno = disegno(legacy * 2, False)
    c = int(legacy * 2 * 0.17)
    pieno = pieno.crop((c, c, legacy * 2 - c, legacy * 2 - c)).resize((legacy, legacy), Image.LANCZOS)
    maschera(pieno, "square").save(f"{base}/ic_launcher.png")
    maschera(pieno, "round").save(f"{base}/ic_launcher_round.png")
print("ok")
