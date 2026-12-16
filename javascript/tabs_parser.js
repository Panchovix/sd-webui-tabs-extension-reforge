class TabsExtensionParser {
    /** @param {boolean} enabled @returns {HTMLLabelElement} */
    static #cloneCheckbox(enabled) {
        const host = document.getElementById("TABSEX_CHECKBOX");
        const templateLabel = host?.querySelector("label");
        let label;

        if (templateLabel) {
            label = templateLabel.cloneNode(true);
            // Avoid duplicate IDs cloned from the hidden template checkbox
            label.removeAttribute("for");
            const input = label.querySelector("input[type=checkbox]");
            if (input) input.removeAttribute("id");
        } else {
            label = document.createElement("label");
            label.className = "tabs-ex-fallback-checkbox";
            const input = document.createElement("input");
            input.type = "checkbox";
            const span = document.createElement("span");
            span.textContent = "Enable";
            label.append(input, span);
        }

        label.style.margin = "0.5em 0em 0.85em 0em";
        label.checkbox = label.querySelector("input[type=checkbox]");
        label.checkbox.checked = Boolean(enabled);

        return label;
    }

    /**
     * Remove version number from Extension Name (as it will keep updating...)
     * @param {string} name @returns {string | null}
     */
    static #sanitizeExtensionName(name) {
        if (!name || name.trim().length === 0) return null;

        const version_pattern = /([Vv](?:er)?[\.\s]*\d)/;
        return name.split(version_pattern)[0].trim();
    }

    /**
     * Find the content element of a Gradio 4 or Gradio 6 Accordion.
     * In Gradio 6, `[data-testid="accordion-content"]` holds Svelte's comment anchor
     * for lazily hydrated child components (e.g. inside img2img), so we wrap
     * `[data-testid="accordion-content"]` intact inside `.tabs-ex-panel` and override
     * its inner display via CSS while `.tabs-ex-panel` controls tab visibility.
     * @param {HTMLElement} accordion @returns {HTMLDivElement | null}
     */
    static #extractContent(accordion) {
        const g6Content = accordion.querySelector(':scope > [data-testid="accordion-content"]');
        if (g6Content) {
            const panel = document.createElement("div");
            panel.className = "tabs-ex-panel";
            const skipClasses = new Set([
                "block",
                "gradio-accordion",
                "gr-accordion",
                "input-accordion",
                "padded",
                "hide",
                "hidden",
                "open",
                "tabs-ex-panel",
            ]);
            for (const cls of accordion.classList) {
                if (!skipClasses.has(cls) && !cls.startsWith("svelte-")) {
                    panel.classList.add(cls);
                }
            }
            panel.style.display = "none";
            panel.appendChild(g6Content);
            return panel;
        }

        const legacy = [...accordion.children].find(
            (div) => !div.classList.contains("hide") && !div.classList.contains("label-wrap") && div.children.length > 0,
        ) ?? null;
        if (legacy) legacy.style.display = "none";
        return legacy;
    }

    /**
     * Trigger Gradio 6's `gradio_expand` on a lazily hydrated Accordion when its tab
     * is first opened, without flipping an InputAccordion's Enable checkbox state.
     * @param {HTMLDivElement} panel
     */
    static ensureExpanded(panel) {
        const accordion = panel?._tabsExOrigAccordion;
        if (!accordion || panel._tabsExExpanded) return;

        const labelWrap = accordion.querySelector(":scope > .label-wrap") ?? accordion.querySelector(".label-wrap");
        if (!labelWrap) {
            panel._tabsExExpanded = true;
            return;
        }
        if (labelWrap.classList.contains("open")) {
            panel._tabsExExpanded = true;
            return;
        }

        panel._tabsExExpanded = true;

        if (panel._tabsExIsInput) {
            const visCb = accordion.visibleCheckbox ?? accordion.querySelector(".input-accordion-checkbox");
            const gradioCb = panel._tabsExGradioCheckbox ?? null;
            const dummyCb = panel._tabsExDummyCheckbox ?? null;
            const prevChecked = Boolean(visCb ? visCb.checked : gradioCb?.checked);

            if (visCb) {
                const cancelToggle = (e) => e.preventDefault();
                visCb.addEventListener("click", cancelToggle, { once: true });
                visCb.click();
                visCb.removeEventListener("click", cancelToggle);
                visCb.checked = prevChecked;
            }

            labelWrap.click();

            const restore = () => {
                if (visCb && visCb.checked !== prevChecked) visCb.checked = prevChecked;
                if (dummyCb && dummyCb.checked !== prevChecked) dummyCb.checked = prevChecked;
                if (gradioCb && gradioCb.checked !== prevChecked) {
                    gradioCb.checked = prevChecked;
                    updateInput(gradioCb);
                }
            };
            restore();
            setTimeout(restore, 0);
        } else {
            labelWrap.click();
        }
    }

    /**
     * Find direct accordion element inside a script container child node.
     * @param {HTMLElement} node @returns {HTMLElement | null}
     */
    static #findAccordion(node) {
        if (node.matches(".gradio-accordion, .gr-accordion")) return node;
        if (node.querySelector(".styler") != null) {
            return node.querySelector(".gradio-accordion, .gr-accordion");
        }
        return node.querySelector(":scope > .gradio-accordion, :scope > .gr-accordion");
    }

    /**
     * Detect whether a node holds the selectable `#script_list` dropdown.
     * @param {HTMLElement} node @returns {HTMLElement | null}
     */
    static #findScriptDropdown(node) {
        if (node.id === "script_list") return node;
        const byId = node.querySelector("#script_list");
        if (byId) return byId;
        if (node.classList.contains("form")) {
            return node.querySelector(".gradio-dropdown");
        }
        return null;
    }

    /**
     * @param {HTMLElement} node
     * @param {string[]} keep
     * @returns {[string | null, HTMLDivElement | null]}
     */
    static #parseObject(node, keep) {
        if (node.dataset.tabsExParsed === "1") return [null, null];

        const scriptsDropdown = this.#findScriptDropdown(node);
        if (scriptsDropdown != null) {
            node.dataset.tabsExParsed = "1";
            if (keep.includes("Scripts")) return [null, null];

            const script_block = document.createElement("div");
            script_block.className = "tabs-ex-panel tabs-ex-scripts-panel";
            script_block.style.display = "none";

            scriptsDropdown.style.margin = "6px 0px 10px 0px";
            script_block.appendChild(scriptsDropdown);

            const body = document.createElement("div");
            body.className = "tabs-ex-scripts-body";
            script_block.appendChild(body);
            script_block._scriptsBody = body;

            // Hide the leftover empty wrapper node (if distinct from dropdown)
            if (node !== scriptsDropdown) node.style.display = "none";

            script_block.setAttribute("ext-label", "Scripts");
            return ["Scripts", script_block];
        }

        const accordion = this.#findAccordion(node);
        if (accordion == null) return [null, null];

        const labelSpan = accordion.querySelector(":scope > .label-wrap > span") ?? accordion.querySelector(".label-wrap > span");
        const displayName = labelSpan?.textContent?.trim();

        const extensionName = this.#sanitizeExtensionName(displayName);
        if (extensionName == null || keep.includes(extensionName)) {
            node.dataset.tabsExParsed = "1";
            return [null, null];
        }

        const isInput = accordion.classList.contains("input-accordion");
        if (isInput && typeof setupAccordion === "function" && !accordion.visibleCheckbox) {
            setupAccordion(accordion);
        }

        const content = this.#extractContent(accordion);
        if (content == null) return [null, null];

        node.dataset.tabsExParsed = "1";
        content._tabsExOrigAccordion = accordion;
        content._tabsExIsInput = isInput;

        let dummyCheckbox = null;
        if (isInput) {
            dummyCheckbox = this.#linkCheckbox(content, accordion);
        }

        node.style.display = "none";
        if (accordion.id && !accordion.id.startsWith("component-")) {
            const origId = accordion.id;
            content.id = origId;
            accordion.id = `${origId}__tabs_ex_orig`;

            if (isInput) {
                // Keep infotext paste (`inputAccordionChecked(id, checked)`) functional!
                const realCheckbox = accordion.visibleCheckbox ?? accordion.querySelector(".input-accordion-checkbox");
                content.visibleCheckbox = realCheckbox ?? { checked: false };
                content.onVisibleCheckboxChange = () => {
                    if (typeof accordion.onVisibleCheckboxChange === "function") {
                        accordion.onVisibleCheckboxChange();
                    }
                    if (dummyCheckbox && realCheckbox) {
                        dummyCheckbox.checked = realCheckbox.checked;
                    }
                };
            }
        }

        content.setAttribute("ext-label", displayName);
        return [extensionName, content];
    }

    /**
     * Dummy Checkbox synced with the original InputAccordion Checkbox
     * @param {HTMLDivElement} content @param {HTMLElement} accordion
     * @returns {HTMLInputElement | null}
     */
    static #linkCheckbox(content, accordion) {
        const gradioCheckbox = document.querySelector(`#${CSS.escape(accordion.id)}-checkbox input[type=checkbox]`);
        const checkbox = accordion.visibleCheckbox ?? accordion.querySelector(".input-accordion-checkbox") ?? gradioCheckbox;
        if (!checkbox) return null;

        const dummy = this.#cloneCheckbox(checkbox.checked);
        content._tabsExGradioCheckbox = gradioCheckbox;
        content._tabsExDummyCheckbox = dummy.checkbox;

        const syncToReal = () => {
            if (checkbox === gradioCheckbox) {
                if (gradioCheckbox.checked !== dummy.checkbox.checked) {
                    gradioCheckbox.checked = dummy.checkbox.checked;
                    updateInput(gradioCheckbox);
                }
            } else if (checkbox.checked !== dummy.checkbox.checked) {
                // Directly update visibleCheckbox + gradioCheckbox without relying on hidden labelWrap clicks
                checkbox.checked = dummy.checkbox.checked;
                if (gradioCheckbox) {
                    gradioCheckbox.checked = dummy.checkbox.checked;
                    updateInput(gradioCheckbox);
                } else {
                    checkbox.dispatchEvent(new Event("input", { bubbles: true }));
                }
            }
        };

        const syncFromReal = () => {
            if (dummy.checkbox.checked !== checkbox.checked) {
                dummy.checkbox.checked = checkbox.checked;
            }
        };

        dummy.checkbox.addEventListener("change", syncToReal);
        checkbox.addEventListener("change", syncFromReal);
        checkbox.addEventListener("input", syncFromReal);
        if (gradioCheckbox && gradioCheckbox !== checkbox) {
            gradioCheckbox.addEventListener("change", () => {
                if (dummy.checkbox.checked !== gradioCheckbox.checked) {
                    dummy.checkbox.checked = gradioCheckbox.checked;
                }
                if (checkbox.checked !== gradioCheckbox.checked) {
                    checkbox.checked = gradioCheckbox.checked;
                }
            });
        }

        content.insertBefore(dummy, content.firstElementChild);
        return dummy.checkbox;
    }

    /**
     * @param {string} mode 'txt' | 'img'
     * @returns {[string | null, HTMLDivElement | null]}
     */
    static #extra_options(mode) {
        const extra_options = document.getElementById(`extra_options_${mode}2img`);
        if (extra_options == null || !extra_options.matches(".gradio-accordion, .gr-accordion")) return [null, null];
        if (extra_options.dataset.tabsExParsed === "1") return [null, null];

        extra_options.dataset.tabsExParsed = "1";
        if (extra_options.parentElement) extra_options.parentElement.style.display = "none";

        const content = this.#extractContent(extra_options);
        if (content == null) return [null, null];

        content._tabsExOrigAccordion = extra_options;
        content._tabsExIsInput = false;
        content.setAttribute("ext-label", "Extra Options");
        return ["Extra Options", content];
    }

    /**
     * Observe `styler` in Gradio 6 for lazily mounted selectable script groups
     * (e.g., X/Y/Z plot, Prompt matrix). Keep each outer `gr-group` shell in `styler`
     * so Svelte 5 cleanly unmounts it when switching back to `None`, while moving its
     * inner `.styler` into the Scripts tab body and removing it when the shell unmounts.
     * @param {HTMLElement} styler
     * @param {HTMLDivElement} scriptsPanel
     */
    static attachScriptsObserver(styler, scriptsPanel) {
        const body = scriptsPanel?._scriptsBody ?? scriptsPanel;
        if (!styler || !body) return;

        const mountScriptGroup = (child) => {
            if (!(child instanceof HTMLElement)) return;
            if (child.dataset.tabsExParsed === "1") return;
            if (child._tabsExMovedChild) return;
            if (
                child.id === "tabs_ex_hidden_io" ||
                child.id === "tabs_ex_hidden_toggles" ||
                child.querySelector("#TABSEX_LBL, #TABSEX_CHECKBOX, #TABSEX_BTN, #TABSEX_txt2img_s_toggle, #TABSEX_img2img_s_toggle")
            ) {
                child.dataset.tabsExParsed = "1";
                return;
            }
            if (child.classList.contains("hide") || child.style.display === "none") return;

            const inner = child.querySelector(".styler");
            if (!inner) return;

            child.style.display = "none";
            const host = document.createElement("div");
            host.className = "tabs-ex-script-item";
            host.appendChild(inner);
            body.appendChild(host);
            child._tabsExMovedChild = host;
        };

        const unmountScriptGroup = (removed) => {
            if (removed && removed._tabsExMovedChild) {
                removed._tabsExMovedChild.remove();
                removed._tabsExMovedChild = null;
            }
        };

        for (const child of Array.from(styler.children)) {
            mountScriptGroup(child);
        }

        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                for (const removed of m.removedNodes) {
                    unmountScriptGroup(removed);
                }
                for (const added of m.addedNodes) {
                    mountScriptGroup(added);
                }
            }
        });
        observer.observe(styler, { childList: true });
        styler._tabsExScriptsObserver = observer;
    }

    /**
     * @param {string} mode 'txt' | 'img'
     * @param {string[]} keep
     * @returns {{extensions: Record<string, HTMLDivElement>, styler: HTMLElement | null}}
     */
    static parse(mode, keep) {
        const validExtensions = {};

        const container = document.getElementById(`${mode}2img_script_container`);
        const styler = container?.querySelector(".styler") ?? null;
        if (!styler) return { extensions: validExtensions, styler: null };

        // Snapshot: nodes get moved while parsing
        Array.from(styler.children).forEach((node) => {
            if (node.dataset.tabsExParsed === "1") return;
            if (
                node.id === "tabs_ex_hidden_io" ||
                node.id === "tabs_ex_hidden_toggles" ||
                node.querySelector("#TABSEX_LBL, #TABSEX_CHECKBOX, #TABSEX_BTN, #TABSEX_txt2img_s_toggle, #TABSEX_img2img_s_toggle")
            ) {
                node.dataset.tabsExParsed = "1";
                return;
            }

            // Leave selectable script groups after `Scripts` in `styler` for `attachScriptsObserver`
            if (validExtensions["Scripts"] != null) return;

            const [name, content] = this.#parseObject(node, keep);
            if (name != null && content != null) {
                let uniqueName = name;
                let suffix = 2;
                while (uniqueName in validExtensions) {
                    uniqueName = `${name} (${suffix++})`;
                }
                validExtensions[uniqueName] = content;
            }
        });

        if (!keep.includes("Extra Options")) {
            const [extra, options] = this.#extra_options(mode);
            if (extra != null && options != null) validExtensions[extra] = options;
        }

        return { extensions: validExtensions, styler };
    }
}
