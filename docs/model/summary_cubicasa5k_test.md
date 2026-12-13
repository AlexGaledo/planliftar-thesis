Plans scored: 400 (failures counted as zero).

### Vector output (what the pipeline hands to the app)

| system | wall_iou | wall_f1 | room_p | room_r | room_f1 |
|---|---|---|---|---|---|
| ours | 0.529 [0.516, 0.541] | 0.831 [0.814, 0.847] | 0.784 [0.760, 0.809] | 0.509 [0.488, 0.531] | 0.602 [0.580, 0.623] |
| mitunet | 0.011 [0.007, 0.015] | 0.024 [0.016, 0.033] | 0.072 [0.047, 0.098] | 0.012 [0.006, 0.021] | 0.017 [0.010, 0.026] |
| cubicasa | 0.645 [0.635, 0.654] | 0.917 [0.909, 0.923] | 0.634 [0.611, 0.658] | 0.615 [0.589, 0.639] | 0.612 [0.590, 0.635] |

Count error (predicted minus true rooms), mean [95% CI]; plans with no result: ours 7, mitunet 0, cubicasa 0

| system | mean count error | mean abs count error | rooms_gt mean |
|---|---|---|---|
| ours | -3.675 [-3.975, -3.395] | 3.83 | 10.4 |
| mitunet | -10.345 [-10.832, -9.887] | 10.35 | 10.5 |
| cubicasa | -0.895 [-1.242, -0.565] | 2.49 | 10.5 |

### Raw model walls (segmentation before any post-processing)

| system | wall_iou | wall_f1 | wall_p | wall_r |
|---|---|---|---|---|
| mitunet_raw | 0.586 [0.577, 0.594] | 0.841 [0.834, 0.848] | 0.938 [0.928, 0.948] | 0.770 [0.764, 0.775] |
| cubicasa_raw | 0.700 [0.690, 0.710] | 0.943 [0.937, 0.949] | 0.933 [0.924, 0.941] | 0.959 [0.954, 0.963] |

### Ours as delivered (a rejected plan gives the user nothing)

- accepted: 388 / 400 (98.7%); crashed: 7
- delivered wall IoU 0.523 [0.509, 0.537]
- delivered room F1 0.600 [0.578, 0.622]


### Paired comparisons (Wilcoxon signed-rank, two-sided, per plan)

| metric | A | B | mean A | mean B | p |
|---|---|---|---|---|---|
| room_f1 | ours | cubicasa | 0.602 | 0.612 | 0.88 |
| room_f1 | ours | mitunet | 0.602 | 0.017 | 4.2e-62 |
| wall_f1 | ours | cubicasa | 0.831 | 0.917 | 3.7e-52 |
| wall_iou | mitunet_raw | cubicasa_raw | 0.586 | 0.700 | 4e-53 |
| wall_f1 | mitunet_raw | cubicasa_raw | 0.841 | 0.943 | 3.9e-58 |

### Does the consensus barrier accept bad plans or reject good ones?

Good = wall IoU >= 0.5 and room F1 >= 0.5 (thresholds fixed beforehand, `THRESHOLDS.json`); scored with export_rejected=True.

| | accepted | rejected |
|---|---|---|
| good plans (229) | 228 | 1 (false reject) |
| bad plans (171) | 160 (false accept) | 11 |

Consensus score vs room F1 on plans that have one: Spearman rho = 0.11 (n=393).

### Failure categories for ours (plans that are not good)

| category | plans |
|---|---|
| rooms merged / missed | 99 |
| room outlines off | 53 |
| crash (no result) | 7 |
| walls missed | 6 |
| rejected by the barrier | 4 |
| phantom or over-split rooms | 1 |
| wall noise | 1 |

Barrier reject reasons (plans rejected): no_rooms 4, room_count_implausible 4, low_consensus_with_geometry_anomaly 4, open_polygon 1

Ours vs CubiCasa-alone room F1: ours better on 182, worse on 164, within 0.05 on 54 plans.

### By drawing style (CubiCasa5k subset)

| subset | n | ours room F1 | cubicasa room F1 | mitunet_raw wall F1 | cubicasa_raw wall F1 | ours accepted |
|---|---|---|---|---|---|---|
| colorful | 67 | 0.564 | 0.618 | 0.849 | 0.958 | 99% |
| high_quality | 63 | 0.675 | 0.663 | 0.867 | 0.969 | 100% |
| high_quality_architectural | 270 | 0.594 | 0.599 | 0.834 | 0.933 | 98% |

### Sensitivity: excluding 4 test plans with a near-duplicate in train/val

| system | wall_iou | room_f1 |
|---|---|---|
| ours | 0.529 [0.515, 0.541] | 0.600 [0.579, 0.622] |
| mitunet | 0.011 [0.007, 0.015] | 0.017 [0.010, 0.027] |
| cubicasa | 0.645 [0.636, 0.655] | 0.612 [0.589, 0.634] |