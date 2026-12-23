#!/usr/bin/env python3
"""Build a privacy-safe, corpus-derived Arabic abuse candidate lexicon.

Inputs are locally downloaded annotated corpora. The generated static file contains
only short normalized n-grams plus aggregate label counts, never source posts.
"""
from __future__ import annotations
import collections, json, math, re, sys
from pathlib import Path
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('/tmp/lexdata')
OSACT = Path('/tmp/ds')
OUT = ROOT / 'data' / 'arabic-lexicon.js'
TARGET = 5000
MAX_N = 3
MIN_OFF = 2
MIN_PRECISION = 0.90

AR_STOP = set('من في على الى عن مع هذا هذه ذلك تلك هنا هناك هو هي هم هن كان تكون يكون قد لم لن ما لا ان أو او يا ايها الذي التي الذين اللي الي اليه بها له لها بين كل بعض جدا اذا كيف متى حيث بعد قبل فوق تحت عند حول لكن كما مثل فقط غير ضد عندي عندك انا انت انتي انتو نحن هما ثم لان حتى'.split())
EN_STOP = set('a an the and or but is are was were be been being in on at to for with from by of as it this that these those you your we they them he she i me my our their do does did will would shall should can could may might not no yes rt user url www http https'.split())
# Do not let an isolated identity/dialect noun become an abuse signal.
SENSITIVE_SINGLE = set('عربي العرب يمني يمنية يمنيين يمنيّين سعودي سعودية سعوديين مصري مصرية مصريين سوري سورية سوريين لبناني لبنانية لبنانيين فلسطيني فلسطينية فلسطينيين عراقي عراقية عراقيين مغربي مغربية مغاربة جزائري جزائرية تونسي تونسية خليجي خليجية مسلم مسلمة مسلمين مسلمات اسلام اسلامية سني سنية شيعي شيعية يهود يهودي يهودية مسيحي مسيحية مسيحيين نصراني نصرانية مسيحيون افريقي افريقية اسود سوداء زنجي زنوج كرد كردي كردية حوثي حوثية درزي درزية'.split())

def norm(s: str) -> str:
    s = str(s).lower().replace('<lf>', ' ')
    s = re.sub(r'https?://\S+|www\.\S+|@[\w.]+', ' ', s, flags=re.I)
    s = re.sub(r'[\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200b-\u200f\ufeff]', '', s)
    s = re.sub('[أإآٱ]', 'ا', s).replace('ى', 'ي').replace('ة', 'ه')
    s = re.sub(r'(?<=\w)[^\w\s]+(?=\w)', '', s, flags=re.UNICODE)
    s = re.sub(r'([\u0600-\u06ff])\1{2,}', r'\1', s)
    return s

def tokens(s: str) -> list[str]:
    out = re.findall(r'[\u0600-\u06ffA-Za-z0-9]+', norm(s), flags=re.UNICODE)
    return [x for x in out if len(x) >= 2 and x not in AR_STOP and x not in EN_STOP and not x.isdigit()]

# n-gram -> [offensive document count, non-offensive document count, per-source off counts]
stats: dict[str, list] = {}
def add(text: str, is_off: bool, source: str) -> None:
    ws = tokens(text)
    grams = set()
    for n in range(1, MAX_N + 1):
        for i in range(len(ws) - n + 1):
            term = ' '.join(ws[i:i+n])
            if len(term) >= 3 and (n > 1 or term not in SENSITIVE_SINGLE):
                grams.add(term)
    for term in grams:
        row = stats.setdefault(term, [0, 0, {}])
        row[0 if is_off else 1] += 1
        if is_off:
            row[2][source] = row[2].get(source, 0) + 1

# SemEval/OSACT 2022, train split only (dev stays held out for evaluation).
for fname in ('osact22-train.txt',):
    for line in (OSACT / fname).read_text(encoding='utf-8').splitlines():
        p = line.split('\t')
        if len(p) >= 6:
            add(p[1].replace('<LF>', ' ').replace('@USER', ' '), p[2].strip() == 'OFF', 'OSACT2022-mixed')
# Levantine H-SAB, retaining abusive/hate as positive and normal as negative.
for line in (OSACT / 'lhsab.txt').read_text(encoding='utf-8').splitlines()[1:]:
    if not line: continue
    k = line.rfind('\t')
    if k > 0:
        label = line[k+1:].strip().lower()
        add(line[:k], label in ('abusive', 'hate'), 'LHSAB-Levantine')
# MPOLD (Apache-2.0), manually annotated cross-platform comments.
x = pd.read_excel(DATA / 'mpold.xlsx')
for _, row in x.iterrows():
    text = str(row.get('Comment', ''))
    label = str(row.get('Majority_Label', '')).strip().lower()
    if text and text != 'nan' and label in ('offensive', 'non-offensive'):
        add(text, label == 'offensive', 'MPOLD-mixed')

candidates = []
for term, (off, clean, sources) in stats.items():
    total = off + clean
    precision = off / total
    if off < MIN_OFF or precision < MIN_PRECISION:
        continue
    # Raise terms found in more than one source; favor repeated, precise evidence.
    src_n = len(sources)
    n = term.count(' ') + 1
    rank = (precision - 0.5) * math.log1p(off) + 0.42 * (src_n - 1) + 0.09 * (n - 1)
    # Lexical strength is evidence-tiered, and deliberately capped below "critical".
    if off >= 12 and precision >= .96: score = 48
    elif off >= 7 and precision >= .95: score = 43
    elif off >= 4 and precision >= .94: score = 38
    elif off >= 3 and precision >= .92: score = 32
    else: score = 26
    candidates.append((rank, term, score, off, clean, precision, src_n))

# Stable, deterministic tie breaking. Ensure the required size is actually available.
candidates.sort(key=lambda x: (-x[0], -x[3], -x[5], x[1]))
if len(candidates) < TARGET:
    raise SystemExit(f'Only {len(candidates)} qualifying terms; refusing to pad with generated variants.')
selected = candidates[:TARGET]
# Final normalized uniqueness guard.
assert len({x[1] for x in selected}) == TARGET
payload = [[term, score, off, clean, round(precision, 3), src_n]
           for _, term, score, off, clean, precision, src_n in selected]
OUT.write_text('/* 5,000 corpus-derived Arabic candidate terms; see LEXICON_SOURCES.md */\nwindow.XRD_ARABIC_LEXICON = ' + json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
print(json.dumps({
  'unique_entries': len(payload), 'eligible_before_cap': len(candidates),
  'source_documents': {'OSACT2022_train': 8887, 'LHSAB': 5849, 'MPOLD': len(x)},
  'evidence_tiers': dict(collections.Counter(row[1] for row in payload)),
  'source_documents_labels': {str(k): int(v) for k,v in x['Majority_Label'].value_counts().items()},
  'output_bytes': OUT.stat().st_size,
  'sample': [row[0] for row in payload[:25]],
}, ensure_ascii=False, indent=2))
