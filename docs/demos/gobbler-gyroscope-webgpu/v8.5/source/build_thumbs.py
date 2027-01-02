"""One sheet of pictures of the models on the stage, in the order of data/week.json. python3 build_thumbs.py <folder of k.png> <out.webp>"""
import json, sys, pathlib
from PIL import Image
here = pathlib.Path(__file__).resolve().parent.parent; W = [w['k'] for w in json.loads((here / 'data/week.json').read_text())['works']]; C = 6; R = -(-len(W) // C); out = Image.new('RGB', (C * 320, R * 200), '#0b171c')
for i, k in enumerate(W): out.paste(Image.open(pathlib.Path(sys.argv[1]) / f'{k}.png').convert('RGB').resize((320, 200), Image.LANCZOS), (i % C * 320, i // C * 200))
out.save(sys.argv[2], quality=84, method=6); print(out.size)
