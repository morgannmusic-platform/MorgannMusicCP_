# À lancer à la racine du site :  pip install pillow  puis  python optimiser-images.py
# Crée des copies WebP légères. Les originaux ne sont pas modifiés.
from pathlib import Path
from PIL import Image

BASE = Path("assets/img")
IMAGES = [  # (source, sortie, largeur max)
    ("icons/mmcp-txt.png", "icons/mmcp-txt-800.webp", 800),
    ("icons/mmcp-txt.png", "icons/mmcp-txt-1600.webp", 1600),
    *[(f"fonctionnalitées/{n}.png", f"fonctionnalitées/{n}.webp", 240)
      for n in ["1", "2", "3", "4", "applemusicforartist", "litual"]],
    ("fonctionnalitées/ytmusic-oac.webp", "fonctionnalitées/ytmusic-oac-opt.webp", 240),
    *[(f"icons/{n}.png", f"icons/{n}.webp", 192) for n in ["link", "play", "lyrics"]],
    ("litual/litual-logo.png", "litual/litual-logo.webp", 160),
    ("icons/accueil.png", "icons/accueil.webp", 120),
]

for source, sortie, largeur in IMAGES:
    src, dst = BASE / source, BASE / sortie
    if not src.exists():
        print("INTROUVABLE :", src)
        continue
    img = Image.open(src).convert("RGBA")
    if img.width > largeur:
        img = img.resize((largeur, round(img.height * largeur / img.width)), Image.LANCZOS)
    img.save(dst, "WEBP", quality=85, method=6)
    print(f"{dst} : {src.stat().st_size // 1024} Ko -> {dst.stat().st_size // 1024} Ko")
