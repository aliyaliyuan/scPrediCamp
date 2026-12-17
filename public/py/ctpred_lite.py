"""ctPred for the browser: the trained network, run with numpy instead of PyTorch.

load()      <- torch.load(scPred_<cell>.pt) + ctPred().load_state_dict(...)
predict()   <- model(X) in ctPred/predict_h5.py
"""
import numpy as np
import pandas as pd

LAYERS = ["net_0", "net_3", "net_6", "net_9", "net_12"]  # the Linear layers of ctPred().net


def load(path):
    """Read exported weights: a list of (weight, bias) pairs, input layer first."""
    w = np.load(path)
    return [(w[f"{k}_weight"], w[f"{k}_bias"]) for k in LAYERS]


def describe(model):
    return " -> ".join([str(model[0][0].shape[1])] + [str(W.shape[0]) for W, _ in model])


def predict(model, features):
    """features: a DataFrame with columns feature_0 ... feature_5312 (other columns are ignored).

    Each hidden layer is Linear then ReLU (dropout is off when predicting). Returns one number per row.
    """
    cols = [f"feature_{i}" for i in range(model[0][0].shape[1])]
    h = features[cols].to_numpy(dtype=np.float32)
    for W, b in model[:-1]:
        h = np.maximum(h @ W.T + b, 0)
    W, b = model[-1]
    return pd.Series((h @ W.T + b)[:, 0], index=features.index)
