"""Convert MediaPipe's multiclass selfie segmenter for RTen.

pip install tensorflow-cpu==2.15.* tf2onnx==1.16.1 onnx==1.16.*
python -m tf2onnx.convert --tflite selfie_multiclass_256x256.tflite --output skin.onnx --opset 13
python scripts/models/skin.py skin.onnx packages/graphics-rs/models/skin.onnx
"""

import sys

import numpy as np
import onnx
from onnx import helper, numpy_helper


def shorten(graph):
    """RTen resolves nodes and values in one namespace, where the exported names collide."""
    public = {item.name for item in [*graph.input, *graph.output]}
    names = {"": ""}

    def rename(name):
        return name if name in public else names.setdefault(name, f"v{len(names)}")

    for node in graph.node:
        node.input[:] = [rename(name) for name in node.input]
        node.output[:] = [rename(name) for name in node.output]
        node.name = ""
    for item in graph.initializer:
        item.name = rename(item.name)
    del graph.value_info[:]


def main(source, target):
    model = onnx.load(source)
    graph = model.graph
    weights = {item.name: item for item in graph.initializer}
    decoded = []
    done = set()
    for node in graph.node:
        if node.op_type == "Resize":
            for attribute in node.attribute:
                if attribute.s == b"tf_half_pixel_for_nn":
                    attribute.s = b"asymmetric"
        if node.op_type not in ("Conv", "ConvTranspose"):
            continue
        name = node.input[1]
        if name not in weights or name in done:
            continue
        values = numpy_helper.to_array(weights[name])
        if values.size < 256:
            continue
        done.add(name)
        axis = 0 if node.op_type == "Conv" else 1
        others = tuple(i for i in range(values.ndim) if i != axis)
        scale = np.abs(values).max(axis=others) / 127
        scale[scale == 0] = 1e-8
        shape = [1] * values.ndim
        shape[axis] = -1
        packed = np.clip(np.round(values / scale.reshape(shape)), -127, 127)
        graph.initializer.remove(weights[name])
        graph.initializer.extend(
            [
                numpy_helper.from_array(packed.astype(np.int8), name + "_q"),
                numpy_helper.from_array(scale.astype(np.float32), name + "_s"),
                numpy_helper.from_array(np.zeros(len(scale), np.int8), name + "_z"),
            ]
        )
        inputs = [name + "_q", name + "_s", name + "_z"]
        decoded.append(
            helper.make_node("DequantizeLinear", inputs, [name], axis=axis)
        )
    for i, node in enumerate(decoded):
        graph.node.insert(i, node)
    shorten(graph)
    onnx.checker.check_model(model)
    onnx.save(model, target)


main(*sys.argv[1:])
