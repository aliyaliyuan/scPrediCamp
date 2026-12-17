"""Export the recorded PredictDb Nextflow runs (pipeline_info/trace.txt) for the Lesson 5 replay.

    python scripts/export_nextflow_trace.py ~/ATLAS/l-ctpred ~/ATLAS/exp_csv public/sample_data/replay Periportal_Hepatocyte LSEC Keratin
"""
import json, os, re, sqlite3, sys
from datetime import datetime

import pandas as pd

runs, exp, dst, cells = os.path.expanduser(sys.argv[1]), os.path.expanduser(sys.argv[2]), sys.argv[3], sys.argv[4:]
UNIT = {"ms": 0.001, "s": 1, "m": 60, "h": 3600, "d": 86400}


def secs(t):
    return sum(float(n) * UNIT[u] for n, u in re.findall(r"([\d.]+)(ms|s|m|h|d)", str(t)))


os.makedirs(dst, exist_ok=True)
for c in cells:
    t = pd.read_csv(f"{runs}/{c}/pipeline_info/trace.txt", sep="\t")
    t0 = pd.to_datetime(t["submit"]).min()
    tasks = []
    for _, r in t.iterrows():
        start = (pd.to_datetime(r["submit"]) - t0).total_seconds()
        name = r["name"]
        tasks.append({"name": name, "status": r["status"], "start": round(start, 1),
                      "seconds": round(secs(r["realtime"]), 1), "peak_rss": r["peak_rss"]})
    db = f"{runs}/{c}/filtered_db/predict_db_Model_training_filtered.db"
    con = sqlite3.connect(db)
    n_db = con.execute("select count(*) from extra").fetchone()[0]
    n_w = con.execute("select count(*) from weights").fetchone()[0]
    with open(f"{exp}/{c}_predictions.csv") as f:
        header = f.readline().rstrip("\n").split(",")
        n_genes = sum(1 for _ in f)
    out = {"cell": c, "started": str(t0), "tasks": tasks, "genes_predicted": n_genes, "individuals": len(header) - 1,
           "genes_in_filtered_db": n_db, "weights_in_filtered_db": n_w,
           "wall_seconds": round(max(x["start"] + x["seconds"] for x in tasks), 1)}
    json.dump(out, open(f"{dst}/nextflow_{c}.json", "w"), indent=1)
    print(c, len(tasks), "tasks", out["wall_seconds"] / 3600, "h", n_genes, "->", n_db)
