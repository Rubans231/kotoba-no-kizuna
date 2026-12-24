"""Use several AnimaIPAdapter references at once.

AnimaIPAdapterApply stores its reference in the model's single function
wrapper, so chaining the nodes keeps only the last one. Apply each reference to
the same unpatched model instead, and join the results here: the image then
attends to the tokens of all of them.

Installed by setup_comfyui.py. Needs ComfyUI-Anima_IP-Adapter.
"""

import copy

import torch

WRAPPER = "model_function_wrapper"


def combine_handlers(handlers):
    """One handler holding the reference and null tokens of all of them."""
    for handler in handlers:
        if not hasattr(handler, "ip_tokens") or not hasattr(handler, "null_tokens"):
            raise ValueError("every model must come straight from an Anima IP-Adapter Apply node")
    combined = copy.copy(handlers[0])
    device = combined.ip_tokens.device
    for name in ("ip_tokens", "null_tokens"):
        setattr(combined, name, torch.cat([getattr(h, name).to(device) for h in handlers], dim=1))
    return combined


class KotobaCombineReferences:
    CATEGORY = "Anima/IP-Adapter"
    RETURN_TYPES = ("MODEL",)
    FUNCTION = "combine"

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {"model_1": ("MODEL",)},
            "optional": {"model_2": ("MODEL",), "model_3": ("MODEL",), "model_4": ("MODEL",)},
        }

    def combine(self, model_1, model_2=None, model_3=None, model_4=None):
        models = [m for m in (model_1, model_2, model_3, model_4) if m is not None]
        combined = model_1.clone()
        combined.set_model_unet_function_wrapper(combine_handlers([m.model_options.get(WRAPPER) for m in models]))
        return (combined,)


NODE_CLASS_MAPPINGS = {"KotobaCombineReferences": KotobaCombineReferences}
NODE_DISPLAY_NAME_MAPPINGS = {"KotobaCombineReferences": "Combine Anima References"}
