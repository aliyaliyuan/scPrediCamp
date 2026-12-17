"""Record one ctPred training run for the Lesson 4 replay.

Runs the real training loop from scPrediXcan's ctPred_utils.py (ctPred class,
data_prepare, ctPred_training) on CPU, on an IbG training table, with the same
chromosome split and 100 epochs as ctPred_train.py / ctPred_train.json. Writes the
per-epoch losses and the test-set result to a JSON file the lesson replays.

    python scripts/record_ctpred_training.py \
        --utils ~/scPrediXcan/Scripts/ctPred \
        --ibg ~/ATLAS/IbG/processed_IbG_pseudobulk_Activated_Monocytes.csv \
        --out public/sample_data/replay/ctpred_training_Activated_Monocytes.json

ctPred_utils expects feature columns named feat_* and a target called
mean_expression; IbG tables use feature_* and percentile, so they are renamed here.
"""
import argparse, contextlib, io, json, os, sys, tempfile, time

import numpy as np
import pandas as pd
import torch
from scipy.stats import pearsonr, spearmanr

p = argparse.ArgumentParser()
p.add_argument("--utils", required=True)
p.add_argument("--ibg", required=True)
p.add_argument("--params", default=None, help="ctPred_train.json (default: the one next to ctPred_utils.py)")
p.add_argument("--epochs", type=int, default=100)
p.add_argument("--out", required=True)
a = p.parse_args()

sys.path.insert(0, os.path.expanduser(a.utils))
import ctPred_utils as U  # noqa: E402

U.device = torch.device("cpu")
torch.set_num_threads(8)
params = json.load(open(a.params or os.path.join(os.path.expanduser(a.utils), "ctPred_train.json")))

d = pd.read_csv(a.ibg)
n_all = len(d)
d = d.dropna(subset=["percentile"])
d = d.rename(columns={c: "feat_" + c.split("_", 1)[1] for c in d.columns if c.startswith("feature_")})
d = d.rename(columns={"percentile": "mean_expression"})
split = {c: s for s, key in [("train", "training_set"), ("valid", "valid_set"), ("test", "test_set")] for c in params[key]}
counts = d["chromo"].map(split).fillna("unused").value_counts().to_dict()

tr_x, tr_y, va_x, va_y, te_x, te_y = U.data_prepare(d, params["training_set"], params["valid_set"], params["test_set"])
it = U.dataloader(tr_x, tr_y, batch_size=1000)
model = U.ctPred()
curves = {}
U.plot_loss_curve = lambda tl, vl, *rest: curves.update(train=tl, valid=vl)
tmp = os.path.join(tempfile.mkdtemp(), "best.pt")
t0 = time.time()
with contextlib.redirect_stdout(io.StringIO()):  # the loop prints every batch shape
    U.ctPred_training(model, it, tr_x, tr_y, va_x, va_y, "x", ".", epochs=a.epochs, model_path=tmp)
secs = time.time() - t0

def score(m):
    m.eval()
    with torch.no_grad():
        pr = m(te_x).numpy().ravel()
    y = te_y.numpy()
    return {"pearson": float(pearsonr(pr, y)[0]), "spearman": float(spearmanr(pr, y)[0])}

final = score(model)
best = U.ctPred(); best.load_state_dict(torch.load(tmp)); best_s = score(best)
best_epoch = int(np.argmin(curves["valid"])) + 1
out = {
    "input": os.path.basename(a.ibg), "genes_in_file": n_all, "genes_used": len(d),
    "split_genes": counts, "split": {k: params[k] for k in ["training_set", "valid_set", "test_set"]},
    "epochs": a.epochs, "batch_size": 1000, "learning_rate": model.learning_rate, "weight_decay": model.reg_lambda,
    "train_loss": [round(x, 6) for x in curves["train"]], "valid_loss": [round(x, 6) for x in curves["valid"]],
    "best_epoch": best_epoch, "test_final_model": final, "test_best_model": best_s,
    "seconds_cpu": round(secs, 1), "recorded": time.strftime("%Y-%m-%d"),
}
os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
json.dump(out, open(a.out, "w"), indent=1)
print(json.dumps({k: v for k, v in out.items() if "loss" not in k}, indent=1))
