/**
 * Data layer - reads the ORIGINAL APK data files (i18n / config / level maps).
 * The formats are untouched: level*.xml, map*.xml, config.xml, cn.xml.
 */
LB.Data = {
    TEXT: {},
    config: { buildings: {}, soldiers: {} },
    levels: [],
    levelById: {},
    _mapCache: {},

    init: function () {
        this._loadText();
        this._loadLevels();
        this._loadConfig();
    },

    _loadText: function () {
        var doc = LB.parseXml("i18n/cn.xml");
        var entries = LB.children(doc.documentElement, "entry");
        for (var i = 0; i < entries.length; i++) {
            var id = entries[i].getAttribute("id");
            if (id !== null) this.TEXT[id] = entries[i].getAttribute("text") || "";
        }
    },

    t: function (id) {
        var s = this.TEXT[id];
        if (s === undefined) return id;
        if (arguments.length > 1) {
            var args = Array.prototype.slice.call(arguments, 1);
            return LB.formatI18n(s, args);
        }
        return s;
    },

    hasText: function (id) { return this.TEXT[id] !== undefined; },

    _loadLevels: function () {
        var doc = LB.parseXml("level/leveldescription_cn.xml");
        var entries = LB.children(doc.documentElement, "entry");
        for (var i = 0; i < entries.length; i++) {
            var e = entries[i];
            var id = parseInt(e.getAttribute("level"), 10);
            var lv = {
                id: id,
                index: id - 100,
                name: e.getAttribute("name") || ("战役 " + (id - 100)),
                content: e.getAttribute("content") || "",
                basepic: parseInt(e.getAttribute("basepic") || "1", 10),
                mapNormal: "level/map" + ("00" + id).slice(-5) + ".xml",
                mapHard: "level/map" + ("00" + (id + 100)).slice(-5) + ".xml",
                micromap: "gui/uiwork/micromap/micromap" + ("00" + id).slice(-5) + ".png"
            };
            this.levels.push(lv);
            this.levelById[id] = lv;
        }
        this.levels.sort(function (a, b) { return a.id - b.id; });
    },

    _loadConfig: function () {
        var doc = LB.parseXml("level/config.xml");
        var root = doc.documentElement;
        var buildingNames = ["space", "mine", "arrowtower", "barrack", "castle", "block", "square", "gateway", "trigger", "spring"];
        var soldierNames = ["warrior", "archer", "duzi", "skull", "paladin", "deathhunter", "titan", "tvastar", "dragon", "wizard"];
        for (var i = 0; i < buildingNames.length; i++) {
            var el = LB.children(root, buildingNames[i])[0];
            if (!el) continue;
            var o = {};
            for (var k = 0; k < el.attributes.length; k++) {
                var a = el.attributes[k];
                o[a.name] = isNaN(Number(a.value)) ? a.value : Number(a.value);
            }
            this.config.buildings[buildingNames[i]] = o;
        }
        for (var j = 0; j < soldierNames.length; j++) {
            var el2 = LB.children(root, soldierNames[j])[0];
            if (!el2) continue;
            var o2 = {};
            for (var k2 = 0; k2 < el2.attributes.length; k2++) {
                var a2 = el2.attributes[k2];
                var vals = [a2.value];
                var re = /(-?\d+(?:\.\d+)?)/g, m;
                var nums = [], mm;
                while ((mm = re.exec(a2.value)) !== null) nums.push(Number(mm[1]));
                o2[a2.name] = /^-?\d+(?:\.\d+)?$/.test(a2.value) ? Number(a2.value) : (nums.length > 1 ? nums : a2.value);
            }
            this.config.soldiers[soldierNames[j]] = o2;
        }
    },

    /**
     * Parse level/mapXXXXX.xml.
     * Entry type ids follow emBASTION_TYPE: 1 space, 2 mine, 3 arrowtower, 4 barrack, 5 castle, 6 block, 7 square, 8 gateway.
     */
    loadMap: function (levelId, hard) {
        var key = (hard ? "h" : "n") + levelId;
        if (this._mapCache[key]) return this._mapCache[key];
        var lv = this.levelById[levelId];
        var path = hard ? lv.mapHard : lv.mapNormal;
        var doc = LB.parseXml(path);
        var root = doc.documentElement;
        var le = LB.children(root, "LevelEditor")[0];
        var te = LB.children(root, "TerrainEditor")[0];
        var be = LB.children(root, "BlockEditor")[0];
        var me = LB.children(root, "MasterEditor")[0];

        var map = {
            levelId: levelId, hard: !!hard, path: path,
            width: parseInt(le.getAttribute("width"), 10),
            height: parseInt(le.getAttribute("height"), 10),
            food: parseInt(le.getAttribute("food") || "0", 10),
            limit: parseInt(le.getAttribute("limit") || "0", 10),
            time: parseInt(le.getAttribute("time") || "300", 10),
            bestTime: parseInt(le.getAttribute("best_time") || "180", 10),
            bgm: le.getAttribute("bgm") || "sound/back_grassland",
            r: parseInt(le.getAttribute("r") || "109", 10),
            g: parseInt(le.getAttribute("g") || "140", 10),
            b: parseInt(le.getAttribute("b") || "36", 10),
            terrain: { tiles: [], entries: [] },
            blocks: [],
            masters: [],
            entries: []
        };

        if (te) {
            map.terrain.path = te.getAttribute("path") || "";
            for (var i = 0; i < 25; i++) {
                map.terrain.tiles.push("level/" + map.terrain.path.replace(/\.png$/, "") + "-" + i + ".png");
            }
            var tes = LB.children(te, "entry");
            for (var j = 0; j < tes.length; j++) {
                var e = tes[j];
                map.terrain.entries.push({
                    name: e.getAttribute("name"),
                    plist: e.getAttribute("plist") || "1",
                    scale: parseFloat(e.getAttribute("scale") || "1"),
                    rotate: parseFloat(e.getAttribute("rotate") || "0"),
                    x: parseFloat(e.getAttribute("x") || "0"),
                    y: parseFloat(e.getAttribute("y") || "0"),
                    z: parseFloat(e.getAttribute("z") || "0")
                });
            }
        }
        if (be) {
            map.blockW = parseInt(be.getAttribute("block_width") || "32", 10);
            map.blockH = parseInt(be.getAttribute("block_height") || "32", 10);
            var bs = LB.children(be, "entry");
            for (var k = 0; k < bs.length; k++) {
                map.blocks.push({ x: parseInt(bs[k].getAttribute("x"), 10), y: parseInt(bs[k].getAttribute("y"), 10) });
            }
        }
        if (me) {
            var ms = LB.children(me, "entry");
            for (var m = 0; m < ms.length; m++) {
                var mea = ms[m];
                map.masters.push({
                    id: parseInt(mea.getAttribute("id"), 10),
                    cheat: parseFloat(mea.getAttribute("cheat") || "1"),
                    size: parseInt(mea.getAttribute("size") || "0", 10),
                    sizeRand: parseInt(mea.getAttribute("size_rand") || "0", 10),
                    color: parseInt(mea.getAttribute("color") || "0", 10),
                    group: parseInt(mea.getAttribute("group") || "0", 10)
                });
            }
        }
        var es = LB.children(le, "entry");
        for (var n = 0; n < es.length; n++) {
            var en = es[n], a = en.attributes;
            function num(name, def) { var v = en.getAttribute(name); return v === null || v === "" ? def : Number(v); }
            var paths = [];
            var ps = LB.children(en, "path");
            for (var p = 0; p < ps.length; p++) {
                paths.push({ id: parseInt(ps[p].getAttribute("id"), 10), len: parseFloat(ps[p].getAttribute("len") || "0") });
            }
            var heroes = [];
            for (var h = 1; h <= 3; h++) {
                var ht = num("hero_type_" + h, 0);
                heroes.push({ type: ht, level: num("hero_level_" + h, 1), ai: num("hero_ai_" + h, 0) });
            }
            map.entries.push({
                id: num("id", 0),
                x: num("x", 0), y: num("y", 0),
                type: num("type", 1),
                master: num("master", 999),
                level: num("level", 1),
                curhp: num("curhp", 1), maxhp: num("maxhp", 1),
                energy: num("energy", 0), strength: num("strength", 0), vigor: num("vigor", 0),
                occupy: num("occupy", 10),
                soldierMax: num("soldier_max", 0),
                soldierNum: [num("soldier_num_1", 0), num("soldier_num_2", 0), num("soldier_num_3", 0)],
                armySize: num("army_size", -1),
                variable: num("variable", 0),
                heroes: heroes,
                paths: paths
            });
        }
        this._mapCache[key] = map;
        return map;
    },

    getBgmPath: function (map) {
        var b = map.bgm || "sound/back_grassland";
        return b + ".ogg";
    }
};
