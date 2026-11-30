# Patient-level research model evaluation (cl-20261126-1000)

RESEARCH ONLY - not a diagnostic tool and not connected to triage or the chatbot.

- Protocol: stratified 80/20 split (seed 42); 5-fold stratified CV on the 80% for model/param selection; 20% test used once
- Train rows 800, test rows 200; positives 533, negatives 467
- Excluded features: serology ['ns1', 'igg', 'igm'] (they almost define the label)

## Chosen: gradient_boosting

| Metric | Test |
|---|---|
| accuracy | 0.985 |
| precision | 0.981 |
| recall | 0.991 |
| f1 | 0.986 |
| roc_auc | 0.999 |

Majority-class baseline accuracy: 0.535
Confusion matrix [[TN, FP], [FN, TP]]: [[91, 2], [1, 106]]

## Leakage ablation (serology included; NOT used)

accuracy 1.000, recall 1.000, ROC-AUC 1.000 - this is what a leaky model would claim.

## Permutation importance (test set)

- platelet_count: 0.0129
- retro_orbital_pain: 0.0092
- fever_duration_days: 0.0070
- rash: 0.0054
- joint_pain: 0.0052
- myalgia: 0.0019
- wbc_count: 0.0010
- body_temperature_c: 0.0002

## Caveats

- Outcome is undocumented; interpreted as a lab-confirmation flag.
- Single district (Dhaka); classes near-balanced (53/47).
- Near-perfect scores WITHOUT serology suggest Outcome was produced from the other columns by a rule (e.g. a synthetic or curated sample). Do not expect this accuracy on real patients.
- Research only - the SRS forbids diagnosis; not exposed to triage or chatbot.
