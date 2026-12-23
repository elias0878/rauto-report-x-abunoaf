# Arabic candidate lexicon: source and method

The deployed static lexicon contains **5,000 unique normalized Arabic/mixed-script unigrams and n-grams**, not 5,000 fabricated spellings of a small set of roots. It is a candidate signal, not a claim that each term is always abusive.

## Source corpora used to estimate associations

- **OSACT 2022 Arabic Offensive Language Detection**: official train split only; the official development split was held out for evaluation. Source: <https://alt.qcri.org/resources/OSACT2022/>.
- **L-HSAB**: Levantine Arabic, normal vs abusive/hate labels. Source: <https://github.com/Hala-Mulki/L-HSAB-First-Arabic-Levantine-HateSpeech-Dataset>.
- **MPOLD**: manually annotated mixed-platform Arabic, under Apache-2.0. Source and license: <https://github.com/shammur/Arabic-Offensive-Multi-Platform-SocialMedia-Comment-Dataset>.

We aggregate per-document occurrence counts; retain terms with at least two positive training documents and at least 90% positive association in this training aggregate; remove a list of isolated protected-identity/dialect nouns; rank deterministically and export 5,000 entries. The static file contains only normalized short terms, aggregate label counts, and source counts. It does not include posts, usernames, IDs, or quotations.

## Character n-gram model

`arabic-abuse-model.js` contains only character n-gram classifier weights (no training posts). It was trained on 18,733 labeled examples from the sources above using 2–4 character features, which can recognize spelling variants and some inflections not present as exact dictionary entries. The OSACT 2022 development split was held out. On that split, the model alone at its review threshold reached 80.7% precision / 54.7% recall; combining model candidates with the previous rules reached 78.3% precision / 58.9% recall. At the higher model threshold alone, precision was 86.7% / recall 40.3%. As additional dialect-only checks (not used for training), the classifier reached 93.0% precision / 45.3% recall on 1,100 Egyptian examples and 94.4% precision / 66.7% recall on 9,196 Lebanese examples from the [NabilBADRI multidialect dataset](https://github.com/NabilBADRI/Towards-Automatic-Detection-of-Inappropriate-Content-in-Multi-dialectic-Arabic-Text). These results are encouraging but do not guarantee performance across all dialects or X posts; model flags remain review candidates.

## Runtime safeguards

- A single word from the extended lexicon does not count without direct-address context.
- Multiword terms with weak single-source evidence are ignored absent direct address.
- Character-model matches are shown separately as review candidates; they do not automatically send reports.
- Investment/hacking heuristics look for offer, payment, returns, contact or credential-request context; the mere words “investor” or “ethical hacker” are not enough.
- Dataset-specific semantics and dialect coverage vary. Do not auto-report based on this score; inspect the complete post and its context.

## Rebuild

`tools/build_arabic_lexicon.py` builds `arabic-lexicon.js`; `tools/train_arabic_model.py` trains `arabic-abuse-model.js`. Both expect the public corpora listed above locally (OSACT/L-HSAB under `/tmp/ds`, MPOLD workbook at `/tmp/lexdata/mpold.xlsx`) and Python `pandas`, `openpyxl`, and `scikit-learn`. Raw corpora are not shipped with this project. Each corpus retains its own license/terms; this generated file is provided with its provenance documented here and should not be redistributed independently without reviewing those terms.

## Evaluation notes

The OSACT 2022 development split was not used to construct the lexicon. On this held-out set, adding the lexicon changed the existing keyword analyser from 20.3% recall / 84.5% precision to about 32.9% recall / 81.1% precision. On L-HSAB (used in training, therefore **not** an independent test), recall rose substantially; that number is not a generalization claim. Manual review remains necessary.
