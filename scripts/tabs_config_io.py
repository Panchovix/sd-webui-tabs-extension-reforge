import os.path

import gradio as gr

from modules import scripts
from modules.script_callbacks import on_after_component
from modules.shared import opts

CONFIG_FILE = os.path.join(scripts.basedir(), "tab_configs.csv")

_GRADIO_MAJOR = int(getattr(gr, "__version__", "0").split(".")[0] or 0)
_HIDDEN = "hidden" if _GRADIO_MAJOR >= 6 else False


class TabsEx(scripts.Script):
    sorting_priority = 8192
    data: str = None

    s_toggles: list[gr.components.Component] = None
    _script_list_seen: int = 0

    def __init__(self):
        if TabsEx.data is None:
            TabsEx.data = TabsEx._load_data()

    def title(self):
        return "Tabs Extension"

    def show(self, is_img2img):
        return None if is_img2img else scripts.AlwaysVisible

    def ui(self, is_img2img):
        if is_img2img:
            return None

        # Re-read tab_configs.csv and reset per-build script_list tracking on Reload UI
        TabsEx.data = TabsEx._load_data()
        TabsEx._script_list_seen = 0
        TabsEx.s_toggles = None

        if getattr(opts, "tabs_ex_scripts_toggle", False):
            with gr.Group(visible=_HIDDEN, elem_id="tabs_ex_hidden_toggles"):
                TabsEx.s_toggles = [
                    gr.Button("T", elem_id="TABSEX_txt2img_s_toggle", interactive=True),
                    gr.State(value="None"),
                    gr.Button("T", elem_id="TABSEX_img2img_s_toggle", interactive=True),
                    gr.State(value="None"),
                ]

            for comp in TabsEx.s_toggles:
                comp.do_not_save_to_config = True

        with gr.Group(visible=_HIDDEN, elem_id="tabs_ex_hidden_io"):
            dummy = gr.Checkbox(
                label="Enable",
                elem_id="TABSEX_CHECKBOX",
                interactive=True,
            )
            label = gr.Textbox(
                label="[TabsExtension] Configs",
                elem_id="TABSEX_LBL",
                value=TabsEx.data,
            )

            btn = gr.Button(value="save", elem_id="TABSEX_BTN")
            btn.click(fn=self._write_data, inputs=[label], queue=False)

        for comp in (dummy, label, btn):
            comp.do_not_save_to_config = True
        return None

    @staticmethod
    def _load_data() -> str:
        if not os.path.isfile(CONFIG_FILE):
            return "\n".join(
                [
                    ",".join(["", "txt", "img"]),
                    ",".join(["tabs", "left", "right"]),
                    ",".join(["default", "left", "right"]),
                ]
            )

        with open(CONFIG_FILE, "r", encoding="utf-8", errors="ignore") as csv_file:
            return csv_file.read()

    def _write_data(self, data: str):
        try:
            if data is None:
                return
            current = (TabsEx.data or "").strip()
            if data.strip() != current:
                print("\n[TabsExtension] Saving New Config...\n")
                with open(CONFIG_FILE, "w+", encoding="utf-8") as csv_file:
                    csv_file.write(data)
                TabsEx.data = data
        except Exception:
            raise gr.Error("[TabsExtension] Failed to save config...")


def after_component(component, **kwargs):
    if kwargs.get("elem_id", None) != "script_list":
        return

    if not getattr(opts, "tabs_ex_scripts_toggle", False):
        return

    if not TabsEx.s_toggles or len(TabsEx.s_toggles) < 4:
        return

    if not isinstance(component, gr.Dropdown):
        return

    idx = TabsEx._script_list_seen
    TabsEx._script_list_seen += 1

    # reForge also builds script_list dropdowns for Video and Audio tabs; bind only txt2img (0) and img2img (1).
    if idx == 0:
        btn, c = TabsEx.s_toggles[0:2]
        ss: list = scripts.scripts_txt2img.selectable_scripts
    elif idx == 1:
        btn, c = TabsEx.s_toggles[2:4]
        ss: list = scripts.scripts_img2img.selectable_scripts
    else:
        return

    def _toggle(current, cache: str):
        if not current or current == "None":
            _a: str = cache or "None"
            _b: str = "None"
        else:
            _a: str = "None"
            if isinstance(current, int) and 0 < current <= len(ss):
                _b: str = ss[current - 1].title()
            else:
                _b: str = str(current)
        return [_a, _b]

    btn.click(
        fn=_toggle,
        inputs=[component, c],
        outputs=[component, c],
        show_progress="hidden",
    )


on_after_component(after_component)
