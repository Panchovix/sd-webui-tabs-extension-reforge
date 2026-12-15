class TabsExtension {
    /** @type {TabsExtensionConfigs | null} */
    static #config = null;

    /** @type {{txt: Record<string, string>, img: Record<string, string>} | null} */
    static #mergedConfigs = null;

    /** @type {{txt: string | null, img: string | null}} */
    static #activeExtension = { txt: null, img: null };

    /** @type {{txt: boolean, img: boolean}} */
    static #initialized = { txt: false, img: false };

    /** @type {[HTMLInputElement, HTMLButtonElement][]} */
    static #enablePairs = [];

    /** @type {number | null} */
    static #refreshQueue = null;

    /** @type {boolean} */
    static #globalBound = false;

    /** @param {HTMLElement} extension @returns {HTMLInputElement | null} */
    static #tryFindEnableToggle(extension) {
        let active = null;

        for (const checkbox of extension.querySelectorAll("input[type=checkbox]")) {
            const labelEl = checkbox.closest("label") ?? checkbox.parentNode;
            const labelText = (labelEl?.querySelector("span")?.textContent ?? labelEl?.textContent ?? "").toLowerCase();
            // Find the first "enable" label; otherwise use the first "active" label
            if (labelText.includes("enable")) return checkbox;
            if (!active && labelText.includes("active")) active = checkbox;
        }

        return active;
    }

    static #refreshEnableCheckbox() {
        clearTimeout(this.#refreshQueue);
        this.#refreshQueue = setTimeout(() => {
            this.#enablePairs = this.#enablePairs.filter(([toggle, button]) => toggle.isConnected && button.isConnected);
            for (const [toggle, button] of this.#enablePairs) {
                button.classList.toggle("active", toggle.checked);
            }
        }, 120);
    }

    /**
     * @param {Record<string, HTMLDivElement>} extensions
     * @param {Record<string, string>} configs
     * @returns {Record<string, HTMLDivElement>}
     */
    static #sort_extensions(extensions, configs) {
        if (!this.#config.sort) return extensions;

        const sorted = {};

        for (const key of Object.keys(configs)) {
            if (key in extensions) {
                sorted[key] = extensions[key];
                delete extensions[key];
            }
        }

        return Object.assign(sorted, extensions);
    }

    /**
     * Ctrl + Click (or Right Click) = Toggle
     * @param {HTMLButtonElement} button @param {() => void} action
     */
    static #bindToggle(button, action) {
        if (this.#config.rmb) {
            button.addEventListener("contextmenu", (e) => {
                e.preventDefault();
                action();
            });
        } else {
            button.addEventListener("click", (e) => {
                if (e.ctrlKey) action();
            });
        }
    }

    /**
     * @param {string} mode 'txt' | 'img'
     * @param {Record<string, HTMLDivElement>} extensions
     * @param {Record<string, string>} configs
     * @param {HTMLElement | null} styler
     * @returns {Record<string, string>}
     */
    static #setup_tabs(mode, extensions, configs, styler) {
        /** @type {string} */ const mainSide = configs["tabs"] === "right" ? "right" : "left";
        /** @type {string} */ const oppSide = mainSide === "left" ? "right" : "left";

        const container = {
            left: document.getElementById(`${mode}2img_script_container`),
            right: document.getElementById(`${mode}2img_results`),
        };
        if (!container.left || !container.right) return configs;

        // Clean any prior containers if Reload UI rebuilt parts of the DOM
        for (const side of ["above", "left", "below", "right"]) {
            document.getElementById(`tabs_ex_content-${mode}2img-${side}`)?.remove();
        }
        document.getElementById(`tabs_ex_${mode}`)?.remove();

        const extensionContainers = {};

        for (const side of ["above", "left", "below", "right"]) {
            extensionContainers[side] = document.createElement("div");
            extensionContainers[side].id = `tabs_ex_content-${mode}2img-${side}`;
            extensionContainers[side].style.overflow = "visible";
        }

        const buttonContainer = document.createElement("div");
        buttonContainer.id = `tabs_ex_${mode}`;
        extensionContainers[mainSide].appendChild(buttonContainer);

        container[mainSide].append(
            extensionContainers["above"],
            extensionContainers[mainSide],
            extensionContainers["below"],
        );
        container[oppSide].append(extensionContainers[oppSide]);

        const allButtons = {};
        this.#activeExtension[mode] = null;

        for (const tabKey of Object.keys(extensions)) {
            configs[tabKey] ??= configs["default"]; // New Extension

            const pos = configs[tabKey];
            if (pos === "hide") continue;

            if (pos === "above" || pos === "below") {
                extensionContainers[pos].appendChild(extensions[tabKey]);
                extensions[tabKey].style.display = "block";
                TabsExtensionParser.ensureExpanded(extensions[tabKey]);
                continue;
            }

            const targetSide = pos === "right" ? "right" : "left";
            const extensionName = this.#config.version ? tabKey : (extensions[tabKey].getAttribute("ext-label") || tabKey);
            const label = !this.#config.forge ? extensionName : extensionName.split("Integrated")[0].trim();

            const btnSpan = document.createElement("span");
            btnSpan.className = "tab_label";
            btnSpan.textContent = label;

            const tabButton = document.createElement("button");
            tabButton.type = "button";
            tabButton.classList.add("tab_button");
            tabButton.appendChild(btnSpan);

            buttonContainer.appendChild(tabButton);
            allButtons[tabKey] = tabButton;

            tabButton.addEventListener("click", (e) => {
                if (!this.#config.rmb && e.ctrlKey) return;

                const prev = this.#activeExtension[mode];
                const next = this.#config.toggle && prev === tabKey ? null : tabKey;

                if (prev != null && allButtons[prev] && extensions[prev]) {
                    allButtons[prev].classList.remove("selected");
                    extensions[prev].style.display = "none";
                }

                this.#activeExtension[mode] = next;

                if (next != null && allButtons[next] && extensions[next]) {
                    allButtons[next].classList.add("selected");
                    extensions[next].style.display = "block";
                    TabsExtensionParser.ensureExpanded(extensions[next]);
                }
            });

            extensionContainers[targetSide].appendChild(extensions[tabKey]);

            if (tabKey === "Scripts") {
                TabsExtensionParser.attachScriptsObserver(styler, extensions[tabKey]);

                const updateScriptsActive = () => {
                    const input = extensions[tabKey].querySelector("#script_list input") ?? extensions[tabKey].querySelector("input");
                    const val = input?.value?.trim() || "None";
                    allButtons["Scripts"].classList.toggle("active", val !== "None" && val !== "");
                };

                const observer = new MutationObserver(updateScriptsActive);
                observer.observe(extensions[tabKey], { childList: true, subtree: true, attributes: true, characterData: true });
                extensions[tabKey].addEventListener("change", updateScriptsActive);
                extensions[tabKey].addEventListener("input", updateScriptsActive);
                updateScriptsActive();

                if (this.#config.scripts_toggle) {
                    const btn = document.getElementById(`TABSEX_${mode}2img_s_toggle`);
                    if (btn) this.#bindToggle(tabButton, () => btn.click());
                }

                continue;
            }

            const bindEnableToggle = () => {
                if (tabButton.dataset.tabsExToggleBound === "1") return true;
                const enableToggle = this.#tryFindEnableToggle(extensions[tabKey]);
                if (enableToggle == null) return false;

                tabButton.dataset.tabsExToggleBound = "1";
                this.#bindToggle(tabButton, () => {
                    enableToggle.click();
                    this.#refreshEnableCheckbox();
                });

                this.#enablePairs.push([enableToggle, tabButton]);
                tabButton.classList.toggle("active", enableToggle.checked);
                enableToggle.addEventListener("change", () => tabButton.classList.toggle("active", enableToggle.checked));
                return true;
            };

            if (!bindEnableToggle()) {
                // Lazy Gradio 6 accordion content (e.g. inside img2img): bind once its checkbox hydrates
                const lazyObserver = new MutationObserver(() => {
                    if (bindEnableToggle()) lazyObserver.disconnect();
                });
                lazyObserver.observe(extensions[tabKey], { childList: true, subtree: true });

                // If user Ctrl+Clicks / RMB-clicks before opening the tab, hydrate and toggle automatically
                this.#bindToggle(tabButton, () => {
                    if (tabButton.dataset.tabsExToggleBound === "1") return;
                    TabsExtensionParser.ensureExpanded(extensions[tabKey]);
                    const tryClick = (attempts = 20) => {
                        const cb = this.#tryFindEnableToggle(extensions[tabKey]);
                        if (cb) {
                            bindEnableToggle();
                            cb.click();
                            this.#refreshEnableCheckbox();
                        } else if (attempts > 0) {
                            setTimeout(() => tryClick(attempts - 1), 50);
                        }
                    };
                    setTimeout(() => tryClick(), 50);
                });
            }
        }

        // Hide Empty Containers
        for (const side of ["above", "left", "below", "right"]) {
            if (extensionContainers[side].children.length === 0) extensionContainers[side].remove();
        }

        // Open the first Extension at the start
        if (this.#config.open) Object.values(allButtons)[0]?.click();

        return configs;
    }

    static #ensureReady() {
        if (!this.#config || !this.#mergedConfigs) {
            this.#config = new TabsExtensionConfigs();
            document.body?.style.setProperty("--tabs-highlight-color", this.#config.color);
            this.#mergedConfigs = this.#config.parseConfigs();
        }
        if (!this.#globalBound) {
            this.#globalBound = true;
            document.addEventListener("click", () => this.#refreshEnableCheckbox());
            document.addEventListener("change", () => this.#refreshEnableCheckbox());
        }
    }

    /** @param {'txt' | 'img'} mode */
    static initMode(mode) {
        const scriptContainer = document.getElementById(`${mode}2img_script_container`);
        const resultsContainer = document.getElementById(`${mode}2img_results`);
        if (!scriptContainer || !resultsContainer) return false;

        // Guard against duplicate init on the exact same DOM node, while allowing re-init after Reload UI
        if (scriptContainer.dataset.tabsExReady === "1") return true;

        this.#ensureReady();

        const modeConfig = this.#mergedConfigs[mode];
        const keepExtensions = Object.keys(modeConfig).filter((ext) => modeConfig[ext] === "keep");

        try {
            const { extensions: parsed, styler } = TabsExtensionParser.parse(mode, keepExtensions);
            if (Object.keys(parsed).length === 0) return false;

            scriptContainer.dataset.tabsExReady = "1";
            this.#initialized[mode] = true;

            const extensions = this.#sort_extensions(parsed, modeConfig);
            this.#mergedConfigs[mode] = this.#setup_tabs(mode, extensions, modeConfig, styler);

            if (this.#config.container && styler) {
                styler.style.display = "none";
            }

            try {
                this.#config.saveConfigs(this.#mergedConfigs);
            } catch (e) {
                console.error("[TabsExtension] Failed to save configs:", e);
            }
            return true;
        } catch (e) {
            console.error(`[TabsExtension] Something went wrong during ${mode}2img setup:`, e);
            return false;
        }
    }

    static resetForReload() {
        this.#config = null;
        this.#mergedConfigs = null;
        this.#initialized = { txt: false, img: false };
        this.#activeExtension = { txt: null, img: null };
        this.#enablePairs = [];
    }

    static init() {
        this.resetForReload();
        this.initMode("txt");
        this.initMode("img");
    }
}

(function () {
    const scheduleMode = (mode) => {
        const delay = TabsExtensionConfigs.readDelay();
        setTimeout(() => TabsExtension.initMode(mode), delay);
    };

    onUiLoaded(() => {
        const delay = TabsExtensionConfigs.readDelay();
        setTimeout(() => TabsExtension.init(), delay);
    });

    if (typeof onElementMounted === "function") {
        onElementMounted("#txt2img_script_container", () => scheduleMode("txt"));
        onElementMounted("#img2img_script_container", () => scheduleMode("img"));
    }

    if (typeof onUiTabChange === "function") {
        onUiTabChange(() => {
            scheduleMode("txt");
            scheduleMode("img");
        });
    }
})();
