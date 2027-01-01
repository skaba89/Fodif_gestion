"""Synthetic corpus for scripts/ocr-bench.mjs: invented companies only, same seed = same bytes.

Writes one JPEG or PNG per scanned case and corpus.json, with the true value of every field. Needs
Pillow and the Liberation and DejaVu fonts; nothing is added to the application's dependencies.
"""
from __future__ import annotations

import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

PAGE = (1240, 1754)  # A4 at 150 dpi, a common office scanner setting
FONTS = ['LiberationSans-Regular.ttf', 'DejaVuSans.ttf', 'LiberationSerif-Regular.ttf']
SCANS = ['scan-net', 'scan-pdf', 'photo', 'photo-ombre', 'flou-leger', 'flou-fort', 'rotation-legere', 'rotation-forte',
         'jpeg-fort', 'champs-absents', 'format-inattendu']
TEXTS = ['pdf-texte', 'pdf-texte-absents', 'pdf-texte-format']


def spaced(number: int) -> str:
    return f'{number:,}'.replace(',', ' ')


def fields(kind: str, rng: random.Random) -> list[list]:
    """[code, printed line, true value] for each field expected in this kind of document."""
    rccm = f'GN.TCC.{rng.randint(2012, 2026)}.{rng.choice("AB")}.{rng.randint(1, 99999):05d}'
    nif = str(rng.randint(100_000_000, 999_999_999))
    year, month, day = rng.randint(2012, 2026), rng.randint(1, 12), rng.randint(1, 28)
    result = {
        'RCCM': ['RCCM', f'RCCM : {rccm}', rccm],
        'NIF': ['NIF', f'NIF : {spaced(int(nif))}', nif],
        'DATE': ['DATE_IMMATRICULATION', f"Date d'immatriculation : {day:02d}/{month:02d}/{year}", f'{year}-{month:02d}-{day:02d}'],
    }
    for key, code, label in (('CA', 'CHIFFRE_AFFAIRES', "Chiffre d'affaires"), ('BILAN', 'TOTAL_BILAN', 'Total du bilan'), ('NET', 'RESULTAT_NET', 'Résultat net')):
        amount = rng.randint(1_000, 9_999_999) * 1_000
        loss = key == 'NET' and rng.random() < 0.5
        result[key] = [code, f'{label} : {f"({spaced(amount)})" if loss else spaced(amount)} GNF', f'{"-" if loss else ""}{amount}.00']
    order = {'RCCM': ['RCCM', 'NIF', 'DATE'], 'NIF': ['NIF', 'RCCM'], 'ETATS_FINANCIERS': ['NIF', 'CA', 'BILAN', 'NET']}
    return [result[key] for key in order[kind]]


def unexpected(code: str, rng: random.Random) -> str:
    """A field that is present, but in a form no rule may turn into a value."""
    return rng.choice({
        'RCCM': ['RCCM : 2021-B-4471 KALOUM', 'RCCM : en cours de délivrance'],
        'NIF': ['NIF : 4821 7735', 'NIF : 48217735-9A'],
        'DATE_IMMATRICULATION': ["Date d'immatriculation : 14 mars 2021", "Date d'immatriculation : 31/02/2021"],
        'CHIFFRE_AFFAIRES': ["Chiffre d'affaires : 845 200 EUR", "Chiffre d'affaires (en milliers) : 845 200 GNF"],
        'TOTAL_BILAN': ['Total du bilan : voir annexe 3', 'Total du bilan (en millions) : 1 250 GNF'],
        'RESULTAT_NET': ['Résultat net : néant', 'Résultat net : 12 400 USD'],
    }[code])


def document(kind: str, condition: str, rng: random.Random) -> tuple[list[str], dict]:
    title = {'RCCM': 'EXTRAIT DU REGISTRE DU COMMERCE', 'NIF': "ATTESTATION D'IMMATRICULATION FISCALE", 'ETATS_FINANCIERS': 'ETATS FINANCIERS DE SYNTHESE'}[kind]
    entries = fields(kind, rng)
    touched = rng.sample(range(len(entries)), (len(entries) + 1) // 2) if 'absents' in condition or 'format' in condition else []
    lines = ['DOCUMENT SYNTHETIQUE - SANS VALEUR', title, '', f'Dénomination : SOCIETE FICTIVE {rng.randint(100, 999)} SARL',
             'Adresse : quartier imaginaire, Conakry', '']
    truth = {}
    for index, (code, line, value) in enumerate(entries):
        missing = index in touched
        truth[code] = None if missing else value
        if not missing:
            lines.append(line)
        elif 'format' in condition:
            lines.append(unexpected(code, rng))
    lines += ['', 'Le présent document est fabriqué pour un essai de lecture.', 'Il ne décrit aucune entreprise et aucune personne.']
    return lines, truth


def render(lines: list[str], rng: random.Random) -> Image.Image:
    page = Image.new('L', PAGE, 255)
    draw = ImageDraw.Draw(page)
    font = ImageFont.truetype(rng.choice(FONTS), rng.randint(23, 29))
    for index, line in enumerate(lines):
        draw.text((110, 130 + index * 62), line, font=font, fill=rng.randint(10, 50))
    return page


def photo(page: Image.Image, shadow: bool, rng: random.Random) -> Image.Image:
    """Hand-held phone: slight perspective, sensor noise, stored lying down; a shadow darkens the top by a third."""
    width, height = page.size
    shift = [rng.uniform(0, 0.02) * width for _ in range(8)]
    corners = (-shift[0], -shift[1], -shift[2], height + shift[3], width + shift[4], height + shift[5], width + shift[6], -shift[7])
    image = page.transform(page.size, Image.Transform.QUAD, corners, Image.Resampling.BICUBIC, fillcolor=120)
    if shadow:
        image = ImageChops.multiply(image, Image.linear_gradient('L').resize(page.size).point(lambda value: 170 + value // 3))
    noise = Image.frombytes('L', page.size, rng.randbytes(width * height)).point(lambda value: 231 + value // 11)
    return ImageChops.multiply(image, noise).transpose(Image.Transpose.ROTATE_90)


def degrade(page: Image.Image, condition: str, path: Path, rng: random.Random) -> str:
    options: dict = {'quality': 85, 'dpi': (150, 150)}
    if condition.startswith('photo'):
        page = photo(page, condition == 'photo-ombre', rng)
        exif = Image.Exif()
        exif[0x0112] = 6
        options = {'quality': 80, 'exif': exif}
    elif condition.startswith('flou'):
        page = page.filter(ImageFilter.GaussianBlur(rng.uniform(1.0, 1.5) if condition == 'flou-leger' else rng.uniform(2.6, 3.4)))
    elif condition.startswith('rotation'):
        angle = rng.uniform(0.7, 2) if condition == 'rotation-legere' else rng.uniform(8, 15)
        page = page.rotate(angle * rng.choice((-1, 1)), Image.Resampling.BICUBIC, fillcolor=255)
    elif condition == 'jpeg-fort':
        options['quality'] = rng.randint(8, 14)
    if condition == 'scan-pdf':
        page = page.convert('RGB')  # scannedPdf() declares a colour image
    name = f'{path.name}.{"png" if condition == "scan-net" else "jpg"}'
    page.save(path.with_name(name), **({'dpi': (150, 150)} if condition == 'scan-net' else options))
    return name


def main() -> None:
    target, seed, variants = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
    cases = []
    for condition in TEXTS + SCANS:
        for kind in ('RCCM', 'NIF', 'ETATS_FINANCIERS'):
            for variant in range(variants):
                name = f'{condition}-{kind}-{variant}'.lower()
                # One generator per case: adding a condition does not change the others.
                rng = random.Random(f'{seed}/{name}')
                lines, truth = document(kind, condition, rng)
                case = {'id': name, 'condition': condition, 'type': kind, 'truth': truth, 'lines': lines}
                if condition in SCANS:
                    case['image'] = degrade(render(lines, rng), condition, target / name, rng)
                    case['size'] = PAGE
                cases.append(case)
    (target / 'corpus.json').write_text(json.dumps(cases, ensure_ascii=False), encoding='utf-8')


if __name__ == '__main__':
    main()
