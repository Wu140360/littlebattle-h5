/**
 * Asset preloading helpers. All images / spritesheets / sounds come straight from the APK's assets/.
 */
LB.Assets = {
    _registered: {},

    fullPath: function (p) {
        return cc.FileUtils.getInstance().fullPathForFilename(p);
    },

    /** Load images into cc.TextureCache with progress callback. */
    preloadImages: function (paths, onProgress, onDone) {
        var cache = cc.TextureCache.getInstance();
        var total = paths.length, loaded = 0, failed = 0;
        if (!total) { if (onDone) onDone(0); return; }
        var that = this;
        var finishOne = function (ok) {
            loaded++;
            if (!ok) failed++;
            if (onProgress) onProgress(loaded / total);
            if (loaded >= total) {
                if (failed) cc.log("preload: " + failed + " image(s) failed");
                if (onDone) onDone(failed);
            }
        };
        for (var i = 0; i < total; i++) {
            (function (rel) {
                var full = that.fullPath(rel);
                if (cache._textures[full] && cache._textures[full].isLoaded && cache._textures[full].isLoaded()) {
                    finishOne(true);
                    return;
                }
                var img = new Image();
                img.onload = function () {
                    cache.cacheImage(full, img);
                    finishOne(true);
                };
                img.onerror = function () {
                    cc.log("image load failed: " + full);
                    finishOne(false);
                };
                img.src = full;
            })(paths[i]);
        }
    },

    /** Register a TexturePacker plist (its .png should be preloaded first when possible). */
    registerSheet: function (plistPath) {
        if (this._registered[plistPath]) return;
        this._registered[plistPath] = true;
        LB.addSpriteFrames(plistPath);
    },

    unitSheets: function () {
        return ["warrior", "archer", "duzi", "skull", "paladin", "deathhunter", "titan", "tvastar", "dragon", "wizard", "nepenthes"];
    },

    buildingSheets: function () {
        return ["arrowtower", "barrack", "mine", "castle1", "master1", "master2", "block1", "block2", "gateway", "space", "traffic", "mortar1", "mortar2"];
    },

    allSheetNames: function () {
        return this.buildingSheets().concat(this.unitSheets());
    },

    /** Images (pngs) belonging to all scene_entry sheets. */
    coreImageList: function () {
        var out = ["effect/bullet.png"];
        var names = this.allSheetNames();
        for (var i = 0; i < names.length; i++) out.push("scene_entry/" + names[i] + ".png");
        return out;
    },

    registerAllCoreSheets: function () {
        this.registerSheet("effect/bullet.plist");
        var names = this.allSheetNames();
        for (var i = 0; i < names.length; i++) this.registerSheet("scene_entry/" + names[i] + ".plist");
    },

    /** Everything needed to enter a battle map: tiles, level atlas, used building/unit sheets. */
    levelImageList: function (map) {
        var out = map.terrain.tiles.slice();
        if (map.terrain.entries.length) {
            out.push("level/001.png");
            out.push("level/002.png");
        }
        return out;
    },

    levelSheetList: function (map) {
        if (map.terrain.entries.length) return ["level/001.plist", "level/002.plist"];
        return [];
    },

    /** Audio helpers honoring saved music / sound settings. */
    playMusic: function (relPath, loop) {
        if (!LB.Store.getSetting("music")) return;
        try {
            var ae = cc.AudioEngine.getInstance();
            if (this._curMusic === relPath && ae.isMusicPlaying()) return;
            this._curMusic = relPath;
            ae.playMusic(this.fullPath(relPath), loop !== false);
        } catch (e) { LB.log("music error", e); }
    },

    stopMusic: function () {
        try { cc.AudioEngine.getInstance().stopMusic(); } catch (e) {}
        this._curMusic = null;
    },

    pauseMusic: function () {
        try { cc.AudioEngine.getInstance().pauseMusic(); } catch (e) {}
    },

    resumeMusic: function () {
        if (!LB.Store.getSetting("music")) return;
        try { cc.AudioEngine.getInstance().resumeMusic(); } catch (e) {}
    },

    playEffect: function (relPath) {
        if (!LB.Store.getSetting("sound")) return;
        try { cc.AudioEngine.getInstance().playEffect(this.fullPath(relPath)); } catch (e) { LB.log("sfx error", e); }
    }
};
