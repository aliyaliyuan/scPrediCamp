"""Export trained ctPred models (.pt state dicts) to .npz so the browser lessons can run them with numpy.

    python scripts/export_ctpred_weights.py ~/ATLAS/ctPred_model public/sample_data/ctpred Periportal_Hepatocyte LSEC Keratin
"""
import os, sys
import numpy as np
import torch

src, dst, cells = os.path.expanduser(sys.argv[1]), sys.argv[2], sys.argv[3:]
os.makedirs(dst, exist_ok=True)
for c in cells:
    sd = torch.load(os.path.join(src, f"scPred_{c}.pt"), map_location="cpu", weights_only=True)
    np.savez_compressed(os.path.join(dst, f"scPred_{c}.npz"), **{k.replace(".", "_"): v.numpy() for k, v in sd.items()})
    print(c, {k: tuple(v.shape) for k, v in sd.items()})
