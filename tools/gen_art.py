"""Generates the game's original artwork with the workspace AI suite (gpt-image-2 on the openai-oauth proxy).

python -B tools/gen_art.py [key ...]   # missing images only unless keys are named; writes assets/art/<key>.webp
"""
import io
import json
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, os.environ.get('AI_SUITE_DIR') or str(ROOT.parent / 'ai-suite'))
from ai_suite import AIService, provider_config_path  # noqa: E402
from PIL import Image  # noqa: E402

OUT = ROOT / 'assets' / 'art'


def make(service, item):
    target = OUT / (item['key'] + '.webp')
    for attempt in range(3):
        try:
            png = service.generate_image(item['prompt'], size=item['size'], quality='medium')
            break
        except Exception as error:  # noqa: BLE001 - report and retry a transient failure
            print(item['key'], 'failed:', str(error)[:200], flush=True)
            if attempt == 2:
                return
    image = Image.open(io.BytesIO(png)).convert('RGB')
    wide = image.width > image.height
    image.thumbnail((1600, 1067) if wide else (512, 512))
    image.save(target, 'WEBP', quality=82)
    print(item['key'], target.stat().st_size // 1024, 'KB', flush=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    items = json.loads((ROOT / 'tools' / 'art.json').read_text(encoding='utf-8'))
    wanted = set(sys.argv[1:])
    items = [i for i in items if (i['key'] in wanted if wanted else not (OUT / (i['key'] + '.webp')).exists())]
    service = AIService(provider_config_path('openai-oauth'), os.path.join(tempfile.gettempdir(), 'ante_mortem_usage.json'),
                        config_overrides={'timeout': 300})
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda i: make(service, i), items))
    (OUT / 'manifest.json').write_text(json.dumps(sorted(p.stem for p in OUT.glob('*.webp'))), encoding='utf-8')


if __name__ == '__main__':
    main()
