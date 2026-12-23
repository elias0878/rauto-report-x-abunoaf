#!/usr/bin/env python3
"""Train a compact character n-gram Arabic abuse screener; store weights only.

Raw labelled corpora are inputs from local research releases; no text is exported.
"""
from __future__ import annotations
import json, re
from pathlib import Path
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

ROOT = Path(__file__).resolve().parents[1]
DATA = Path('/tmp/lexdata')
OSACT = Path('/tmp/ds')
OUT = ROOT / 'data' / 'arabic-abuse-model.js'

def norm(s: str) -> str:
    s = str(s).lower().replace('<lf>', ' ')
    s = re.sub(r'https?://\S+|www\.\S+|@[\w.]+', ' ', s, flags=re.I)
    s = re.sub(r'[\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200b-\u200f\ufeff]', '', s)
    s = re.sub('[أإآٱ]', 'ا', s).replace('ى', 'ي').replace('ة', 'ه')
    s = re.sub(r'(?<=\w)[^\w\s]+(?=\w)', '', s, flags=re.UNICODE)
    s = re.sub(r'([\u0600-\u06ff])\1{2,}', r'\1', s)
    return s

texts, labels = [], []
# OSACT 2022 official train split only; development set is held out.
for line in (OSACT / 'osact22-train.txt').read_text(encoding='utf-8').splitlines():
    p = line.split('\t')
    if len(p) >= 6:
        texts.append(norm(p[1].replace('<LF>', ' ').replace('@USER', ' ')))
        labels.append(p[2].strip() == 'OFF')
# Levantine H-LSAB, binary offensive = abusive or hate.
for line in (OSACT / 'lhsab.txt').read_text(encoding='utf-8').splitlines()[1:]:
    if not line: continue
    k = line.rfind('\t')
    if k > 0:
        lab = line[k+1:].strip().lower()
        texts.append(norm(line[:k])); labels.append(lab in ('abusive', 'hate'))
# MPOLD (Apache-2.0), cross-platform Arabic comments.
x = pd.read_excel(DATA / 'mpold.xlsx')
for _, row in x.iterrows():
    text = str(row.get('Comment', ''))
    lab = str(row.get('Majority_Label', '')).strip().lower()
    if text and text != 'nan' and lab in ('offensive', 'non-offensive'):
        texts.append(norm(text)); labels.append(lab == 'offensive')

vectorizer = TfidfVectorizer(analyzer='char', ngram_range=(2, 4), min_df=3, max_features=30000, sublinear_tf=True)
X = vectorizer.fit_transform(texts)
classifier = LogisticRegression(C=3, class_weight='balanced', max_iter=200, solver='liblinear')
classifier.fit(X, labels)
features = [None] * len(vectorizer.vocabulary_)
for term, index in vectorizer.vocabulary_.items():
    features[index] = [term, round(float(classifier.coef_[0][index] * vectorizer.idf_[index]), 7), round(float(vectorizer.idf_[index]), 6)]
model = {
    'version': 1,
    'intercept': round(float(classifier.intercept_[0]), 7),
    'threshold': 0.7,
    'strongThreshold': 1.25,
    'features': features,
    'trainSize': len(texts),
    'positiveSize': int(sum(labels)),
    'ngrams': [2, 4],
    'trainingSources': ['OSACT2022 train (mixed Arabic)', 'L-HSAB (Levantine)', 'MPOLD (multi-platform)']
}
OUT.write_text('/* Character n-gram model weights only; see LEXICON_SOURCES.md */\nwindow.XRD_ARABIC_MODEL = ' + json.dumps(model, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
# Keep the official development split out of training and report a few transparent operating points.
dev_texts, dev_labels = [], []
for line in (OSACT / 'osact22-dev.txt').read_text(encoding='utf-8').splitlines():
    p = line.split('\t')
    if len(p) >= 6:
        dev_texts.append(norm(p[1].replace('<LF>', ' ').replace('@USER', ' ')))
        dev_labels.append(p[2].strip() == 'OFF')
dev_scores = classifier.decision_function(vectorizer.transform(dev_texts))
points = {}
for threshold in (0.7, 1.25):
    pred = dev_scores >= threshold
    tp = sum(bool(a and b) for a, b in zip(pred, dev_labels))
    fp = sum(bool(a and not b) for a, b in zip(pred, dev_labels))
    fn = sum(bool(not a and b) for a, b in zip(pred, dev_labels))
    points[str(threshold)] = {'precision': round(tp / max(1, tp + fp), 3), 'recall': round(tp / max(1, tp + fn), 3), 'tp': tp, 'fp': fp}
Path('/tmp/lexdata/devscores-final.json').write_text(json.dumps({'scores': dev_scores.tolist(), 'labels': dev_labels}, separators=(',', ':')))
print(json.dumps({'model_features': len(features), 'train_rows': len(texts), 'positive_rows': int(sum(labels)), 'file_bytes': OUT.stat().st_size, 'threshold': model['threshold'], 'strong_threshold': model['strongThreshold'], 'heldout_osact_dev': points}, ensure_ascii=False, indent=2))
