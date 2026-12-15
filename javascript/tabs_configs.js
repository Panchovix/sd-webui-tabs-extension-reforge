class TabsExtensionConfigs {
    static #defaults = {
        container: false,
        forge: false,
        open: true,
        sort: false,
        toggle: false,
        scripts_toggle: false,
        rmb: false,
        version: false,
    };

    #settings = {};

    /** @returns {boolean} */ get container() { return this.#settings.container; }
    /** @returns {boolean} */ get forge() { return this.#settings.forge; }
    /** @returns {boolean} */ get open() { return this.#settings.open; }
    /** @returns {boolean} */ get sort() { return this.#settings.sort; }
    /** @returns {boolean} */ get toggle() { return this.#settings.toggle; }
    /** @returns {boolean} */ get scripts_toggle() { return this.#settings.scripts_toggle; }
    /** @returns {boolean} */ get rmb() { return this.#settings.rmb; }
    /** @returns {boolean} */ get version() { return this.#settings.version; }
    /** @returns {string} */ get color() { return this.#settings.act_color; }

    static getOpts() {
        if (typeof opts !== "undefined" && opts) return opts;
        if (typeof window !== "undefined" && window.opts) return window.opts;
        return {};
    }

    static readDelay() {
        const uiOpts = this.getOpts();
        if (uiOpts.tabs_ex_delay !== undefined && uiOpts.tabs_ex_delay !== null) {
            const val = Number(uiOpts.tabs_ex_delay);
            if (!Number.isNaN(val)) return val;
        }
        const domVal = document.getElementById("setting_tabs_ex_delay")?.querySelector("input[type=range], input[type=number]")?.value;
        const parsed = Number(domVal);
        return Number.isNaN(parsed) ? 50 : parsed;
    }

    constructor() {
        const uiOpts = TabsExtensionConfigs.getOpts();
        for (const [key, fallback] of Object.entries(TabsExtensionConfigs.#defaults)) {
            const optKey = `tabs_ex_${key}`;
            if (optKey in uiOpts && uiOpts[optKey] !== undefined && uiOpts[optKey] !== null) {
                this.#settings[key] = Boolean(uiOpts[optKey]);
                continue;
            }
            const element = document.getElementById(`setting_${optKey}`)?.querySelector("input[type=checkbox]");
            this.#settings[key] = element ? Boolean(element.checked) : fallback;
        }

        const rawColor = uiOpts.tabs_ex_act_color
            ?? document.getElementById("setting_tabs_ex_act_color")?.querySelector("input, textarea")?.value
            ?? "greenyellow";
        this.#settings.act_color = String(rawColor).trim() || "greenyellow";
    }

    /** @param {string} name @param {string} mode @return {string} */
    #validateMode(name, mode) {
        const availableModes = name === "tabs" ? ["left", "right"] : ["left", "right", "above", "below", "hide", "keep"];

        return availableModes.includes(mode) ? mode : availableModes[0];
    }

    /**
     * Convert CSV to Dict
     * @return {{txt: Record<string, string>, img: Record<string, string>}}
     */
    parseConfigs() {
        const fallback = {
            txt: { tabs: "left", default: "left" },
            img: { tabs: "right", default: "right" },
        };

        try {
            const label = document.getElementById("TABSEX_LBL")?.querySelector("textarea, input");
            if (!label || !label.value.trim()) return fallback;

            const config = { txt: {}, img: {} };
            const lines = label.value.trim().split(/\r?\n/).slice(1);

            for (const line of lines) {
                if (!line.trim()) continue;
                const cols = line.split(",").map((col) => col.trim());
                if (cols.length < 3 || !cols[0]) continue;
                const [ext, t, i] = cols;
                config.txt[ext] = this.#validateMode(ext, t);
                config.img[ext] = this.#validateMode(ext, i);
            }

            config.txt.tabs ??= "left";
            config.txt.default ??= "left";
            config.img.tabs ??= "right";
            config.img.default ??= "right";

            return config;
        } catch (e) {
            console.error("[TabsExtension] Failed to parse configs:", e);
            return fallback;
        }
    }

    /**
     * Convert Dict to CSV
     * @param {{txt: Record<string, string>, img: Record<string, string>}} config
     */
    saveConfigs(config) {
        const label = document.getElementById("TABSEX_LBL")?.querySelector("textarea, input");
        const saveBtn = document.getElementById("TABSEX_BTN");
        if (!label || !saveBtn) return;

        const txt = config.txt || { tabs: "left", default: "left" };
        const img = config.img || { tabs: "right", default: "right" };
        const keys = new Set(["tabs", "default", ...Object.keys(txt), ...Object.keys(img)]);
        const data = [",txt,img"];

        for (const key of keys) {
            const tVal = txt[key] ?? txt.default ?? "left";
            const iVal = img[key] ?? img.default ?? "right";
            data.push([key, tVal, iVal].join(","));
        }

        const nextCsv = data.join("\n");
        if (label.value.trim() === nextCsv.trim()) return;

        label.value = nextCsv;
        updateInput(label);
        saveBtn.click();
    }
}
