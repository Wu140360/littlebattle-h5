/**
 * Local save data - mirrors the role of uSaveData (UserDefault.xml on the native side).
 */
LB.Store = {
    KEY: "littlebattle_h5_save_v1",
    data: null,

    defaults: function () {
        return {
            name: "指挥官",
            stones: 1000,
            levels: {},          // "101": { n:{stars, time}, h:{stars, time} }
            upgrades: { warrior: 5, archer: 5, duzi: 5, farm: 5, tower: 5, barrack: 5 },
            heroes: { 1: { level: 1, exp: 0 }, 2: { level: 1, exp: 0 } },
            settings: { music: true, sound: true },
            lastLevel: 101,
            totalKills: 0
        };
    },

    load: function () {
        if (this.data) return this.data;
        var d = this.defaults();
        try {
            var raw = window.localStorage ? localStorage.getItem(this.KEY) : null;
            if (raw) {
                var obj = JSON.parse(raw);
                for (var k in d) if (!(k in obj)) obj[k] = d[k];
                if (!obj.settings) obj.settings = d.settings;
                d = obj;
            }
        } catch (e) { LB.log("save load failed", e); }
        this.data = d;
        return d;
    },

    save: function () {
        try {
            if (window.localStorage) localStorage.setItem(this.KEY, JSON.stringify(this.data));
        } catch (e) { LB.log("save failed", e); }
    },

    getLevel: function (levelId) {
        var lv = this.load().levels[String(levelId)];
        return lv || { n: { stars: 0, time: 0 }, h: { stars: 0, time: 0 } };
    },

    normalCleared: function (levelId) {
        var lv = this.load().levels[String(levelId)];
        return !!(lv && lv.n && lv.n.stars > 0);
    },

    hardCleared: function (levelId) {
        var lv = this.load().levels[String(levelId)];
        return !!(lv && lv.h && lv.h.stars > 0);
    },

    isUnlocked: function (levelId, hard) {
        var levels = LB.Data.levels;
        if (levels.length && levelId === levels[0].id) return true;
        var idx = levelId - 101;
        var prev = levelId - 1;
        if (hard) return this.normalCleared(levelId);
        return prev <= 100 ? true : this.normalCleared(prev);
    },

    recordVictory: function (levelId, hard, time, stars) {
        var d = this.load();
        var key = String(levelId);
        if (!d.levels[key]) d.levels[key] = { n: { stars: 0, time: 0 }, h: { stars: 0, time: 0 } };
        var slot = hard ? d.levels[key].h : d.levels[key].n;
        if (stars > slot.stars) slot.stars = stars;
        if (!slot.time || time < slot.time) slot.time = Math.floor(time);
        d.lastLevel = levelId;
        this.save();
        return slot;
    },

    totalStars: function () {
        var d = this.load(), sum = 0;
        for (var k in d.levels) {
            sum += (d.levels[k].n.stars || 0) + (d.levels[k].h.stars || 0);
        }
        return sum;
    },

    getSetting: function (k) { return !!this.load().settings[k]; },
    setSetting: function (k, v) { this.load().settings[k] = !!v; this.save(); }
};
