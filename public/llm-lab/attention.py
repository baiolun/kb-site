"""问野 | Transformer 实验。Python 3 + NumPy，运行 python attention.py。
先猜遮罩开关后的变化，再把最后一个 V 从 [0,2] 改为 [0,20]，比较输出。
"""
import numpy as np


def softmax(s):
    e = np.exp(s - s.max(axis=-1, keepdims=True))
    return e / e.sum(axis=-1, keepdims=True)


def attention(k=2., v=2., causal=True, scale=True):
    x = np.eye(4)
    q = x @ [[1, 1], [1, -1], [1.5, 0], [1, .5]]
    key = x @ [[0, 1], [k, 0], [0, 0], [3, 0]]
    value = x @ [[0, 1], [v, 0], [1, -1], [0, 2]]
    scores = q @ key.T / (np.sqrt(key.shape[1]) if scale else 1.)
    if causal:
        scores[np.triu_indices(len(x), k=1)] = -np.inf
    a = softmax(scores)
    return a, a @ value


def objective(w):
    # 两种查询 × 四种读数，按行批量计算
    who = np.repeat([0, 1], 4)
    v = np.array([[-1., -1.], [-1., 1.], [1., -1.], [1., 1.]] * 2)
    y = (1 + v[np.arange(8), who]) / 2
    a = softmax(w[who] / np.sqrt(2))
    z = np.sum(a * v, axis=1)
    p = 1 / (1 + np.exp(-4 * z))
    loss = np.mean(np.logaddexp(0, 4 * z) - 4 * y * z)
    grad = np.zeros_like(w)
    np.add.at(grad, who, 4 * (p - y)[:, None] * a * (v - z[:, None]) / np.sqrt(2) / len(v))
    return loss, grad


def check():
    a, out = attention()
    assert np.allclose(a.sum(1), 1) and not np.any(np.triu(a, 1))
    assert attention(causal=False)[0][2, 3] > 0
    a2, out2 = attention(v=-1)
    assert np.allclose(a, a2)
    assert np.allclose(out2[:, 0] - out[:, 0], -3 * a[:, 1])
    # 用中心差分独立核验反向传播
    w = np.array([[.4, -.2], [.3, .1]])
    _, g = objective(w)
    for ij in np.ndindex(w.shape):
        h = np.zeros_like(w)
        h[ij] = 1e-5
        numerical = (objective(w + h)[0] - objective(w - h)[0]) / 2e-5
        assert np.isclose(numerical, g[ij], atol=1e-8)


if __name__ == "__main__":
    check()
    np.set_printoptions(precision=5, suppress=True)
    for mode in [True, False]:
        a, out = attention(causal=mode)
        print("causal", mode, "weights", a, "output", out, sep="\n")
    w = np.zeros((2, 2))
    for step in range(101):
        loss, grad = objective(w)
        if step in {0, 1, 20, 100}:
            print(step, "loss", round(loss, 6), "A weights", softmax(w[0] / np.sqrt(2)))
        if step < 100:
            w -= grad
    assert loss < .05
    for heads in [32, 8, 1]:
        size = 2 * 32 * 4096 * heads * 128 * 2
        print("KV heads", heads, size / 2**20, "MiB")

