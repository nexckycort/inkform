"""Make the 8-bit Depth Anything V2 Small export match its reference on RTen.

RTen 0.24 pads integer convolutions with 0 instead of the input zero point, which
draws a frame around the depth map. Its dynamic quantization also panics on x86
processors without AVX2. Float operations avoid both with the same stored weights.

pip install onnx
python scripts/models/depth.py model_int8.onnx packages/graphics-rs/models/depth-anything-v2-small.onnx
"""

import sys

import onnx
from onnx import helper


def main(source, target):
    model = onnx.load(source)
    graph = model.graph
    producer = {name: node for node in graph.node for name in node.output}
    consumers = {}
    for node in graph.node:
        for name in node.input:
            consumers.setdefault(name, []).append(node)
    constants = {item.name for item in graph.initializer}
    replaced, added = [], {}
    for node in [n for n in graph.node if n.op_type in ("ConvInteger", "MatMulInteger")]:
        data, weight, _, zero = node.input
        quantize = producer[data]
        cast, = consumers[node.output[0]]
        scale, = consumers[cast.output[0]]
        assert (quantize.op_type, cast.op_type, scale.op_type) == ("DynamicQuantizeLinear", "Cast", "Mul")
        product = producer[next(n for n in scale.input if n != cast.output[0])]
        factor, = [n for n in product.input if n in constants]
        assert set(product.input) == {quantize.output[1], factor}
        kind = node.op_type.removesuffix("Integer")
        decoded = weight + "_float"
        dequantize = helper.make_node(
            "DequantizeLinear", [weight, factor, zero], [decoded], name=node.name + "_weight"
        )
        if kind == "MatMul":
            dequantize.attribute.append(helper.make_attribute("axis", 1))
        operation = helper.make_node(
            kind, [quantize.input[0], decoded], [scale.output[0]], name=node.name + "_float"
        )
        operation.attribute.extend(node.attribute)
        added[node.name] = [dequantize, operation]
        replaced += [node.name, cast.name, scale.name]
    drop = set(replaced)
    nodes = []
    for node in graph.node:
        nodes += added.get(node.name, [])
        if node.name not in drop:
            nodes.append(node)
    outputs = {item.name for item in graph.output}
    while True:
        used = {name for node in nodes for name in node.input} | outputs
        live = [n for n in nodes if any(name in used for name in n.output)]
        if len(live) == len(nodes):
            break
        nodes = live
    del graph.node[:]
    graph.node.extend(nodes)
    onnx.checker.check_model(model)
    onnx.save(model, target)
    print(f"{len(added)} operations converted")


main(*sys.argv[1:])
